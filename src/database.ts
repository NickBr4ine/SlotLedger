import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Epoch milliseconds from 0000-01-01 through 9999-12-31 (four-digit UTC years).
const schemaV1 = `
  CREATE TABLE bookings (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL CHECK (owner IN ('alice', 'bob')),
    room TEXT NOT NULL CHECK (
      length(room) BETWEEN 1 AND 64 AND instr(room, char(0)) = 0 AND
      room NOT GLOB '*[^a-z0-9-]*' AND room NOT LIKE '-%' AND
      room NOT LIKE '%-' AND room NOT LIKE '%--%'
    ),
    start_ms INTEGER NOT NULL CHECK (start_ms >= -62167219200000),
    end_ms INTEGER NOT NULL CHECK (end_ms <= 253402300799999),
    CHECK (start_ms < end_ms)
  ) STRICT;

  CREATE INDEX bookings_room_start ON bookings(room, start_ms);
  CREATE INDEX bookings_owner_start ON bookings(owner, start_ms);

  -- The trigger and insert run under the same SQLite write lock, across processes.
  CREATE TRIGGER prevent_overlap BEFORE INSERT ON bookings
  WHEN EXISTS (
    SELECT 1 FROM bookings
    WHERE room = NEW.room AND start_ms < NEW.end_ms AND NEW.start_ms < end_ms
  )
  BEGIN
    SELECT RAISE(ABORT, 'booking_overlap');
  END;

  CREATE TRIGGER prevent_changes BEFORE UPDATE ON bookings
  BEGIN
    SELECT RAISE(ABORT, 'booking_immutable');
  END;

  PRAGMA user_version = 1;
`;

export function openDatabase(): DatabaseSync {
  const path = process.env.SLOTLEDGER_DB ?? './slotledger.sqlite';
  if (!path.trim() || path.trim() === ':memory:' || /^file:/i.test(path)) {
    throw new Error('SLOTLEDGER_DB must be a local file path');
  }

  const db = new DatabaseSync(resolve(path));
  try {
    // Serialize the version check and migration even on simultaneous first starts.
    db.exec('PRAGMA busy_timeout = 2000; BEGIN IMMEDIATE');
    const version = db.prepare('PRAGMA user_version').get()?.user_version;
    if (version === 0) db.exec(schemaV1);
    else if (version !== 1) throw new Error('Unsupported database schema version');
    db.exec('COMMIT');
    return db;
  } catch (error) {
    db.close(); // Closing rolls back any open transaction.
    throw error;
  }
}
