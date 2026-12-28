import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractLiveClientEmails,
  fetchClientIps,
  parseClientIpsPayload,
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
