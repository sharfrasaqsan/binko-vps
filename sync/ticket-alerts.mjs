import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const DRY_RUN = process.argv.includes("--dry-run");
const REQUEST_TIMEOUT_MS = 15_000;

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function initFirestore(credentialsPath) {
  const serviceAccount = JSON.parse(readFileSync(credentialsPath, "utf8"));
  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({
          credential: cert(serviceAccount),
        });
  return getFirestore(app);
}

export function buildTicketAlertKey(ticket) {
  const ms = ticket?.lastMessageAt?.toMillis?.();
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) {
    return null;
  }
  return String(ms);
}

export function isNewTicketAlert(ticket) {
  const createdMs = ticket?.createdAt?.toMillis?.() ?? 0;
  const lastMs = ticket?.lastMessageAt?.toMillis?.() ?? 0;
  return createdMs > 0 && lastMs > 0 && Math.abs(lastMs - createdMs) <= 2000;
}

export function formatTicketAlertText(ticket, ticketId, latestMessage) {
  const heading = isNewTicketAlert(ticket)
    ? "New support ticket"
    : "New customer reply";
  const customer = ticket.customerName || ticket.customerEmail || ticket.uid || "Client";
  const email = ticket.customerEmail ? ` (${ticket.customerEmail})` : "";
  const bodyPreview =
    typeof latestMessage?.body === "string" && latestMessage.body.trim()
      ? latestMessage.body.trim().slice(0, 300)
      : "(no message text)";

  return [
    heading,
    `From: ${customer}${email}`,
    `Subject: ${ticket.subject || "—"}`,
    `Category: ${ticket.category || "—"} | Priority: ${ticket.priority || "normal"}`,
    `Message: ${bodyPreview}`,
    `Ticket ID: ${ticketId}`,
  ].join("\n");
}

async function sendTelegramMessage(botToken, chatId, text) {
  const res = await fetch(
    `https://api.telegram.org/bot${botToken}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }
  );
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Telegram HTTP ${res.status}: ${body}`);
  }
  const payload = await res.json();
  if (!payload?.ok) {
    throw new Error(`Telegram API error: ${payload?.description || "unknown"}`);
  }
}

export async function processTicketAlerts({
  db,
  botToken,
  chatId,
  dryRun = false,
  sendMessage = sendTelegramMessage,
  serverTimestamp = () => FieldValue.serverTimestamp(),
  log = console,
}) {
  const snap = await db
    .collection("tickets")
    .where("needsAdminAlert", "==", true)
    .get();

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const docSnap of snap.docs) {
    const ticket = docSnap.data();
    const alertKey = buildTicketAlertKey(ticket);
    if (!alertKey) {
      skipped += 1;
      continue;
    }

    if (ticket?.telegramNotifiedKey === alertKey) {
      if (!dryRun) {
        await db.runTransaction(async (tx) => {
          const freshSnap = await tx.get(docSnap.ref);
          if (!freshSnap.exists) return;
          if (buildTicketAlertKey(freshSnap.data()) === alertKey) {
            tx.update(docSnap.ref, { needsAdminAlert: false });
          }
        });
      }
      skipped += 1;
      continue;
    }

    try {
      const msgSnap = await docSnap.ref
        .collection("messages")
        .orderBy("createdAt", "desc")
        .limit(1)
        .get();
      const latestMessage = msgSnap.docs[0]?.data() ?? null;
      const text = formatTicketAlertText(ticket, docSnap.id, latestMessage);

      if (dryRun) {
        log.log(`[dry-run] Would send ticket alert for ${docSnap.id}:\n${text}\n`);
      } else {
        await sendMessage(botToken, chatId, text);
        await db.runTransaction(async (tx) => {
          const freshSnap = await tx.get(docSnap.ref);
          if (!freshSnap.exists) return;
          if (buildTicketAlertKey(freshSnap.data()) === alertKey) {
            tx.update(docSnap.ref, {
              telegramNotifiedKey: alertKey,
              telegramNotifiedAt: serverTimestamp(),
              needsAdminAlert: false,
            });
          }
        });
        log.log(`Sent ticket alert for tickets/${docSnap.id}`);
      }
      sent += 1;
    } catch (err) {
      failed += 1;
      const msg = err instanceof Error ? err.message : String(err);
      log.error(`Failed ticket alert for tickets/${docSnap.id}: ${msg}`);
    }
  }

  return { sent, skipped, failed };
}

async function main() {
  const botToken = requireEnv("TELEGRAM_BOT_TOKEN");
  const chatId = requireEnv("TELEGRAM_CHAT_ID");
  const credentialsPath = requireEnv("GOOGLE_APPLICATION_CREDENTIALS");

  const db = initFirestore(credentialsPath);
  const { sent, skipped, failed } = await processTicketAlerts({
    db,
    botToken,
    chatId,
    dryRun: DRY_RUN,
  });

  console.log(
    `Done. sent=${sent} skipped=${skipped} failed=${failed}${
      DRY_RUN ? " (dry-run)" : ""
    }`
  );
  if (failed > 0) {
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Fatal error: ${message}`);
    process.exit(1);
  });
}
