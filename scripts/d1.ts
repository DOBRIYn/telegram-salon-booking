import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

/** The small part of the D1 API the bot uses, on top of SQLite built into Node. For tests and local runs. */
export function localDb(path = ":memory:"): D1Database {
  const db = new DatabaseSync(path);
  const ready = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'visitors'").get();
  if (!ready) db.exec(readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8"));
  const prepare = (sql: string, args: any[] = []) => {
    const named = () => Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]));
    const rows = () => (args.length ? db.prepare(sql).all(named()) : db.prepare(sql).all());
    return {
      bind: (...next: any[]) => prepare(sql, next),
      first: async () => rows()[0] ?? null,
      all: async () => ({ results: rows() }),
      run: async () => ({ results: rows() }),
      rows,
    };
  };
  const batch = async (list: { rows(): unknown }[]) => {
    db.exec("BEGIN");
    try {
      const out = list.map((s) => ({ results: s.rows() }));
      db.exec("COMMIT");
      return out;
    } catch (e) { db.exec("ROLLBACK"); throw e; }
  };
  return { prepare, batch } as unknown as D1Database;
}
