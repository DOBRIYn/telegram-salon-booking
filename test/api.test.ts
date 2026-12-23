import assert from "node:assert/strict";
import { test } from "node:test";
import { localDb } from "../scripts/d1.ts";
import { api } from "../src/api.ts";
import { sign } from "../src/auth.ts";
import { Store } from "../src/store.ts";
import { DAY, workDays } from "../src/time.ts";

const NOW = Date.UTC(2027, 0, 4, 8);
const TOKEN = "1:test";
const [D1, D2] = workDays(NOW) as [string, string];

async function launch(id: number, at = NOW, token = TOKEN) {
  const p = new URLSearchParams({ auth_date: String(at / 1000), user: JSON.stringify({ id, language_code: "ru" }) });
  p.set("hash", await sign(p, token));
  return p.toString();
}
function setup() {
  const store = new Store(localDb());
  const sent: string[] = [];
  const raw = async (path: string, body: string, init: string) => {
    const r = await api(new Request(`https://x/api/${path}`, { method: "POST", headers: { "x-init-data": init }, body }),
      { store, token: TOKEN, contactUrl: "https://example.com", now: NOW, notify: async (_b, _l, kind) => { sent.push(kind); return true; } });
    return { status: r.status, data: (await r.json()) as any };
  };
  return { sent, raw, call: async (path: string, body: object = {}, id = 7) => raw(path, JSON.stringify(body), await launch(id)) };
}

test("rejects forged, foreign, stale and missing launch data", async () => {
  const s = setup();
  const good = await launch(7);
  assert.equal((await s.raw("start", "{}", good)).status, 200);
  for (const bad of ["", "hash=", good.replace("%3A7", "%3A8"), await launch(7, NOW, "2:other"), await launch(7, NOW - DAY - 1000)]) {
    assert.equal((await s.raw("start", "{}", bad)).status, 401);
  }
});

test("books, moves and cancels", async () => {
  const s = setup();
  const { data } = await s.call("slots", { service: "cut", day: D1 });
  assert.ok(data.slots.length > 5);
  const booked = await s.call("book", { service: "cut", master: "anna", day: D1, minute: 1020 });
  assert.equal(booked.status, 200);
  const id = booked.data.booking.id;
  assert.equal((await s.call("book", { service: "cut", master: "anna", day: D1, minute: 1050 })).data.error, "taken");
  const moved = await s.call("book", { service: "cut", master: "lena", day: D2, minute: 1080, moving: id });
  assert.deepEqual([moved.data.booking.id, moved.data.booking.day, moved.data.mine.length], [id, D2, 1]);
  assert.equal((await s.call("preview", { id })).data.told, true);
  assert.equal((await s.call("cancel", { id })).data.mine.length, 0);
  assert.equal((await s.call("cancel", { id })).status, 409);
  assert.deepEqual(s.sent, ["booked", "moved", "preview"]);
});

test("owner closes time and cancels bookings, only in their own salon", async () => {
  const s = setup();
  const { data } = await s.call("book", { service: "cut", master: "anna", day: D1, minute: 1020 });
  const id = data.booking.id;
  assert.equal((await s.call("release", { id, day: D1 }, 9)).status, 409);
  assert.equal((await s.call("preview", { id }, 9)).status, 409);
  assert.equal((await s.call("block", { master: "anna", day: D1, minute: 1020 })).status, 409);
  const closed = await s.call("block", { master: "anna", day: D1, minute: 1080 });
  assert.ok(closed.data.items.some((i: any) => i.kind === "block" && i.from === 1080));
  assert.equal((await s.call("release", { id, day: D1 })).data.mine.length, 0);
});

test("bad input never breaks the server", async () => {
  const s = setup();
  for (const body of ["", "null", "[]", "1", '{"service":"__proto__","day":{}}', '{"service":"cut","master":"mia","day":"20270105","minute":1e99}']) {
    for (const path of ["start", "slots", "book", "cancel", "preview", "schedule", "block", "release", "nope"]) {
      const { status } = await s.raw(path, body, await launch(7));
      assert.ok(status < 500, `${path} ${body}`);
      if (path === "book") assert.ok(status >= 400);
    }
  }
});
