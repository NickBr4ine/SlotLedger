const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { fixture, main, token } = require('./http.cjs');

const slot = {
  room: 'blue-room',
  start: '2030-01-10T09:00:00.001Z',
  end: '2030-01-10T10:00:00.002Z',
};

test('two processes racing over a 1ms overlap persist only the winner across restarts', async t => {
  const { start } = fixture(t);
  const [first, second] = await Promise.all([start(), start()]);
  const later = { ...slot, start: '2030-01-10T10:00:00.001Z', end: '2030-01-10T11:00:00.000Z' };
  const results = await Promise.all([first.alice.reserve(slot), second.bob.reserve(later)]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const winner = results.findIndex(r => r.status === 201);
  const saved = await results[winner].json();
  assert.ok(saved.id);
  assert.deepEqual(saved, { ...[slot, later][winner], id: saved.id });
  const owner = winner === 0 ? 'alice' : 'bob';
  const other = winner === 0 ? 'bob' : 'alice';
  for (const server of [first, second]) {
    assert.deepEqual(await (await server[owner].list()).json(), [saved]);
    assert.deepEqual(await (await server[other].list()).json(), []);
  }
  await Promise.all([first.stop(), second.stop()]);
  const restarted = await start();
  assert.deepEqual(await (await restarted[owner].list()).json(), [saved]);
  assert.equal((await restarted[other].cancel(saved.id)).status, 404);
  assert.equal((await restarted[other].reserve(slot)).status, 409);
  assert.equal((await restarted[owner].cancel(saved.id)).status, 204);
  await restarted.stop();
  const final = await start();
  assert.deepEqual(await (await final[owner].list()).json(), []);
  assert.equal((await final[other].reserve(slot)).status, 201);
});

test('owners can share a boundary but cannot read or cancel each other’s bookings', async t => {
  const { alice, bob } = await fixture(t).start();
  const a = await alice.reserve(slot);
  const b = await bob.reserve({ ...slot, start: slot.end, end: '2030-01-10T10:00:00.003Z' });
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  const first = await a.json();
  const second = await b.json();
  assert.equal((await alice.cancel(second.id)).status, 404);
  assert.equal((await bob.cancel(first.id)).status, 404);
  for (const query of ['', '?room=blue-room']) {
    assert.deepEqual(await (await alice.list(query)).json(), [first]);
    assert.deepEqual(await (await bob.list(query)).json(), [second]);
  }
});

test('all routes reject missing, malformed and unknown credentials without effects', async t => {
  const { alice, withAuth } = await fixture(t).start();
  const saved = await (await alice.reserve(slot)).json();
  for (const auth of [undefined, 'Basic ' + token(), 'Bearer invalid', 'Bearer ' + token()]) {
    const visitor = withAuth(auth);
    assert.equal((await visitor.list()).status, 401);
    assert.equal((await visitor.reserve({ ...slot, room: 'green' })).status, 401);
    assert.equal((await visitor.cancel(saved.id)).status, 401);
  }
  assert.deepEqual(await (await alice.list()).json(), [saved]);
});

test('JSON errors do not echo input and the parser limits request size', async t => {
  const { env, start } = fixture(t);
  const { alice } = await start();
  for (const [body, expected] of [
    ['{"' + env.BOB_TOKEN + '":', 400],
    [' '.repeat(4096) + JSON.stringify(slot), 413],
  ]) {
    const response = await alice.post(body);
    assert.equal(response.status, expected);
    const message = await response.text();
    assert.ok(!message.includes(env.BOB_TOKEN) && !message.includes(env.ALICE_TOKEN));
  }
  assert.deepEqual(await (await alice.list()).json(), []);
});

test('missing, invalid or identical credentials prevent startup without leaking secrets', t => {
  const { env, dir } = fixture(t);
  for (const value of [undefined, 'abc', env.ALICE_TOKEN]) {
    const result = spawnSync(process.execPath, [main], {
      env: { ...env, BOB_TOKEN: value }, cwd: dir, encoding: 'utf8', timeout: 10000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    const logs = result.stdout + result.stderr;
    assert.ok(!logs.includes('SlotLedger listening') && !logs.includes(env.ALICE_TOKEN));
  }
});
