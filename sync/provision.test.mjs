import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BYTES_PER_GB,
  MONTH_MS,
  buildNewXuiName,
  createXuiClient,
  processAdminClientEdits,
  processApprovedOrders,
  processClientDeletions,
  processPeriodicResets,
} from "./provision.mjs";

function createInMemoryFirestore(initial = {}) {
  const collections = new Map();
  let autoId = 1;

  for (const [colName, docs] of Object.entries(initial)) {
    const map = new Map();
    for (const [id, data] of Object.entries(docs)) {
      map.set(id, structuredClone(data));
    }
    collections.set(colName, map);
  }

  function ensureCol(name) {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  }

  function makeDocRef(colName, id) {
    return {
      id,
      async get() {
        const map = ensureCol(colName);
        const exists = map.has(id);
        const data = exists ? structuredClone(map.get(id)) : undefined;
        return {
          id,
          exists,
          data: () => (exists ? structuredClone(data) : undefined),
          get: (field) => (exists ? data[field] : undefined),
        };
      },
      async set(data, options = {}) {
        const map = ensureCol(colName);
        const prev = options.merge && map.has(id) ? map.get(id) : {};
        map.set(id, { ...prev, ...structuredClone(data) });
      },
      async delete() {
        ensureCol(colName).delete(id);
      },
    };
  }

  return {
    _dump(colName) {
      return Object.fromEntries(ensureCol(colName).entries());
    },
    collection(name) {
      return {
        doc: (id) => makeDocRef(name, id),
        async add(data) {
          const id = `hist-${autoId++}`;
          ensureCol(name).set(id, structuredClone(data));
          return makeDocRef(name, id);
        },
        async get() {
          const map = ensureCol(name);
          const docs = [...map.entries()].map(([id, data]) => ({
            id,
            exists: true,
            ref: makeDocRef(name, id),
            data: () => structuredClone(data),
          }));
          return { docs };
        },
        where(field, op, value) {
          return {
            async get() {
              const map = ensureCol(name);
              const docs = [...map.entries()]
                .filter(([, data]) => op === "==" && data[field] === value)
                .map(([id, data]) => ({
                  id,
                  exists: true,
                  ref: makeDocRef(name, id),
                  data: () => structuredClone(data),
                }));
              return { docs };
            },
          };
        },
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(ref) {
          return ref.get();
        },
        set(ref, data, options) {
          ref.set(data, options);
        },
      };
      return fn(tx);
    },
  };
}

function createMockPanel({
  inboundFlow = "xtls-rprx-vision",
  existingClients = {},
  links = {},
} = {}) {
  const calls = [];
  const clients = structuredClone(existingClients);

  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const path = u.pathname;
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });

    if (method === "GET" && path.startsWith("/panel/api/inbounds/get/")) {
      return new Response(
        JSON.stringify({
          success: true,
          obj: {
            id: 1,
            settings: JSON.stringify({
              clients: [
                {
                  email: "template-user",
                  flow: inboundFlow,
                  limitIp: 2,
                  limitHwid: 0,
                },
              ],
            }),
          },
        }),
        { status: 200 }
      );
    }

    if (method === "GET" && path.startsWith("/panel/api/clients/get/")) {
      const email = decodeURIComponent(path.split("/").pop());
      if (!clients[email]) {
        return new Response(JSON.stringify({ success: false, msg: "not found" }), {
          status: 404,
        });
      }
      return new Response(
        JSON.stringify({ success: true, obj: clients[email] }),
        { status: 200 }
      );
    }

    if (method === "POST" && path === "/panel/api/clients/add") {
      clients[body.client.email] = { ...body.client };
      links[body.client.email] = [
        `vless://mock-uuid@example.com:443?flow=${body.client.flow || ""}#${body.client.email}`,
      ];
      return new Response(JSON.stringify({ success: true, msg: "Client added" }), {
        status: 200,
      });
    }

    if (method === "POST" && path.startsWith("/panel/api/clients/update/")) {
      const email = decodeURIComponent(path.split("/").pop());
      clients[email] = { ...body };
      return new Response(JSON.stringify({ success: true, msg: "Client updated" }), {
        status: 200,
      });
    }

    if (method === "POST" && path.startsWith("/panel/api/clients/resetTraffic/")) {
      const email = decodeURIComponent(path.split("/").pop());
      if (clients[email]) {
        clients[email].up = 0;
        clients[email].down = 0;
      }
      return new Response(JSON.stringify({ success: true, msg: "Reset" }), {
        status: 200,
      });
    }

    if (method === "POST" && path.startsWith("/panel/api/clients/delete/")) {
      const email = decodeURIComponent(path.split("/").pop());
      delete clients[email];
      return new Response(JSON.stringify({ success: true, msg: "Deleted" }), {
        status: 200,
      });
    }

    if (method === "GET" && path.startsWith("/panel/api/clients/traffic/")) {
      const email = decodeURIComponent(path.split("/").pop());
      if (!clients[email]) {
        return new Response(JSON.stringify({ success: false, msg: "not found" }), {
          status: 404,
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          obj: {
            email,
            up: clients[email].up ?? 0,
            down: clients[email].down ?? 0,
            total: clients[email].totalGB ?? 0,
          },
        }),
        { status: 200 }
      );
    }

    if (method === "GET" && path.startsWith("/panel/api/clients/links/")) {
      const email = decodeURIComponent(path.split("/").pop());
      return new Response(
        JSON.stringify({ success: true, obj: links[email] || [] }),
        { status: 200 }
      );
    }

    return new Response(JSON.stringify({ success: false, msg: "Unhandled" }), {
      status: 404,
    });
  };

  return {
    calls,
    clients,
    xui: createXuiClient({
      baseUrl: "https://panel.mock",
      token: "test-token",
      fetchImpl,
    }),
  };
}

const silentLog = { log: () => {}, error: () => {} };

describe("provision.mjs", () => {
  it("provisions a new user, copies flow (not limitIp/limitHwid) from inbound, sets devices, and is safe to run twice", async () => {
    const now = 1_700_000_000_000;
    const uid = "abcdefghij123456";
    const db = createInMemoryFirestore({
      plans: {
        p150: {
          gb: 150,
          prices: { 1: 250, 2: 450, 3: 600 },
          extraDevicePrice: 100,
        },
      },
      orders: {
        [uid]: {
          uid,
          planId: "p150",
          months: 2,
          devices: 2,
          slipPublicId: `slips/${uid}/s1`,
          status: "approved",
        },
      },
    });
    const auth = {
      async getUser() {
        return { displayName: "Alice" };
      },
    };
    const panel = createMockPanel({ inboundFlow: "xtls-rprx-vision" });

    const res1 = await processApprovedOrders({
      db,
      auth,
      xui: panel.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res1.processed, 1);
    assert.equal(res1.failed, 0);

    const expectedXuiName = "b-abcdefghij";
    assert.equal(panel.clients[expectedXuiName].flow, "xtls-rprx-vision");
    assert.equal(panel.clients[expectedXuiName].limitIp, 2);
    assert.equal(panel.clients[expectedXuiName].limitHwid, 2);
    assert.equal(panel.clients[expectedXuiName].totalGB, 150 * BYTES_PER_GB);
    assert.equal(panel.clients[expectedXuiName].expiryTime, now + 2 * MONTH_MS);

    const clientsDump = db._dump("clients");
    assert.equal(clientsDump[uid].xuiName, expectedXuiName);
    assert.equal(clientsDump[uid].name, "Alice");
    assert.equal(clientsDump[uid].devices, 2);
    assert.match(clientsDump[uid].v2rayUrl, /^vless:\/\//);
    assert.equal(clientsDump[uid].paidUntil, now + 2 * MONTH_MS);

    assert.equal(db._dump("orders")[uid].status, "completed");
    assert.equal(db._dump("orders")[uid].amount, 450);
    assert.equal(Object.keys(db._dump("orderHistory")).length, 1);

    // Run a second time: no new calls or writes
    const callsBefore = panel.calls.length;
    const res2 = await processApprovedOrders({
      db,
      auth,
      xui: panel.xui,
      inboundId: 1,
      now: now + 5000,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(res2.processed, 0);
    assert.equal(panel.calls.length, callsBefore);
  });

  it("extends paidUntil on same-plan early renewal without resetting current period usage", async () => {
    const now = 1_700_000_000_000;
    const oldPaidUntil = now + 10 * 24 * 60 * 60 * 1000;
    const uid = "user-early-1";
    const db = createInMemoryFirestore({
      plans: { p150: { gb: 150, prices: { 1: 250 } } },
      clients: {
        [uid]: {
          name: "Bob",
          xuiName: "b-user-early",
          v2rayUrl: "vless://existing-link",
          planId: "p150",
          paidUntil: oldPaidUntil,
          periodStart: now - 20 * 24 * 60 * 60 * 1000,
          lastResetPeriod: 0,
        },
      },
      orders: {
        [uid]: {
          uid,
          planId: "p150",
          months: 1,
          slipPublicId: `slips/${uid}/s1`,
          status: "approved",
        },
      },
    });
    const panel = createMockPanel({
      existingClients: {
        "b-user-early": {
          email: "b-user-early",
          flow: "xtls-rprx-vision",
          totalGB: 150 * BYTES_PER_GB,
          expiryTime: oldPaidUntil,
          up: 1000,
          down: 2000,
        },
      },
    });

    const res = await processApprovedOrders({
      db,
      auth: { async getUser() { return {}; } },
      xui: panel.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res.processed, 1);
    assert.equal(panel.clients["b-user-early"].expiryTime, oldPaidUntil + MONTH_MS);
    assert.equal(panel.clients["b-user-early"].up, 1000);
    assert.equal(
      panel.calls.some((c) => c.path.includes("resetTraffic")),
      false
    );
    assert.equal(db._dump("clients")[uid].v2rayUrl, "vless://existing-link");
  });

  it("starts a new 30-day period and resets usage on early same-plan renewal when live panel data is used up (multi-month)", async () => {
    const now = 1_700_000_000_000;
    const periodStart = now - 10 * 24 * 60 * 60 * 1000;
    // 3-month plan started 10 days ago -> 80 days left -> 2 unused full later periods
    const oldPaidUntil = periodStart + 3 * MONTH_MS;
    const uid = "user-usedup-multi";
    const db = createInMemoryFirestore({
      plans: { p150: { gb: 150, prices: { 1: 250, 2: 450, 3: 600 } } },
      clients: {
        [uid]: {
          name: "Cara",
          xuiName: "b-user-usedu",
          v2rayUrl: "vless://existing-link",
          planId: "p150",
          devices: 1,
          paidUntil: oldPaidUntil,
          periodStart,
          lastResetPeriod: 0,
          // Deliberately stale low Firestore usage; panel has full 150 GB used
          upload: 100,
          download: 100,
        },
      },
      orders: {
        [uid]: {
          uid,
          planId: "p150",
          months: 1,
          devices: 1,
          slipPublicId: `slips/${uid}/s1`,
          status: "approved",
        },
      },
    });
    const panel = createMockPanel({
      existingClients: {
        "b-user-usedu": {
          email: "b-user-usedu",
          flow: "xtls-rprx-vision",
          totalGB: 150 * BYTES_PER_GB,
          expiryTime: oldPaidUntil,
          up: 50 * BYTES_PER_GB,
          down: 100 * BYTES_PER_GB,
        },
      },
    });

    const res1 = await processApprovedOrders({
      db,
      auth: { async getUser() { return {}; } },
      xui: panel.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res1.processed, 1);
    const expectedPaidUntil = now + (2 + 1) * MONTH_MS;
    assert.equal(panel.clients["b-user-usedu"].expiryTime, expectedPaidUntil);
    assert.equal(panel.clients["b-user-usedu"].up, 0);
    assert.equal(panel.clients["b-user-usedu"].down, 0);
    assert.equal(
      panel.calls.some((c) => c.path.includes("resetTraffic")),
      true
    );
    assert.equal(db._dump("clients")[uid].paidUntil, expectedPaidUntil);
    assert.equal(db._dump("clients")[uid].periodStart, now);
    assert.equal(db._dump("clients")[uid].lastResetPeriod, 0);

    // Safe to run twice
    const callsBefore = panel.calls.length;
    const res2 = await processApprovedOrders({
      db,
      auth: { async getUser() { return {}; } },
      xui: panel.xui,
      inboundId: 1,
      now: now + 1000,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(res2.processed, 0);
    assert.equal(panel.calls.length, callsBefore);
  });

  it("treats an old order without devices as 1 and blocks changing connections on early same-plan renewal", async () => {
    const now = 1_700_000_000_000;
    const uidOld = "old-order-user";
    const uidSwitch = "early-switch-dev";
    const db = createInMemoryFirestore({
      plans: {
        p150: { gb: 150, prices: { 1: 250 }, extraDevicePrice: 100 },
      },
      clients: {
        [uidSwitch]: {
          xuiName: "b-early-swit",
          planId: "p150",
          devices: 1,
          paidUntil: now + 5 * 24 * 60 * 60 * 1000,
        },
      },
      orders: {
        [uidOld]: {
          uid: uidOld,
          planId: "p150",
          months: 1,
          slipPublicId: `slips/${uidOld}/s1`,
          status: "approved",
        },
        [uidSwitch]: {
          uid: uidSwitch,
          planId: "p150",
          months: 1,
          devices: 2,
          slipPublicId: `slips/${uidSwitch}/s1`,
          status: "approved",
        },
      },
    });
    const panel = createMockPanel();

    const res = await processApprovedOrders({
      db,
      auth: { async getUser() { return {}; } },
      xui: panel.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res.processed, 1);
    assert.equal(res.failed, 1);
    assert.equal(panel.clients["b-old-order-"].limitIp, 1);
    assert.equal(panel.clients["b-old-order-"].limitHwid, 1);
    assert.equal(db._dump("clients")[uidOld].devices, 1);
    assert.equal(db._dump("orders")[uidSwitch].status, "failed");
  });

  it("blocks switching to a different plan before the current plan expires", async () => {
    const now = 1_700_000_000_000;
    const uid = "user-switch";
    const db = createInMemoryFirestore({
      plans: { p500: { gb: 500, prices: { 1: 500 } } },
      clients: {
        [uid]: {
          xuiName: "b-user-switc",
          planId: "p150",
          paidUntil: now + 5 * 24 * 60 * 60 * 1000,
        },
      },
      orders: {
        [uid]: {
          uid,
          planId: "p500",
          months: 1,
          slipPublicId: `slips/${uid}/s1`,
          status: "approved",
        },
      },
    });
    const panel = createMockPanel();

    const res = await processApprovedOrders({
      db,
      auth: { async getUser() { return {}; } },
      xui: panel.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res.failed, 1);
    assert.equal(panel.calls.length, 0);
    assert.equal(db._dump("orders")[uid].status, "failed");
  });

  it("never touches v1 clients without paidUntil, and resets paid clients once per 30-day period", async () => {
    const now = 1_700_000_000_000;
    const db = createInMemoryFirestore({
      clients: {
        v1user: {
          name: "Legacy",
          xuiName: "legacy-1",
          upload: 500,
          download: 500,
        },
        paiduser: {
          name: "Paid",
          xuiName: "b-paiduser12",
          planId: "p150",
          paidUntil: now + 40 * 24 * 60 * 60 * 1000,
          periodStart: now - (MONTH_MS + 1000),
          lastResetPeriod: 0,
        },
      },
    });
    const panel = createMockPanel({
      existingClients: {
        "legacy-1": { email: "legacy-1", up: 500, down: 500 },
        "b-paiduser12": { email: "b-paiduser12", up: 999, down: 999 },
      },
    });

    const r1 = await processPeriodicResets({
      db,
      xui: panel.xui,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(r1.resetCount, 1);
    assert.equal(panel.clients["legacy-1"].up, 500);
    assert.equal(panel.clients["b-paiduser12"].up, 0);
    assert.equal(db._dump("clients").paiduser.lastResetPeriod, 1);

    // Running again in the same 30-day period does not reset again
    const callsBefore = panel.calls.length;
    const r2 = await processPeriodicResets({
      db,
      xui: panel.xui,
      now: now + 60_000,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(r2.resetCount, 0);
    assert.equal(panel.calls.length, callsBefore);
  });

  it("--dry-run makes zero changes to 3X-UI or Firestore", async () => {
    const now = 1_700_000_000_000;
    const uid = "dry-user";
    const db = createInMemoryFirestore({
      plans: { p150: { gb: 150, prices: { 1: 250 } } },
      orders: {
        [uid]: {
          uid,
          planId: "p150",
          months: 1,
          slipPublicId: `slips/${uid}/s1`,
          status: "approved",
        },
      },
      clients: {
        paiduser: {
          xuiName: "b-paiduser12",
          paidUntil: now + MONTH_MS,
          periodStart: now - (MONTH_MS + 1000),
          lastResetPeriod: 0,
        },
      },
    });
    const panel = createMockPanel();

    await processApprovedOrders({
      db,
      auth: { async getUser() { return {}; } },
      xui: panel.xui,
      inboundId: 1,
      dryRun: true,
      now,
      log: silentLog,
    });
    await processPeriodicResets({
      db,
      xui: panel.xui,
      dryRun: true,
      now,
      log: silentLog,
    });

    assert.equal(panel.calls.length, 0);
    assert.equal(db._dump("orders")[uid].status, "approved");
    assert.equal(Object.keys(db._dump("orderHistory")).length, 0);
    assert.equal(db._dump("clients").paiduser.lastResetPeriod, 0);
  });

  it("sends one Telegram message when an order fails and continues provisioning if Telegram fails", async () => {
    const now = 1_700_000_000_000;
    const db = createInMemoryFirestore({
      plans: {
        p150: { gb: 150, prices: { 1: 250 } },
        p500: { gb: 500, prices: { 1: 500 } },
      },
      clients: {
        failUser: {
          name: "Dan",
          xuiName: "b-failUser12",
          planId: "p150",
          paidUntil: now + 5 * 24 * 60 * 60 * 1000,
        },
      },
      orders: {
        failUser: {
          uid: "failUser",
          planId: "p500",
          months: 1,
          devices: 1,
          slipPublicId: "slips/failUser/s1",
          status: "approved",
        },
        okUser: {
          uid: "okUser123456",
          customerName: "Eva",
          planId: "p150",
          months: 1,
          devices: 1,
          slipPublicId: "slips/okUser123456/s1",
          status: "approved",
        },
      },
    });
    const panel = createMockPanel();
    const sentMessages = [];

    const res1 = await processApprovedOrders({
      db,
      auth: { async getUser() { return { displayName: "Eva" }; } },
      xui: panel.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      notifyFailure: async (text) => {
        sentMessages.push(text);
      },
      log: silentLog,
    });

    assert.equal(res1.failed, 1);
    assert.equal(res1.processed, 1);
    assert.equal(sentMessages.length, 1);
    assert.match(sentMessages[0], /Customer: Dan/);
    assert.match(sentMessages[0], /Plan: p500/);
    assert.match(sentMessages[0], /Amount: Rs 500/);
    assert.match(sentMessages[0], /Error: Cannot switch to a different plan/);
    assert.equal(db._dump("orders").okUser.status, "completed");

    // Telegram error must not stop provisioning of other orders
    const db2 = createInMemoryFirestore({
      plans: {
        p150: { gb: 150, prices: { 1: 250 } },
        p500: { gb: 500, prices: { 1: 500 } },
      },
      clients: {
        failUser: {
          name: "Dan",
          xuiName: "b-failUser12",
          planId: "p150",
          paidUntil: now + 5 * 24 * 60 * 60 * 1000,
        },
      },
      orders: {
        failUser: {
          uid: "failUser",
          planId: "p500",
          months: 1,
          devices: 1,
          slipPublicId: "slips/failUser/s1",
          status: "approved",
        },
        okUser: {
          uid: "okUser123456",
          planId: "p150",
          months: 1,
          devices: 1,
          slipPublicId: "slips/okUser123456/s1",
          status: "approved",
        },
      },
    });
    const panel2 = createMockPanel();

    const res2 = await processApprovedOrders({
      db: db2,
      auth: { async getUser() { return { displayName: "Eva" }; } },
      xui: panel2.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      notifyFailure: async () => {
        throw new Error("Telegram API down");
      },
      log: silentLog,
    });

    assert.equal(res2.failed, 1);
    assert.equal(res2.processed, 1);
    assert.equal(db2._dump("orders").failUser.status, "failed");
    assert.equal(db2._dump("orders").okUser.status, "completed");
  });

  it("names new 3X-UI clients from sanitized email local part + uid prefix, falls back when empty, and never renames existing xuiName", async () => {
    assert.equal(
      buildNewXuiName({
        email: "John.Doe+VIP!@Example.com",
        uid: "abcd123456",
        orderId: "ord123",
        targetClientId: null,
      }),
      "john.doevip-abcd"
    );

    assert.equal(
      buildNewXuiName({
        email: "averylonglocalpartexceeding24chars@example.com",
        uid: "wxyz9876",
        orderId: "ord123",
        targetClientId: null,
      }),
      "averylonglocalpartexceed-wxyz"
    );

    assert.equal(
      buildNewXuiName({
        email: "!!!@example.com",
        uid: "u1234567890",
        orderId: "u1234567890",
        targetClientId: null,
      }),
      "b-u123456789"
    );

    assert.equal(
      buildNewXuiName({
        email: "",
        uid: "u1234567890",
        orderId: "order999999",
        targetClientId: null,
      }),
      "b-u1234567-order9"
    );

    const now = 1_700_000_000_000;
    const db = createInMemoryFirestore({
      plans: {
        p150: { gb: 150, prices: { "1": 250 }, extraDevicePrice: 100 },
      },
      clients: {
        existingUser: {
          uid: "existingUser",
          xuiName: "legacy-client-name",
          planId: "p150",
          devices: 1,
          paidUntil: now - 1000,
        },
      },
      orders: {
        ordNew: {
          uid: "u987654321",
          customerEmail: "Alice.Smith+test@Example.com",
          planId: "p150",
          months: 1,
          devices: 1,
          slipPublicId: "slips/u987654321/s1",
          status: "approved",
        },
        ordExisting: {
          uid: "existingUser",
          targetClientId: "existingUser",
          customerEmail: "existing.newmail@example.com",
          planId: "p150",
          months: 1,
          devices: 1,
          slipPublicId: "slips/existingUser/s2",
          status: "approved",
        },
      },
    });

    const panel = createMockPanel({
      "legacy-client-name": {
        id: "rem-1",
        email: "legacy-client-name",
        flow: "xtls-rprx-vision",
      },
    });

    const res = await processApprovedOrders({
      db,
      auth: { async getUser() { return { displayName: "Alice" }; } },
      xui: panel.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res.processed, 2);
    assert.equal(res.failed, 0);
    assert.equal(db._dump("clients").ordNew.xuiName, "alice.smithtest-u987");
    assert.equal(
      db._dump("clients").existingUser.xuiName,
      "legacy-client-name"
    );

    // Retry / second run on same order produces identical name
    assert.equal(
      buildNewXuiName({
        email: "Alice.Smith+test@Example.com",
        uid: "u987654321",
        orderId: "ordNew",
        targetClientId: null,
      }),
      "alice.smithtest-u987"
    );
  });

  it("provisions client onto order.inboundId and saves inboundId on client", async () => {
    const now = 1_700_000_000_000;
    const db = createInMemoryFirestore({
      plans: {
        p150: { gb: 150, prices: { "1": 250 }, extraDevicePrice: 150 },
      },
      orders: {
        ordInb2: {
          uid: "user-inb2",
          planId: "p150",
          months: 1,
          devices: 1,
          inboundId: 2,
          status: "approved",
        },
      },
    });
    const panel = createMockPanel({ inboundFlow: "xtls-rprx-vision" });

    const res = await processApprovedOrders({
      db,
      auth: { async getUser() { return { displayName: "Bob", email: "bob@example.com" }; } },
      xui: panel.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res.processed, 1);
    assert.equal(res.failed, 0);

    const getInboundCall = panel.calls.find(
      (c) => c.method === "GET" && c.path === "/panel/api/inbounds/get/2"
    );
    assert.ok(getInboundCall);
    const addClientCall = panel.calls.find(
      (c) => c.method === "POST" && c.path === "/panel/api/clients/add"
    );
    assert.deepEqual(addClientCall.body.inboundIds, [2]);
    assert.equal(db._dump("clients").ordInb2.inboundId, 2);
  });

  it("creates separate 3X-UI clients when the same user places two separate non-renewal orders", async () => {
    const now = 1_700_000_000_000;
    const db = createInMemoryFirestore({
      plans: {
        p500: { gb: 500, prices: { "2": 950 }, extraDevicePrice: 100 },
        p150: { gb: 150, prices: { "1": 250 }, extraDevicePrice: 100 },
      },
      orders: {
        ordFirst: {
          uid: "RCE4user1234",
          planId: "p500",
          months: 2,
          devices: 2,
          inboundId: 1,
          status: "approved",
        },
        ordSecond: {
          uid: "RCE4user1234",
          planId: "p150",
          months: 1,
          devices: 1,
          inboundId: 2,
          status: "approved",
        },
      },
    });
    const panel = createMockPanel({ inboundFlow: "xtls-rprx-vision" });

    const res = await processApprovedOrders({
      db,
      auth: {
        async getUser() {
          return { displayName: "Sharfiras", email: "sharfrasaqsan@gmail.com" };
        },
      },
      xui: panel.xui,
      inboundId: 1,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res.processed, 2);
    assert.equal(res.failed, 0);

    const clientsDump = db._dump("clients");
    assert.equal(clientsDump.ordFirst.xuiName, "sharfrasaqsan-RCE4");
    assert.equal(clientsDump.ordSecond.xuiName, "sharfrasaqsan-RCE4-ordS");
    assert.notEqual(clientsDump.ordFirst.xuiName, clientsDump.ordSecond.xuiName);
    assert.ok(panel.clients["sharfrasaqsan-RCE4"]);
    assert.ok(panel.clients["sharfrasaqsan-RCE4-ordS"]);
    assert.equal(panel.clients["sharfrasaqsan-RCE4"].totalGB, 500 * BYTES_PER_GB);
    assert.equal(panel.clients["sharfrasaqsan-RCE4-ordS"].totalGB, 150 * BYTES_PER_GB);
  });

  it("applies admin clientEdits to 3X-UI and skips periodic resets when manualOverride is true", async () => {
    const now = 1_700_000_000_000;
    const db = createInMemoryFirestore({
      clients: {
        c1: {
          uid: "u1",
          xuiName: "alice-u1",
          planId: "p150",
          devices: 1,
          limit: 150 * BYTES_PER_GB,
          expiry: now + 10 * 86_400_000,
          paidUntil: now + 10 * 86_400_000,
          periodStart: now - 35 * 86_400_000,
          lastResetPeriod: 0,
        },
      },
      clientEdits: {
        c1: {
          clientId: "c1",
          planId: "unlimited",
          devices: 2,
          limit: 0,
          expiry: 0,
          manualOverride: true,
          status: "pending",
        },
      },
    });
    const panel = createMockPanel({
      existingClients: {
        "alice-u1": {
          email: "alice-u1",
          totalGB: 150 * BYTES_PER_GB,
          expiryTime: now + 10 * 86_400_000,
          limitIp: 1,
          limitHwid: 1,
          up: 1000,
          down: 2000,
        },
      },
    });

    const editRes = await processAdminClientEdits({
      db,
      xui: panel.xui,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(editRes.applied, 1);
    assert.equal(editRes.failed, 0);
    assert.equal(panel.clients["alice-u1"].totalGB, 0);
    assert.equal(panel.clients["alice-u1"].expiryTime, 0);
    assert.equal(panel.clients["alice-u1"].limitIp, 2);
    assert.equal(db._dump("clients").c1.planId, "unlimited");
    assert.equal(db._dump("clients").c1.manualOverride, true);
    assert.equal(db._dump("clientEdits").c1.status, "applied");

    const resetRes = await processPeriodicResets({
      db,
      xui: panel.xui,
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(resetRes.resetCount, 0);
    assert.equal(panel.clients["alice-u1"].up, 1000);
  });

  it("deletes client from 3X-UI and Firestore via processClientDeletions", async () => {
    const db = createInMemoryFirestore({
      clients: {
        c1: { uid: "u1", xuiName: "alice-u1", inboundId: 1 },
      },
      clientDeletions: {
        c1: {
          clientId: "c1",
          uid: "u1",
          xuiName: "alice-u1",
          requestedBy: "user",
          status: "pending",
        },
      },
    });
    const panel = createMockPanel({
      existingClients: {
        "alice-u1": {
          id: "uuid-1",
          email: "alice-u1",
          totalGB: 0,
        },
      },
    });

    const delRes = await processClientDeletions({
      db,
      xui: panel.xui,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(delRes.deleted, 1);
    assert.equal(delRes.failed, 0);
    assert.equal(panel.clients["alice-u1"], undefined);
    assert.equal(db._dump("clients").c1, undefined);
    assert.equal(db._dump("clientDeletions").c1.status, "completed");
  });

  it("refreshes v2rayUrl and clears serverMissing/manualOverride/pendingPanelSync when recreating a missing 3X-UI client", async () => {
    const now = 1_700_000_000_000;
    const db = createInMemoryFirestore({
      plans: {
        p150: { gb: 150, prices: { "2": 500 }, extraDevicePrice: 100 },
      },
      clients: {
        c1: {
          uid: "u1",
          xuiName: "alice-u1",
          inboundId: 1,
          planId: "p150",
          devices: 2,
          v2rayUrl: "vless://stale-old-link",
          serverMissing: true,
          manualOverride: true,
          pendingPanelSync: true,
          paidUntil: now - 86_400_000,
          expiry: now - 86_400_000,
        },
      },
      orders: {
        ord1: {
          uid: "u1",
          targetClientId: "c1",
          planId: "p150",
          months: 2,
          devices: 2,
          status: "approved",
        },
      },
    });
    const panel = createMockPanel({ existingClients: {} });
    panel.xui.getClientLinks = async (email) => [`vless://fresh-${email}`];

    const res = await processApprovedOrders({
      db,
      xui: panel.xui,
      auth: { getUser: async () => ({ displayName: "Alice", email: "alice@example.com" }) },
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res.processed, 1);
    assert.equal(res.failed, 0);
    const updated = db._dump("clients").c1;
    assert.equal(updated.v2rayUrl, "vless://fresh-alice-u1");
    assert.equal(updated.serverMissing, false);
    assert.equal(updated.manualOverride, false);
    assert.equal(updated.pendingPanelSync, false);

    // Subsequent periodic reset after 30 days runs normally because manualOverride is false
    const resetRes = await processPeriodicResets({
      db,
      xui: panel.xui,
      now: now + MONTH_MS + 1000,
      serverTimestamp: () => "TS",
      log: silentLog,
    });
    assert.equal(resetRes.resetCount, 1);
  });

  it("preserves existing v2rayUrl when 3X-UI client exists while clearing manualOverride and serverMissing", async () => {
    const now = 1_700_000_000_000;
    const db = createInMemoryFirestore({
      plans: {
        p150: { gb: 150, prices: { "1": 250 }, extraDevicePrice: 100 },
      },
      clients: {
        c1: {
          uid: "u1",
          xuiName: "alice-u1",
          inboundId: 1,
          planId: "p150",
          devices: 2,
          v2rayUrl: "vless://keep-existing-link",
          serverMissing: true,
          manualOverride: true,
          pendingPanelSync: true,
          paidUntil: now - 86_400_000,
          expiry: now - 86_400_000,
        },
      },
      orders: {
        ord1: {
          uid: "u1",
          targetClientId: "c1",
          planId: "p150",
          months: 1,
          devices: 2,
          status: "approved",
        },
      },
    });
    const panel = createMockPanel({
      existingClients: {
        "alice-u1": {
          email: "alice-u1",
          totalGB: 150 * BYTES_PER_GB,
          expiryTime: now - 86_400_000,
          limitIp: 2,
          limitHwid: 2,
        },
      },
    });
    let linksCalled = false;
    panel.xui.getClientLinks = async () => {
      linksCalled = true;
      return ["vless://should-not-replace"];
    };

    const res = await processApprovedOrders({
      db,
      xui: panel.xui,
      auth: { getUser: async () => ({ displayName: "Alice", email: "alice@example.com" }) },
      now,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(res.processed, 1);
    assert.equal(linksCalled, false);
    const updated = db._dump("clients").c1;
    assert.equal(updated.v2rayUrl, "vless://keep-existing-link");
    assert.equal(updated.serverMissing, false);
    assert.equal(updated.manualOverride, false);
    assert.equal(updated.pendingPanelSync, false);
  });

  it("clears pendingPanelSync and serverMissing after processAdminClientEdits succeeds", async () => {
    const now = 1_700_000_000_000;
    const db = createInMemoryFirestore({
      clients: {
        c1: {
          uid: "u1",
          xuiName: "alice-u1",
          inboundId: 1,
          planId: "p150",
          devices: 2,
          pendingPanelSync: true,
          serverMissing: true,
        },
      },
      clientEdits: {
        c1: {
          clientId: "c1",
          planId: "p150",
          devices: 3,
          limit: 200 * BYTES_PER_GB,
          expiry: now + 30 * 86_400_000,
          manualOverride: true,
          status: "pending",
        },
      },
    });
    const panel = createMockPanel({
      existingClients: {
        "alice-u1": {
          email: "alice-u1",
          totalGB: 150 * BYTES_PER_GB,
          expiryTime: now + 10 * 86_400_000,
          limitIp: 2,
          limitHwid: 2,
        },
      },
    });

    const editRes = await processAdminClientEdits({
      db,
      xui: panel.xui,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(editRes.applied, 1);
    assert.equal(editRes.failed, 0);
    const updated = db._dump("clients").c1;
    assert.equal(updated.pendingPanelSync, false);
    assert.equal(updated.serverMissing, false);
  });

  it("preserves Firestore client when 3X-UI getClient fails with a 500/network error during deletion", async () => {
    const db = createInMemoryFirestore({
      clients: {
        c1: { uid: "u1", xuiName: "alice-u1" },
      },
      clientDeletions: {
        c1: {
          clientId: "c1",
          uid: "u1",
          xuiName: "alice-u1",
          requestedBy: "admin",
          status: "pending",
        },
      },
    });
    const panel = createMockPanel({ existingClients: {} });
    panel.xui.getClient = async () => {
      throw new Error("3X-UI HTTP 500");
    };

    const delRes = await processClientDeletions({
      db,
      xui: panel.xui,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(delRes.deleted, 0);
    assert.equal(delRes.failed, 1);
    assert.ok(db._dump("clients").c1);
    assert.equal(db._dump("clientDeletions").c1.status, "failed");
    assert.match(db._dump("clientDeletions").c1.error, /500/);
  });

  it("cleans up Firestore client when getClient confirms client is already gone on 3X-UI", async () => {
    const db = createInMemoryFirestore({
      clients: {
        c1: { uid: "u1", xuiName: "alice-gone" },
      },
      clientDeletions: {
        c1: {
          clientId: "c1",
          uid: "u1",
          xuiName: "alice-gone",
          requestedBy: "admin",
          status: "pending",
        },
      },
    });
    let deleteCalled = false;
    const panel = createMockPanel({ existingClients: {} });
    panel.xui.deleteClient = async () => {
      deleteCalled = true;
    };

    const delRes = await processClientDeletions({
      db,
      xui: panel.xui,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(delRes.deleted, 1);
    assert.equal(delRes.failed, 0);
    assert.equal(deleteCalled, false);
    assert.equal(db._dump("clients").c1, undefined);
    assert.equal(db._dump("clientDeletions").c1.status, "completed");
  });

  it("fails safely instead of deleting Firestore client when confirmedExists and delete returns 404 without fallback inboundId", async () => {
    const db = createInMemoryFirestore({
      clients: {
        c1: { uid: "u1", xuiName: "alice-legacy" },
      },
      clientDeletions: {
        c1: {
          clientId: "c1",
          uid: "u1",
          xuiName: "alice-legacy",
          requestedBy: "admin",
          status: "pending",
        },
      },
    });

    const realXui = createXuiClient({
      baseUrl: "https://panel.example",
      basePath: "",
      token: "tok",
      fetchImpl: async (url) => {
        if (String(url).includes("/panel/api/inbounds/getClientTraffics/")) {
          return new Response(
            JSON.stringify({ success: true, obj: { id: "uuid-legacy", email: "alice-legacy" } }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (String(url).includes("/panel/api/clients/delete/")) {
          return new Response(JSON.stringify({ success: false, msg: "Not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ success: false }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      },
    });
    realXui.getClient = async () => ({ id: "uuid-legacy", email: "alice-legacy" });

    const delRes = await processClientDeletions({
      db,
      xui: realXui,
      serverTimestamp: () => "TS",
      log: silentLog,
    });

    assert.equal(delRes.deleted, 0);
    assert.equal(delRes.failed, 1);
    assert.ok(db._dump("clients").c1);
    assert.equal(db._dump("clientDeletions").c1.status, "failed");
    assert.match(db._dump("clientDeletions").c1.error, /fallback inboundId\/uuid is missing/);
  });
});
