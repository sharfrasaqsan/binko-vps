import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractLiveClientEmails,
  fetchClientIps,
  mergeSyncedClientDocs,
  parseClientIpsPayload,
  shouldSyncInboundsAndPresence,
} from "./index.mjs";

describe("parseClientIpsPayload", () => {
  it("handles array of IP strings and deduplicates", () => {
    assert.deepEqual(
      parseClientIpsPayload({
        success: true,
        obj: ["1.2.3.4", " 5.6.7.8 ", "1.2.3.4"],
      }),
      { connectedIps: ["1.2.3.4", "5.6.7.8"], connectedIpCount: 2 }
    );
  });

  it("handles 3X-UI 'No IP Record' string", () => {
    assert.deepEqual(
      parseClientIpsPayload({ success: true, obj: "No IP Record" }),
      { connectedIps: [], connectedIpCount: 0 }
    );
  });

  it("handles JSON-stringified array and newline-separated IPs", () => {
    assert.deepEqual(
      parseClientIpsPayload({ success: true, obj: '["10.0.0.1","10.0.0.2"]' }),
      { connectedIps: ["10.0.0.1", "10.0.0.2"], connectedIpCount: 2 }
    );
    assert.deepEqual(
      parseClientIpsPayload({ success: true, obj: "10.0.0.1\n10.0.0.2\n" }),
      { connectedIps: ["10.0.0.1", "10.0.0.2"], connectedIpCount: 2 }
    );
  });
});

describe("fetchClientIps", () => {
  it("falls back to /panel/api/clients/ips when /panel/api/inbounds/clientIps returns 404", async () => {
    const calledUrls = [];
    const mockFetch = async (url) => {
      calledUrls.push(url);
      if (url.includes("/panel/api/inbounds/clientIps/")) {
        return { ok: false, status: 404 };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, obj: ["1.1.1.1"] }),
      };
    };

    const result = await fetchClientIps(
      "https://panel.example.com",
      "/xui",
      "tok",
      "alice-1234",
      mockFetch
    );

    assert.equal(calledUrls.length, 2);
    assert.equal(
      calledUrls[0],
      "https://panel.example.com/xui/panel/api/inbounds/clientIps/alice-1234"
    );
    assert.equal(
      calledUrls[1],
      "https://panel.example.com/xui/panel/api/clients/ips/alice-1234"
    );
    assert.deepEqual(result, {
      connectedIps: ["1.1.1.1"],
      connectedIpCount: 1,
    });
  });
});

describe("extractLiveClientEmails", () => {
  it("collects client emails from clientStats and inbound settings", () => {
    const emails = extractLiveClientEmails([
      {
        id: 1,
        clientStats: [{ email: "alice-1" }],
        settings: JSON.stringify({ clients: [{ email: "bob-2" }] }),
      },
    ]);
    assert.equal(emails.has("alice-1"), true);
    assert.equal(emails.has("bob-2"), true);
    assert.equal(emails.has("missing-3"), false);
  });
});

describe("shouldSyncInboundsAndPresence", () => {
  it("returns false for empty or invalid lists and true when inbounds exist", () => {
    assert.equal(shouldSyncInboundsAndPresence([]), false);
    assert.equal(shouldSyncInboundsAndPresence(null), false);
    assert.equal(shouldSyncInboundsAndPresence(undefined), false);
    assert.equal(shouldSyncInboundsAndPresence([{ id: 1 }]), true);
  });
});

describe("mergeSyncedClientDocs", () => {
  it("overlays synced patches without mutating originals while preserving ref and untouched fields", () => {
    const ref1 = { id: "c1" };
    const ref2 = { id: "c2" };
    const orig1 = {
      uid: "u1",
      xuiName: "alice-1",
      expiry: 1000,
      paidUntil: 1000,
      notifiedStages: ["3d"],
      serverMissing: false,
    };
    const orig2 = {
      uid: "u2",
      xuiName: "bob-2",
      expiry: 2000,
      serverMissing: false,
    };
    const docs = [
      { id: "c1", ref: ref1, data: () => orig1 },
      { id: "c2", ref: ref2, data: () => orig2 },
    ];
    const patches = new Map([
      ["c1", { expiry: 5000, paidUntil: 5000, serverMissing: false }],
    ]);

    const merged = mergeSyncedClientDocs(docs, patches);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].ref, ref1);
    assert.deepEqual(merged[0].data(), {
      uid: "u1",
      xuiName: "alice-1",
      expiry: 5000,
      paidUntil: 5000,
      notifiedStages: ["3d"],
      serverMissing: false,
    });
    // Original doc is untouched
    assert.equal(orig1.expiry, 1000);
    assert.equal(orig1.paidUntil, 1000);
    // Unpatched doc passes through
    assert.equal(merged[1], docs[1]);
    assert.equal(merged[1].ref, ref2);
  });
});
