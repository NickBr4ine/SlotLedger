import { Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Booking, Slot } from './booking';
import { openDatabase } from './database';

// SQLite extended result codes retain the primary code in the low byte.
function query<T>(operation: () => T): T {
  try {
    return operation();
  } catch (error) {
    if (error instanceof Error && 'errcode' in error && typeof error.errcode === 'number') {
      const code = error.errcode & 0xff;
      if (code === 5 || code === 6) { // SQLITE_BUSY or SQLITE_LOCKED
        throw new ServiceUnavailableException('Database busy');
      }
    }
    throw error;
  }
}

@Injectable()
export class Ledger implements OnModuleDestroy {
  private readonly db = openDatabase();

  onModuleDestroy(): void {
    this.db.close();
  }

  reserve(owner: string, slot: Slot): Booking | undefined {
    const id = randomUUID();
    try {
      query(() => this.db.prepare(`
        INSERT INTO bookings (id, owner, room, start_ms, end_ms) VALUES (?, ?, ?, ?, ?)
      `).run(id, owner, slot.room, Date.parse(slot.start), Date.parse(slot.end)));
      return { ...slot, id };
    } catch (error) {
      if (error instanceof Error && 'errcode' in error && error.errcode === 1811 &&
          error.message === 'booking_overlap') return undefined; // SQLITE_CONSTRAINT_TRIGGER
      throw error;
    }
  }

  list(owner: string, room?: string): Booking[] {
    const rows = query(() => this.db.prepare(`
      SELECT id, room, start_ms, end_ms FROM bookings
      WHERE owner = ? AND (? IS NULL OR room = ?) ORDER BY start_ms, rowid
    `).all(owner, room ?? null, room ?? null));
    return rows.map(row => ({
      id: String(row.id),
      room: String(row.room),
      start: new Date(Number(row.start_ms)).toISOString(),
      end: new Date(Number(row.end_ms)).toISOString(),
    }));
  }

  cancel(owner: string, id: string): boolean {
    return query(() => this.db.prepare(
      'DELETE FROM bookings WHERE owner = ? AND id = ?',
    ).run(owner, id).changes === 1);
  }
}
