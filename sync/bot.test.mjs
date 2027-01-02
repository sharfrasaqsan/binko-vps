import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCallbackData,
  buildConfirmKeyboard,
  buildInitialKeyboard,
  handleCallbackQuery,
  parseCallbackData,
} from "./bot.mjs";

function createInMemoryOrdersDb(initialOrders = {}) {
  const orders = new Map(
    Object.entries(initialOrders).map(([k, v]) => [k, structuredClone(v)])
  );

  function docRef(id) {
    return {
      id,
      async get() {
        const exists = orders.has(id);
        const data = exists ? structuredClone(orders.get(id)) : undefined;
        return {
          id,
          exists,
          data: () => (exists ? structuredClone(data) : undefined),
        };
      },
      async set(data, options = {}) {
        const prev = options.merge && orders.has(id) ? orders.get(id) : {};
        orders.set(id, { ...prev, ...structuredClone(data) });
      },
    };
  }

  return {
    _get(id) {
      return orders.get(id);
    },
    collection(name) {
      assert.equal(name, "orders");
      return { doc: docRef };
    },
    async runTransaction(fn) {
      const tx = {
        get: (ref) => ref.get(),
        set: (ref, data, options) => ref.set(data, options),
      };
      return fn(tx);
    },
  };
}

function createMockTg() {
  const calls = [];
  return {
    calls,
    async answerCallbackQuery(id, text) {
      calls.push({ method: "answerCallbackQuery", id, text });
    },
    async editMessageReplyMarkup(chatId, messageId, replyMarkup) {
      calls.push({ method: "editMessageReplyMarkup", chatId, messageId, replyMarkup });
    },
    async editMessageCaption(chatId, messageId, caption, replyMarkup) {
      calls.push({
        method: "editMessageCaption",
        chatId,
        messageId,
        caption,
        replyMarkup,
      });
    },
  };
}

const silentLog = { log: () => {}, error: () => {} };

describe("bot.mjs", () => {
  it("encodes and decodes callback data within Telegram's 64-byte limit for legacy UIDs and auto-IDs", () => {
    const legacyUid = "a1b2c3d4e5f6g7h8i9j0k1l2m3n4"; // 28-char Firebase UID
    const autoOrderId = "k9LmN2pQrStUvWxYz012"; // 20-char Firestore auto-ID
    const createdAtMs = 1766651200000;

    for (const orderId of [legacyUid, autoOrderId]) {
      const raw = buildCallbackData("ap", orderId, createdAtMs);
      assert.ok(Buffer.byteLength(raw, "utf8") <= 64);
      const parsed = parseCallbackData(raw);
      assert.deepEqual(parsed, {
        action: "ap",
        orderId,
        tsB36: createdAtMs.toString(36),
      });
    }
  });

  it("ignores callback queries when sender or chat does not match TELEGRAM_CHAT_ID", async () => {
    const db = createInMemoryOrdersDb({
      user1: { status: "pending", createdAt: 1766651200000 },
    });
    const tg = createMockTg();
    const data = buildCallbackData("rj", "user1", 1766651200000);

    // Wrong sender
    const r1 = await handleCallbackQuery({
      callbackQuery: {
        id: "q1",
        from: { id: 999999 },
        data,
        message: { message_id: 10, chat: { id: 123456 }, caption: "Order" },
      },
      allowedChatId: "123456",
      db,
      tg,
      log: silentLog,
    });
    assert.deepEqual(r1, { ignored: true });

    // Wrong chat
    const r2 = await handleCallbackQuery({
      callbackQuery: {
        id: "q2",
        from: { id: 123456 },
        data,
        message: { message_id: 10, chat: { id: 888888 }, caption: "Order" },
      },
      allowedChatId: "123456",
      db,
      tg,
      log: silentLog,
    });
    assert.deepEqual(r2, { ignored: true });
    assert.equal(tg.calls.length, 0);
    assert.equal(db._get("user1").status, "pending");
  });

  it("requires a second confirmation tap to approve and supports cancelling", async () => {
    const createdAtMs = 1766651200000;
    const db = createInMemoryOrdersDb({
      user1: { status: "pending", createdAt: createdAtMs },
    });
    const tg = createMockTg();

    // Tap 1: Approve -> shows Confirm Approve / Cancel, does not change Firestore
    const tap1 = await handleCallbackQuery({
      callbackQuery: {
        id: "q1",
        from: { id: 123456 },
        data: buildCallbackData("ap", "user1", createdAtMs),
        message: { message_id: 10, chat: { id: 123456 }, caption: "Order details" },
      },
      allowedChatId: "123456",
      db,
      tg,
      log: silentLog,
    });
    assert.equal(tap1.status, "confirm_requested");
    assert.equal(db._get("user1").status, "pending");
    assert.deepEqual(
      tg.calls[1].replyMarkup,
      buildConfirmKeyboard("user1", createdAtMs)
    );

    // Cancel -> restores initial keyboard
    const cancelRes = await handleCallbackQuery({
      callbackQuery: {
        id: "q2",
        from: { id: 123456 },
        data: buildCallbackData("cn", "user1", createdAtMs),
        message: { message_id: 10, chat: { id: 123456 }, caption: "Order details" },
      },
      allowedChatId: "123456",
      db,
      tg,
      log: silentLog,
    });
    assert.equal(cancelRes.status, "cancelled");
    assert.deepEqual(
      tg.calls[3].replyMarkup,
      buildInitialKeyboard("user1", createdAtMs)
    );

    // Tap 2: Confirm Approve -> updates status to approved, edits caption, removes buttons
    const tap2 = await handleCallbackQuery({
      callbackQuery: {
        id: "q3",
        from: { id: 123456 },
        data: buildCallbackData("ac", "user1", createdAtMs),
        message: { message_id: 10, chat: { id: 123456 }, caption: "Order details" },
      },
      allowedChatId: "123456",
      db,
      tg,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(tap2.status, "approved");
    assert.equal(db._get("user1").status, "approved");
    assert.equal(db._get("user1").approvedAt, "TS");
    const editCap = tg.calls.find((c) => c.method === "editMessageCaption");
    assert.match(editCap.caption, /Status: APPROVED/);
    assert.deepEqual(editCap.replyMarkup, { inline_keyboard: [] });
  });

  it("rejects a pending order, updates message, and removes buttons", async () => {
    const createdAtMs = 1766651200000;
    const db = createInMemoryOrdersDb({
      user1: { status: "pending", createdAt: createdAtMs },
    });
    const tg = createMockTg();

    const res = await handleCallbackQuery({
      callbackQuery: {
        id: "q1",
        from: { id: 123456 },
        data: buildCallbackData("rj", "user1", createdAtMs),
        message: { message_id: 10, chat: { id: 123456 }, caption: "Order details" },
      },
      allowedChatId: "123456",
      db,
      tg,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(res.status, "rejected");
    assert.equal(db._get("user1").status, "rejected");
    assert.equal(db._get("user1").error, "Rejected by owner.");
    const editCap = tg.calls.find((c) => c.method === "editMessageCaption");
    assert.match(editCap.caption, /Status: REJECTED/);
    assert.deepEqual(editCap.replyMarkup, { inline_keyboard: [] });
  });

  it("refuses stale buttons from an older order and non-pending orders", async () => {
    const oldCreatedAt = 1766650000000;
    const newCreatedAt = 1766659999999;
    const db = createInMemoryOrdersDb({
      user1: { status: "pending", createdAt: newCreatedAt },
      user2: { status: "completed", createdAt: oldCreatedAt },
    });
    const tg = createMockTg();

    const staleRes = await handleCallbackQuery({
      callbackQuery: {
        id: "q1",
        from: { id: 123456 },
        data: buildCallbackData("ac", "user1", oldCreatedAt),
        message: { message_id: 10, chat: { id: 123456 }, caption: "Old order" },
      },
      allowedChatId: "123456",
      db,
      tg,
      log: silentLog,
    });
    assert.equal(staleRes.status, "rejected_tx");
    assert.equal(db._get("user1").status, "pending");

    const nonPendingRes = await handleCallbackQuery({
      callbackQuery: {
        id: "q2",
        from: { id: 123456 },
        data: buildCallbackData("rj", "user2", oldCreatedAt),
        message: { message_id: 11, chat: { id: 123456 }, caption: "Done order" },
      },
      allowedChatId: "123456",
      db,
      tg,
      log: silentLog,
    });
    assert.equal(nonPendingRes.status, "rejected_tx");
    assert.equal(db._get("user2").status, "completed");
  });

  it("--dry-run changes nothing in Firestore or Telegram", async () => {
    const createdAtMs = 1766651200000;
    const db = createInMemoryOrdersDb({
      user1: { status: "pending", createdAt: createdAtMs },
    });
    const tg = createMockTg();

    const res = await handleCallbackQuery({
      callbackQuery: {
        id: "q1",
        from: { id: 123456 },
        data: buildCallbackData("ac", "user1", createdAtMs),
        message: { message_id: 10, chat: { id: 123456 }, caption: "Order" },
      },
      allowedChatId: "123456",
      db,
      tg,
      dryRun: true,
      log: silentLog,
    });
    assert.equal(res.dryRun, true);
    assert.equal(db._get("user1").status, "pending");
    assert.equal(tg.calls.length, 0);
  });

  it("handles auto-ID order documents (where data.uid !== doc.id) for approve, cancel, reject, and stale checks", async () => {
    const createdAtMs = 1766651200000;
    const autoOrderId1 = "k9LmN2pQrStUvWxYz012";
    const autoOrderId2 = "m3NoP4qRsTuVwXyZ5678";
    const ownerUid = "a1b2c3d4e5f6g7h8i9j0k1l2m3n4";

    const db = createInMemoryOrdersDb({
      [autoOrderId1]: {
        uid: ownerUid,
        status: "pending",
        createdAt: createdAtMs,
      },
      [autoOrderId2]: {
        uid: ownerUid,
        status: "pending",
        createdAt: createdAtMs,
      },
    });
    const tg = createMockTg();

    // Tap 1: Approve on auto-ID order -> requests confirmation using autoOrderId1
    const tap1 = await handleCallbackQuery({
      callbackQuery: {
        id: "q1",
        from: { id: 123456 },
        data: buildCallbackData("ap", autoOrderId1, createdAtMs),
        message: { message_id: 20, chat: { id: 123456 }, caption: "Auto order 1" },
      },
      allowedChatId: "123456",
      db,
      tg,
      log: silentLog,
    });
    assert.equal(tap1.status, "confirm_requested");
    assert.deepEqual(
      tg.calls[1].replyMarkup,
      buildConfirmKeyboard(autoOrderId1, createdAtMs)
    );

    // Cancel -> restores initial keyboard with autoOrderId1
    const cancelRes = await handleCallbackQuery({
      callbackQuery: {
        id: "q2",
        from: { id: 123456 },
        data: buildCallbackData("cn", autoOrderId1, createdAtMs),
        message: { message_id: 20, chat: { id: 123456 }, caption: "Auto order 1" },
      },
      allowedChatId: "123456",
      db,
      tg,
      log: silentLog,
    });
    assert.equal(cancelRes.status, "cancelled");
    assert.deepEqual(
      tg.calls[3].replyMarkup,
      buildInitialKeyboard(autoOrderId1, createdAtMs)
    );

    // Confirm Approve -> approves autoOrderId1 without touching autoOrderId2
    const tap2 = await handleCallbackQuery({
      callbackQuery: {
        id: "q3",
        from: { id: 123456 },
        data: buildCallbackData("ac", autoOrderId1, createdAtMs),
        message: { message_id: 20, chat: { id: 123456 }, caption: "Auto order 1" },
      },
      allowedChatId: "123456",
      db,
      tg,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(tap2.status, "approved");
    assert.equal(db._get(autoOrderId1).status, "approved");
    assert.equal(db._get(autoOrderId2).status, "pending");

    // Stale callback on autoOrderId2 -> rejected_tx
    const staleRes = await handleCallbackQuery({
      callbackQuery: {
        id: "q4",
        from: { id: 123456 },
        data: buildCallbackData("rj", autoOrderId2, createdAtMs - 5000),
        message: { message_id: 21, chat: { id: 123456 }, caption: "Auto order 2" },
      },
      allowedChatId: "123456",
      db,
      tg,
      log: silentLog,
    });
    assert.equal(staleRes.status, "rejected_tx");
    assert.equal(db._get(autoOrderId2).status, "pending");

    // Valid Reject on autoOrderId2 -> rejected
    const rejectRes = await handleCallbackQuery({
      callbackQuery: {
        id: "q5",
        from: { id: 123456 },
        data: buildCallbackData("rj", autoOrderId2, createdAtMs),
        message: { message_id: 21, chat: { id: 123456 }, caption: "Auto order 2" },
      },
      allowedChatId: "123456",
      db,
      tg,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(rejectRes.status, "rejected");
    assert.equal(db._get(autoOrderId2).status, "rejected");
  });
});
