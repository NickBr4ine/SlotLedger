const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { ALICE_TOKEN: alice, BOB_TOKEN: bob, PORT = '3000' } = process.env;
const url = `http://127.0.0.1:${Number(PORT)}/bookings`;
const room = 'demo-' + randomUUID();
const slot = { room, start: '2030-01-10T09:00:00Z', end: '2030-01-10T10:00:00Z' };

async function request(user, method, path, expected) {
  const key = { alice, bob }[user];
  const response = await fetch(url + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: {
      'Content-Type': 'application/json',
      ...(key && { Authorization: 'Bearer ' + key }),
    },
    body: method === 'POST' ? JSON.stringify(slot) : undefined,
  });
  console.log(user, method, '/bookings' + path, response.status);
  assert.equal(response.status, expected);
  if (response.status !== 204) return response.json();
}

async function demo() {
  await request('guest', 'GET', '', 401);
  const saved = await request('alice', 'POST', '', 201);
  console.log(saved);
  const filter = '?room=' + room;
  assert.deepEqual(await request('alice', 'GET', filter, 200), [saved]);
  assert.deepEqual(await request('bob', 'GET', filter, 200), []);
  await request('bob', 'DELETE', '/' + saved.id, 404);
  await request('bob', 'POST', '', 409);
  await request('alice', 'DELETE', '/' + saved.id, 204);
  assert.deepEqual(await request('alice', 'GET', filter, 200), []);
}

demo().catch(() => {
  console.error('Demo failed. Check that the API is running with the same port and credentials.');
  process.exitCode = 1;
});
