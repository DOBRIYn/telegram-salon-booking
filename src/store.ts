import { MASTERS, SERVICES, STEP_MINUTES, type Lang, type MasterId, type ServiceId } from "./salon.ts";
import { DAY, HOUR, MINUTE, slotStarts, toUtc } from "./time.ts";

export interface Booking {
  id: number;
  visitor_id: number;
  kind: "client" | "sample" | "block";
  service: ServiceId;
  master: MasterId;
  client: string;
  start_at: number;
  end_at: number;
  active: number;
}

// Overlap check for one master inside one sandbox. ?1 visitor, ?2 master, ?3 start, ?4 end.
const TAKEN = `SELECT 1 FROM bookings b WHERE b.visitor_id = ?1 AND b.master = ?2
  AND b.active = 1 AND b.start_at < ?4 AND b.end_at > ?3`;

const SAMPLES: [MasterId, ServiceId, number, string][][] = [
  [["anna", "color", 600, "Olga"], ["lena", "brows", 720, "Nika"], ["mia", "nails", 840, "Sofia"]],
  [["anna", "cut", 690, "Eva"], ["lena", "cut", 600, "Marta"], ["mia", "nails", 600, "Alina"], ["lena", "color", 900, "Vera"]],
  [["lena", "cut", 780, "Nora"], ["mia", "brows", 660, "Kira"], ["anna", "color", 840, "Lia"]],
];

/** All reads and writes. Every visitor query is scoped to that visitor's sandbox. */
export class Store {
  private db: D1Database;
  constructor(db: D1Database) { this.db = db; }

  /** Registers activity and returns the visitor's language. */
  async touch(visitor: number, fallback: Lang, now: number): Promise<Lang> {
    const row = await this.db.prepare(
      `INSERT INTO visitors (id, lang, touched_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (id) DO UPDATE SET touched_at = ?3 RETURNING lang`,
    ).bind(visitor, fallback, now).first<{ lang: Lang }>();
    return row?.lang ?? fallback;
  }

  async setLang(visitor: number, lang: Lang) {
    await this.db.prepare("UPDATE visitors SET lang = ?2 WHERE id = ?1").bind(visitor, lang).run();
  }

  /** Fills a day with fictional bookings once, so the schedule looks alive. */
  async seed(visitor: number, day: string) {
    const first = await this.db.prepare(
      "INSERT OR IGNORE INTO seeded_days (visitor_id, day) VALUES (?1, ?2) RETURNING day",
    ).bind(visitor, day).first();
    if (!first) return;
    const set = SAMPLES[Number(day) % SAMPLES.length]!;
    await this.db.batch(set.map(([master, service, minute, client]) => {
      const start = toUtc(day, minute);
      return this.insert(visitor, "sample", service, master, start, start + SERVICES[service].minutes * MINUTE, client);
    }));
  }

  private insert(visitor: number, kind: Booking["kind"], service: string, master: MasterId,
    start: number, end: number, client = "", skip24 = 0, skip2 = 0) {
    return this.db.prepare(
      `INSERT INTO bookings (visitor_id, kind, service, master, start_at, end_at, client, reminded_24h, reminded_2h)
       SELECT ?1, ?5, ?6, ?2, ?3, ?4, ?7, ?8, ?9 WHERE NOT EXISTS (${TAKEN}) RETURNING *`,
    ).bind(visitor, master, start, end, kind, service, client, skip24, skip2);
  }

  async day(visitor: number, day: string): Promise<Booking[]> {
    await this.seed(visitor, day);
    const start = toUtc(day, 0);
    const { results } = await this.db.prepare(
      `SELECT * FROM bookings WHERE visitor_id = ?1 AND active = 1 AND start_at >= ?2 AND start_at < ?3
       ORDER BY start_at, master`,
    ).bind(visitor, start, start + DAY).all<Booking>();
    return results;
  }

  /** Free start minutes mapped to the masters who can take them. */
  async free(visitor: number, service: ServiceId, masters: MasterId[], day: string, now: number, ignore = 0) {
    const busy = (await this.day(visitor, day)).filter((b) => b.id !== ignore);
    const { minutes } = SERVICES[service];
    const out = new Map<number, MasterId[]>();
    for (const minute of slotStarts(minutes)) {
      const start = toUtc(day, minute);
      const end = start + minutes * MINUTE;
      if (start <= now) continue;
      const who = masters.filter((m) => !busy.some((b) => b.master === m && b.start_at < end && b.end_at > start));
      if (who.length) out.set(minute, who);
    }
    return out;
  }

  /** Books atomically. A repeated tap returns the booking that already exists. Null means the slot is gone. */
  async book(visitor: number, service: ServiceId, master: MasterId, start: number, now: number): Promise<Booking | null> {
    const end = start + SERVICES[service].minutes * MINUTE;
    const made = await this.insert(visitor, "client", service, master, start, end, "",
      start - now <= DAY ? 1 : 0, start - now <= 2 * HOUR ? 1 : 0).first<Booking>();
    return made ?? this.db.prepare(
      `SELECT * FROM bookings WHERE visitor_id = ?1 AND master = ?2 AND start_at = ?3 AND service = ?4
       AND kind = 'client' AND active = 1`,
    ).bind(visitor, master, start, service).first<Booking>();
  }

  async move(visitor: number, id: number, master: MasterId, start: number, now: number): Promise<Booking | null> {
    const old = await this.mine(visitor, id, now);
    if (!old) return null;
    const end = start + SERVICES[old.service].minutes * MINUTE;
    return this.db.prepare(
      `UPDATE bookings SET master = ?2, start_at = ?3, end_at = ?4, reminded_24h = ?6, reminded_2h = ?7
       WHERE id = ?5 AND visitor_id = ?1 AND kind = 'client' AND active = 1
       AND NOT EXISTS (${TAKEN} AND b.id != ?5) RETURNING *`,
    ).bind(visitor, master, start, end, id, start - now <= DAY ? 1 : 0, start - now <= 2 * HOUR ? 1 : 0).first<Booking>();
  }

  /** Upcoming bookings made by the visitor. */
  async upcoming(visitor: number, now: number): Promise<Booking[]> {
    const { results } = await this.db.prepare(
      `SELECT * FROM bookings WHERE visitor_id = ?1 AND kind = 'client' AND active = 1 AND start_at > ?2 ORDER BY start_at`,
    ).bind(visitor, now).all<Booking>();
    return results;
  }

  async mine(visitor: number, id: number, now: number): Promise<Booking | null> {
    return (await this.upcoming(visitor, now)).find((b) => b.id === id) ?? null;
  }

  async newest(visitor: number, now: number): Promise<Booking | null> {
    return (await this.upcoming(visitor, now)).sort((a, b) => b.id - a.id)[0] ?? null;
  }

  /** Cancels a client or sample booking. Null when it is already gone. */
  async cancel(visitor: number, id: number, now: number): Promise<Booking | null> {
    return this.db.prepare(
      `UPDATE bookings SET active = 0 WHERE id = ?2 AND visitor_id = ?1 AND kind != 'block' AND active = 1
       AND start_at > ?3 RETURNING *`,
    ).bind(visitor, id, now).first<Booking>();
  }

  /** Closes a half-hour slot, or opens it again. False when a booking is in the way. */
  async toggleBlock(visitor: number, master: MasterId, start: number): Promise<boolean> {
    const opened = await this.db.prepare(
      `UPDATE bookings SET active = 0 WHERE visitor_id = ?1 AND master = ?2 AND start_at = ?3
       AND kind = 'block' AND active = 1 RETURNING id`,
    ).bind(visitor, master, start).first();
    if (opened) return true;
    return !!(await this.insert(visitor, "block", "", master, start, start + STEP_MINUTES * MINUTE).first());
  }

  /** Claims due reminders, so overlapping cron runs never send one twice. */
  async claimReminders(now: number): Promise<{ booking: Booking; lang: Lang; hours: 24 | 2 }[]> {
    const out: { booking: Booking; lang: Lang; hours: 24 | 2 }[] = [];
    for (const [hours, column, from] of [[24, "reminded_24h", 2 * HOUR], [2, "reminded_2h", 0]] as const) {
      const { results } = await this.db.prepare(
        `UPDATE bookings SET ${column} = 1 WHERE id IN (
           SELECT id FROM bookings WHERE kind = 'client' AND active = 1 AND ${column} = 0
           AND start_at > ?1 AND start_at <= ?2 ORDER BY start_at LIMIT 20)
         RETURNING *, (SELECT lang FROM visitors v WHERE v.id = visitor_id) AS lang`,
      ).bind(now + from, now + hours * HOUR).all<Booking & { lang: Lang | null }>();
      for (const row of results) out.push({ booking: row, lang: row.lang ?? "en", hours });
    }
    return out;
  }

  async releaseReminder(id: number, hours: 24 | 2) {
    await this.db.prepare(`UPDATE bookings SET reminded_${hours}h = 0 WHERE id = ?1`).bind(id).run();
  }

  /** Deletes everything about visitors who have been away for seven days. */
  async cleanup(now: number) {
    const old = "(SELECT id FROM visitors WHERE touched_at < ?1)";
    const limit = now - 7 * DAY;
    await this.db.batch([
      this.db.prepare(`DELETE FROM bookings WHERE visitor_id IN ${old}`).bind(limit),
      this.db.prepare(`DELETE FROM seeded_days WHERE visitor_id IN ${old}`).bind(limit),
      this.db.prepare("DELETE FROM visitors WHERE touched_at < ?1").bind(limit),
    ]);
  }
}

export const masterIds = Object.keys(MASTERS) as MasterId[];
