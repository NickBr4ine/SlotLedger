import { createApp } from './app';

async function main() {
  const app = await createApp();
  await app.listen(3000, '127.0.0.1');
  console.log('SlotLedger listening on http://127.0.0.1:3000/bookings');
}

void main();
