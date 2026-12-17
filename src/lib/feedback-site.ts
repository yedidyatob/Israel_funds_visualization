import { CONTACT_MAX, MESSAGE_MAX, parseStaticFeedback, sendStaticFeedback } from "./feedback-static.ts";

export const APP_ORIGIN = "https://israel-funds-visualization.vercel.app";
export const FEEDBACK_PATH = "/feedback";
const MAX_REQUEST_BYTES = 32_768;
const burst: number[] = [];

/** Per-instance burst limit in addition to the provider's quota. */
export function allowFeedbackBurst(times: number[], now: number) {
  const recent = times.filter((time) => now - time < 3_600_000);
  times.splice(0, times.length, ...recent);
  if (times.length >= 10) return false;
  times.push(now);
  return true;
}

export function getFeedbackSite(env: Record<string, string | undefined>) {
  const origin = env.FEEDBACK_SITE_ORIGIN?.trim().replace(/\/$/, "") ?? "";
  // Require an exact HTTPS project alias, never the portfolio origin, a route on it, or a wildcard.
  if (origin === APP_ORIGIN || !/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/.test(origin)) return null;
  const key = env.STATIC_FORMS_API_KEY?.trim() ?? "";
  const siteKey = env.FEEDBACK_RECAPTCHA_SITE_KEY?.trim() ?? "";
  const enabled = env.FEEDBACK_READY === "true" && /^sf_[A-Za-z0-9_-]{8,120}$/.test(key) && /^[A-Za-z0-9_-]{12,160}$/.test(siteKey);
  return { origin, ready: enabled, key, siteKey };
}

export type FeedbackSite = NonNullable<ReturnType<typeof getFeedbackSite>>;

function json(result: string, status = 200) {
  return Response.json({ result }, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}

async function boundedJson(req: Request) {
  const len = req.headers.get("content-length");
  if (len && Number(len) > MAX_REQUEST_BYTES) return null;
  const reader = req.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_REQUEST_BYTES) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch { return null; }
}

export async function serveFeedback(req: Request, site: FeedbackSite | null, fakeFetch?: typeof fetch): Promise<Response | null> {
  const url = new URL(req.url);
  const host = req.headers.get("host") ?? url.host;
  const isFeedbackHost = site && host === new URL(site.origin).host;
  if (!isFeedbackHost) {
    if (url.pathname !== FEEDBACK_PATH) return null;
    if (host !== new URL(APP_ORIGIN).host || req.method !== "GET") return new Response("Not found", { status: 404 });
    if (site?.ready) return new Response(null, { status: 303, headers: {
      location: site.origin + FEEDBACK_PATH, "cache-control": "no-store", "referrer-policy": "no-referrer",
    } });
    return renderFeedbackPage({ origin: APP_ORIGIN, ready: false, key: "", siteKey: "" });
  }
  // Do not let this origin load the real app (or anything that accesses portfolio storage).
  if (url.pathname === "/" && req.method === "GET") return new Response(null, { status: 302, headers: { location: FEEDBACK_PATH, "cache-control": "no-store" } });
  if (url.pathname !== FEEDBACK_PATH) return new Response("Not found", { status: 404 });
  if (req.method === "GET") return renderFeedbackPage(site);
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, POST" } });
  if (!site.ready) return json("unavailable", 503);
  if (req.headers.get("origin") !== site.origin) return json("unavailable", 403);
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) return json("invalid", 415);
  const data = parseStaticFeedback(await boundedJson(req));
  if (!data) return json("invalid", 400);
  if (data.bot) return json("accepted");
  if (!allowFeedbackBurst(burst, Date.now())) return json("busy", 429);
  const result = await sendStaticFeedback(site.key, data, fakeFetch);
  return json(result, { accepted: 200, check: 403, busy: 429, unavailable: 502 }[result]);
}

function renderFeedbackPage(site: FeedbackSite) {
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const body = site.ready ? `<p>Static Forms receives your message and optional reply email. Google reCAPTCHA checks for spam on this separate page. Your portfolio is not attached. Please don't include sensitive details.</p>
  <form id="feedback" hidden><label for="message">Message</label><textarea id="message" required minlength="3" maxlength="${MESSAGE_MAX}" rows="6" placeholder="What's wrong, missing, or confusing?"></textarea>
  <label for="contact">Email for a reply <span>(optional)</span></label><input id="contact" type="email" maxlength="${CONTACT_MAX}" autocomplete="email" placeholder="you@example.com">
  <div hidden aria-hidden="true"><label for="website">Website</label><input id="website" tabindex="-1" autocomplete="off"></div>
  <div id="captcha"></div><button id="send" type="submit" disabled>Send feedback</button></form>
  <p id="status" role="status" aria-live="polite">Loading the spam check…</p><noscript><p>JavaScript is required for the spam check. No feedback was sent.</p></noscript>
  <script nonce="${nonce}">
  (() => {
    if (location.origin !== ${JSON.stringify(site.origin)}) return;
    const form = document.getElementById('feedback');
    const status = document.getElementById('status');
    const send = document.getElementById('send');
    const message = document.getElementById('message');
    const contact = document.getElementById('contact');
    const website = document.getElementById('website');
    let widget, token = '', sending = false;
    const setToken = (next) => { token = next; send.disabled = !token || sending; };
    const captchaProblem = () => { setToken(''); status.textContent = 'The spam check could not load. Reload the page to try again.'; };
    const timer = setTimeout(captchaProblem, 15000);
    window.cheshbonCaptchaReady = () => {
      clearTimeout(timer);
      try {
        widget = grecaptcha.render('captcha', { sitekey: ${JSON.stringify(site.siteKey)}, size: 'compact',
          callback: (value) => { setToken(value); status.textContent = ''; },
          'expired-callback': () => { setToken(''); status.textContent = 'The spam check expired. Please check the box again.'; },
          'error-callback': captchaProblem });
        form.hidden = false; status.textContent = '';
      } catch { captchaProblem(); }
    };
    const script = document.createElement('script');
    script.src = 'https://www.google.com/recaptcha/api.js?onload=cheshbonCaptchaReady&render=explicit';
    script.nonce = ${JSON.stringify(nonce)}; script.async = true;
    script.onerror = () => { clearTimeout(timer); captchaProblem(); };
    document.head.append(script);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!token || sending) return;
      if (message.value.trim().length < 3) { status.textContent = 'Write a few words first.'; message.focus(); return; }
      sending = true; send.disabled = true; status.textContent = 'Submitting…';
      try {
        const response = await fetch('/feedback', {method:'POST', headers:{'content-type':'application/json'},
          body:JSON.stringify({message:message.value, contact:contact.value, challenge:token, website:website.value}),
          credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(15000)});
        const data = await response.json();
        if (response.ok && data.result === 'accepted') {
          form.reset(); form.hidden = true; status.textContent = 'Thanks, your feedback was submitted.'; return;
        }
        status.textContent = data.result === 'check' ? 'Please complete the spam check again.' : data.result === 'busy' ? 'Too many requests. Please try again later.' : 'Feedback could not be submitted. Please try again.';
      } catch { status.textContent = 'Could not confirm submission. Please try again.'; }
      finally { sending = false; setToken(''); if (widget !== undefined) grecaptcha.reset(widget); }
    });
  })();</script>` : `<p>Feedback isn't set up yet. Nothing can be submitted from this page.</p>`;
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Feedback | Cheshbon</title>
  <style nonce="${nonce}">:root{color-scheme:light;font:16px system-ui,sans-serif;color:#242623;background:#f3efe6}*{box-sizing:border-box}
  main{max-width:38rem;margin:clamp(1.5rem,6vw,4rem) auto;padding:0 1rem}h1{font:500 clamp(2rem,7vw,3rem) Georgia,serif;margin:.65rem 0}
  p{line-height:1.55;max-width:36rem;color:#424940}a{color:#244b37}form{padding:clamp(.875rem,4vw,1.5rem);margin-top:1.5rem;background:#fbf9f3;border:1px solid #cac6b9;border-radius:.75rem}
  label{display:block;font-weight:600;margin:0 0 .375rem}label span{font-weight:400;color:#424940}textarea,input{display:block;width:100%;font:inherit;border:1px solid #777e72;border-radius:.4rem;padding:.75rem;margin-bottom:1rem;background:#fffdf8;color:#242623}textarea{resize:vertical}
  #captcha{margin:1rem 0}button{font:600 1rem system-ui;padding:.7rem 1rem;background:#244b37;color:white;border:0;border-radius:.4rem;min-height:44px;cursor:pointer}button:disabled{background:#59675d;cursor:not-allowed}:focus-visible{outline:3px solid #258663;outline-offset:3px}</style>
  </head><body><main><a href="${APP_ORIGIN}" rel="noreferrer">Back to Cheshbon</a><h1>Feedback</h1>${body}</main></body></html>`, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-frame-options": "DENY",
      "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}' 'strict-dynamic' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; style-src 'nonce-${nonce}'; frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/; connect-src 'self' https://www.google.com/recaptcha/; base-uri 'none'; frame-ancestors 'none'; form-action 'self'` },
  });
}
