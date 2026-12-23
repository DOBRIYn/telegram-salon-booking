# Vesna Studio: a salon booking app for Telegram

A demo project by [Daniel Pohorilyi](https://danielpohorilyi.com). The salon, staff and prices are fictional.

![Vesna Studio app: booking page, choice of time, the owner's calendar](docs/screens.jpg)

**Try it in Telegram:** [@vesna_studio_demo_bot](https://t.me/vesna_studio_demo_bot)

## What it does

- **Mini App:** service, stylist, day and time on one screen.
- **Chat booking** as a fallback, with the same rules.
- **My bookings:** view, move or cancel.
- **Reminders** 24 hours and 2 hours before the visit.
- **Owner's view:** the day by stylist, bookings, revenue, closing time slots, cancelling.
- **English and Russian.**

Every visitor gets a private sandbox salon, so nobody sees anyone else's bookings. The bot stores the Telegram user ID, language and bookings, and deletes them after 7 days without activity.

## How it's built

TypeScript, [grammY](https://grammy.dev), Cloudflare Workers with a cron trigger, and D1 (SQLite).

- **Signed requests.** The API checks the signature Telegram puts on Mini App launch data on every call.
- **No double bookings.** The overlap check and the insert are a single SQL statement.
- **No session state.** Each button carries the choices made so far, and every tap is checked again on the server.
- **Reminders are claimed before sending,** so overlapping cron runs don't send duplicates.

## Run it

Needs Node.js 24 or newer and a token from [@BotFather](https://t.me/BotFather).

```bash
npm install
npm test
BOT_TOKEN=... npm run dev   # chat bot, long polling
node scripts/preview.ts      # the app in a browser, no token needed
```

To deploy: create a D1 database, put its ID in `wrangler.jsonc`, set the `BOT_TOKEN` and `WEBHOOK_SECRET` secrets with `wrangler secret put`, then run `npm run migrate` and `npm run deploy`. Finally run `npm run setup` with `BOT_TOKEN`, `WEBHOOK_SECRET` and `WEBHOOK_URL` (your Worker's address plus `/webhook`).
