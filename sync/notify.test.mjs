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
});
