import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hash, passwordHash } from '../server/src/common.js';
import nodemailer from 'nodemailer';
import { preparePasswordNotice } from '../server/src/account-security.js';

const project = fileURLToPath(new URL('../', import.meta.url));
const adminPassword = randomBytes(18).toString('hex');
const originalPassword = randomBytes(9).toString('hex');
const memberId = 'REGRESSION-CUSTOMER';
const memberEmail = 'privacy-regression@example.test';
const phone = '0909876543';
let directory, server, baseUrl, admin, member, product;

function fixtureDatabase(fn) {
  const db = new DatabaseSync(join(directory, 'cafe.sqlite'));
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
    return fn(db);
  } finally {
    db.close();
  }
}

async function request(route, data, cookie) {
  const response = await fetch(baseUrl + '/api/' + route, {
    method: data === undefined ? 'GET' : 'POST',
    headers: {
      ...(data === undefined ? {} : {
        'Content-Type': 'application/json',
        'Idempotency-Key': randomUUID(),
      }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  };
}

async function ok(route, data, cookie) {
  const response = await request(route, data, cookie);
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data;
}

async function signIn(email, password) {
  const response = await request('login', { email, password });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.cookie;
}

const basket = (overrides = {}) => ({
  kind: 'DELIVERY',
  method: 'COD',
  name: 'Khách kiểm thử',
  phone,
  address: '10 Đường Kiểm Thử',
  items: [{ id: product, size: 'S', qty: 1 }],
  ...overrides,
});

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'covakhoi-deploy-regression-'));
  // This loader prevents every SMTP call from reaching a real mail service.
  const mailFixture = join(directory, 'smtp-unavailable.mjs');
  await writeFile(mailFixture,
    "import { createRequire } from 'node:module';\n" +
    'const require = createRequire(' + JSON.stringify(pathToFileURL(join(project, 'package.json')).href) + ');\n' +
    "const nodemailer = require('nodemailer');\n" +
    "nodemailer.createTransport = () => ({ sendMail: async () => { throw new Error('TEST_SMTP_UNAVAILABLE'); } });\n"
  );
  server = spawn(process.execPath, ['--import', mailFixture, 'server/src/index.js'], {
    cwd: project,
    env: {
      ...process.env,
      DATABASE_URL: '',
      VERCEL: '',
      COOKIE_SECURE: 'false',
      HOST: '127.0.0.1',
      PORT: '0',
      DATA_DIR: directory,
      ADMIN_PASSWORD: adminPassword,
      STAFF_PASSWORD: randomBytes(18).toString('hex'),
      SEPAY_API_KEY: '',
      GMAIL_USER: 'sender@example.test',
      GMAIL_APP_PASSWORD: 'test-only',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // Drain stderr without disclosing config or credentials on a failing assertion.
  server.stderr.resume();
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Regression API startup timed out')), 15000);
    server.stdout.on('data', data => {
      const match = data.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        baseUrl = match[0];
        clearTimeout(timer);
        resolve();
      }
    });
    server.once('exit', code => {
      clearTimeout(timer);
      reject(new Error('Regression API exited: ' + code));
    });
    server.once('error', error => {
      clearTimeout(timer);
      reject(error);
    });
  });
  fixtureDatabase(db => db.prepare(
    'INSERT INTO users (id,email,passhash,name,phone,role,active,created) VALUES (?,?,?,?,?,?,?,?)'
  ).run(memberId, memberEmail, passwordHash(originalPassword), 'Thành viên thử', phone, 'CUSTOMER', 1, new Date().toISOString()));
  admin = await signIn('admin@covakhoi.local', adminPassword);
  member = await signIn(memberEmail, originalPassword);
  product = (await ok('bootstrap')).products[0].id;
});

after(async () => {
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  if (directory) await rm(directory, { recursive: true, force: true });
});

test('account history cannot claim guest orders or bookings by an unverified phone', async () => {
  const guestOrder = await ok('orders', basket());
  const ownedOrder = await ok('orders', basket(), member);
  const start = new Date(Date.now() + 86400000).toISOString();
  const end = new Date(Date.now() + 90000000).toISOString();
  const input = { start, end, name: 'Khách đặt bàn', phone, guests: 2, method: 'COUNTER' };
  // Staff-created booking has the same phone, but no member ownership relation.
  const unrelatedBooking = await ok('book', { ...input, tableid: 'B01' }, admin);
  const ownedBooking = await ok('book', { ...input, tableid: 'B02' }, member);
  const account = await ok('account', undefined, member);
  assert.ok(account.orders.some(order => order.id === ownedOrder.id));
  assert.ok(!account.orders.some(order => order.id === guestOrder.id));
  assert.ok(account.bookings.some(booking => booking.id === ownedBooking.booking.id));
  assert.ok(!account.bookings.some(booking => booking.id === unrelatedBooking.booking.id));
  // Existing guest lookup is preserved when both independent lookup fields are known.
  assert.equal((await ok('track', { code: guestOrder.id, phone })).id, guestOrder.id);
  assert.equal((await request('track', { code: guestOrder.id, phone: '0900000000' })).status, 404);
});

test('POS requires a real table for dine-in and leaves no orphan order on failure', async () => {
  const beforeOrders = (await ok('work', undefined, admin)).orders.length;
  const noTable = await request('pos', basket({ kind: 'DINE_IN', method: 'CASH' }), admin);
  assert.equal(noTable.status, 400);
  assert.match(noTable.data.error, /Chọn bàn/);
  const absentTable = await request('pos', basket({ kind: 'DINE_IN', method: 'CASH', tableid: 'UNKNOWN' }), admin);
  assert.equal(absentTable.status, 409);
  assert.equal((await ok('work', undefined, admin)).orders.length, beforeOrders);
  const takeaway = await ok('pos', basket({ kind: 'TAKEAWAY', method: 'CASH' }), admin);
  assert.ok(takeaway.id);
});

test('an unpaid guest order cannot occupy a table and a paid retry cannot create another visit', async () => {
  const order = await ok('orders', basket({ kind: 'DINE_IN', method: 'CASH' }));
  const input = { code: order.id, phone, tableid: 'B09' };
  const beforeTable = (await ok('tables')).find(table => table.id === input.tableid);
  assert.equal(beforeTable.state, 'AVAILABLE');
  const denied = await request('seat', input);
  assert.equal(denied.status, 409);
  assert.match(denied.data.error, /Thanh toán/);
  const unchanged = (await ok('tables')).find(table => table.id === input.tableid);
  assert.equal(unchanged.state, 'AVAILABLE');
  assert.equal(unchanged.version, beforeTable.version);
  await ok('pay', { id: order.payment.id, verified: true }, admin);
  const results = await Promise.all([ok('seat', input), ok('seat', input)]);
  assert.ok(results.every(result => result.tableid === input.tableid));
  const occupied = (await ok('tables')).find(table => table.id === input.tableid);
  assert.equal(occupied.state, 'OCCUPIED');
  assert.equal(occupied.version, beforeTable.version + 1);
  assert.equal((await request('seat', { ...input, tableid: 'B10' })).status, 409);
  await ok('order-action', { id: order.id, state: 'CANCELLED' }, admin);
  assert.equal((await request('seat', input)).status, 409);
});

test('booking expiry uses the configured hold duration', async () => {
  await ok('manage', { action: 'config', hold: 7 }, admin);
  const bootstrap = await ok('bootstrap');
  assert.equal(bootstrap.config.hold, 7);
  const result = await ok('book', {
    tableid: 'B03', name: 'Giữ bàn thử', phone, guests: 2, method: 'COUNTER',
    start: new Date(Date.now() + 172800000).toISOString(),
    end: new Date(Date.now() + 176400000).toISOString(),
  }, member);
  assert.ok(Math.abs(Date.parse(result.booking.expiry) - Date.parse(result.booking.created) - 7 * 60000) < 1000);
});

test('SMTP failure cannot roll back a valid password reset or preserve revoked sessions', async () => {
  const code = '731926';
  fixtureDatabase(db => db.prepare(
    'INSERT INTO password_resets (uid,digest,created,expires) VALUES (?,?,?,?)'
  ).run(memberId, hash(memberId + ':' + code), new Date().toISOString(), new Date(Date.now() + 900000).toISOString()));
  const restoredPassword = randomBytes(9).toString('hex');
  await ok('reset-password', { email: memberEmail, token: code, password: restoredPassword });
  assert.equal((await request('account', undefined, member)).status, 401);
  assert.equal((await request('login', { email: memberEmail, password: originalPassword })).status, 401);
  member = await signIn(memberEmail, restoredPassword);
  assert.equal((await request('reset-password', { email: memberEmail, token: code, password: restoredPassword })).status, 400);
  const otherSession = await signIn(memberEmail, restoredPassword);
  const finalPassword = randomBytes(9).toString('hex');
  await ok('password', { current: restoredPassword, password: finalPassword }, member);
  assert.equal((await request('account', undefined, otherSession)).status, 401);
  assert.equal((await request('account', undefined, member)).status, 200);
  await signIn(memberEmail, finalPassword);
});

test('password notice preparation performs no SMTP and the callback reads no committed transaction', async t => {
  const oldUser = process.env.GMAIL_USER;
  const oldPassword = process.env.GMAIL_APP_PASSWORD;
  process.env.GMAIL_USER = 'notice-fixture@example.test';
  process.env.GMAIL_APP_PASSWORD = 'test-only';
  let committed = false, delivered = 0, closed = 0;
  t.mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async mail => {
      assert.equal(committed, true);
      assert.equal(mail.to, memberEmail);
      delivered++;
    },
    close: () => { closed++; },
  }));
  const transaction = {
    one: async () => { assert.equal(committed, false); return undefined; },
    all: async () => { assert.equal(committed, false); return []; },
  };
  try {
    const notify = await preparePasswordNotice(transaction, memberEmail);
    assert.equal(delivered, 0);
    committed = true;
    assert.equal(await notify(), true);
    assert.equal(delivered, 1);
    assert.equal(closed, 1);
  } finally {
    if (oldUser === undefined) delete process.env.GMAIL_USER;
    else process.env.GMAIL_USER = oldUser;
    if (oldPassword === undefined) delete process.env.GMAIL_APP_PASSWORD;
    else process.env.GMAIL_APP_PASSWORD = oldPassword;
  }
});
