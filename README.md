# Israel Funds Visualization

A dashboard to track investments, including Israeli (TASE) and global holdings. Shows holdings, savings and income, with prices in ILS and USD.

Built with TanStack Start, React, Vite and Tailwind. The app was built with Grok Build.

Live app: https://turbo-winter-zephyr-delta.grok.me

## Run locally (outside Grok)

```bash
npm install
npm run dev:local
```

Open http://localhost:8080. `dev:local` turns the sign-in layer off, so there is no login and no database to set up. Your portfolio data is stored in your browser (localStorage) and is not sent anywhere. Import and export backups from inside the app.

## Sign-in (optional)

The template ships with a sign-in layer (Better Auth) that signs in through Grok's login broker (Google or X). That broker only works for apps hosted on Grok, so outside Grok keep auth off (`VITE_AUTH_ENABLED=false`, which `npm run dev:local` sets). If you deploy it somewhere public, protect it another way (for example hosting behind a VPN or basic auth), or replace the sign-in with your own provider. See `.env.example`.

## Deploy

`vercel.json` is included. With auth off, set `VITE_AUTH_ENABLED=false` in the host's environment variables. Do not set `DATABASE_URL` while auth is off, since the app then rejects every request on purpose. The app does not need a database for portfolio data.

## Scripts

- `npm run build` build for production
- `npm run typecheck` TypeScript check
- `npm test` run tests
- `npm run lint` lint

## Data

Portfolio data is not stored in this repo. Import your own backup from inside the app.

## License

MIT
