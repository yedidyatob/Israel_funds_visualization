import { getFeedbackSite, serveFeedback } from "../../src/lib/feedback-site.ts";

/** Run before the app so the additional origin never loads the portfolio shell. */
export default async function feedbackMiddleware(event: { req: Request }, next: () => unknown) {
  return (await serveFeedback(event.req, getFeedbackSite(process.env))) ?? next();
}
