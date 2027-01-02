import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildExpiryMessage,
  pickExpiryStage,
  processExpiryNotifications,
} from "./notify.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("pickExpiryStage", () => {
  it("selects expired, 1d, 3d, 7d, or null", () => {
    assert.equal(pickExpiryStage(-1000), "expired");
    assert.equal(pickExpiryStage(0), "expired");
    assert.equal(pickExpiryStage(12 * 3600 * 1000), "1d");
    assert.equal(pickExpiryStage(2 * DAY_MS), "3d");
    assert.equal(pickExpiryStage(6 * DAY_MS), "7d");
    assert.equal(pickExpiryStage(10 * DAY_MS), null);
  });
});

describe("processExpiryNotifications", () => {
  it("sends once per expiry stage and resets when expiry changes on renewal", async () => {
    const now = 1_700_000_000_000;
    const expiry1 = now + 2 * DAY_MS; // 3d stage
    const store = {
      clients: {
        c1: {
          uid: "u1",
          xuiName: "alice-1",
          paidUntil: expiry1,
        },
      },
      pushTokens: {
        u1: { uid: "u1", token: "fcm_token_example_1234567890" },
      },
    };

    const makeDocRef = (col, id) => ({
      id,
      async get() {
        const d = store[col]?.[id];
        return { exists: Boolean(d), data: () => d };
      },
      async set(data, opts = {}) {
        store[col][id] = opts.merge
          ? { ...(store[col][id] || {}), ...data }
          : data;
      },
      async delete() {
        delete store[col][id];
      },
    });

    const db = {
      collection(col) {
        return {
          doc: (id) => makeDocRef(col, id),
          async get() {
            const entries = Object.entries(store[col] || {});
            return {
              docs: entries.map(([id, d]) => ({
                id,
                ref: makeDocRef(col, id),
                data: () => d,
              })),
            };
          },
        };
      },
    };

    const sentPayloads = [];
    const messaging = {
      async send(payload) {
        sentPayloads.push(payload);
        return "msg-1";
      },
    };

    const silentLog = { log() {}, warn() {} };
    const r1 = await processExpiryNotifications({
      db,
      messaging,
      now,
      log: silentLog,
    });
    assert.equal(r1.sent, 1);
    assert.equal(sentPayloads[0].notification.title, buildExpiryMessage("3d", "alice-1").title);

    // Second run at same time: should skip (already notified 3d for expiry1)
    const r2 = await processExpiryNotifications({
      db,
      messaging,
      now,
      log: silentLog,
    });
    assert.equal(r2.sent, 0);
    assert.equal(r2.skipped, 1);

    // Renewed: paidUntil changes, now 1 day left on new cycle -> sends again
    store.clients.c1.paidUntil = now + 12 * 3600 * 1000;
    const r3 = await processExpiryNotifications({
      db,
      messaging,
      now,
      log: silentLog,
    });
    assert.equal(r3.sent, 1);
    assert.equal(sentPayloads.length, 2);
  });

  it("caches pushTokens per user per run and invalidates cache on dead FCM token", async () => {
    const now = 1_700_000_000_000;
    const expiry = now + 2 * DAY_MS; // 3d stage
    const store = {
      clients: {
        c1: { uid: "u1", xuiName: "alice-1", paidUntil: expiry },
        c2: { uid: "u1", xuiName: "alice-2", paidUntil: expiry },
      },
      pushTokens: {
        u1: { uid: "u1", token: "fcm_token_example_1234567890" },
      },
    };

    let tokenReads = 0;
    const makeDocRef = (col, id) => ({
      id,
      async get() {
        if (col === "pushTokens") tokenReads += 1;
        const d = store[col]?.[id];
        return { exists: Boolean(d), data: () => d };
      },
      async set(data, opts = {}) {
        store[col][id] = opts.merge
          ? { ...(store[col][id] || {}), ...data }
          : data;
      },
      async delete() {
        delete store[col][id];
      },
    });

    const db = {
      collection(col) {
        return {
          doc: (id) => makeDocRef(col, id),
          async get() {
            const entries = Object.entries(store[col] || {});
            return {
              docs: entries.map(([id, d]) => ({
                id,
                ref: makeDocRef(col, id),
                data: () => d,
              })),
            };
          },
        };
      },
    };

    // Case 1: healthy token -> 1 token read, 2 sends for 2 connections
    let sendCalls = 0;
    const silentLog = { log() {}, warn() {} };
    const rOk = await processExpiryNotifications({
      db,
      messaging: {
        async send() {
          sendCalls += 1;
          return `msg-${sendCalls}`;
        },
      },
      now,
      log: silentLog,
    });
    assert.equal(tokenReads, 1);
    assert.equal(sendCalls, 2);
    assert.equal(rOk.sent, 2);

    // Case 2: new expiry cycle where token is unregistered -> 1 token read, 1 send attempt, 2nd skipped
    const nextExpiry = now + 12 * 3600 * 1000; // 1d stage
    store.clients.c1.paidUntil = nextExpiry;
    store.clients.c2.paidUntil = nextExpiry;
    tokenReads = 0;
    sendCalls = 0;

    const rDead = await processExpiryNotifications({
      db,
      messaging: {
        async send() {
          sendCalls += 1;
          const err = new Error("NotRegistered");
          err.code = "messaging/registration-token-not-registered";
          throw err;
        },
      },
      now,
      log: silentLog,
    });

    assert.equal(tokenReads, 1);
    assert.equal(sendCalls, 1);
    assert.equal(rDead.failed, 1);
    assert.equal(rDead.skipped, 1);
    assert.equal(store.pushTokens.u1, undefined);
  });
});
