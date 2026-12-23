import assert from "node:assert/strict";
import { test } from "node:test";
import { localDb } from "../scripts/d1.ts";
import { createBot, sendReminders } from "../src/bot.ts";
import { Store } from "../src/store.ts";
import { addDays, clock, dayOf, DAY, HOUR, minuteOf, MINUTE, toUtc, workDays } from "../src/time.ts";

const MONDAY = Date.UTC(2027, 0, 4, 8); // Mon 4 Jan 2027, 09:00 in Berlin

function setup(start = MONDAY) {
  const db = localDb();
  const store = new Store(db);
  const clockRef = { now: start };
  const calls: { method: string; p: any }[] = [];
  const bot = createBot({
    token: "1:test", store, contactUrl: "https://example.com", now: () => clockRef.now,
    welcome: async () => new Uint8Array([1]),
    botInfo: { id: 1, is_bot: true, first_name: "t", username: "t_bot" } as any,
  });
  let failWith: any;
  bot.api.config.use(async (_prev, method, p) => {
    if (failWith && method === "sendMessage") return failWith;
    calls.push({ method, p });
    return { ok: true, result: true } as any;
  });
  let id = 0;
  const from = (user: number, lang: string) => ({ id: user, is_bot: false, first_name: "x", language_code: lang });
  const last = () => calls.findLast((c) => c.p.reply_markup)!.p;
  const buttons = () => last().reply_markup.inline_keyboard.flat() as { text: string; callback_data?: string }[];
  const api = {
    db, store, bot, calls, clock: clockRef, buttons,
    text: () => (last().caption ?? last().text) as string,
    alert: () => calls.findLast((c) => c.method === "answerCallbackQuery")?.p.text as string | undefined,
    fail: (e: any) => { failWith = e; },
    say: (text: string, user = 7, lang = "ru") => bot.handleUpdate({
      update_id: ++id,
      message: { message_id: id, date: 1, chat: { id: user, type: "private", first_name: "x" }, from: from(user, lang), text,
        ...(text.startsWith("/") ? { entities: [{ type: "bot_command", offset: 0, length: text.length }] } : {}) },
    } as any),
    tap: (data: string, user = 7, lang = "ru") => bot.handleUpdate({
      update_id: ++id,
      callback_query: { id: String(id), chat_instance: "1", data, from: from(user, lang),
        message: { message_id: 1, date: 1, chat: { id: user, type: "private", first_name: "x" }, photo: [] } },
    } as any),
    press: async (label: string, user = 7, lang = "ru") => {
      const hit = buttons().find((b) => b.text.includes(label));
      assert.ok(hit?.callback_data, `no button "${label}" among: ${buttons().map((b) => b.text).join(" | ")}`);
      assert.ok(Buffer.byteLength(hit.callback_data) <= 64);
      await api.tap(hit.callback_data, user, lang);
    },
  };
  return api;
}

test("books in six taps and shows it to the owner", async () => {
  const s = setup();
  await s.say("/start");
  assert.match(s.text(), /Это демо/);
  for (const label of ["Записаться", "Стрижка", "Анна", "Пт", "10:00", "Подтвердить"]) await s.press(label);
  assert.match(s.text(), /Записали\. Напомним за 24 часа и за 2 часа/);
  assert.match(s.text(), /Стрижка, Анна/);
  await s.press("владелец");
  assert.match(s.text(), /Новая запись/);
  await s.press("Расписание");
  assert.match(s.text(), /10:00–11:00 {2}Анна, стрижка \(вы\)/);
  for (const day of workDays(MONDAY)) {
    await s.tap(`os:${day}`);
    assert.doesNotMatch(s.text(), /[a-z]{3}/i);
  }
});

test("all screens exist in English", async () => {
  const s = setup();
  await s.say("/start", 8, "de");
  for (const label of ["Book", "Manicure", "Any stylist", "Wed", "18:00", "Change"].slice(0, 4)) await s.press(label, 8, "de");
  await s.press(":", 8, "de");
  await s.press("Confirm", 8, "de");
  assert.match(s.text(), /You're booked/);
  assert.match(s.text(), /Manicure with Mia/);
  assert.doesNotMatch(JSON.stringify(s.calls.map((c) => c.p.caption)), /[а-яё]/i);
});

test("every reachable button leads somewhere, in both languages", async () => {
  for (const lang of ["ru", "en"]) {
    const s = setup();
    await s.say("/start", 7, lang);
    const queue = s.buttons().map((b) => b.callback_data!).filter(Boolean);
    const seen = new Set<string>();
    while (queue.length && seen.size < 400) {
      const data = queue.shift()!;
      const kind = data.replace(/\d+/g, "#");
      if (data.startsWith("l:") || seen.has(kind)) continue;
      seen.add(kind);
      await s.tap(data, 7, lang);
      assert.doesNotMatch(s.alert() ?? "", /устарело|out of date|Не получилось|didn't work/, data);
      assert.ok(s.text().length < 1024);
      queue.push(...s.buttons().map((b) => b.callback_data!).filter(Boolean));
    }
    assert.ok(seen.size > 30);
  }
});

test("a slot cannot be booked twice, and a double tap makes one booking", async () => {
  const s = setup();
  const day = workDays(MONDAY)[0]!;
  await s.say("/start");
  const start = toUtc(day, 17 * 60);
  const both = await Promise.all([1, 2].map(() => s.store.book(7, "cut", "anna", start, MONDAY)));
  assert.equal(both[0]!.id, both[1]!.id);
  assert.equal((await s.store.upcoming(7, MONDAY)).length, 1);
  assert.equal(await s.store.book(7, "cut", "anna", start + 30 * MINUTE, MONDAY), null);
  assert.equal(await s.store.book(7, "color", "anna", start - 60 * MINUTE, MONDAY), null);
  assert.ok(await s.store.book(7, "cut", "anna", start + 60 * MINUTE, MONDAY));
  await s.tap(`y:cut:anna:0:${day}:${17 * 60 + 30}`);
  assert.match(s.text(), /уже занято/);
});

test("past, closed and forged times are refused", async () => {
  const wednesday = toUtc("20270106", 14 * 60 + 10);
  const s = setup(wednesday);
  await s.say("/start");
  await s.tap("t:brows:mia:0:20270106");
  const first = s.buttons()[0]!.text;
  assert.ok(first >= "14:30", first);
  for (const data of ["y:cut:anna:0:20270106:600", "y:cut:anna:0:20270104:600", "y:cut:anna:0:20270107:1110",
    "y:cut:anna:0:20270107:601", "y:cut:anna:0:20270107:NaN"]) await s.tap(data);
  assert.equal((await s.store.upcoming(7, wednesday)).length, 0);
  await s.tap("y:cut:mia:0:20270107:600");
  assert.match(s.alert()!, /устарело/);
  await s.tap("nonsense");
  assert.match(s.alert()!, /устарело/);
});

test("service length is respected at closing time", async () => {
  const s = setup();
  const free = await s.store.free(7, "color", ["anna"], workDays(MONDAY)[0]!, MONDAY);
  assert.ok(Math.max(...free.keys()) <= 16 * 60 + 30);
});

test("moving and cancelling free the old time and drop the old reminder", async () => {
  const s = setup();
  const [d1, , d3] = workDays(MONDAY) as [string, string, string];
  await s.say("/start");
  const b = (await s.store.book(7, "cut", "anna", toUtc(d1, 1020), MONDAY))!;
  await s.tap(`y:cut:anna:${b.id}:${d3}:1080`);
  assert.match(s.text(), /Перенесли/);
  assert.ok((await s.store.free(7, "cut", ["anna"], d1, MONDAY)).has(1020));
  s.calls.length = 0;
  await sendReminders(s.bot, s.store, toUtc(d1, 1020) - DAY + MINUTE);
  assert.equal(s.calls.length, 0);
  await s.tap(`xx:${b.id}`);
  assert.match(s.text(), /отменена/);
  assert.ok((await s.store.free(7, "cut", ["anna"], d3, MONDAY)).has(1080));
  await sendReminders(s.bot, s.store, toUtc(d3, 1080) - HOUR);
  assert.equal(s.calls.filter((c) => c.method === "sendMessage").length, 0);
  await s.tap(`v:${b.id}`);
  assert.match(s.alert()!, /уже нет/);
});

test("reminders go out once each, and are retried after a failure", async () => {
  const s = setup();
  await s.say("/start");
  const start = toUtc(workDays(MONDAY)[2]!, 1020);
  await s.store.book(7, "cut", "anna", start, MONDAY);
  const sent = () => s.calls.filter((c) => c.method === "sendMessage").map((c) => c.p.text);
  await sendReminders(s.bot, s.store, start - DAY - MINUTE);
  assert.equal(sent().length, 0);
  s.fail({ ok: false, error_code: 500, description: "down" });
  await sendReminders(s.bot, s.store, start - DAY);
  s.fail(undefined);
  await Promise.all([1, 2].map(() => sendReminders(s.bot, s.store, start - DAY + MINUTE)));
  await sendReminders(s.bot, s.store, start - 2 * HOUR);
  await sendReminders(s.bot, s.store, start - HOUR);
  assert.deepEqual(sent(), ["Завтра в 17:00 ждём вас: стрижка, Анна.", "Сегодня в 17:00 ждём вас: стрижка, Анна."]);
});

test("visitors never see or touch each other's bookings", async () => {
  const s = setup();
  const day = workDays(MONDAY)[0]!;
  await s.say("/start", 7);
  await s.say("/start", 9);
  const b = (await s.store.book(7, "cut", "anna", toUtc(day, 1020), MONDAY))!;
  for (const data of [`v:${b.id}`, `xx:${b.id}`, `p:${b.id}`, `oc:${b.id}:${day}`, `y:cut:lena:${b.id}:${day}:1020`]) await s.tap(data, 9);
  assert.equal((await s.store.upcoming(9, MONDAY)).length, 0);
  assert.equal((await s.store.mine(7, b.id, MONDAY))!.master, "anna");
  assert.ok((await s.store.day(9, day)).every((x) => x.visitor_id === 9));
});

test("owner closes and reopens time, but not over a booking", async () => {
  const s = setup();
  const day = workDays(MONDAY)[0]!;
  await s.say("/start");
  await s.store.book(7, "cut", "anna", toUtc(day, 1020), MONDAY);
  await s.tap(`ot:anna:${day}:1080`);
  assert.ok(s.buttons().some((b) => b.text === "🔒 18:00"));
  assert.ok(!(await s.store.free(7, "cut", ["anna"], day, MONDAY)).has(1080));
  await s.tap(`ot:anna:${day}:1080`);
  assert.ok((await s.store.free(7, "cut", ["anna"], day, MONDAY)).has(1080));
  await s.tap(`ot:anna:${day}:1050`);
  assert.match(s.alert()!, /уже есть запись/);
});

test("limits a sandbox to five bookings", async () => {
  const s = setup();
  await s.say("/start");
  for (const day of workDays(MONDAY)) assert.ok(await s.store.book(7, "brows", "mia", toUtc(day, 1080), MONDAY));
  await s.tap(`y:brows:lena:0:${workDays(MONDAY)[0]}:1080`);
  assert.match(s.alert()!, /уже 5 записей/);
});

test("data is deleted after seven days without activity", async () => {
  const s = setup();
  await s.say("/start");
  await s.tap(`t:cut:any:0:${workDays(MONDAY)[0]}`);
  await s.store.cleanup(MONDAY + 7 * DAY);
  assert.ok(await s.db.prepare("SELECT 1 FROM visitors").first());
  await s.store.cleanup(MONDAY + 7 * DAY + 1);
  for (const table of ["visitors", "bookings", "seeded_days"]) assert.equal(await s.db.prepare(`SELECT 1 FROM ${table}`).first(), null);
});

test("salon time survives the DST switch", () => {
  for (const day of ["20270327", "20270330", "20271030", "20271102"]) {
    const at = toUtc(day, 600);
    assert.equal(dayOf(at) + clock(minuteOf(at)), `${day}10:00`);
  }
  assert.equal(addDays("20261231", 1), "20270101");
});
