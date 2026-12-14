import { BadRequestException } from '@nestjs/common';

export interface Slot {
  room: string;
  start: string;
  end: string;
}

export interface Booking extends Slot {
  id: string;
}

export function parseRoom(value: unknown): string {
  if (typeof value !== 'string' || value.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    throw new BadRequestException('Use a lowercase room slug of up to 64 characters, e.g. blue-room');
  }
  return value;
}

function parseTime(value: unknown, field: string): string {
  const format = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
  if (typeof value !== 'string' || !format.test(value)) {
    throw new BadRequestException(`${field} must be a UTC timestamp, e.g. 2030-01-10T09:00:00Z`);
  }

  const date = new Date(value);
  // Date can roll impossible dates like February 30 into the next month.
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 19) !== value.slice(0, 19)) {
    throw new BadRequestException(`${field} must be a valid date and time`);
  }
  return date.toISOString();
}

export function parseSlot(body: unknown): Slot {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !['room', 'start', 'end'].includes(key))) {
    throw new BadRequestException('Expected a JSON object with room, start and end');
  }

  const input = body as Record<string, unknown>;
  const room = parseRoom(input.room);
  const start = parseTime(input.start, 'start');
  const end = parseTime(input.end, 'end');
  // Canonical UTC strings sort in time order.
  if (start >= end) throw new BadRequestException('end must be later than start');
  return { room, start, end };
}
