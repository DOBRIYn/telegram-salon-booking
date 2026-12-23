import { Bot, GrammyError, InlineKeyboard, InputFile, type Context } from "grammy";
import { place } from "./booking.ts";
import { MASTERS, SERVICES, clientName, isMaster, isService, type Lang, type MasterId, type ServiceId } from "./salon.ts";
import { masterIds, Store, type Booking } from "./store.ts";
import { TEXTS } from "./texts.ts";
import { clock, dayLabel, dayOf, DAY, HOUR, minuteOf, slotStarts, toUtc, workDays } from "./time.ts";

export interface Options {
  token: string;
  store: Store;
  contactUrl: string;
  /** Address of the Mini App. Without it the bot works in the chat only. */
  appUrl?: string;
  welcome: () => Promise<Uint8Array>;
  now?: () => number;
  botInfo?: Bot["botInfo"];
}
type Screen = { text: string; keyboard: InlineKeyboard; alert?: string };

const what = (b: Pick<Booking, "service" | "master">, lang: Lang) =>
  lang === "ru"
    ? `${SERVICES[b.service].name.ru.toLowerCase()}, ${MASTERS[b.master].ru}`
    : `${SERVICES[b.service].name.en.toLowerCase()} with ${MASTERS[b.master].en}`;

const when = (b: Pick<Booking, "start_at">, lang: Lang, long = true) =>
  `${dayLabel(dayOf(b.start_at), lang, long)}, ${clock(minuteOf(b.start_at))}`;

const money = (price: number, lang: Lang) => (lang === "ru" ? `${price} €` : `€${price}`);
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function reminder(b: Booking, lang: Lang, hours: 24 | 2) {
  const t = TEXTS[lang];
  const line = (hours === 24 ? t.tomorrow : t.today)(clock(minuteOf(b.start_at)), what(b, lang));
  const keyboard = new InlineKeyboard().text(t.coming, `ok:${b.id}`).row()
    .text(t.move, `mv:${b.id}`).text(t.cancel, `x:${b.id}`);
  return { text: line, keyboard };
}

/** Builds screens. All state lives in callback data, so nothing has to be remembered between taps. */
class Screens {
  private store: Store; private user: number; private lang: Lang; private now: number;
  private contact: string; private app?: string;
  constructor(store: Store, user: number, lang: Lang, now: number, contact: string, app?: string) {
    this.store = store; this.user = user; this.lang = lang; this.now = now; this.contact = contact; this.app = app;
  }
  private get t() { return TEXTS[this.lang]; }

  home(): Screen {
    const t = this.t;
    const kb = new InlineKeyboard();
    if (this.app) kb.webApp(t.open, this.app).row();
    return {
      text: t.start,
      keyboard: kb.text(this.app ? t.bookHere : t.book, "b").row().text(t.mine, "m").row()
        .text(t.owner, "o").row().url(t.want, this.contact).row().text(t.other, `l:${this.lang === "ru" ? "en" : "ru"}`),
    };
  }

  services(): Screen {
    const kb = new InlineKeyboard();
    for (const [id, s] of Object.entries(SERVICES)) kb.text(`${s.name[this.lang]} · ${money(s.price, this.lang)}`, `s:${id}`).row();
    return { text: this.t.service, keyboard: kb.text(this.t.back, "h") };
  }

  masters(service: ServiceId): Screen {
    const kb = new InlineKeyboard().text(this.t.any, `d:${service}:any:0`).row();
    for (const m of SERVICES[service].masters) kb.text(MASTERS[m][this.lang], `d:${service}:${m}:0`);
    return { text: this.t.master, keyboard: kb.row().text(this.t.back, "b") };
  }

  days(service: ServiceId, master: string, moving: number, text = this.t.day): Screen {
    const kb = new InlineKeyboard();
    workDays(this.now).forEach((day, i) => {
      kb.text(capital(dayLabel(day, this.lang)), `t:${service}:${master}:${moving}:${day}`);
      if (i % 2) kb.row();
    });
    return { text, keyboard: kb.row().text(this.t.back, moving ? "m" : `s:${service}`) };
  }

  private pool(service: ServiceId, master: string) {
    return SERVICES[service].masters.filter((m) => master === "any" || m === master);
  }

  async times(service: ServiceId, master: string, moving: number, day: string, text?: string): Promise<Screen> {
    if (!workDays(this.now).includes(day)) return this.days(service, master, moving);
    const free = await this.store.free(this.user, service, this.pool(service, master), day, this.now, moving);
    if (!free.size) return this.days(service, master, moving, this.t.dayFull);
    const kb = new InlineKeyboard();
    [...free.keys()].forEach((m, i) => {
      kb.text(clock(m), `c:${service}:${master}:${moving}:${day}:${m}`);
      if (i % 3 === 2) kb.row();
    });
    return {
      text: text ?? this.t.time(dayLabel(day, this.lang, true)),
      keyboard: kb.row().text(this.t.back, `d:${service}:${master}:${moving}`),
    };
  }

  async check(service: ServiceId, master: string, moving: number, day: string, minute: number): Promise<Screen> {
    const free = await this.store.free(this.user, service, this.pool(service, master), day, this.now, moving);
    const who = workDays(this.now).includes(day) ? free.get(minute)?.[0] : undefined;
    if (!who) return this.times(service, master, moving, day, this.t.taken);
    return {
      text: this.card({ service, master: who, start_at: toUtc(day, minute) }),
      keyboard: new InlineKeyboard()
        .text(moving ? this.t.confirmMove : this.t.confirm, `y:${service}:${who}:${moving}:${day}:${minute}`).row()
        .text(this.t.change, `t:${service}:${master}:${moving}:${day}`),
    };
  }

  private card(b: Pick<Booking, "service" | "master" | "start_at">) {
    const s = SERVICES[b.service];
    return `<b>${capital(what(b, this.lang))}</b>\n${capital(when(b, this.lang))}\n${s.minutes} ${this.t.minutes}, ${money(s.price, this.lang)}`;
  }

  async save(service: ServiceId, master: MasterId, moving: number, day: string, minute: number): Promise<Screen> {
    const t = this.t;
    const placed = await place(this.store, this.user, this.now, { service, master, day, minute, moving });
    if ("error" in placed) {
      if (placed.error === "taken") return this.times(service, master, moving, day, t.taken);
      return { ...(await this.mine()), alert: placed.error === "gone" ? t.gone : t.limit };
    }
    const b = placed.booking;
    const left = b.start_at - this.now;
    const head = moving ? t.moved : left > DAY ? t.done : left > 2 * HOUR ? t.doneSoon : t.doneNow;
    return {
      text: `${head}\n\n${this.card(b)}`,
      keyboard: new InlineKeyboard().text(t.preview, `p:${b.id}`).row().text(t.owner, "o").row().text(t.mine, "m").text(t.home, "h"),
    };
  }

  async mine(head?: string): Promise<Screen> {
    const t = this.t;
    const list = await this.store.upcoming(this.user, this.now);
    const kb = new InlineKeyboard();
    for (const b of list) kb.text(`${capital(when(b, this.lang, false))} · ${SERVICES[b.service].name[this.lang]}`, `v:${b.id}`).row();
    const text = [head, list.length ? t.list : t.none].filter(Boolean).join("\n\n");
    return { text, keyboard: kb.text(t.book, "b").text(t.home, "h") };
  }

  async view(id: number, sure = false): Promise<Screen> {
    const t = this.t;
    const b = await this.store.mine(this.user, id, this.now);
    if (!b) return { ...(await this.mine()), alert: t.gone };
    const kb = sure
      ? new InlineKeyboard().text(t.yesCancel, `xx:${id}`).text(t.keep, `v:${id}`)
      : new InlineKeyboard().text(t.move, `mv:${id}`).text(t.cancel, `x:${id}`).row().text(t.preview, `p:${id}`).row().text(t.back, "m");
    return { text: `${sure ? `${t.sure}\n\n` : ""}${this.card(b)}`, keyboard: kb };
  }

  async cancel(id: number): Promise<Screen> {
    const b = await this.store.mine(this.user, id, this.now);
    const done = b && (await this.store.cancel(this.user, id, this.now));
    return done ? this.mine(this.t.cancelled) : { ...(await this.mine()), alert: this.t.gone };
  }

  async moveStart(id: number): Promise<Screen> {
    const b = await this.store.mine(this.user, id, this.now);
    return b ? this.days(b.service, "any", id) : { ...(await this.mine()), alert: this.t.gone };
  }

  async owner(head?: string): Promise<Screen> {
    const t = this.t;
    const b = await this.store.newest(this.user, this.now);
    const body = head ?? (b ? `${t.ownerNew}\n${this.card(b)}` : t.ownerNone);
    return {
      text: `${t.ownerTitle}\n\n${body}`,
      keyboard: new InlineKeyboard().text(t.schedule, "os").row().text(t.close, "ob").row()
        .text(t.ownerCancel, "ox").row().text(t.client, "h"),
    };
  }

  private async lines(day: string) {
    const list = await this.store.day(this.user, day);
    return list.map((b) => {
      const span = `${clock(minuteOf(b.start_at))}–${clock(minuteOf(b.end_at))}`;
      if (b.kind === "block") return `${span}  ${MASTERS[b.master][this.lang]}, ${this.t.closed}`;
      const line = `${span}  ${MASTERS[b.master][this.lang]}, ${SERVICES[b.service].name[this.lang].toLowerCase()}`;
      return b.kind === "client" ? `<b>${line} (${this.t.you})</b>` : `${line} (${clientName(b.client, this.lang)})`;
    });
  }

  private dayTabs(kb: InlineKeyboard, current: string, prefix: string) {
    for (const d of workDays(this.now)) kb.text(`${d === current ? "• " : ""}${dayLabel(d, this.lang).split(",")[0]} ${+d.slice(6)}`, `${prefix}:${d}`);
    return kb.row();
  }

  private async defaultDay(day?: string) {
    const days = workDays(this.now);
    if (day && days.includes(day)) return day;
    const b = await this.store.newest(this.user, this.now);
    const own = b && dayOf(b.start_at);
    return own && days.includes(own) ? own : days[0]!;
  }

  async schedule(wanted?: string): Promise<Screen> {
    const day = await this.defaultDay(wanted);
    const lines = await this.lines(day);
    return {
      text: `<b>${capital(dayLabel(day, this.lang, true))}</b>\n\n${lines.join("\n") || this.t.empty}`,
      keyboard: this.dayTabs(new InlineKeyboard(), day, "os").text(this.t.back, "o"),
    };
  }

  async cancelList(wanted?: string, head = this.t.cancelWhich): Promise<Screen> {
    const day = await this.defaultDay(wanted);
    const list = (await this.store.day(this.user, day)).filter((b) => b.kind !== "block" && b.start_at > this.now);
    const kb = this.dayTabs(new InlineKeyboard(), day, "ox");
    for (const b of list) {
      const who = b.kind === "client" ? this.t.you : clientName(b.client, this.lang);
      kb.text(`${clock(minuteOf(b.start_at))} ${MASTERS[b.master][this.lang]}, ${SERVICES[b.service].name[this.lang].toLowerCase()} (${who})`, `oc:${b.id}:${day}`).row();
    }
    return { text: list.length ? head : `${head === this.t.cancelWhich ? "" : `${head}\n\n`}${this.t.empty}`, keyboard: kb.text(this.t.back, "o") };
  }

  async ownerCancel(id: number, day: string): Promise<Screen> {
    const b = await this.store.cancel(this.user, id, this.now);
    return b ? this.cancelList(day, this.t.ownerCancelled) : { ...(await this.cancelList(day)), alert: this.t.gone };
  }

  closeWho(): Screen {
    const kb = new InlineKeyboard();
    for (const m of masterIds) kb.text(MASTERS[m][this.lang], `ob:${m}`);
    return { text: this.t.closeWho, keyboard: kb.row().text(this.t.back, "o") };
  }

  async closeTimes(master: MasterId, wanted?: string): Promise<Screen> {
    const day = await this.defaultDay(wanted);
    const list = (await this.store.day(this.user, day)).filter((b) => b.master === master);
    const kb = this.dayTabs(new InlineKeyboard(), day, `ob:${master}`);
    let n = 0;
    for (const m of slotStarts(30)) {
      const at = toUtc(day, m);
      if (at <= this.now) continue;
      const hit = list.find((b) => b.start_at <= at && b.end_at > at);
      kb.text(`${hit ? (hit.kind === "block" ? "🔒 " : "✕ ") : ""}${clock(m)}`, `ot:${master}:${day}:${m}`);
      if (++n % 3 === 0) kb.row();
    }
    return {
      text: `<b>${MASTERS[master][this.lang]}, ${dayLabel(day, this.lang, true)}</b>\n\n${this.t.closeHint}`,
      keyboard: kb.row().text(this.t.back, "ob"),
    };
  }

  async toggle(master: MasterId, day: string, minute: number): Promise<Screen> {
    const at = toUtc(day, minute);
    const valid = workDays(this.now).includes(day) && slotStarts(30).includes(minute) && at > this.now;
    const ok = valid && (await this.store.toggleBlock(this.user, master, at));
    return { ...(await this.closeTimes(master, day)), alert: valid && !ok ? this.t.busy : undefined };
  }

  /** Maps callback data to a screen. Undefined means an unknown or outdated button. */
  async route(data: string): Promise<Screen | undefined> {
    const [cmd, a = "", b = "", c = "", d = "", e = ""] = data.split(":");
    switch (cmd) {
      case "h": return this.home();
      case "b": return this.services();
      case "m": return this.mine();
      case "o": return this.owner();
      case "os": return this.schedule(a);
      case "ox": return this.cancelList(a);
      case "oc": return this.ownerCancel(Number(a), b);
      case "ob": return isMaster(a) ? this.closeTimes(a, b) : this.closeWho();
      case "ot": return isMaster(a) ? this.toggle(a, b, Number(c)) : undefined;
      case "v": return this.view(Number(a));
      case "x": return this.view(Number(a), true);
      case "xx": return this.cancel(Number(a));
      case "mv": return this.moveStart(Number(a));
    }
    if (!isService(a)) return undefined;
    if (cmd === "s") return this.masters(a);
    if (b !== "any" && !(isMaster(b) && SERVICES[a].masters.includes(b))) return undefined;
    if (cmd === "d") return this.days(a, b, Number(c));
    if (!/^\d{8}$/.test(d)) return undefined;
    if (cmd === "t") return this.times(a, b, Number(c), d);
    if (cmd === "c") return this.check(a, b, Number(c), d, Number(e));
    if (cmd === "y" && isMaster(b)) return this.save(a, b, Number(c), d, Number(e));
    return undefined;
  }
}

export function createBot(o: Options): Bot {
  const bot = new Bot(o.token, o.botInfo ? { botInfo: o.botInfo } : {});
  const now = o.now ?? Date.now;
  const html = { parse_mode: "HTML" } as const;

  const open = async (ctx: Context) => {
    const at = now();
    const lang = await o.store.touch(ctx.from!.id, ctx.from!.language_code?.startsWith("ru") ? "ru" : "en", at);
    return { lang, at, screens: new Screens(o.store, ctx.from!.id, lang, at, o.contactUrl, o.appUrl) };
  };
  const send = async (ctx: Context, s: Screen) => {
    await ctx.replyWithPhoto(new InputFile(await o.welcome(), "welcome.jpg"), { caption: s.text, ...html, reply_markup: s.keyboard });
  };
  const edit = async (ctx: Context, s: Screen) => {
    try {
      if (ctx.callbackQuery?.message && "photo" in ctx.callbackQuery.message) {
        await ctx.editMessageCaption({ caption: s.text, ...html, reply_markup: s.keyboard });
      } else await ctx.editMessageText(s.text, { ...html, reply_markup: s.keyboard });
    } catch (e) {
      if (!(e instanceof GrammyError)) throw e;
      if (e.description.includes("not modified")) return;
      if (e.error_code !== 400) throw e;
      await send(ctx, s); // too old to edit, or deleted
    }
  };

  // An error boundary instead of bot.catch, because webhooks bypass bot.catch.
  const pm = bot.errorBoundary(async ({ ctx, error }) => {
    console.error("update failed", error instanceof Error ? error.message : "unknown");
    const text = TEXTS[ctx.from?.language_code?.startsWith("ru") ? "ru" : "en"].failed;
    if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text, show_alert: true }).catch(() => {});
    else await ctx.reply(text).catch(() => {});
  }).chatType("private");
  pm.command("my", async (ctx) => send(ctx, await (await open(ctx)).screens.mine()));
  pm.on("message", async (ctx) => send(ctx, (await open(ctx)).screens.home()));

  pm.on("callback_query:data", async (ctx) => {
    const { screens, lang, at } = await open(ctx);
    const t = TEXTS[lang];
    const data = ctx.callbackQuery.data;
    const [cmd, arg = ""] = data.split(":");

    if (cmd === "l" && (arg === "ru" || arg === "en")) {
      await o.store.setLang(ctx.from.id, arg);
      await edit(ctx, new Screens(o.store, ctx.from.id, arg, at, o.contactUrl, o.appUrl).home());
      return void (await ctx.answerCallbackQuery());
    }
    if (cmd === "p" || cmd === "ok") {
      const b = await o.store.mine(ctx.from.id, Number(arg), at);
      if (!b) return void (await ctx.answerCallbackQuery({ text: t.gone, show_alert: true }));
      if (cmd === "ok") return void (await ctx.answerCallbackQuery({ text: t.see }));
      const r = reminder(b, lang, 24);
      await ctx.reply(`<i>${t.previewLabel}</i>\n\n${r.text}`, { ...html, reply_markup: r.keyboard });
      return void (await ctx.answerCallbackQuery());
    }
    const screen = await screens.route(data);
    await edit(ctx, screen ?? screens.home());
    const alert = screen ? screen.alert : t.stale;
    await ctx.answerCallbackQuery(alert ? { text: alert, show_alert: true } : undefined);
  });

  return bot;
}

/** Chat message after a booking in the app. False when the visitor has not started the bot. */
export async function notify(bot: Bot, b: Booking, lang: Lang, kind: "booked" | "moved" | "preview") {
  const t = TEXTS[lang];
  const r = reminder(b, lang, 24);
  const text = kind === "preview"
    ? `<i>${t.previewLabel}</i>\n\n${r.text}`
    : `${kind === "moved" ? t.moved : t.booked}\n\n<b>${capital(what(b, lang))}</b>\n${capital(when(b, lang))}`;
  const keyboard = kind === "preview" ? r.keyboard : new InlineKeyboard().text(t.move, `mv:${b.id}`).text(t.cancel, `x:${b.id}`);
  try {
    await bot.api.sendMessage(b.visitor_id, text, { parse_mode: "HTML", reply_markup: keyboard });
    return true;
  } catch (e) {
    if (e instanceof GrammyError) return false;
    throw e;
  }
}

export async function sendReminders(bot: Bot, store: Store, now: number) {
  await Promise.all((await store.claimReminders(now)).map(async ({ booking, lang, hours }) => {
    const r = reminder(booking, lang, hours);
    try {
      await bot.api.sendMessage(booking.visitor_id, r.text, { reply_markup: r.keyboard });
    } catch (e) {
      // 403: the visitor blocked the bot. Anything else gets another try next minute.
      if (!(e instanceof GrammyError && e.error_code === 403)) await store.releaseReminder(booking.id, hours);
    }
  }));
}
