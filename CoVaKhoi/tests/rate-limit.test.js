import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../server/src/db.js';
import { clientAddress, consumeRateLimit } from '../server/src/rate-limit.js';

test('direct HTTP ignores spoofed forwarded addresses; Vercel accepts its own valid header', () => {
  const req = { headers: { 'x-vercel-forwarded-for': '203.0.113.7', 'x-forwarded-for': '198.51.100.2' }, socket: { remoteAddress: '127.0.0.1' } };
  assert.equal(clientAddress(req, {}), '127.0.0.1');
  assert.equal(clientAddress(req, { VERCEL: '1' }), '203.0.113.7');
  req.headers['x-vercel-forwarded-for'] = 'invalid, 203.0.113.7';
  assert.equal(clientAddress(req, { VERCEL: '1' }), '127.0.0.1');
});

test('concurrent attempts share a persistent counter, expire, and separate routes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'covakhoi-limits-'));
  const previousDir = process.env.DATA_DIR;
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATA_DIR = dir;
  process.env.DATABASE_URL = '';
  let db;
  try {
    db = await openDatabase();
    const stamp = Date.now();
    const results = await Promise.all(Array.from({ length: 6 }, () => consumeRateLimit(db, '203.0.113.7-login', 3, stamp)));
    assert.equal(results.filter(x => x.allowed).length, 3);
    assert.equal(results.filter(x => !x.allowed).length, 3);
    assert.equal(results.at(-1).retryAfter, 600);
    assert.equal((await consumeRateLimit(db, '203.0.113.7-track', 3, stamp)).allowed, true);
    const rows = await db.transact(tx => tx.all('SELECT * FROM rate_limits'), false);
    assert.equal(rows.length, 2);
    assert.equal(JSON.stringify(rows).includes('203.0.113.7'), false);
    await db.close();
    db = await openDatabase();
    assert.equal((await consumeRateLimit(db, '203.0.113.7-login', 3, stamp)).allowed, false);
    assert.equal((await consumeRateLimit(db, '203.0.113.7-login', 3, stamp + 600000)).allowed, true);
  } finally {
    if (db) await db.close();
    if (previousDir === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = previousDir;
    if (previousUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previousUrl;
    await rm(dir, { recursive: true, force: true });
  }
});
