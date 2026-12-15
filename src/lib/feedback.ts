export type FeedbackConfig = {
  /** Web3Forms access key. Server-only; the recipient email is bound to it on Web3Forms. */
  accessKey: string;
};

export type FeedbackData = {
  message: string;
  contact: string;
  page: string;
  bot: boolean;
};

export const FEEDBACK_MESSAGE_MAX = 4000;
export const FEEDBACK_CONTACT_MAX = 200;
export const FEEDBACK_SUBJECT = "Cheshbon feedback";

/** The access key comes from server env only, never from the client. */
export function feedbackConfigured(config: Pick<FeedbackConfig, "accessKey">) {
  return Boolean(config.accessKey.trim());
}

export function validateFeedback(input: unknown): FeedbackData {
  if (!input || typeof input !== "object") throw new Error("Missing feedback.");
  const raw = input as Record<string, unknown>;
  const message = String(raw.message ?? "").trim().slice(0, FEEDBACK_MESSAGE_MAX);
  if (message.length < 3) throw new Error("Write a few words first.");
  const contact = String(raw.contact ?? "").trim();
  if (contact.length > FEEDBACK_CONTACT_MAX) throw new Error("That reply email is too long.");
  if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
    throw new Error("That reply email doesn't look right.");
  }
  return {
    message,
    contact,
    // Only the top-level section, never a full path with identifiers or a query string.
    page: String(raw.page ?? "").trim().slice(0, 60),
    // Honeypot: real users never fill the hidden "website" field.
    bot: typeof raw.website === "string" && raw.website.trim().length > 0,
  };
}

/**
 * Best-effort per-instance throttle. Mutates `timestamps` to the recent hits.
 * Serverless instances each keep their own list, so this bounds bursts only.
 */
export function allowSend(
  timestamps: number[],
  now: number,
  limit = 10,
  windowMs = 3_600_000,
): boolean {
  const recent = timestamps.filter((t) => now - t < windowMs);
  timestamps.length = 0;
  timestamps.push(...recent);
  if (recent.length >= limit) return false;
  timestamps.push(now);
  return true;
}

export function buildFeedbackPayload(config: FeedbackConfig, data: FeedbackData) {
  const lines = [data.message, "", `Page: ${data.page || "unknown"}`];
  if (data.contact) lines.push(`Reply to: ${data.contact}`);
  return {
    access_key: config.accessKey,
    subject: FEEDBACK_SUBJECT,
    from_name: "Cheshbon app",
    message: lines.join("\n"),
    ...(data.contact ? { replyto: data.contact } : {}),
  };
}

/** Send through Web3Forms. Never logs the message contents. */
export async function deliverFeedback(
  config: FeedbackConfig,
  data: FeedbackData,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetchImpl("https://api.web3forms.com/submit", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(buildFeedbackPayload(config, data)),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { ok: false, error: `Email provider returned ${response.status}.` };
    const result: unknown = await response.json().catch(() => null);
    if (!result || typeof result !== "object" || (result as { success?: unknown }).success !== true) {
      return { ok: false, error: "Email provider rejected the message." };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not reach the email provider." };
  }
}
