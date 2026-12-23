// Sets the bot's commands and descriptions, plus the webhook when WEBHOOK_URL is given.
import { Api } from "grammy";

const { BOT_TOKEN, WEBHOOK_URL, WEBHOOK_SECRET } = process.env;
if (!BOT_TOKEN) throw new Error("Set BOT_TOKEN");
const api = new Api(BOT_TOKEN);
const ru = { language_code: "ru" } as const;

await api.setMyCommands([{ command: "start", description: "Book a visit" }, { command: "my", description: "My bookings" }]);
await api.setMyCommands([{ command: "start", description: "Записаться" }, { command: "my", description: "Мои записи" }], ru);
await api.setMyShortDescription("Demo booking bot for a fictional salon.");
await api.setMyShortDescription("Демо: бот записи для вымышленного салона.", ru);
await api.setMyDescription("Demo booking bot for a fictional salon. Book as a client, then see what the owner gets. Your data is deleted after 7 days without activity.");
await api.setMyDescription("Демо-бот записи для вымышленного салона. Запишитесь как клиент и посмотрите, что видит владелец. Данные удаляются через 7 дней без активности.", ru);
if (WEBHOOK_URL) {
  if (!WEBHOOK_SECRET) throw new Error("Set WEBHOOK_SECRET");
  await api.setChatMenuButton({ menu_button: { type: "web_app", text: "Vesna", web_app: { url: new URL("/", WEBHOOK_URL).href } } });
  await api.setWebhook(WEBHOOK_URL, { secret_token: WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"] });
}
console.log("Done:", (await api.getMe()).username);
