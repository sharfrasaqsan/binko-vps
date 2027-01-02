import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTicketAlertKey,
  formatTicketAlertText,
  isNewTicketAlert,
  processTicketAlerts,
} from "./ticket-alerts.mjs";

function fakeTs(ms) {
  return { toMillis: () => ms };
}

test("buildTicketAlertKey returns string timestamp or null", () => {
  assert.equal(buildTicketAlertKey({ lastMessageAt: fakeTs(1700000000000) }), "1700000000000");
  assert.equal(buildTicketAlertKey({ lastMessageAt: null }), null);
  assert.equal(buildTicketAlertKey({}), null);
});

test("isNewTicketAlert distinguishes new tickets from later replies", () => {
  assert.equal(
    isNewTicketAlert({
      createdAt: fakeTs(1700000000000),
      lastMessageAt: fakeTs(1700000000500),
    }),
    true
  );
  assert.equal(
    isNewTicketAlert({
      createdAt: fakeTs(1700000000000),
      lastMessageAt: fakeTs(1700000060000),
    }),
    false
  );
});

test("formatTicketAlertText formats new ticket and reply clearly", () => {
  const text = formatTicketAlertText(
    {
      customerName: "Amal",
      customerEmail: "amal@example.com",
      subject: "Cannot connect",
      category: "connection",
      priority: "high",
      createdAt: fakeTs(1700000000000),
      lastMessageAt: fakeTs(1700000000000),
    },
    "t-123",
    { body: "Getting timeout on NetMod." }
  );

  assert.match(text, /^New support ticket/m);
  assert.match(text, /From: Amal \(amal@example\.com\)/);
  assert.match(text, /Subject: Cannot connect/);
  assert.match(text, /Getting timeout on NetMod\./);
  assert.match(text, /Ticket ID: t-123/);
});


function makeFakeTicketDb(initialTickets, messagesByTicket = {}) {
  const store = new Map(
    Object.entries(initialTickets).map(([id, data]) => [id, { ...data }])
  );
  const queriedFilters = [];
  const updates = [];

  function makeDocRef(id) {
    return {
      id,
      collection(sub) {
        assert.equal(sub, "messages");
        const msgs = messagesByTicket[id] || [];
        return {
          orderBy() {
            return {
              limit() {
                return {
                  async get() {
                    return {
                      docs: msgs.map((m) => ({ data: () => ({ ...m }) })),
                    };
                  },
                };
              },
            };
          },
        };
      },
    };
  }

  return {
    store,
    queriedFilters,
    updates,
    collection(name) {
      assert.equal(name, "tickets");
      return {
        where(field, op, value) {
          queriedFilters.push([field, op, value]);
          return {
            async get() {
              const docs = [];
              for (const [id, data] of store.entries()) {
                if (op === "==" && data[field] === value) {
                  docs.push({
                    id,
                    ref: makeDocRef(id),
                    data: () => ({ ...data }),
                  });
                }
              }
              return { docs };
            },
          };
        },
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(ref) {
          const data = store.get(ref.id);
          return {
            exists: Boolean(data),
            data: () => (data ? { ...data } : undefined),
          };
        },
        update(ref, patch) {
          const cur = store.get(ref.id) || {};
          store.set(ref.id, { ...cur, ...patch });
          updates.push({ id: ref.id, patch });
        },
      };
      await fn(tx);
    },
  };
}

test("processTicketAlerts queries needsAdminAlert == true, sends Telegram, and clears flag transactionally", async () => {
  const db = makeFakeTicketDb(
    {
      "t-new": {
        customerName: "Amal",
        customerEmail: "amal@example.com",
        subject: "Help",
        category: "connection",
        priority: "high",
        createdAt: fakeTs(1700000000000),
        lastMessageAt: fakeTs(1700000000000),
        needsAdminAlert: true,
      },
      "t-old": {
        subject: "Old closed",
        createdAt: fakeTs(1600000000000),
        lastMessageAt: fakeTs(1600000000000),
        needsAdminAlert: false,
      },
    },
    { "t-new": [{ body: "First message" }] }
  );

  const sentMessages = [];
  const res = await processTicketAlerts({
    db,
    botToken: "tok",
    chatId: "chat",
    sendMessage: async (_t, _c, text) => sentMessages.push(text),
    serverTimestamp: () => "TS",
    log: { log() {}, error() {} },
  });

  assert.deepEqual(db.queriedFilters, [["needsAdminAlert", "==", true]]);
  assert.deepEqual(res, { sent: 1, skipped: 0, failed: 0 });
  assert.equal(sentMessages.length, 1);
  assert.equal(db.store.get("t-new").needsAdminAlert, false);
  assert.equal(db.store.get("t-new").telegramNotifiedKey, "1700000000000");
  assert.equal(db.store.get("t-new").telegramNotifiedAt, "TS");
});

test("processTicketAlerts keeps needsAdminAlert=true if a newer reply arrives during send", async () => {
  const db = makeFakeTicketDb(
    {
      "t-race": {
        subject: "Race",
        createdAt: fakeTs(1700000000000),
        lastMessageAt: fakeTs(1700000000000),
        needsAdminAlert: true,
      },
    },
    { "t-race": [{ body: "Msg 1" }] }
  );

  const res = await processTicketAlerts({
    db,
    botToken: "tok",
    chatId: "chat",
    sendMessage: async () => {
      // Simulate concurrent client reply arriving while Telegram HTTP call is in flight
      db.store.set("t-race", {
        ...db.store.get("t-race"),
        lastMessageAt: fakeTs(1700000005000),
        needsAdminAlert: true,
      });
    },
    serverTimestamp: () => "TS",
    log: { log() {}, error() {} },
  });

  assert.deepEqual(res, { sent: 1, skipped: 0, failed: 0 });
  assert.equal(db.store.get("t-race").needsAdminAlert, true);
  assert.equal(db.updates.length, 0);
});

test("processTicketAlerts dryRun does not send or write", async () => {
  const db = makeFakeTicketDb(
    {
      "t-dry": {
        subject: "Dry",
        createdAt: fakeTs(1700000000000),
        lastMessageAt: fakeTs(1700000000000),
        needsAdminAlert: true,
      },
    },
    { "t-dry": [{ body: "Msg" }] }
  );

  let called = false;
  const res = await processTicketAlerts({
    db,
    botToken: "tok",
    chatId: "chat",
    dryRun: true,
    sendMessage: async () => {
      called = true;
    },
    log: { log() {}, error() {} },
  });

  assert.equal(called, false);
  assert.deepEqual(res, { sent: 1, skipped: 0, failed: 0 });
  assert.equal(db.store.get("t-dry").needsAdminAlert, true);
  assert.equal(db.updates.length, 0);
});
