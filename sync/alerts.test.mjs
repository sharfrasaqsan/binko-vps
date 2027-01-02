import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_ALERT_ATTEMPTS, processPendingOrderAlerts } from "./alerts.mjs";

function cloneDoc(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(cloneDoc);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = cloneDoc(v);
  }
  return out;
}

function makeInMemoryDb(initial = {}) {
  const cols = new Map();
  for (const [colName, docs] of Object.entries(initial)) {
    const map = new Map();
    for (const [id, data] of Object.entries(docs)) {
      map.set(id, cloneDoc(data));
    }
    cols.set(colName, map);
  }

  function makeDocRef(colName, id) {
    return {
      id,
      async get() {
        const data = cols.get(colName)?.get(id);
        return {
          id,
          exists: Boolean(data),
          data: () => (data ? cloneDoc(data) : undefined),
          get: (k) => (data ? data[k] : undefined),
        };
      },
      async set(patch, opts = {}) {
        if (!cols.has(colName)) cols.set(colName, new Map());
        const map = cols.get(colName);
        const prev = opts.merge && map.has(id) ? map.get(id) : {};
        map.set(id, { ...prev, ...cloneDoc(patch) });
      },
    };
  }

  return {
    _get: (colName, id) => cols.get(colName)?.get(id),
    collection(colName) {
      return {
        doc: (id) => makeDocRef(colName, id),
        where(field, op, value) {
          return {
            async get() {
              const map = cols.get(colName) || new Map();
              const docs = [];
              for (const [id, data] of map.entries()) {
                if (op === "==" && data[field] === value) {
                  docs.push({
                    id,
                    ref: makeDocRef(colName, id),
                    data: () => cloneDoc(data),
                    get: (k) => data[k],
                  });
                }
              }
              return { docs };
            },
          };
        },
      };
    },
  };
}

const silentLog = { log() {}, error() {} };
const mockAuth = {
  getUser: async () => ({ displayName: "Alice", email: "alice@example.com" }),
};

describe("alerts.mjs processPendingOrderAlerts", () => {
  it("sends document + inline keyboard and sets notifiedAt for normal pending order", async () => {
    const now = 1_700_000_000_000;
    const db = makeInMemoryDb({
      plans: { p150: { gb: 200, prices: { "1": 250 }, extraDevicePrice: 100 } },
      orders: {
        ord1: {
          uid: "u1",
          planId: "p150",
          months: 1,
          devices: 3,
          paymentReference: "PAY-ABCD",
          slipPublicId: "slips/u1/abc",
          status: "pending",
          createdAt: { toMillis: () => now - 10_000 },
        },
      },
    });

    const sentDocs = [];
    const res = await processPendingOrderAlerts({
      db,
      auth: mockAuth,
      telegramBotToken: "tok",
      telegramChatId: "chat",
      fetchSlip: async () => ({ blob: new Blob(["ok"]), ext: "jpg" }),
      sendDocument: async (_t, _c, caption, _file, filename, markup) => {
        sentDocs.push({ caption, filename, markup });
      },
      sendText: async () => {
        throw new Error("Should not send fallback");
      },
      now,
      serverTimestamp: () => now,
      log: silentLog,
    });

    assert.deepEqual(res, { notified: 1, skipped: 0, failed: 0, abandoned: 0 });
    assert.equal(sentDocs.length, 1);
    assert.match(sentDocs[0].caption, /Amount: Rs 350/);
    assert.match(sentDocs[0].caption, /Connections: 3/);
    assert.equal(sentDocs[0].markup.inline_keyboard[0][0].callback_data.startsWith("ap:ord1:"), true);
    const saved = db._get("orders", "ord1");
    assert.equal(saved.notifiedAt, now);
    assert.equal(saved.amount, 350);
  });

  it("records alertAttempts=1 on first failure and skips while inside backoff window", async () => {
    const now = 1_700_000_000_000;
    const db = makeInMemoryDb({
      plans: { p150: { gb: 200, prices: { "1": 250 }, extraDevicePrice: 100 } },
      orders: {
        ord1: {
          uid: "u1",
          planId: "p150",
          months: 1,
          devices: 2,
          slipPublicId: "slips/u1/missing",
          status: "pending",
          createdAt: { toMillis: () => now - 10_000 },
        },
      },
    });

    let fetchCalls = 0;
    const r1 = await processPendingOrderAlerts({
      db,
      auth: mockAuth,
      telegramBotToken: "tok",
      telegramChatId: "chat",
      fetchSlip: async () => {
        fetchCalls += 1;
        throw new Error("Slip asset not found https://secret.example.com/signed");
      },
      sendDocument: async () => {},
      sendText: async () => {},
      now,
      serverTimestamp: () => now,
      log: silentLog,
    });

    assert.deepEqual(r1, { notified: 0, skipped: 0, failed: 1, abandoned: 0 });
    assert.equal(fetchCalls, 1);
    const saved = db._get("orders", "ord1");
    assert.equal(saved.alertAttempts, 1);
    assert.equal(saved.lastAlertAttemptAt, now);
    assert.equal(saved.lastAlertError.includes("https://"), false);
    assert.equal(saved.alertAbandonedAt, undefined);

    // 1 minute later (inside 2-minute backoff): must skip without calling fetchSlip
    const r2 = await processPendingOrderAlerts({
      db,
      auth: mockAuth,
      telegramBotToken: "tok",
      telegramChatId: "chat",
      fetchSlip: async () => {
        fetchCalls += 1;
        throw new Error("Should not be called");
      },
      sendDocument: async () => {},
      sendText: async () => {},
      now: now + 60_000,
      serverTimestamp: () => now + 60_000,
      log: silentLog,
    });

    assert.deepEqual(r2, { notified: 0, skipped: 1, failed: 0, abandoned: 0 });
    assert.equal(fetchCalls, 1);
  });

  it("sends one fallback warning and sets alertAbandonedAt on MAX_ALERT_ATTEMPTS", async () => {
    const now = 1_700_000_000_000;
    const db = makeInMemoryDb({
      plans: { p150: { gb: 200, prices: { "1": 250 }, extraDevicePrice: 100 } },
      orders: {
        ord1: {
          uid: "u1",
          planId: "p150",
          months: 1,
          devices: 2,
          paymentReference: "PAY-FAIL",
          slipPublicId: "slips/u1/missing",
          status: "pending",
          alertAttempts: MAX_ALERT_ATTEMPTS - 1,
          lastAlertAttemptAt: now - 60 * 60_000,
          createdAt: { toMillis: () => now - 10_000 },
        },
      },
    });

    const fallbackTexts = [];
    const r1 = await processPendingOrderAlerts({
      db,
      auth: mockAuth,
      telegramBotToken: "tok",
      telegramChatId: "chat",
      fetchSlip: async () => {
        throw new Error("404 not found");
      },
      sendDocument: async () => {},
      sendText: async (_t, _c, text) => {
        fallbackTexts.push(text);
      },
      now,
      serverTimestamp: () => now,
      log: silentLog,
    });

    assert.deepEqual(r1, { notified: 0, skipped: 0, failed: 1, abandoned: 1 });
    assert.equal(fallbackTexts.length, 1);
    assert.match(fallbackTexts[0], /orders\/ord1|Order ID: ord1/);
    assert.match(fallbackTexts[0], /PAY-FAIL/);
    assert.match(fallbackTexts[0], /\/admin\/orders/);
    const saved = db._get("orders", "ord1");
    assert.equal(saved.alertAttempts, MAX_ALERT_ATTEMPTS);
    assert.equal(saved.alertAbandonedAt, now);

    // Subsequent run skips abandoned order completely
    const r2 = await processPendingOrderAlerts({
      db,
      auth: mockAuth,
      telegramBotToken: "tok",
      telegramChatId: "chat",
      fetchSlip: async () => {
        throw new Error("Should not retry");
      },
      sendDocument: async () => {},
      sendText: async () => {
        throw new Error("Should not resend fallback");
      },
      now: now + 24 * 60 * 60_000,
      serverTimestamp: () => now + 24 * 60 * 60_000,
      log: silentLog,
    });
    assert.deepEqual(r2, { notified: 0, skipped: 0, failed: 0, abandoned: 0 });
  });

  it("dryRun performs zero Telegram calls and zero Firestore writes", async () => {
    const now = 1_700_000_000_000;
    const db = makeInMemoryDb({
      plans: { p150: { gb: 200, prices: { "1": 250 }, extraDevicePrice: 100 } },
      orders: {
        ord1: {
          uid: "u1",
          planId: "p150",
          months: 1,
          devices: 2,
          slipPublicId: "slips/u1/abc",
          status: "pending",
          createdAt: { toMillis: () => now - 10_000 },
        },
      },
    });

    let called = false;
    const res = await processPendingOrderAlerts({
      db,
      auth: mockAuth,
      telegramBotToken: "tok",
      telegramChatId: "chat",
      dryRun: true,
      fetchSlip: async () => {
        called = true;
        throw new Error("no");
      },
      sendDocument: async () => {
        called = true;
      },
      sendText: async () => {
        called = true;
      },
      now,
      log: silentLog,
    });

    assert.equal(called, false);
    assert.deepEqual(res, { notified: 1, skipped: 0, failed: 0, abandoned: 0 });
    assert.equal(db._get("orders", "ord1").notifiedAt, undefined);
    assert.equal(db._get("orders", "ord1").alertAttempts, undefined);
  });
});
