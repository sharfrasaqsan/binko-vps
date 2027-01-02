import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const REQUEST_TIMEOUT_MS = 40_000;
const POLL_TIMEOUT_SECONDS = 30;
const MAX_CALLBACK_BYTES = 64;

function requireEnv(name, env = process.env) {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function buildCallbackData(action, orderId, createdAtMs) {
  const tsB36 = Math.max(0, Math.trunc(createdAtMs || 0)).toString(36);
  const data = `${action}:${orderId}:${tsB36}`;
  if (Buffer.byteLength(data, "utf8") > MAX_CALLBACK_BYTES) {
    throw new Error(`Callback data exceeds ${MAX_CALLBACK_BYTES} bytes`);
  }
  return data;
}

export function parseCallbackData(raw) {
  if (typeof raw !== "string") return null;
  const parts = raw.split(":");
  if (parts.length !== 3) return null;
  const [action, orderId, tsB36] = parts;
  if (!["ap", "ac", "rj", "cn"].includes(action)) return null;
  if (!orderId || !tsB36) return null;
  return { action, orderId, tsB36 };
}

export function buildInitialKeyboard(orderId, createdAtMs) {
  return {
    inline_keyboard: [
      [
        {
          text: "Approve",
          callback_data: buildCallbackData("ap", orderId, createdAtMs),
        },
        {
          text: "Reject",
          callback_data: buildCallbackData("rj", orderId, createdAtMs),
        },
      ],
    ],
  };
}

export function buildConfirmKeyboard(orderId, createdAtMs) {
  return {
    inline_keyboard: [
      [
        {
          text: "Confirm Approve",
          callback_data: buildCallbackData("ac", orderId, createdAtMs),
        },
        {
          text: "Cancel",
          callback_data: buildCallbackData("cn", orderId, createdAtMs),
        },
      ],
    ],
  };
}

export function createTelegramClient({ botToken, fetchImpl = fetch }) {
  async function call(method, body) {
    const res = await fetchImpl(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      const desc = typeof json?.description === "string" ? json.description : res.statusText;
      throw new Error(`Telegram ${method} failed (${res.status}): ${desc}`);
    }
    return json.result;
  }

  return {
    getUpdates(offset) {
      return call("getUpdates", {
        offset,
        timeout: POLL_TIMEOUT_SECONDS,
        allowed_updates: ["callback_query"],
      });
    },
    answerCallbackQuery(callbackQueryId, text) {
      return call("answerCallbackQuery", {
        callback_query_id: callbackQueryId,
        ...(text ? { text } : {}),
      });
    },
    editMessageReplyMarkup(chatId, messageId, replyMarkup) {
      return call("editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: replyMarkup,
      });
    },
    editMessageCaption(chatId, messageId, caption, replyMarkup) {
      return call("editMessageCaption", {
        chat_id: chatId,
        message_id: messageId,
        caption,
        reply_markup: replyMarkup,
      });
    },
  };
}

function getOrderCreatedAtB36(orderData) {
  const ts = orderData?.createdAt;
  const ms =
    typeof ts?.toMillis === "function"
      ? ts.toMillis()
      : typeof ts === "number"
      ? ts
      : 0;
  return Math.max(0, Math.trunc(ms)).toString(36);
}

function stripStatusLine(caption) {
  return (caption || "").replace(/\n\nStatus: (APPROVED|REJECTED).*$/s, "");
}

export async function handleCallbackQuery({
  callbackQuery,
  allowedChatId,
  db,
  tg,
  dryRun = false,
  serverTimestamp = () => FieldValue.serverTimestamp(),
  log = console,
}) {
  const senderId = String(callbackQuery?.from?.id ?? "");
  const chatId = String(callbackQuery?.message?.chat?.id ?? "");
  const expectedId = String(allowedChatId);

  // Strict authorization: both sender and chat must match TELEGRAM_CHAT_ID
  if (!senderId || !chatId || senderId !== expectedId || chatId !== expectedId) {
    return { ignored: true };
  }

  const parsed = parseCallbackData(callbackQuery?.data);
  if (!parsed) {
    return { ignored: true };
  }

  const { action, orderId, tsB36 } = parsed;
  const messageId = callbackQuery.message?.message_id;
  const baseCaption = stripStatusLine(callbackQuery.message?.caption);

  if (dryRun) {
    log.log(`[dry-run] callback ${action} for orders/${orderId} (ts=${tsB36})`);
    return { dryRun: true, action, orderId };
  }

  const orderRef = db.collection("orders").doc(orderId);

  if (action === "ap") {
    const snap = await orderRef.get();
    if (!snap.exists) {
      await tg.answerCallbackQuery(callbackQuery.id, "Order no longer exists.");
      await tg.editMessageReplyMarkup(chatId, messageId, { inline_keyboard: [] });
      return { status: "missing" };
    }
    const data = snap.data();
    if (getOrderCreatedAtB36(data) !== tsB36) {
      await tg.answerCallbackQuery(callbackQuery.id, "This alert is for an older order.");
      await tg.editMessageReplyMarkup(chatId, messageId, { inline_keyboard: [] });
      return { status: "stale" };
    }
    if (data?.status !== "pending") {
      await tg.answerCallbackQuery(
        callbackQuery.id,
        `Order is already ${data?.status ?? "processed"}.`
      );
      await tg.editMessageReplyMarkup(chatId, messageId, { inline_keyboard: [] });
      return { status: "not_pending" };
    }

    const createdAtMs = parseInt(tsB36, 36);
    await tg.answerCallbackQuery(callbackQuery.id, "Tap Confirm Approve to approve.");
    await tg.editMessageReplyMarkup(
      chatId,
      messageId,
      buildConfirmKeyboard(orderId, createdAtMs)
    );
    return { status: "confirm_requested" };
  }

  if (action === "cn") {
    const createdAtMs = parseInt(tsB36, 36);
    await tg.answerCallbackQuery(callbackQuery.id, "Cancelled.");
    await tg.editMessageReplyMarkup(
      chatId,
      messageId,
      buildInitialKeyboard(orderId, createdAtMs)
    );
    return { status: "cancelled" };
  }

  // action === "ac" (confirm approve) or "rj" (reject)
  const targetStatus = action === "ac" ? "approved" : "rejected";

  const txResult = await db.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) {
      return { ok: false, reason: "Order no longer exists." };
    }
    const data = snap.data();
    if (getOrderCreatedAtB36(data) !== tsB36) {
      return { ok: false, reason: "This alert is for an older order." };
    }
    if (data?.status !== "pending") {
      return {
        ok: false,
        reason: `Order is already ${data?.status ?? "processed"}.`,
      };
    }

    const ts = serverTimestamp();
    if (targetStatus === "approved") {
      tx.set(orderRef, { status: "approved", approvedAt: ts }, { merge: true });
    } else {
      tx.set(
        orderRef,
        { status: "rejected", error: "Rejected by owner.", rejectedAt: ts },
        { merge: true }
      );
    }
    return { ok: true };
  });

  if (!txResult.ok) {
    await tg.answerCallbackQuery(callbackQuery.id, txResult.reason);
    await tg.editMessageReplyMarkup(chatId, messageId, { inline_keyboard: [] });
    return { status: "rejected_tx", reason: txResult.reason };
  }

  const label = targetStatus === "approved" ? "APPROVED" : "REJECTED";
  await tg.answerCallbackQuery(callbackQuery.id, `Order ${label.toLowerCase()}.`);
  await tg.editMessageCaption(
    chatId,
    messageId,
    `${baseCaption.slice(0, 980)}\n\nStatus: ${label}`,
    { inline_keyboard: [] }
  );
  log.log(`Order orders/${orderId} marked ${targetStatus} via Telegram`);
  return { status: targetStatus };
}

function initFirestore(credentialsPath) {
  const serviceAccount = JSON.parse(readFileSync(credentialsPath, "utf8"));
  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({ credential: cert(serviceAccount) });
  return getFirestore(app);
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const credentialsPath = requireEnv("GOOGLE_APPLICATION_CREDENTIALS");
  const botToken = requireEnv("TELEGRAM_BOT_TOKEN");
  const allowedChatId = requireEnv("TELEGRAM_CHAT_ID");

  const db = initFirestore(credentialsPath);
  const tg = createTelegramClient({ botToken });

  let offset = 0;
  console.log(`Binko Telegram bot listening (long polling)${dryRun ? " [dry-run]" : ""}`);

  while (true) {
    try {
      const updates = await tg.getUpdates(offset);
      for (const update of updates) {
        offset = Math.max(offset, update.update_id + 1);
        if (update.callback_query) {
          try {
            await handleCallbackQuery({
              callbackQuery: update.callback_query,
              allowedChatId,
              db,
              tg,
              dryRun,
            });
          } catch (cbErr) {
            const cbMsg = cbErr instanceof Error ? cbErr.message : String(cbErr);
            if (!cbMsg.includes("message is not modified")) {
              console.error(`Callback error: ${cbMsg}`);
            }
          }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Polling error: ${message}`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Fatal error: ${message}`);
    process.exit(1);
  });
}
