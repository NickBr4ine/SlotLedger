const assert = require('node:assert/strict');
const { copyFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { openDatabase } = require('../dist/database');
const { fixture } = require('./http.cjs');

const slot = { room: 'blue-room', start: '2030-01-10T09:00:00.000Z', end: '2030-01-10T10:00:00.000Z' };

test('v1 enforces its own constraints and preserves data on reopen or incompatible version', t => {
  const { env } = fixture(t);
  const prior = process.env.SLOTLEDGER_DB;
  process.env.SLOTLEDGER_DB = env.SLOTLEDGER_DB;
  t.after(() => {
    if (prior === undefined) delete process.env.SLOTLEDGER_DB;
    else process.env.SLOTLEDGER_DB = prior;
  });
  const db = openDatabase();
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
    const insert = db.prepare('INSERT INTO bookings (id, owner, room, start_ms, end_ms) VALUES (?, ?, ?, ?, ?)');
    insert.run('one', 'alice', 'room-1', 100, 200);
    assert.throws(() => insert.run('two', 'bob', 'room-1', 199, 210), /booking_overlap/);
    insert.run('two', 'bob', 'room-1', 200, 201);
    assert.throws(() => db.exec("UPDATE bookings SET start_ms = 150 WHERE id = 'two'"), /booking_immutable/);
    for (const params of [['bob', 'bad--room', 1, 2], ['eve', 'red', 1, 2], ['alice', 'red', 1, 1]]) {
      assert.throws(() => insert.run('bad', ...params), /CHECK/);
    }
  } finally {
    db.close();
  }
  const reopened = openDatabase();
  assert.equal(reopened.prepare('SELECT count(*) AS n FROM bookings').get().n, 2);
  reopened.exec('PRAGMA user_version = 2');
  reopened.close();
  assert.throws(openDatabase, /Unsupported/);
  const check = new DatabaseSync(env.SLOTLEDGER_DB);
  assert.equal(check.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(check.prepare('SELECT count(*) AS n FROM bookings').get().n, 2);
  check.close();
});

test('a held write lock returns 503 without a partial booking, retry succeeds', async t => {
  const { env, start } = fixture(t);
  const { alice } = await start();
  const db = new DatabaseSync(env.SLOTLEDGER_DB);
  try {
    db.exec('BEGIN IMMEDIATE');
    const response = await alice.reserve(slot);
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /sqlite|INSERT|stack/i);
  } finally {
    db.close();
  }
  assert.deepEqual(await (await alice.list()).json(), []);
  assert.equal((await alice.reserve(slot)).status, 201);
});

test('an offline snapshot restored to a new file retains owner and conflict checks', async t => {
  const { dir, env, start } = fixture(t);
  const original = await start();
  const saved = await (await original.alice.reserve(slot)).json();
  assert.ok(saved.id);
  await original.stop();
  const backup = join(dir, 'backup.sqlite');
  copyFileSync(env.SLOTLEDGER_DB, backup);
  env.SLOTLEDGER_DB = join(dir, 'restored.sqlite');
  copyFileSync(backup, env.SLOTLEDGER_DB);
  const restored = await start();
  assert.deepEqual(await (await restored.alice.list()).json(), [saved]);
  assert.deepEqual(await (await restored.bob.list()).json(), []);
  assert.equal((await restored.bob.reserve(slot)).status, 409);
});
