import { createApp } from './app';

async function main() {
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port');
  process.umask(0o077);
  const app = await createApp();
  app.enableShutdownHooks();
  await app.listen(port, '127.0.0.1');
  console.log(`SlotLedger listening on ${await app.getUrl()}/bookings`);
}

main().catch((error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error('Port in use. Set PORT to a free port for both the API and the demo.');
  } else {
    console.error('SlotLedger could not start. Check ALICE_TOKEN, BOB_TOKEN, SLOTLEDGER_DB and PORT.');
  }
  process.exitCode = 1;
});
