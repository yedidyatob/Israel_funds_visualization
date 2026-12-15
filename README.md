# Israel Funds Visualization

A dashboard to track investments, including Israeli (TASE) and global holdings. Shows holdings, savings and income, with prices in ILS and USD.

Built with TanStack Start, React, Vite and Tailwind. The app was built with Grok Build.

Live app: https://turbo-winter-zephyr-delta.grok.me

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

## Feedback form (optional)

The Feedback button in the app bar emails the site owner through [Resend](https://resend.com) without publishing the owner's address. Until it is configured, the button says the form is not set up and sends nothing. Set these variables in your host (for Vercel: Project > Settings > Environment Variables) and redeploy:

- `RESEND_API_KEY` a Resend API key
- `FEEDBACK_TO` the inbox that receives feedback
- `FEEDBACK_FROM` (optional) the sender, defaults to Resend's test sender `Cheshbon feedback <onboarding@resend.dev>`, which delivers only to the Resend account's own email. Use a verified domain sender for anything else.

The recipient and the key stay on the server; visitors send only their message and an optional reply email. Portfolio data is never attached.

## Scripts

- `npm run build` build for production
- `npm run typecheck` TypeScript check
- `npm test` run tests
- `npm run lint` lint

## Data

Portfolio data is not stored in this repo. Import your own backup from inside the app.

## License

MIT
