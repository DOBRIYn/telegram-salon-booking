export type Lang = "ru" | "en";
export type ServiceId = "cut" | "color" | "nails" | "brows";
export type MasterId = "anna" | "lena" | "mia";
type Names = Record<Lang, string>;

export const SERVICES: Record<ServiceId, { name: Names; minutes: number; price: number; masters: MasterId[] }> = {
  cut: { name: { ru: "Стрижка", en: "Haircut" }, minutes: 60, price: 45, masters: ["anna", "lena"] },
  color: { name: { ru: "Окрашивание", en: "Colouring" }, minutes: 150, price: 110, masters: ["anna", "lena"] },
  nails: { name: { ru: "Маникюр", en: "Manicure" }, minutes: 90, price: 40, masters: ["mia"] },
  brows: { name: { ru: "Брови", en: "Brows" }, minutes: 30, price: 20, masters: ["lena", "mia"] },
};

export const MASTERS: Record<MasterId, Names> = {
  anna: { ru: "Анна", en: "Anna" },
  lena: { ru: "Лена", en: "Lena" },
  mia: { ru: "Мия", en: "Mia" },
};

export const TIME_ZONE = "Europe/Berlin";
export const OPEN_MINUTE = 10 * 60;
export const CLOSE_MINUTE = 19 * 60;
export const STEP_MINUTES = 30;
export const WORK_WEEKDAYS = [2, 3, 4, 5, 6]; // Tue–Sat
export const DAYS_AHEAD = 6;
export const MAX_BOOKINGS = 5;

export const isService = (s: string): s is ServiceId => Object.hasOwn(SERVICES, s);
export const isMaster = (s: string): s is MasterId => Object.hasOwn(MASTERS, s);

/** Fictional clients: stored by their English name. */
const CLIENTS_RU: Record<string, string> = {
  Olga: "Ольга", Nika: "Ника", Sofia: "София", Eva: "Ева", Marta: "Марта", Alina: "Алина", Vera: "Вера", Nora: "Нора", Kira: "Кира", Lia: "Лия",
};
export const clientName = (name: string, lang: Lang) => (lang === "ru" ? CLIENTS_RU[name] ?? name : name);
