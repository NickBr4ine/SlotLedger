import 'reflect-metadata';
import {
  Body, ConflictException, Controller, Delete, Get, HttpCode, Module,
  NotFoundException, Param, Post, Query, Req,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { authentication, type AuthenticatedRequest } from './auth';
import { parseRoom, parseSlot } from './booking';
import { Ledger } from './ledger';

@Controller('bookings')
class BookingsController {
  constructor(private readonly ledger: Ledger) {}

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const booking = this.ledger.reserve(req.owner, parseSlot(body));
    if (!booking) throw new ConflictException('Room already booked during this interval');
    return booking;
  }

  @Get()
  list(@Req() req: AuthenticatedRequest, @Query('room') room: unknown) {
    return this.ledger.list(req.owner, room === undefined ? undefined : parseRoom(room));
  }

  @Delete(':id')
  @HttpCode(204)
  cancel(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    if (!this.ledger.cancel(req.owner, id)) throw new NotFoundException('Booking not found');
  }
}

@Module({ controllers: [BookingsController], providers: [Ledger] })
class AppModule {}

// Parser errors can contain fragments of the submitted body.
function invalidBody(error: { status?: number }, _req: IncomingMessage,
                     res: ServerResponse, _next: () => void) {
  const statusCode = error.status === 413 || error.status === 415 ? error.status : 400;
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ statusCode, message: 'Invalid request body' }));
}

export async function createApp() {
  const authenticate = authentication();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false, abortOnError: false, bodyParser: false,
  });
  app.use(authenticate);
  app.useBodyParser('json', { limit: 4096, inflate: false });
  app.use(invalidBody);
  return app;
}
