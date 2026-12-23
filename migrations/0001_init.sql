CREATE TABLE visitors (
  id INTEGER PRIMARY KEY,           -- Telegram user ID
  lang TEXT NOT NULL DEFAULT 'en',
  touched_at INTEGER NOT NULL
);

-- One table for everything that takes up a master's time.
CREATE TABLE bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id INTEGER NOT NULL,      -- sandbox owner
  kind TEXT NOT NULL,               -- client | sample | block
  service TEXT NOT NULL,
  master TEXT NOT NULL,
  client TEXT NOT NULL DEFAULT '',  -- fictional name, samples only
  start_at INTEGER NOT NULL,        -- UTC, ms
  end_at INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  reminded_24h INTEGER NOT NULL DEFAULT 0,
  reminded_2h INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX bookings_sandbox ON bookings (visitor_id, active, start_at);
CREATE INDEX bookings_due ON bookings (kind, active, start_at);

-- Days already filled with sample bookings.
CREATE TABLE seeded_days (
  visitor_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY (visitor_id, day)
);
