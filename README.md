# Israel Funds Visualization

A dashboard to track investments, including Israeli (TASE) and global holdings. Shows holdings, savings and income, with prices in ILS and USD.

Built with TanStack Start, React, Vite and Tailwind. Created with Grok.

Live app: https://israel-funds-visualization.vercel.app (the original Grok-hosted copy is at https://turbo-winter-zephyr-delta.grok.me)

## Run locally (outside Grok)

```bash
npm install
npm run dev
```

Open http://localhost:8080. Sign-in is off by default, so there is no login and no database to set up. Your portfolio data is stored in your browser (localStorage) and is not sent anywhere. Import and export backups from inside the app.

## Sign-in (optional)

The template ships with a sign-in layer (Better Auth) that signs in through Grok's login broker (Google or X). That broker only works for apps hosted on Grok, so it is off by default, matching the live app. To turn it on (only useful on Grok hosting) set `VITE_AUTH_ENABLED=true`. If you deploy it somewhere public, protect it another way (for example hosting behind a VPN or basic auth), or replace the sign-in with your own provider. See `.env.example`.

## Deploy

`vercel.json` is included. Auth is off by default, so no auth variables are needed. Do not set `DATABASE_URL` while auth is off, since the app then rejects every request on purpose. The app does not need a database for portfolio data.

The Vercel deployment omits the remote Grok Build extensions script. The Grok-hosted copy, app install metadata, and share preview metadata are not changed by this rule.

## Feedback form (optional)

The Feedback button opens a standalone page on a dedicated Vercel hostname. The portfolio site never loads the reCAPTCHA script or passes holdings, routes, or browser storage to the feedback page. Static Forms receives the message, optional reply email, and reCAPTCHA response. The recipient address is configured in Static Forms, never in this app.

1. Add a fresh, stable `.vercel.app` domain to this project, pointed to Production. Do not use an existing portfolio hostname, change the portfolio domain, or use a per-deployment URL.
2. Create a free [Static Forms account](https://www.staticforms.dev/register) with the intended receiving email and verify it. In the form's settings, select 30-day retention (not just the inbox's history window) and classic spam filtering. Keep the domain restriction off for server requests. Confirm Delivery is enabled and goes only to the intended address; leave auto-reply and integrations off.
3. Register the dedicated hostname only for [Google reCAPTCHA v2](https://www.google.com/recaptcha/admin/create), Challenge (v2), checkbox. Keep Google Cloud billing off. Under the form's **Security → CAPTCHA**, enable reCAPTCHA v2 and enter the private legacy reCAPTCHA secret, following [Static Forms' guide](https://www.staticforms.dev/docs/forms/security/recaptcha). The public reCAPTCHA site key goes in Vercel instead.
4. In Vercel Production variables, set `FEEDBACK_SITE_ORIGIN` to the verified dedicated `https://…vercel.app` address with no path, `FEEDBACK_RECAPTCHA_SITE_KEY` to the public Google site key, and `STATIC_FORMS_API_KEY` (sensitive) to the Static Forms form API key from **General**. Only after the intended recipient and the required CAPTCHA are configured in the provider, set `FEEDBACK_READY=true`, then redeploy the current production build. Do not put secrets in source or use a `VITE_` prefix. The obsolete `WEB3FORMS_ACCESS_KEY` is not used by this version.
5. Go to the usual portfolio URL and click **Feedback**. Confirm it opens the dedicated hostname, complete the checkbox, send a short non-sensitive test, and check the inbox. The page confirms provider acceptance, which does not prove inbox delivery. The form stays disabled if required settings are missing; unset `FEEDBACK_READY` and redeploy to disable it.

## Scripts

- `npm run build` build for production
- `npm run typecheck` TypeScript check
- `npm test` run tests
- `npm run lint` lint

## Data

Portfolio data is not stored in this repo. Import your own backup from inside the app.

## License

MIT
