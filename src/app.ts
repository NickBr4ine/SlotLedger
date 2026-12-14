import 'reflect-metadata';
import {
  Body, ConflictException, Controller, Delete, Get, HttpCode, Module,
  NotFoundException, Param, Post, Query,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { parseRoom, parseSlot } from './booking';
import { Ledger } from './ledger';

@Controller('bookings')
class BookingsController {
  constructor(private readonly ledger: Ledger) {}

  @Post()
  create(@Body() body: unknown) {
    const booking = this.ledger.reserve(parseSlot(body));
    if (!booking) throw new ConflictException('Room already booked during this interval');
    return booking;
  }

  @Get()
  list(@Query('room') room: unknown) {
    return this.ledger.list(room === undefined ? undefined : parseRoom(room));
  }

  @Delete(':id')
  @HttpCode(204)
  cancel(@Param('id') id: string) {
    if (!this.ledger.cancel(id)) throw new NotFoundException('Booking not found');
  }
}

@Module({ controllers: [BookingsController], providers: [Ledger] })
class AppModule {}

export function createApp() {
  return NestFactory.create(AppModule, { logger: false });
}
