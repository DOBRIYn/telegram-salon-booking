// Local run with long polling, no Cloudflare needed: BOT_TOKEN=... npm run dev
import { readFile } from "node:fs/promises";
import { createBot, sendReminders } from "../src/bot.ts";
import { Store } from "../src/store.ts";
import { localDb } from "./d1.ts";

const token = process.env.BOT_TOKEN;
if (!token) throw new Error("Set BOT_TOKEN");
const store = new Store(localDb(process.env.DB_PATH));
const bot = createBot({
  token, store,
  contactUrl: process.env.CONTACT_URL ?? "https://t.me/DOBRIKn",
  welcome: () => readFile(new URL("../public/welcome.jpg", import.meta.url)),
});
setInterval(() => {
  sendReminders(bot, store, Date.now()).then(() => store.cleanup(Date.now())).catch((e) => console.error("reminders failed", e.message));
}, 60_000);
await bot.start({ onStart: (me) => console.log(`@${me.username} is running`) });
