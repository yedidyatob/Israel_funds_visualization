import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseStaticFeedback, sendStaticFeedback, staticFeedbackPayload } from "./feedback-static.ts";

const fakeFields = { message: "  Useful note about the app. ", contact: "test@example.invalid", challenge: "fake-token" };
const fakeData = parseStaticFeedback(fakeFields)!;

describe("standalone Static Forms feedback", () => {
  it("constructs the documented contract from fixed fields; ignores portfolio/visitor-supplied routing", () => {
    const data = parseStaticFeedback({ ...fakeFields, page: "/holdings/private", to: "bad@example.invalid", holdings: [] });
    assert.deepEqual(staticFeedbackPayload("synthetic-key", data!), {
      apiKey: "synthetic-key", subject: "Cheshbon feedback", message: "Useful note about the app.",
      replyTo: "test@example.invalid", "g-recaptcha-response": "fake-token",
    });
  });
  it("keeps the reply email optional", () => {
    const data = parseStaticFeedback({ ...fakeFields, contact: undefined });
    assert.ok(data);
    assert.ok(!("replyTo" in staticFeedbackPayload("synthetic-key", data)));
  });
  it("rejects oversized, incorrectly typed or malformed fields", () => {
    for (const invalid of [{ message: "x".repeat(4001) }, { contact: ["x"] }, { contact: "bad" }, { challenge: "" }, { challenge: "x y" }, { challenge: "x".repeat(4097) }]) {
      assert.equal(parseStaticFeedback({ ...fakeFields, ...invalid }), null);
    }
  });
  it("does not hit the provider without configuration, challenge, or on a bot trap", async () => {
    const unexpectedFetch = async () => { assert.fail("Should not call upstream"); };
    assert.equal(await sendStaticFeedback("", fakeData, unexpectedFetch), "unavailable");
    assert.equal(await sendStaticFeedback("synthetic-key", { ...fakeData, challenge: "" }, unexpectedFetch), "check");
    assert.equal(await sendStaticFeedback("synthetic-key", parseStaticFeedback({ website: "fake" })!, unexpectedFetch), "accepted");
  });
  it("awaits the upstream response, never follows a redirect, and accepts only a success body", async () => {
    let called = 0;
    const provider = async (endpoint: string | URL | Request, init?: RequestInit) => {
      called++;
      assert.equal(endpoint, "https://api.staticforms.dev/submit");
      assert.equal(init?.method, "POST");
      assert.equal(init?.redirect, "error");
      assert.deepEqual(JSON.parse(String(init.body)), staticFeedbackPayload("synthetic-key", fakeData));
      return Response.json({ success: true });
    };
    assert.equal(await sendStaticFeedback("synthetic-key", fakeData, provider), "accepted");
    assert.equal(called, 1);
  });
  it("returns generic status and never leaks an upstream body, even on delivery failures", async () => {
    for (const [status, body, expected] of [
      [200, { success: false, message: "private" }, "unavailable"],
      [403, { success: false, code: "captcha_failed", message: "private" }, "check"],
      [403, { success: false, message: "private" }, "unavailable"],
      [429, { success: false, message: "private" }, "busy"],
    ] as const) {
      assert.equal(await sendStaticFeedback("synthetic-key", fakeData, async () => Response.json(body, { status })), expected);
    }
  });
});
