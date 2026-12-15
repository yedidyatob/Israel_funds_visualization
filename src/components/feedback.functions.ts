import { createServerFn } from "@tanstack/react-start";
import {
  allowSend,
  deliverFeedback,
  feedbackConfigured,
  validateFeedback,
  type FeedbackConfig,
} from "@/lib/feedback";

// Best-effort per-instance throttle; each serverless instance keeps its own list.
const sends: number[] = [];

function configFromEnv(): FeedbackConfig {
  return {
    accessKey: process.env.WEB3FORMS_ACCESS_KEY ?? "",
  };
}

export const feedbackStatus = createServerFn({ method: "GET" }).handler(async () => ({
  configured: feedbackConfigured(configFromEnv()),
}));

export const sendFeedback = createServerFn({ method: "POST" })
  .validator((input: unknown) => validateFeedback(input))
  .handler(async ({ data }) => {
    // Honeypot hit: pretend it worked so bots learn nothing.
    if (data.bot) return { ok: true as const };
    const config = configFromEnv();
    if (!feedbackConfigured(config)) {
      return { ok: false as const, error: "Feedback is not set up on this deployment." };
    }
    if (!allowSend(sends, Date.now())) {
      return { ok: false as const, error: "Too many messages. Try again later." };
    }
    return deliverFeedback(config, data);
  });
