const tg = window.Telegram?.WebApp;
const root = document.getElementById("app");
const T = {
  ru: { demo: "Демо: салон вымышленный, запись ненастоящая", other: "EN", what: "Что делаем?", who: "К кому?", any: "Любой", day: "Когда?", time: "Во сколько?",
    full: "На этот день мест нет. Выберите другой.", min: "мин", book: "Записаться", move: "Перенести сюда", tabs: ["Запись", "Мои", "Владелец"],
    mine: "Мои записи", none: "Записей пока нет", go: "Выбрать время", mv: "Перенести", cancel: "Отменить", sure: "Отменить запись?", yes: "Да, отменить", keep: "Оставить",
    done: "Записали!", moved: "Перенесли!", told: "Подтверждение уже в чате с ботом. Напомним за 24 часа и за 2 часа.", untold: "Запустите бота в чате, чтобы получать напоминания.",
    preview: "Показать напоминание", sent: "Напоминание пришло в чат", owner: "Посмотреть как владелец", close: "Закрыть",
    day2: "День салона", visits: { one: "запись", few: "записи", many: "записей" }, money: "выручка", load: "загрузка", hint: "Нажмите на пустое время, чтобы закрыть его. На запись, чтобы посмотреть.", you: "Вы", want: "Хочу такое приложение",
    release: "Отменить запись", moving: "Выберите новое время", stop: "Не переносить",
    taken: "Это время только что заняли", gone: "Этой записи уже нет", limit: "У вас уже 5 записей. Отмените одну.", fail: "Нет связи. Попробуйте ещё раз.", retry: "Повторить",
    outside: "Это приложение открывается в Telegram", open: "Открыть бота", old: "Откройте приложение заново" },
  en: { demo: "Demo: the salon is fictional, bookings aren't real", other: "RU", what: "What would you like?", who: "Who with?", any: "Anyone", day: "Which day?", time: "What time?",
    full: "That day is full. Please pick another.", min: "min", book: "Book", move: "Move it here", tabs: ["Book", "Mine", "Owner"],
    mine: "My bookings", none: "No bookings yet", go: "Pick a time", mv: "Move", cancel: "Cancel", sure: "Cancel this booking?", yes: "Yes, cancel", keep: "Keep it",
    done: "You're booked!", moved: "It's moved!", told: "The confirmation is in your chat with the bot. We'll remind you 24 hours and 2 hours before.", untold: "Start the bot in the chat to get reminders.",
    preview: "Show the reminder", sent: "The reminder is in your chat", owner: "See the owner's view", close: "Close",
    day2: "The salon's day", visits: { one: "booking", other: "bookings" }, money: "revenue", load: "booked", hint: "Tap an empty time to close it. Tap a booking to see it.", you: "You", want: "I want this app",
    release: "Cancel this booking", moving: "Pick a new time", stop: "Don't move it",
    taken: "That time has just been taken", gone: "That booking no longer exists", limit: "You already have 5 bookings. Cancel one first.", fail: "No connection. Please try again.", retry: "Try again",
    outside: "This app opens in Telegram", open: "Open the bot", old: "Please reopen the app" },
};
const ART = {
  cut: '<path fill="#0b2b86" d="M13 58 48 10l7 4-29 51zM61 60 27 9l-8 4 28 53z"/><circle cx="18" cy="62" r="9" fill="none" stroke="#cf2418" stroke-width="7"/><circle cx="56" cy="62" r="9" fill="none" stroke="#cf2418" stroke-width="7"/>',
  color: '<path fill="#f8b80e" d="M38 4C10 14 14 34 30 42s12 24-8 34c30 2 46-16 32-34S30 20 60 6z"/><path fill="none" stroke="#fbe3bf" stroke-width="4" d="M42 8C20 20 28 32 42 42s8 24-4 31"/>',
  nails: '<path fill="#14204a" d="m31 4 16 2-2 28-17-1z"/><path fill="#cf2418" d="m20 34 35 1 5 35-44 2z"/><path fill="#fbe3bf" d="m25 42 6 0-3 22-6 0z"/>',
  brows: '<path fill="#0b2b86" d="M6 32C24 8 50 10 72 27 50 20 28 22 8 40z"/><path fill="#cf2418" d="M12 54c16-18 38-18 54 0-16 16-38 16-54 0z"/><circle cx="39" cy="54" r="9" fill="#fbe3bf"/>',
};
const S = { tab: 0, service: null, master: null, day: null, minute: null, slots: null, moving: 0, board: null, cfg: null, lang: "ru", busy: false };
const t = () => T[S.lang];

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
function art(id) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 78 78"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ART[id]; return svg;
}
function tick() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 30 30"); svg.setAttribute("class", "tick"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<path d="m8 16 5 5 9-12"/>'; return svg;
}
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const date = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6)));
const fmt = (d, o) => new Intl.DateTimeFormat(S.lang === "ru" ? "ru-RU" : "en-GB", { timeZone: "UTC", ...o }).format(date(d));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const long = (d) => cap(fmt(d, { weekday: "short", day: "numeric", month: "long" }));
const price = (n) => (S.lang === "ru" ? `${n} €` : `€${n}`);
const svc = (id) => S.cfg.services[id];
const buzz = (kind) => { try { kind ? tg.HapticFeedback.notificationOccurred(kind) : tg.HapticFeedback.selectionChanged(); } catch {} };

let toastTimer;
function toast(text) {
  document.querySelector(".toast")?.remove(); clearTimeout(toastTimer);
  const el = h("div", { class: "toast", role: "status" }, text);
  document.body.append(el); toastTimer = setTimeout(() => el.remove(), 3500);
}
async function call(path, body = {}) {
  let res, data;
  try {
    res = await fetch(`/api/${path}`, { method: "POST", headers: { "content-type": "application/json", "x-init-data": tg.initData }, body: JSON.stringify(body) });
    data = await res.json();
  } catch { throw { error: "fail" }; }
  if (!res.ok) throw data;
  return data;
}
function explain(e) {
  buzz("error");
  toast(t()[{ taken: "taken", gone: "gone", limit: "limit", auth: "old" }[e?.error] ?? "fail"]);
}

/* ---------- Booking ---------- */
let slotRun = 0;
async function loadSlots() {
  if (!S.service || !S.day) return;
  const run = ++slotRun;
  try {
    const r = await call("slots", { service: S.service, master: S.master, day: S.day, moving: S.moving });
    if (run !== slotRun) return;
    S.slots = r.slots;
    if (!r.slots.some((x) => x.minute === S.minute)) S.minute = null;
  } catch (e) { if (run !== slotRun) return; S.slots = "error"; explain(e); }
  render();
}
function pick(change) {
  buzz(); Object.assign(S, change);
  if (S.service && S.master && !svc(S.service).masters.includes(S.master)) S.master = null;
  if (!("minute" in change)) { slotRun++; loadSlots(); }
  render();
}
async function confirm() {
  if (S.busy) return;
  const slot = S.slots.find((x) => x.minute === S.minute);
  S.busy = true; render();
  try {
    const moved = !!S.moving;
    const r = await call("book", { service: S.service, master: slot.master, day: S.day, minute: S.minute, moving: S.moving });
    S.cfg.mine = r.mine; S.busy = false;
    Object.assign(S, { service: null, master: null, minute: null, slots: null, moving: 0, tab: 1, board: null });
    render(); scrollTo(0, 0); buzz("success"); done(r, moved);
  } catch (e) { S.busy = false; explain(e); if (e?.error === "taken") { S.minute = null; loadSlots(); } render(); }
}
function bookView() {
  const c = S.cfg, x = t();
  const chips = [null, ...(S.service ? svc(S.service).masters : Object.keys(c.masters))];
  return h("main", {},
    h("div", { class: "cover" }, h("button", { class: "lang", onclick: switchLang }, x.other)),
    h("div", { class: "name" }, h("h1", {}, "Vesna Studio")),
    h("p", { class: "demo" }, x.demo),
    S.moving
      ? [h("h2", {}, x.moving), h("div", { class: "row" }, h("button", { class: "chip", onclick: () => { Object.assign(S, { moving: 0, service: null, minute: null, slots: null, tab: 1 }); render(); } }, x.stop))]
      : [h("h2", {}, x.what), h("div", { class: "services" }, Object.entries(c.services).map(([id, s]) =>
        h("button", { class: "service", "aria-pressed": String(S.service === id), onclick: () => pick({ service: id }) },
          art(id), tick(), h("b", {}, s.name[S.lang]), h("span", {}, `${price(s.price)}, ${s.minutes} ${x.min}`))))],
    h("h2", {}, x.who),
    h("div", { class: "row" }, chips.map((m) => h("button", { class: "chip", "aria-pressed": String(S.master === m), onclick: () => pick({ master: m }) }, m ? c.masters[m][S.lang] : x.any))),
    h("h2", {}, x.day), dayRow(S.day, (d) => pick({ day: d })),
    S.service && [h("h2", {}, x.time), times()]);
}
function dayRow(current, onpick) {
  return h("div", { class: "days" }, S.cfg.days.map((d) =>
    h("button", { class: "date", "aria-pressed": String(d === current), "aria-label": long(d), onclick: () => onpick(d) }, h("small", {}, fmt(d, { weekday: "short" })), h("b", {}, String(+d.slice(6))))));
}
function times() {
  if (S.slots === "error") return h("button", { class: "chip", onclick: loadSlots }, t().retry);
  if (!S.slots) return h("div", { class: "times wait", "aria-busy": "true" }, Array.from({ length: 8 }, () => h("span", { class: "time" })));
  return h("div", { class: "times" }, S.slots.length
    ? S.slots.map((s) => h("button", { class: "time", "aria-pressed": String(S.minute === s.minute), onclick: () => pick({ minute: s.minute }) }, clock(s.minute)))
    : h("p", { class: "note" }, t().full));
}

/* ---------- My bookings ---------- */
function mineView() {
  const x = t(), list = S.cfg.mine;
  return h("main", { class: "flat" }, h("h1", {}, x.mine), list.length
    ? list.map((b, i) => h("article", { class: `ticket${i ? "" : " first"}` },
      h("strong", {}, `${long(b.day)}, ${clock(b.from)}`), h("p", {}, `${svc(b.service).name[S.lang]}, ${S.cfg.masters[b.master][S.lang]}, ${price(svc(b.service).price)}`),
      h("div", { class: "row" }, h("button", { onclick: () => startMove(b) }, x.mv), h("button", { onclick: () => askCancel(b) }, x.cancel))))
    : h("div", { class: "empty" }, art("cut"), h("p", {}, x.none), h("button", { class: "main", onclick: () => go(0) }, x.go)));
}
function startMove(b) {
  Object.assign(S, { moving: b.id, service: b.service, master: null, day: b.day, minute: null, slots: null, tab: 0 });
  render(); scrollTo(0, 0); loadSlots();
}
const askCancel = (b) => sheet(t().sure, `${long(b.day)}, ${clock(b.from)}. ${svc(b.service).name[S.lang]}`, t().yes, async () => {
  try { S.cfg.mine = (await call("cancel", { id: b.id })).mine; buzz("success"); } catch (e) { if (e?.mine) S.cfg.mine = e.mine; explain(e); }
  S.board = null; S.slots = null; loadSlots(); render();
}, t().keep);

/* ---------- Owner ---------- */
async function loadBoard(day) {
  try { S.board = await call("schedule", { day }); } catch (e) { explain(e); S.board = "error"; }
  render();
}
function ownerView() {
  const x = t(), b = S.board;
  if (b === "error") return h("main", { class: "flat" }, h("h1", {}, x.day2), h("p", {}, x.fail), h("button", { class: "main", onclick: () => { S.board = null; render(); loadBoard(S.cfg.days[0]); } }, x.retry));
  if (!b) return h("main", { class: "flat", "aria-busy": "true" }, h("h1", {}, x.day2));
  const visits = b.items.filter((i) => i.kind !== "block");
  const used = visits.reduce((n, i) => n + i.to - i.from, 0) / (3 * 540);
  return h("main", { class: "flat" }, h("h1", {}, x.day2),
    h("div", { class: "sum" }, [[visits.length, x.visits[new Intl.PluralRules(S.lang).select(visits.length)]], [price(visits.reduce((n, i) => n + svc(i.service).price, 0)), x.money], [`${Math.round(used * 100)}%`, x.load]]
      .map(([n, l]) => h("div", {}, h("b", {}, String(n)), h("span", {}, l)))),
    dayRow(b.day, (d) => { buzz(); loadBoard(d); }),
    h("p", { class: "demo", style: { marginTop: "14px" } }, x.hint),
    h("div", { class: "board" }, h("header"), Object.values(S.cfg.masters).map((m) => h("header", {}, m[S.lang])),
      h("div", { class: "hours" }, Array.from({ length: 9 }, (_, i) => h("span", { style: { top: `${i * 86}px` } }, String(10 + i)))),
      Object.keys(S.cfg.masters).map((m) => column(m, b))),
    h("a", { class: "main alt", href: S.cfg.contact, style: { marginTop: "24px" }, onclick: (e) => { e.preventDefault(); tg.openTelegramLink(S.cfg.contact); } }, x.want));
}
function column(m, b) {
  const items = b.items.filter((i) => i.master === m);
  const cells = Array.from({ length: 18 }, (_, i) => {
    const at = 600 + i * 30, off = items.some((x) => x.kind === "block" && x.from === at);
    return h("button", { class: `cell${off ? " off" : ""}`, style: { top: `${i * 43}px` }, disabled: at <= b.now, "aria-pressed": String(off), "aria-label": `${S.cfg.masters[m][S.lang]}, ${clock(at)}`,
      onclick: async () => { buzz(); try { S.board = await call("block", { master: m, day: b.day, minute: at }); } catch (e) { explain(e); } S.slots = null; loadSlots(); render(); } });
  });
  const cards = items.filter((i) => i.kind !== "block").map((i) => {
    const who = i.kind === "client" ? t().you : i.client;
    return h("button", { class: `busy${i.kind === "client" ? " you" : ""}`, style: { top: `${(i.from - 600) / 30 * 43 + 1}px`, height: `${(i.to - i.from) / 30 * 43 - 2}px` },
      onclick: () => sheet(`${clock(i.from)}, ${who}`, `${svc(i.service).name[S.lang]}, ${S.cfg.masters[m][S.lang]}, ${price(svc(i.service).price)}`, i.from > b.now && t().release, async () => {
        try { const r = await call("release", { id: i.id, day: b.day }); S.board = r; S.cfg.mine = r.mine; buzz("success"); } catch (e) { explain(e); }
        S.slots = null; loadSlots(); render();
      }, t().close) }, h("b", {}, who), svc(i.service).name[S.lang]);
  });
  return h("div", { class: "col" }, cells, cards);
}

/* ---------- Layers ---------- */
function layer(el, close) {
  const end = () => { el.remove(); tg.BackButton.hide(); tg.BackButton.offClick(end); removeEventListener("keydown", esc); close?.(); };
  const esc = (e) => e.key === "Escape" && end();
  tg.BackButton.show(); tg.BackButton.onClick(end); addEventListener("keydown", esc);
  document.body.append(el); el.querySelector("button")?.focus({ preventScroll: true });
  return end;
}
function sheet(title, text, action, run, keep) {
  let end;
  const el = h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title, onclick: (e) => e.target === el && end() },
    h("div", {}, h("h2", {}, title), h("p", {}, text),
      action && h("button", { class: "main", onclick: () => { end(); run(); } }, action), h("button", { class: "main quiet", onclick: () => end() }, keep)));
  end = layer(el);
}
function done(r, moved) {
  const x = t(), b = r.booking; let end;
  const el = h("div", { class: "done", role: "dialog", "aria-modal": "true" }, h("div", {}, h("div", { class: "art" }), h("h1", {}, moved ? x.moved : x.done),
    h("p", {}, h("b", {}, `${long(b.day)}, ${clock(b.from)}`), h("br"), `${svc(b.service).name[S.lang]}, ${S.cfg.masters[b.master][S.lang]}`), h("p", {}, r.told ? x.told : x.untold),
    r.told && h("button", { class: "main", onclick: async (e) => { e.target.disabled = true; try { await call("preview", { id: b.id }); toast(x.sent); buzz("success"); } catch (err) { e.target.disabled = false; explain(err); } } }, x.preview),
    h("button", { class: "main alt", onclick: () => { end(); S.tab = 2; S.board = null; render(); loadBoard(b.day); } }, x.owner),
    h("button", { class: "main quiet", onclick: () => end() }, x.close)));
  end = layer(el);
}

/* ---------- Shell ---------- */
function go(tab) {
  buzz(); S.tab = tab; render(); scrollTo(0, 0);
  if (tab === 2) loadBoard(S.board?.day ?? S.cfg.mine[0]?.day ?? S.cfg.days[0]);
}
async function switchLang() {
  try { S.cfg = await call("start", { lang: S.lang === "ru" ? "en" : "ru" }); S.lang = S.cfg.lang; S.board = null; render(); } catch (e) { explain(e); }
}
function render() {
  const x = t(), y = scrollY;
  document.documentElement.lang = S.lang;
  const ready = S.tab === 0 && S.service && S.minute !== null && Array.isArray(S.slots);
  const slot = ready && S.slots.find((s) => s.minute === S.minute);
  root.replaceChildren([bookView, mineView, ownerView][S.tab](), h("div", { class: "dock" },
    slot && h("div", { class: "confirm" }, h("button", { class: "main", onclick: confirm, disabled: S.busy },
      h("span", {}, S.moving ? x.move : x.book, h("small", {}, `${long(S.day)}, ${clock(S.minute)}, ${S.cfg.masters[slot.master][S.lang]}`)), price(svc(S.service).price))),
    h("nav", {}, x.tabs.map((n, i) => h("button", { "aria-current": S.tab === i ? "page" : undefined, onclick: () => go(i) }, n)))));
  scrollTo(0, y);
}
async function start() {
  S.lang = tg?.initDataUnsafe?.user?.language_code?.startsWith("ru") || (!tg?.initData && navigator.language.startsWith("ru")) ? "ru" : "en";
  if (!tg?.initData) return root.replaceChildren(h("div", { class: "load" }, art("cut"), h("h2", {}, t().outside), h("a", { class: "main", href: "https://t.me/vesna_studio_demo_bot" }, t().open)));
  tg.ready(); tg.expand();
  try { tg.setHeaderColor("#fff6e6"); tg.setBackgroundColor("#fff6e6"); tg.setBottomBarColor("#fff6e6"); } catch {}
  root.replaceChildren(h("div", { class: "load", "aria-busy": "true" }, art("cut")));
  try { S.cfg = await call("start"); S.lang = S.cfg.lang; S.day = S.cfg.days[0]; render(); }
  catch (e) { root.replaceChildren(h("div", { class: "load" }, art("cut"), h("h2", {}, e?.error === "auth" ? t().old : t().fail), h("button", { class: "main", onclick: start }, t().retry))); }
}
start();
