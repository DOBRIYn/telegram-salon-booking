import { CLOSE_MINUTE, DAYS_AHEAD, OPEN_MINUTE, STEP_MINUTES, TIME_ZONE, WORK_WEEKDAYS, type Lang } from "./salon.ts";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function local(ms: number) {
  const p = Object.fromEntries(parts.formatToParts(ms).map((x) => [x.type, x.value]));
  return { day: `${p.year}${p.month}${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
}

/** Salon day as YYYYMMDD. */
export const dayOf = (ms: number) => local(ms).day;
export const minuteOf = (ms: number) => local(ms).minute;

const utcMidnight = (day: string) => Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8));

export function addDays(day: string, n: number): string {
  return new Date(utcMidnight(day) + n * DAY).toISOString().slice(0, 10).replaceAll("-", "");
}

/** Salon wall-clock time to UTC. Opening hours never touch the DST switch at night. */
export function toUtc(day: string, minute: number): number {
  const guess = utcMidnight(day) + minute * MINUTE;
  const seen = local(guess);
  return guess - (utcMidnight(seen.day) + seen.minute * MINUTE - guess);
}

/** Working days that can be booked. Today counts until the last slot has started. */
export function workDays(now: number): string[] {
  const today = dayOf(now);
  const days: string[] = [];
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const day = addDays(today, i);
    if (!WORK_WEEKDAYS.includes(new Date(utcMidnight(day)).getUTCDay())) continue;
    if (i === 0 && minuteOf(now) >= CLOSE_MINUTE - STEP_MINUTES) continue;
    days.push(day);
  }
  return days;
}

export function slotStarts(minutes: number): number[] {
  const out: number[] = [];
  for (let m = OPEN_MINUTE; m + minutes <= CLOSE_MINUTE; m += STEP_MINUTES) out.push(m);
  return out;
}

export const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export function dayLabel(day: string, lang: Lang, long = false): string {
  return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-GB", {
    timeZone: "UTC", weekday: "short", day: "numeric", month: long ? "long" : "short",
  }).format(utcMidnight(day)).replace(/\.$/, "");
}
