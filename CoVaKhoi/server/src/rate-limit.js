import { isIP } from 'node:net';
import { hash } from './common.js';

const windowMs = 10 * 60 * 1000;
const cleanupAt = new WeakMap();

export function clientAddress(req, env = process.env) {
  // Vercel supplies this header. Never trust client-forwarded headers on a direct server.
  if (env.VERCEL) {
    const forwarded = req.headers['x-vercel-forwarded-for'];
    if (typeof forwarded === 'string' && isIP(forwarded.trim())) return forwarded.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export async function consumeRateLimit(db, key, max, time = Date.now()) {
  const stamp = new Date(time).toISOString();
  // Store only a digest of the address and route, and remove expired counters.
  const digest = hash(key);
  return db.transact(async tx => {
    if ((cleanupAt.get(db) || 0) <= time) {
      await tx.run('DELETE FROM rate_limits WHERE expires<=?', stamp);
      cleanupAt.set(db, time + windowMs);
    }
    const entry = await tx.one('SELECT attempts,expires FROM rate_limits WHERE id=?', digest);
    if (!entry || entry.expires <= stamp) {
      await tx.run(
        'INSERT INTO rate_limits (id,attempts,expires) VALUES (?,1,?) ON CONFLICT (id) DO UPDATE SET attempts=1,expires=excluded.expires',
        digest, new Date(time + windowMs).toISOString()
      );
      return { allowed: true, retryAfter: 0 };
    }
    if (entry.attempts >= max) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((Date.parse(entry.expires) - time) / 1000)) };
    }
    await tx.run('UPDATE rate_limits SET attempts=attempts+1 WHERE id=?', digest);
    return { allowed: true, retryAfter: 0 };
  });
}
