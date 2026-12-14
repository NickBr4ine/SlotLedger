const { randomBytes } = require('node:crypto');
const { writeFileSync } = require('node:fs');

const token = () => randomBytes(32).toString('hex');
try {
  writeFileSync('.env', `ALICE_TOKEN=${token()}\nBOB_TOKEN=${token()}\n`, {
    flag: 'wx', mode: 0o600,
  });
  console.log('Created .env for Alice and Bob. Keep this file private.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Keeping existing .env unchanged.');
}
