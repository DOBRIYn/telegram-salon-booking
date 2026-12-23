import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { getPlatformProxy } from "wrangler";
import { Store } from "../src/store.ts";
import { DAY, toUtc, workDays } from "../src/time.ts";

// Runs the same queries on the real D1 engine (workerd), in memory.
test("queries work on Cloudflare D1", async () => {
  const { env, dispose } = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
  try {
    const sql = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");
    for (const part of sql.split(";").map((x) => x.trim()).filter(Boolean)) await env.DB.prepare(part).run();
    const s = new Store(env.DB);
    const now = Date.UTC(2027, 0, 4, 8);
    const [d1, , d3] = workDays(now) as [string, string, string];
    assert.equal(await s.touch(5e9, "ru", now), "ru");
    const start = toUtc(d3, 1020);
    const [a, b] = await Promise.all([1, 2].map(() => s.book(5e9, "cut", "anna", start, now)));
    assert.equal(a!.id, b!.id);
    assert.equal(await s.book(5e9, "cut", "anna", start + 1, now), null);
    assert.ok((await s.day(5e9, d1)).length > 0);
    assert.equal((await s.claimReminders(start - DAY))[0]!.lang, "ru");
    assert.equal((await s.claimReminders(start - DAY)).length, 0);
    assert.equal((await s.move(5e9, a!.id, "anna", start + 30 * 60_000, now))!.id, a!.id);
    assert.ok(await s.toggleBlock(5e9, "mia", toUtc(d1, 1080)));
    assert.ok(await s.cancel(5e9, a!.id, now));
    await s.cleanup(now + 8 * DAY);
    assert.equal(await env.DB.prepare("SELECT 1 FROM bookings").first(), null);
  } finally { await dispose(); }
});
