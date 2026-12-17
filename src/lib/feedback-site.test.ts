import assert from "node:assert/strict";
import { it } from "node:test";
import { APP_ORIGIN, allowFeedbackBurst, getFeedbackSite, serveFeedback } from "./feedback-site.ts";

const mockOrigin = "https://example-feedback-site.vercel.app";
const mockEnv = {
  FEEDBACK_SITE_ORIGIN: mockOrigin,
  STATIC_FORMS_API_KEY: "sf_not_a_real_form_key",
  FEEDBACK_RECAPTCHA_SITE_KEY: "not-a-real-site-key",
  FEEDBACK_READY: "true",
};
const site = getFeedbackSite(mockEnv)!;
const mockBody = { message: "Synthetic feedback", challenge: "not-a-real-captcha-token" };
function post(body: string, origin = mockOrigin, host = mockOrigin) {
  return new Request(host + "/feedback", { method: "POST", headers: { origin, "content-type": "application/json" }, body });
}

it("requires a separate exact HTTPS hostname and explicit activation", () => {
  for (const invalid of [APP_ORIGIN, mockOrigin + "/nested", mockOrigin.replace("https", "http"), "https://example.org", "https://u@foo.vercel.app"]) {
    assert.equal(getFeedbackSite({ ...mockEnv, FEEDBACK_SITE_ORIGIN: invalid }), null);
  }
  assert.equal(getFeedbackSite({ ...mockEnv, FEEDBACK_READY: "false" })?.ready, false);
  assert.equal(getFeedbackSite({ ...mockEnv, FEEDBACK_RECAPTCHA_SITE_KEY: "" })?.ready, false);
  assert.equal(getFeedbackSite({ ...mockEnv, STATIC_FORMS_API_KEY: "" })?.ready, false);
  assert.ok(site.ready);
});

it("never serves captcha from the portfolio origin or renders an app on the feedback origin", async () => {
  assert.equal(await serveFeedback(new Request(APP_ORIGIN + "/holdings"), site), null);
  const wrongHost = await serveFeedback(new Request(APP_ORIGIN + "/feedback"), site);
  assert.equal(wrongHost?.status, 303);
  assert.equal(wrongHost?.headers.get("location"), mockOrigin + "/feedback");
  assert.equal(wrongHost?.headers.get("referrer-policy"), "no-referrer");
  assert.doesNotMatch((await wrongHost?.text())!, /recaptcha/);
  assert.equal((await serveFeedback(new Request(mockOrigin + "/holdings"), site))?.status, 404);
  assert.equal((await serveFeedback(new Request(mockOrigin), site))?.headers.get("location"), "/feedback");
});

it("fails closed without its setup and never exposes the form key in HTML", async () => {
  const notReady = getFeedbackSite({ ...mockEnv, FEEDBACK_READY: "false" });
  const held = await serveFeedback(new Request(mockOrigin + "/feedback"), notReady);
  const heldBody = (await held?.text())!;
  assert.match(heldBody, /Feedback isn't set up yet/);
  assert.doesNotMatch(heldBody, /<form|<script|not_a_real_form_key/);
  const unavailableAtApp = await serveFeedback(new Request(APP_ORIGIN + "/feedback"), null);
  assert.equal(unavailableAtApp?.status, 200);
  assert.doesNotMatch((await unavailableAtApp?.text())!, /<form|<script/);
  const active = await serveFeedback(new Request(mockOrigin + "/feedback"), site);
  const activeBody = (await active?.text())!;
  assert.match(activeBody, /www\.google\.com\/recaptcha/);
  assert.match(activeBody, /not-a-real-site-key/);
  assert.doesNotMatch(activeBody, /not_a_real_form_key|portfolio\s+storage|localStorage/);
  assert.equal(active?.headers.get("referrer-policy"), "no-referrer");
  assert.match(active?.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
});

it("rejects foreign origins, disabled status, missing challenge, and oversize payloads without any upstream call", async () => {
  const unexpected = async () => { assert.fail("should not call fetch"); };
  assert.equal((await serveFeedback(post(JSON.stringify(mockBody), APP_ORIGIN), site, unexpected))?.status, 403);
  assert.equal((await serveFeedback(post(JSON.stringify(mockBody)), { ...site, ready: false }, unexpected))?.status, 503);
  assert.equal((await serveFeedback(post(JSON.stringify({ message: "valid length" })), site, unexpected))?.status, 400);
  assert.equal((await serveFeedback(post("x".repeat(33_000)), site, unexpected))?.status, 400);
});

it("maps a mocked provider acceptance to a generic receipt, not an inbox delivery assertion", async () => {
  const response = await serveFeedback(post(JSON.stringify({ ...mockBody, holdings: ["synthetic-holding"] })), site,
    async (_endpoint, init) => {
      const payload = JSON.parse(String(init?.body));
      assert.deepEqual(Object.keys(payload).sort(), ["apiKey", "g-recaptcha-response", "message", "subject"]);
      return Response.json({ success: true, id: "keep-provider-body-private" });
    });
  assert.deepEqual(await response?.json(), { result: "accepted" });
});

it("limits bursts within one instance and drops entries outside the window", () => {
  const times: number[] = [];
  for (let i = 0; i < 10; i++) assert.equal(allowFeedbackBurst(times, 1_000_000), true);
  assert.equal(allowFeedbackBurst(times, 1_000_000), false);
  assert.equal(allowFeedbackBurst(times, 4_600_001), true);
  assert.deepEqual(times, [4_600_001]);
});
