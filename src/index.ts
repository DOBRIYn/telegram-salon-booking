import { webhookCallback } from "grammy";
import { api } from "./api.ts";
import { createBot, notify, sendReminders } from "./bot.ts";
import { Store } from "./store.ts";

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
  CONTACT_URL: string;
}

function build(env: Env, appUrl?: string) {
  const store = new Store(env.DB);
  const bot = createBot({
    token: env.BOT_TOKEN,
    store,
    contactUrl: env.CONTACT_URL,
    appUrl,
    welcome: async () => new Uint8Array(await (await env.ASSETS.fetch("https://assets/welcome.jpg")).arrayBuffer()),
  });
  return { bot, store };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      const { bot, store } = build(env);
      try {
        return await api(request, {
          store, token: env.BOT_TOKEN, contactUrl: env.CONTACT_URL, now: Date.now(),
          notify: (b, lang, kind) => notify(bot, b, lang, kind),
        });
      } catch (e) {
        console.error("api failed", url.pathname, e instanceof Error ? e.message : "unknown");
        return Response.json({ error: "server" }, { status: 500 });
      }
    }
    if (url.pathname !== "/webhook" || request.method !== "POST") return new Response("Not found", { status: 404 });
    if (!env.WEBHOOK_SECRET) return new Response("Not configured", { status: 500 });
    // Checked before grammY starts, so forged requests never cause calls to Telegram.
    if (request.headers.get("x-telegram-bot-api-secret-token") !== env.WEBHOOK_SECRET) return new Response("Unauthorized", { status: 401 });
    const { bot } = build(env, `${url.origin}/`);
    return webhookCallback(bot, "cloudflare-mod", { secretToken: env.WEBHOOK_SECRET })(request);
  },
  async scheduled(event, env) {
    const { bot, store } = build(env);
    await sendReminders(bot, store, event.scheduledTime);
    if (new Date(event.scheduledTime).getUTCMinutes() === 0) await store.cleanup(event.scheduledTime);
  },
} satisfies ExportedHandler<Env>;
