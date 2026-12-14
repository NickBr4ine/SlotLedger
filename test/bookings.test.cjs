const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createApp } = require('../dist/app');

const at = time => `2030-01-10T${time}:00Z`;
const slot = { room: 'blue-room', start: at('09:00'), end: at('10:00') };

async function setup(t) {
  const app = await createApp();
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = (await app.getUrl()) + '/bookings';

  return {
    reserve: body => fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    list: (query = '') => fetch(url + query),
    cancel: id => fetch(url + '/' + id, { method: 'DELETE' }),
  };
}

test('parallel requests for a room and slot create exactly one booking', async t => {
  const api = await setup(t);
  const responses = await Promise.all([api.reserve(slot), api.reserve(slot)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
  const saved = await responses.find(r => r.status === 201).json();
  assert.ok(saved.id);
  assert.equal(saved.start, '2030-01-10T09:00:00.000Z');
  assert.deepEqual(await (await api.list()).json(), [saved]);
});

test('rejects partial, contained and enclosing conflicts', async t => {
  const api = await setup(t);
  assert.equal((await api.reserve(slot)).status, 201);
  for (const [start, end] of [
    ['08:30', '09:15'], ['09:45', '10:15'], ['09:10', '09:20'], ['08:00', '11:00'],
  ]) {
    const result = await api.reserve({ ...slot, start: at(start), end: at(end) });
    assert.equal(result.status, 409);
  }
});

test('adjacent intervals and different rooms are independent, with sorted filtering', async t => {
  const api = await setup(t);
  for (const booking of [
    slot, { ...slot, room: 'green' },
    { ...slot, start: slot.end, end: at('11:00') },
    { ...slot, start: at('08:00'), end: slot.start },
  ]) {
    assert.equal((await api.reserve(booking)).status, 201);
  }
  const all = await (await api.list()).json();
  assert.equal(all.length, 4);
  const filtered = await (await api.list('?room=blue-room')).json();
  assert.deepEqual(filtered.map(b => b.start.slice(11, 16)), ['08:00', '09:00', '10:00']);
  assert.ok(filtered.every(b => b.room === 'blue-room'));
  assert.equal((await api.list('?room=BLUE')).status, 400);
});

test('cancel frees the slot and a second cancellation returns 404', async t => {
  const api = await setup(t);
  const saved = await (await api.reserve(slot)).json();
  const result = await api.cancel(saved.id);
  assert.equal(result.status, 204);
  assert.equal(await result.text(), '');
  assert.equal((await api.cancel(saved.id)).status, 404);
  assert.equal((await api.reserve(slot)).status, 201);
});

test('rejects malformed slots without modifying the ledger', async t => {
  const api = await setup(t);
  for (const body of [
    {}, [], { ...slot, extra: true }, { ...slot, room: 'blue room' },
    { ...slot, room: 1 }, { ...slot, room: 'a'.repeat(65) },
    { ...slot, end: slot.start }, { ...slot, end: at('08:00') },
    { ...slot, start: '2030-01-10T09:00:00' }, { ...slot, end: '2030-02-30T10:00:00Z' },
    { ...slot, end: '2030-01-10T24:00:00Z' }, { ...slot, end: 'not a date' },
  ]) {
    assert.equal((await api.reserve(body)).status, 400, JSON.stringify(body));
  }
  assert.deepEqual(await (await api.list()).json(), []);
});
