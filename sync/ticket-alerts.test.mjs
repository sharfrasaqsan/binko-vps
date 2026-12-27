import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTicketAlertKey,
  formatTicketAlertText,
  isNewTicketAlert,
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
