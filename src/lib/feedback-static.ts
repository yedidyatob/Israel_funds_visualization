/** Server adapter for the standalone feedback page. No book state is imported here. */
export const MESSAGE_MAX = 4000;
export const CONTACT_MAX = 200;
const CHALLENGE_MAX = 4096;
const ENDPOINT = "https://api.staticforms.dev/submit";

export type StaticFeedback = { message: string; contact: string; challenge: string; bot: boolean };
export type FeedbackOutcome = "accepted" | "check" | "busy" | "unavailable";

export function parseStaticFeedback(raw: unknown): StaticFeedback | null {
  if (!raw || typeof raw !== "object") return null;
  const fields = raw as Record<string, unknown>;
  const bot = typeof fields.website === "string" && fields.website.trim().length > 0;
  if (bot) return { bot: true, message: "", contact: "", challenge: "" };
  if (typeof fields.message !== "string" || typeof fields.challenge !== "string") return null;
  if (fields.contact != null && typeof fields.contact !== "string") return null;
  const message = fields.message.trim();
  const contact = (fields.contact ?? "").trim();
  const challenge = fields.challenge.trim();
  if (message.length < 3 || message.length > MESSAGE_MAX) return null;
  if (contact.length > CONTACT_MAX || (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact))) return null;
  if (!challenge || challenge.length > CHALLENGE_MAX || /\s/.test(challenge)) return null;
  return { message, contact, challenge, bot: false };
}

export function staticFeedbackPayload(key: string, data: StaticFeedback) {
  return {
    apiKey: key,
    subject: "Cheshbon feedback",
    message: data.message,
    ...(data.contact ? { replyTo: data.contact } : {}),
    "g-recaptcha-response": data.challenge,
  };
}

/** The configured Static Forms Security tab validates the single-use Google token. */
export async function sendStaticFeedback(
  key: string,
  data: StaticFeedback,
  fetchImpl: typeof fetch = fetch,
): Promise<FeedbackOutcome> {
  if (!key.trim()) return "unavailable";
  if (data.bot) return "accepted";
  if (!data.challenge) return "check";
  try {
    const response = await fetchImpl(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(staticFeedbackPayload(key, data)),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 429) return "busy";
    const outcome: unknown = await response.json().catch(() => null);
    if (!outcome || typeof outcome !== "object") return "unavailable";
    const { success, code } = outcome as Record<string, unknown>;
    if (response.ok && success === true) return "accepted";
    if (typeof code === "string" && ["captcha_required", "captcha_expired", "captcha_invalid", "captcha_failed"].includes(code)) return "check";
    return "unavailable";
  } catch {
    // No visitor text, recipient, key or serialized provider response goes to logs or browser.
    return "unavailable";
  }
}
