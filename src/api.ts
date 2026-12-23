import { verify } from "./auth.ts";
import { place } from "./booking.ts";
import { clientName, isMaster, isService, MASTERS, SERVICES, type Lang } from "./salon.ts";
import type { Booking, Store } from "./store.ts";
import { dayOf, minuteOf, slotStarts, toUtc, workDays } from "./time.ts";

export interface ApiOptions {
  store: Store;
  token: string;
  contactUrl: string;
  now: number;
  /** Sends the chat message that follows a booking. */
  notify: (b: Booking, lang: Lang, kind: "booked" | "moved" | "preview") => Promise<boolean>;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

const view = (b: Booking, lang: Lang) => ({
  id: b.id, kind: b.kind, service: b.service, master: b.master, day: dayOf(b.start_at),
  from: minuteOf(b.start_at), to: minuteOf(b.end_at), client: clientName(b.client, lang),
});

/** JSON API of the Mini App. Every call is signed by Telegram and stays inside the caller's sandbox. */
export async function api(request: Request, o: ApiOptions): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  const user = await verify(request.headers.get("x-init-data") ?? "", o.token, o.now);
  if (!user) return json({ error: "auth" }, 401);
  const raw = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object") return json({ error: "input" }, 400);
  const p = raw as Record<string, unknown>;

  const { store, now } = o;
  let lang = await store.touch(user.id, user.language_code?.startsWith("ru") ? "ru" : "en", now);
  const days = workDays(now);
  const service = typeof p.service === "string" && isService(p.service) ? p.service : null;
  const master = typeof p.master === "string" && isMaster(p.master) ? p.master : null;
  const day = typeof p.day === "string" && days.includes(p.day) ? p.day : null;
  const id = Number.isSafeInteger(p.id) ? (p.id as number) : 0;
  const minute = Number.isSafeInteger(p.minute) ? (p.minute as number) : -1;
  const moving = Number.isSafeInteger(p.moving) ? (p.moving as number) : 0;
  const mine = async () => (await store.upcoming(user.id, now)).map((b) => view(b, lang));
  const schedule = async (d: string) => ({ day: d, now: dayOf(now) === d ? minuteOf(now) : 0, items: (await store.day(user.id, d)).map((b) => view(b, lang)) });

  switch (new URL(request.url).pathname) {
    case "/api/start":
      if (p.lang === "ru" || p.lang === "en") await store.setLang(user.id, (lang = p.lang));
      return json({ lang, services: SERVICES, masters: MASTERS, days, contact: o.contactUrl, mine: await mine() });

    case "/api/slots": {
      if (!service || !day) return json({ error: "input" }, 400);
      const who = SERVICES[service].masters.filter((m) => !master || m === master);
      const free = await store.free(user.id, service, who, day, now, moving);
      return json({ slots: [...free].map(([at, masters]) => ({ minute: at, master: masters[0] })) });
    }
    case "/api/book": {
      if (!service || !master || !day) return json({ error: "input" }, 400);
      const placed = await place(store, user.id, now, { service, master, day, minute, moving });
      if ("error" in placed) return json({ error: placed.error }, 409);
      const told = await o.notify(placed.booking, lang, moving ? "moved" : "booked");
      return json({ booking: view(placed.booking, lang), told, mine: await mine() });
    }
    case "/api/cancel":
      return (await store.mine(user.id, id, now)) && (await store.cancel(user.id, id, now))
        ? json({ mine: await mine() }) : json({ error: "gone", mine: await mine() }, 409);

    case "/api/preview": {
      const b = await store.mine(user.id, id, now);
      if (!b) return json({ error: "gone" }, 409);
      return json({ told: await o.notify(b, lang, "preview") });
    }
    case "/api/schedule":
      return day ? json(await schedule(day)) : json({ error: "input" }, 400);

    case "/api/block": {
      if (!master || !day || !slotStarts(30).includes(minute) || toUtc(day, minute) <= now) return json({ error: "input" }, 400);
      const ok = await store.toggleBlock(user.id, master, toUtc(day, minute));
      return json({ ...(await schedule(day)), error: ok ? undefined : "taken" }, ok ? 200 : 409);
    }
    case "/api/release": {
      if (!day) return json({ error: "input" }, 400);
      const gone = !(await store.cancel(user.id, id, now));
      return json({ ...(await schedule(day)), mine: await mine(), error: gone ? "gone" : undefined }, gone ? 409 : 200);
    }
  }
  return json({ error: "path" }, 404);
}
