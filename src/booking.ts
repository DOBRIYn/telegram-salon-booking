import { MAX_BOOKINGS, SERVICES, type MasterId, type ServiceId } from "./salon.ts";
import type { Booking, Store } from "./store.ts";
import { slotStarts, toUtc, workDays } from "./time.ts";

export interface Wish { service: ServiceId; master: MasterId; day: string; minute: number; moving: number }
export type Placed = { booking: Booking } | { error: "taken" | "gone" | "limit" };

/** The one place that decides whether a booking may be made or moved. The chat and the app both use it. */
export async function place(store: Store, user: number, now: number, w: Wish): Promise<Placed> {
  if (!workDays(now).includes(w.day) || !slotStarts(SERVICES[w.service].minutes).includes(w.minute)
    || !SERVICES[w.service].masters.includes(w.master)) return { error: "taken" };
  const start = toUtc(w.day, w.minute);
  if (start <= now) return { error: "taken" };
  const upcoming = await store.upcoming(user, now);
  if (w.moving) {
    if (!upcoming.some((b) => b.id === w.moving && b.service === w.service)) return { error: "gone" };
    const booking = await store.move(user, w.moving, w.master, start, now);
    return booking ? { booking } : { error: "taken" };
  }
  const repeated = upcoming.some((b) => b.master === w.master && b.start_at === start && b.service === w.service);
  if (!repeated && upcoming.length >= MAX_BOOKINGS) return { error: "limit" };
  const booking = await store.book(user, w.service, w.master, start, now);
  return booking ? { booking } : { error: "taken" };
}
