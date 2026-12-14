import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Booking, Slot } from './booking';

@Injectable()
export class Ledger {
  private readonly bookings = new Map<string, Booking>();

  reserve(slot: Slot): Booking | undefined {
    // Keep this check and insertion synchronous within the single Node process.
    for (const booked of this.bookings.values()) {
      if (booked.room === slot.room && slot.start < booked.end && booked.start < slot.end) {
        return undefined;
      }
    }

    const booking = { ...slot, id: randomUUID() };
    this.bookings.set(booking.id, booking);
    return booking;
  }

  list(room?: string): Booking[] {
    return [...this.bookings.values()]
      .filter(booking => room === undefined || booking.room === room)
      .sort((a, b) => a.start.localeCompare(b.start));
  }

  cancel(id: string): boolean {
    return this.bookings.delete(id);
  }
}
