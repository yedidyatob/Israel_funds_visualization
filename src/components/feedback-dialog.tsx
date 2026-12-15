import { useEffect, useState } from "react";
import { Button, Field, Sheet, TextInput } from "@/components/ui";
import { feedbackStatus, sendFeedback } from "@/components/feedback.functions";
import { FEEDBACK_MESSAGE_MAX } from "@/lib/feedback";

/** Top-level section only: no holding ids, no query strings. */
function pageSection() {
  if (typeof window === "undefined") return "";
  const segment = window.location.pathname.split("/").filter(Boolean)[0];
  return segment ? `/${segment}` : "/";
}

export function FeedbackDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [status, setStatus] = useState<"loading" | "ready" | "off">("loading");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMessage("");
    setContact("");
    setWebsite("");
    setError(null);
    setSent(false);
    setBusy(false);
    setStatus("loading");
    feedbackStatus()
      .then((result) => setStatus(result.configured ? "ready" : "off"))
      .catch(() => setStatus("off"));
  }, [open]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = message.trim();
    if (text.length < 3) {
      setError("Write a few words first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await sendFeedback({
        data: { message: text, contact: contact.trim(), page: pageSection(), website },
      });
      if (result.ok) setSent(true);
      else setError(result.error ?? "Could not send. Try again later.");
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Could not send. Try again later.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title="Feedback"
      description="Send a note about the app. Delivered by Web3Forms; nothing from your portfolio is attached."
    >
      {status === "off" ? (
        <p className="text-sm text-muted">Feedback isn't set up on this deployment yet.</p>
      ) : sent ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-ink">Thanks, your note was sent.</p>
          <Button variant="surface" onClick={onClose}>
            Close
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Message">
            <textarea
              className="min-h-28 w-full rounded-md border border-line bg-bg px-3 py-2 text-base text-ink outline-none focus:border-primary"
              rows={5}
              maxLength={FEEDBACK_MESSAGE_MAX}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="What's wrong, missing, or confusing?"
            />
          </Field>
          <Field label="Email for a reply (optional)">
            <TextInput
              type="email"
              value={contact}
              onChange={(event) => setContact(event.target.value)}
              placeholder="you@example.com"
            />
          </Field>
          <div className="hidden" aria-hidden="true">
            <label>
              Website
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
            </label>
          </div>
          {error && <p className="text-sm text-loss">{error}</p>}
          <Button type="submit" disabled={busy || status !== "ready"}>
            {busy ? "Sending..." : "Send feedback"}
          </Button>
        </form>
      )}
    </Sheet>
  );
}
