import { openDatabase } from '../server/src/db.js';
import { reconcilePurchasePoints } from '../server/src/payments.js';
import { seed } from '../server/src/seed.js';
import { expireBookings } from '../server/src/expiry.js';
import { api } from '../server/src/api.js';

export const config = { api: { bodyParser: false } };
let ready;

async function initialize() {
  for (const key of ['DATABASE_URL', 'ADMIN_PASSWORD', 'STAFF_PASSWORD']) {
    if (!process.env[key]) throw new Error('Missing ' + key);
  }
  const db = await openDatabase();
  try {
    await db.transact(async tx => {
      await seed(tx);
      await reconcilePurchasePoints(tx);
    });
    return { db, handle: api(db, () => {}) };
  } catch (error) {
    await db.close();
    throw error;
  }
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  try {
    ready ??= initialize().catch(error => { ready = undefined; throw error; });
    const { db, handle } = await ready;
    const stamp = new Date().toISOString();
    const due = await db.transact(tx => tx.one("SELECT id FROM bookings WHERE state='HOLD' AND expiry<=? LIMIT 1", stamp), false);
    if (due) await db.transact(expireBookings);
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/handler') url.pathname = '/api/' + url.searchParams.get('operation');
    url.searchParams.delete('operation');
    await handle(req, res, url);
  } catch (error) {
    if (!error.status) console.error(error.name, error.code || 'API_FAILED');
    res.statusCode = error.status || 500;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: error.status ? error.message : 'Không xử lý được yêu cầu.' }));
  }
}

