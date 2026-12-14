const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const main = require.resolve('../dist/main.js');
const token = () => randomBytes(32).toString('hex');

function client(url, authorization) {
  const headers = authorization ? { Authorization: authorization } : {};
  const request = (path, options) =>
    fetch(url + path, { headers, signal: AbortSignal.timeout(8000), ...options });
  const post = body => request('', {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body,
  });
  return {
    post,
    reserve: body => post(JSON.stringify(body)),
    list: (query = '') => request(query),
    cancel: id => request('/' + id, { method: 'DELETE' }),
  };
}

// Every process in one fixture shares only the credentials and database of that test.
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'slotledger-http-'));
  const env = {
    ...process.env, PORT: '0', SLOTLEDGER_DB: join(dir, 'test.sqlite'),
    ALICE_TOKEN: token(), BOB_TOKEN: token(),
  };
  const stops = [];
  let logs = '';
  t.after(async () => {
    await Promise.all(stops.map(stop => stop()));
    rmSync(dir, { recursive: true, force: true });
    assert.ok(!logs.includes(env.ALICE_TOKEN) && !logs.includes(env.BOB_TOKEN),
      'application logs exposed a credential');
  });

  async function start() {
    const child = spawn(process.execPath, [main], { env, cwd: dir });
    const closed = new Promise(resolve => child.once('close', resolve));
    async function stop() {
      if (child.exitCode === null && !child.signalCode) child.kill();
      const force = setTimeout(() => child.kill('SIGKILL'), 3000);
      await closed;
      clearTimeout(force);
    }
    stops.push(stop);
    child.stderr.on('data', chunk => { logs += chunk; });
    let output = '';
    const url = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('API startup timeout')), 10000);
      child.once('error', reject);
      child.once('close', code => {
        clearTimeout(timeout);
        reject(new Error('API exited before listening, code ' + code));
      });
      child.stdout.on('data', chunk => {
        output += chunk;
        logs += chunk;
        const match = output.match(/SlotLedger listening on (http:\/\/127\.0\.0\.1:\d+\/bookings)/);
        if (match) {
          clearTimeout(timeout);
          resolve(match[1]);
        }
      });
    });
    return {
      alice: client(url, 'Bearer ' + env.ALICE_TOKEN),
      bob: client(url, 'Bearer ' + env.BOB_TOKEN),
      withAuth: auth => client(url, auth),
      stop,
    };
  }
  return { start, env, dir };
}

module.exports = { fixture, main, token };
