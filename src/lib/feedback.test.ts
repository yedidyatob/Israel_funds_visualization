import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  allowSend,
  buildFeedbackPayload,
  deliverFeedback,
  feedbackConfigured,
  validateFeedback,
} from "./feedback.ts";

describe("feedback validation", () => {
  it("accepts a normal message and keeps only the page section", () => {
    const data = validateFeedback({ message: "  The refresh button is confusing. ", contact: "", page: "/holdings" });
    assert.equal(data.message, "The refresh button is confusing.");
    assert.equal(data.contact, "");
    assert.equal(data.page, "/holdings");
    assert.equal(data.bot, false);
  });
  it("rejects empty and tiny messages", () => {
    for (const bad of [undefined, null, {}, { message: "" }, { message: "  " }, { message: "hi" }]) {
      assert.throws(() => validateFeedback(bad));
    }
  });
  it("caps an oversized message instead of failing", () => {
    const data = validateFeedback({ message: "x".repeat(9000), page: "/income" });
    assert.equal(data.message.length, 4000);
  });
  it("rejects a malformed or oversized reply email", () => {
    assert.throws(() => validateFeedback({ message: "Love the app", contact: "not-an-email" }));
    assert.throws(() => validateFeedback({ message: "Love the app", contact: `${"a".repeat(300)}@b.co` }));
  });
  it("flags a filled honeypot as a bot without throwing", () => {
    const data = validateFeedback({ message: "Great app", website: "https://spam.example" });
    assert.equal(data.bot, true);
  });
});

describe("feedback configuration", () => {
  it("needs the access key", () => {
    assert.equal(feedbackConfigured({ accessKey: "key" }), true);
    assert.equal(feedbackConfigured({ accessKey: "" }), false);
    assert.equal(feedbackConfigured({ accessKey: "  " }), false);
  });
});

describe("feedback rate limit", () => {
  it("allows a burst up to the limit, then refuses", () => {
    const hits: number[] = [];
    const now = 1_000_000;
    for (let i = 0; i < 10; i++) assert.equal(allowSend(hits, now), true);
    assert.equal(allowSend(hits, now), false);
    // An hour later it allows again and forgets the old hits.
    assert.equal(allowSend(hits, now + 3_600_001), true);
    assert.equal(hits.length, 1);
  });
});

describe("feedback email", () => {
  const data = { message: "Costs look wrong on closed lines", contact: "reader@example.com", page: "/holdings", bot: false };
  const config = { accessKey: "test-key" };
  it("builds the payload with the server-side key and message first", () => {
    const payload = buildFeedbackPayload(config, data);
    assert.equal(payload.access_key, "test-key");
    assert.ok(payload.message.startsWith("Costs look wrong on closed lines"));
    assert.ok(payload.message.includes("Reply to: reader@example.com"));
    assert.equal(payload.replyto, "reader@example.com");
    // No recipient or sender address ever comes from the client.
    assert.ok(!("to" in payload) && !("email" in payload) && !("ccemail" in payload));
  });
  it("omits the reply address when the visitor leaves none", () => {
    const payload = buildFeedbackPayload(config, { ...data, contact: "" });
    assert.ok(!("replyto" in payload));
    assert.ok(!payload.message.includes("Reply to:"));
  });
  it("sends JSON to Web3Forms and accepts only a success body", async () => {
    let seen: Record<string, unknown> = {};
    const fakeFetch = async (url: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(url), body: JSON.parse(String(init?.body)) };
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    };
    const result = await deliverFeedback(config, data, fakeFetch as typeof fetch);
    assert.equal(result.ok, true);
    assert.equal(seen.url, "https://api.web3forms.com/submit");
    assert.equal((seen.body as { access_key: string }).access_key, "test-key");
  });
  it("rejects a 200 response without success:true", async () => {
    const fail = async () => new Response(JSON.stringify({ success: false, message: "bad key" }), { status: 200 });
    const result = await deliverFeedback(config, data, fail as typeof fetch);
    assert.equal(result.ok, false);
  });
  it("reports provider failures instead of pretending success", async () => {
    const fail = async () => new Response("nope", { status: 403 });
    const result = await deliverFeedback(config, data, fail as typeof fetch);
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /403/);
    const boom = async () => {
      throw new Error("network down");
    };
    const unreachable = await deliverFeedback(config, data, boom as typeof fetch);
    assert.equal(unreachable.ok, false);
  });
});
