import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface AuthenticatedRequest extends IncomingMessage {
  owner: 'alice' | 'bob';
}

export function authentication() {
  const { ALICE_TOKEN: alice, BOB_TOKEN: bob } = process.env;
  const valid = /^[a-f0-9]{64}$/;
  if (!alice || !bob || alice === bob || !valid.test(alice) || !valid.test(bob)) {
    throw new Error('Set two distinct 64-character lowercase hex tokens for Alice and Bob');
  }
  const aliceKey = Buffer.from(alice);
  const bobKey = Buffer.from(bob);

  return (req: AuthenticatedRequest, res: ServerResponse, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization ?? '')?.[1];
    if (token) {
      const key = Buffer.from(token);
      const isAlice = timingSafeEqual(key, aliceKey);
      const isBob = timingSafeEqual(key, bobKey);
      if (isAlice || isBob) {
        req.owner = isAlice ? 'alice' : 'bob';
        return next();
      }
    }

    res.writeHead(401, { 'WWW-Authenticate': 'Bearer', 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ statusCode: 401, message: 'Unauthorized' }));
  };
}
