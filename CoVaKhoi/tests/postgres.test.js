import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDatabase } from '../server/src/db.js';
import { hash, passwordHash } from '../server/src/common.js';
import { consumeRateLimit } from '../server/src/rate-limit.js';

// Explicitly opt in with a directory containing initdb, pg_ctl and postgres.
// The harness never connects to an inherited DATABASE_URL: it starts and deletes
// its own PostgreSQL cluster on localhost. No external database is provisioned.
const postgresBin = process.env.PG_TEST_BIN ? resolve(process.env.PG_TEST_BIN) : null;
const project = fileURLToPath(new URL('../', import.meta.url));
const execute = promisify(execFile);
const adminPassword = randomBytes(16).toString('hex');
const memberPassword = randomBytes(9).toString('hex');
const databasePassword = randomBytes(24).toString('hex');
const webhookSecret = randomBytes(24).toString('hex');
const phone = '0907654321';
const members = [
  { id: 'PG-MEMBER-ONE', email: 'pg-one@example.test' },
  { id: 'PG-MEMBER-TWO', email: 'pg-two@example.test' },
];
let directory, cluster, postgresStarted, databaseUrl, databases = [], servers = [];
let admin, member, otherMember, sku, price;
const previousDatabaseUrl = process.env.DATABASE_URL;

async function freePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}

async function startApi(entry, vercel = false) {
  const child = spawn(process.execPath, ['--import', './tests/gmail-fixture.js', entry], {
    cwd: project,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      VERCEL: vercel ? '1' : '',
      COOKIE_SECURE: 'false',
      HOST: '127.0.0.1',
      PORT: '0',
      DATA_DIR: directory,
      ADMIN_PASSWORD: adminPassword,
      STAFF_PASSWORD: adminPassword,
      SEPAY_API_KEY: webhookSecret,
      GMAIL_USER: 'pg-fixture@example.test',
      GMAIL_APP_PASSWORD: 'test-only',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const server = { child, url: '', vercel };
  servers.push(server);
  // Preserve only safe, synthetic diagnostics. The fixture cannot send SMTP.
  let stderr = '';
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-6000); });
  const safeError = () => [adminPassword, memberPassword, databasePassword, webhookSecret]
    .reduce((text, value) => text.replaceAll(value, '[redacted]'), stderr);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('PostgreSQL API startup timed out: ' + safeError())), 30000);
    child.stdout.on('data', chunk => {
      const match = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        server.url = match[0];
        clearTimeout(timer);
        resolve();
      }
    });
    child.once('exit', code => {
      clearTimeout(timer);
      reject(new Error('PostgreSQL API exited ' + code + ': ' + safeError()));
    });
    child.once('error', error => { clearTimeout(timer); reject(error); });
  });
  return server;
}

async function stopApi({ child }) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise(resolve => {
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    child.kill('SIGTERM');
  });
}

async function request(route, data, cookie, options = {}) {
  const server = servers[options.instance || 0];
  // Exercise the same operation rewrite used by vercel.json for serverless calls.
  const path = server.vercel ? '/api/handler?operation=' + encodeURIComponent(route) : '/api/' + route;
  const response = await fetch(server.url + path, {
    method: data === undefined ? 'GET' : 'POST',
    headers: {
      ...(data === undefined ? {} : {
        'Content-Type': 'application/json',
        'Idempotency-Key': options.key || randomUUID(),
      }),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(server.vercel ? { 'X-Vercel-Forwarded-For': '127.0.0.1' } : {}),
      ...options.headers,
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(15000),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get('set-cookie')?.split(';')[0],
    retryAfter: response.headers.get('retry-after'),
  };
}

async function ok(route, data, cookie, options) {
  const response = await request(route, data, cookie, options);
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data;
}

async function login(email, password, instance = 0) {
  const response = await request('login', { email, password }, undefined, { instance });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.ok(response.cookie?.startsWith('ck_session='));
  return response.cookie;
}

const rows = (sql, ...args) => databases[0].transact(tx => tx.all(sql, ...args), false);
const count = async (sql, ...args) => Number((await rows(sql, ...args))[0].count);
const basket = (overrides = {}) => ({
  kind: 'DELIVERY', method: 'COD', name: 'Khách PostgreSQL', phone,
  address: '10 Đường Kiểm Thử', items: [{ id: sku, size: 'S', qty: 1 }], ...overrides,
});
const booking = (tableid, offset = 86400000) => ({
  tableid, name: 'Lịch PostgreSQL', phone, guests: 2, method: 'COUNTER',
  start: new Date(Date.now() + offset).toISOString(),
  end: new Date(Date.now() + offset + 3600000).toISOString(),
});

describe('real PostgreSQL integration', {
  skip: postgresBin ? false : 'Set PG_TEST_BIN to run a disposable real PostgreSQL cluster',
  timeout: 90000,
  concurrency: false,
}, () => {
  before(async () => {
    for (const file of ['initdb', 'pg_ctl', 'postgres']) await access(join(postgresBin, file), constants.X_OK);
    directory = await mkdtemp(join(tmpdir(), 'covakhoi-pg-'));
    cluster = join(directory, 'cluster');
    const passwordFile = join(directory, 'postgres-password');
    await writeFile(passwordFile, databasePassword, { mode: 0o600 });
    await execute(join(postgresBin, 'initdb'), [
      '-D', cluster, '-U', 'postgres', '--auth-local=trust', '--auth-host=scram-sha-256',
      '--pwfile=' + passwordFile, '--encoding=UTF8', '--locale=C',
    ], { timeout: 30000 });
    const port = await freePort();
    postgresStarted = true;
    await execute(join(postgresBin, 'pg_ctl'), [
      '-D', cluster, '-l', join(directory, 'postgres.log'), '-w', '-t', '15',
      '-o', '-h 127.0.0.1 -p ' + port + ' -c unix_socket_directories= -c max_connections=40', 'start',
    ], { timeout: 20000 });
    databaseUrl = 'postgresql://postgres:' + databasePassword + '@127.0.0.1:' + port +
      '/postgres?schema=public&connection_limit=4&pool_timeout=10';
    process.env.DATABASE_URL = databaseUrl;
    // Two independent adapters initialize the same schema concurrently.
    await Promise.all([0, 1].map(async () => { databases.push(await openDatabase()); }));
    assert.ok(databases.every(db => db.engine === 'PostgreSQL'));
    const bridge = join(directory, 'serverless-bridge.mjs');
    await writeFile(bridge,
      "import http from 'node:http';\n" +
      'import handler from ' + JSON.stringify(pathToFileURL(join(project, 'api/handler.js')).href) + ';\n' +
      "const server = http.createServer((req, res) => handler(req, res));\n" +
      "server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port));\n" +
      "process.on('SIGTERM', () => { server.closeAllConnections(); server.close(() => process.exit(0)); });\n"
    );
    // Concurrent seeding is protected by PostgreSQL's shared store gate.
    await Promise.all([
      startApi('server/src/index.js'),
      startApi(bridge, true).then(() => ok('bootstrap', undefined, undefined, { instance: 1 })),
    ]);
    await Promise.all([ok('bootstrap'), ok('bootstrap', undefined, undefined, { instance: 1 })]);
    await databases[0].transact(async tx => {
      for (const member of members) await tx.add('users', {
        ...member, passhash: passwordHash(memberPassword), name: 'Thành viên PostgreSQL',
        phone, role: 'CUSTOMER', active: 1, created: new Date().toISOString(),
      });
    });
    admin = await login('admin@covakhoi.local', adminPassword);
    member = await login(members[0].email, memberPassword);
    otherMember = await login(members[1].email, memberPassword, 1);
    const product = (await ok('bootstrap')).products[0];
    sku = product.id;
    price = product.price;
  });

  after(async () => {
    try {
      await Promise.all(servers.map(stopApi));
      await Promise.all(databases.map(db => db.close()));
      if (postgresStarted) await execute(join(postgresBin, 'pg_ctl'), [
        '-D', cluster, '-w', '-t', '15', '-m', 'fast', 'stop',
      ], { timeout: 20000 });
    } finally {
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  });

  test('bootstrap and login use PostgreSQL from both Node and serverless entry points', async t => {
    const version = (await rows('SELECT version() AS version'))[0].version;
    assert.match(version, /^PostgreSQL /);
    t.diagnostic(version.split(' on ')[0]);
    for (const instance of [0, 1]) {
      assert.deepEqual(await ok('health', undefined, undefined, { instance }), { status: 'ok', database: 'PostgreSQL' });
      const boot = await ok('bootstrap', undefined, admin, { instance });
      assert.equal(boot.products.length, 48);
      assert.equal(boot.user.role, 'ADMIN');
      assert.equal((await ok('tables', undefined, undefined, { instance })).length, 12);
      if (instance === 1) assert.equal(boot.realtime, 'poll');
    }
    assert.equal(await count('SELECT COUNT(*) AS count FROM config'), 1);
    assert.equal(await count("SELECT COUNT(*) AS count FROM users WHERE role='ADMIN'"), 1);
    assert.equal((await request('work', undefined, member, { instance: 1 })).status, 403);
    assert.equal((await request('login', { email: members[0].email, password: 'incorrect-password' }, undefined, { instance: 1 })).status, 401);
  });

  test('concurrent order retries share one order and payment across instances', async () => {
    const key = randomUUID();
    const input = basket({ items: [{ id: sku, size: 'S', qty: 1, price: 1 }] });
    const results = await Promise.all([0, 1].map(instance => ok('orders', input, undefined, { instance, key })));
    assert.deepEqual(results[0], results[1]);
    assert.equal(results[0].total, price + 15000);
    assert.equal(await count('SELECT COUNT(*) AS count FROM orders WHERE id=?', results[0].id), 1);
    assert.equal(await count("SELECT COUNT(*) AS count FROM payments WHERE purpose='ORDER' AND target=?", results[0].id), 1);
    assert.equal(await count('SELECT COUNT(*) AS count FROM requests WHERE id=?', 'orders-guest-' + key), 1);
    assert.equal((await request('orders', basket({ items: [{ id: sku, qty: 2 }] }), undefined, { instance: 1, key })).status, 409);
  });

  test('payment webhook retries credit the wallet once and wallet payment/refund stay atomic', async () => {
    await ok('manage', { action: 'config', qr: true, bank: 'vcb', account: '0000000000', holder: 'PG TEST' }, admin);
    const { payment } = await ok('topup', { amount: 150000 }, member);
    const payload = { id: 91001, code: payment.id, transferType: 'in', accountNumber: '0000000000', transferAmount: 150000 };
    const headers = { Authorization: 'Apikey ' + webhookSecret };
    assert.equal((await request('webhooks/sepay', payload)).status, 401);
    assert.equal((await request('webhooks/sepay', { ...payload, transferAmount: 1 }, undefined, { instance: 1, headers })).status, 409);
    const before = await ok('account', undefined, member);
    assert.equal(before.wallet, 0);
    await Promise.all([0, 1].map(instance => ok('webhooks/sepay', payload, undefined, { instance, headers })));
    assert.equal((await ok('account', undefined, member, { instance: 1 })).wallet, 150000);
    assert.equal(await count('SELECT COUNT(*) AS count FROM ledger WHERE reference=?', 'topup-' + payment.id), 1);
    assert.equal((await request('pay', { id: payment.id, verified: true }, admin)).status, 409);
    const key = randomUUID();
    const orders = await Promise.all([0, 1].map(instance => ok('orders', basket({ method: 'WALLET' }), member, { instance, key })));
    assert.equal(orders[0].id, orders[1].id);
    assert.equal(orders[0].payment.state, 'PAID');
    assert.equal((await ok('account', undefined, member)).wallet, 150000 - orders[0].total);
    assert.equal(await count('SELECT COUNT(*) AS count FROM ledger WHERE reference=?', 'buy-' + orders[0].id), 1);
    assert.equal(await count('SELECT COUNT(*) AS count FROM ledger WHERE reference=?', 'earn-' + orders[0].id), 1);
    const cancellations = await Promise.all([0, 1].map(instance => request('order-action', { id: orders[0].id, state: 'CANCELLED' }, admin, { instance })));
    assert.deepEqual(cancellations.map(r => r.status).sort(), [200, 409]);
    assert.equal((await ok('account', undefined, member)).wallet, 150000);
    assert.equal(await count('SELECT COUNT(*) AS count FROM ledger WHERE reference=?', 'refund-' + orders[0].payment.id), 1);
    assert.equal(await count('SELECT COUNT(*) AS count FROM ledger WHERE reference=?', 'reverse-' + orders[0].id), 1);
  });

  test('booking races admit one overlapping reservation and preserve boundary/idempotency rules', async () => {
    await ok('manage', { action: 'config', hold: 7 }, admin);
    const input = booking('B02');
    const attempts = await Promise.all([
      request('book', input, member),
      request('book', input, otherMember, { instance: 1 }),
    ]);
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409]);
    const accepted = attempts.find(r => r.status === 200).data;
    assert.equal(await count('SELECT COUNT(*) AS count FROM bookings WHERE tableid=?', 'B02'), 1);
    assert.equal(await count("SELECT COUNT(*) AS count FROM payments WHERE purpose='BOOKING' AND target=?", accepted.booking.id), 1);
    assert.ok(Math.abs(Date.parse(accepted.booking.expiry) - Date.parse(accepted.booking.created) - 7 * 60000) < 1000);
    const paid = await Promise.all([0, 1].map(instance => request('pay', { id: accepted.payment.id, verified: true }, admin, { instance })));
    assert.deepEqual(paid.map(r => r.status).sort(), [200, 409]);
    assert.equal((await rows('SELECT state FROM bookings WHERE id=?', accepted.booking.id))[0].state, 'CONFIRMED');
    await ok('book', { ...input, start: input.end, end: new Date(Date.parse(input.end) + 3600000).toISOString() }, member, { instance: 1 });
    const retryInput = booking('B03');
    const key = randomUUID();
    const retries = await Promise.all([0, 1].map(instance => ok('book', retryInput, member, { instance, key })));
    assert.equal(retries[0].booking.id, retries[1].booking.id);
    assert.equal(await count('SELECT COUNT(*) AS count FROM member_bookings WHERE bookingid=?', retries[0].booking.id), 1);
  });

  test('members sharing an unverified phone cannot read one another or guest histories', async () => {
    const guest = await ok('orders', basket());
    const own = await ok('orders', basket(), member);
    const other = await ok('orders', basket(), otherMember, { instance: 1 });
    const staffBooking = await ok('book', booking('B06', 172800000), admin);
    const ownBooking = await ok('book', booking('B07', 172800000), member);
    const otherBooking = await ok('book', booking('B08', 172800000), otherMember, { instance: 1 });
    const first = await ok('account', undefined, member, { instance: 1 });
    const second = await ok('account', undefined, otherMember);
    assert.ok(first.orders.some(o => o.id === own.id));
    assert.ok(!first.orders.some(o => [guest.id, other.id].includes(o.id)));
    assert.ok(second.orders.some(o => o.id === other.id));
    assert.ok(!second.orders.some(o => [guest.id, own.id].includes(o.id)));
    assert.ok(first.bookings.some(b => b.id === ownBooking.booking.id));
    assert.ok(!first.bookings.some(b => [staffBooking.booking.id, otherBooking.booking.id].includes(b.id)));
    assert.ok(second.bookings.some(b => b.id === otherBooking.booking.id));
    assert.ok(!second.bookings.some(b => [staffBooking.booking.id, ownBooking.booking.id].includes(b.id)));
    assert.equal((await ok('track', { code: guest.id, phone }, undefined, { instance: 1 })).id, guest.id);
    assert.equal((await request('track', { code: guest.id, phone: '0900000000' })).status, 404);
  });

  test('seat assignment and failed POS/wallet operations leave correct committed state', async () => {
    const beforeOrders = await count('SELECT COUNT(*) AS count FROM orders');
    const beforePayments = await count('SELECT COUNT(*) AS count FROM payments');
    assert.equal((await request('pos', basket({ kind: 'DINE_IN', method: 'CASH' }), admin, { instance: 1 })).status, 400);
    const failedKey = randomUUID();
    assert.equal((await request('orders', basket({ method: 'WALLET' }), otherMember, { instance: 1, key: failedKey })).status, 400);
    assert.equal(await count('SELECT COUNT(*) AS count FROM orders'), beforeOrders);
    assert.equal(await count('SELECT COUNT(*) AS count FROM payments'), beforePayments);
    assert.equal(await count('SELECT COUNT(*) AS count FROM requests WHERE id=?', 'orders-' + members[1].id + '-' + failedKey), 0);
    const input = basket({ kind: 'DINE_IN', method: 'CASH', tableid:'B09', visitCode:'wrong' });
    assert.equal((await request('orders', input, undefined, { instance:1 })).status,409);
    const before=(await rows('SELECT state,version FROM tableshop WHERE id=?','B09'))[0];
    assert.equal(before.state,'AVAILABLE');
    await ok('table',{id:'B09',state:'OCCUPIED',version:before.version},admin);
    const table=(await rows('SELECT state,version,visit FROM tableshop WHERE id=?','B09'))[0];
    assert.equal((await request('orders',input,undefined,{instance:1})).status,403);
    const orders=await Promise.all([0,1].map(instance=>ok('orders',{...input,visitCode:table.visit},undefined,{instance})));
    assert.notEqual(orders[0].id,orders[1].id);
    assert.equal(table.version,before.version+1);
    for(const order of orders) assert.equal((await rows('SELECT visit FROM orders WHERE id=?',order.id))[0].visit,table.visit);
  });

  test('rate limits are shared across adapters and survive failed HTTP transactions', async () => {
    const key = 'postgres-shared-counter-' + randomUUID();
    const attempts = await Promise.all(Array.from({ length: 12 }, (_, i) => consumeRateLimit(databases[i % 2], key, 7)));
    assert.equal(attempts.filter(r => r.allowed).length, 7);
    assert.equal(attempts.filter(r => !r.allowed && r.retryAfter > 0).length, 5);
    assert.equal((await rows('SELECT attempts FROM rate_limits WHERE id=?', hash(key)))[0].attempts, 7);
    const loginKey = hash('127.0.0.1-login');
    await databases[0].transact(tx => tx.run('DELETE FROM rate_limits WHERE id=?', loginKey));
    for (let i = 0; i < 35; i++) {
      const response = await request('login', { email: 'invalid-email', password: 'invalid' }, undefined, { instance: i % 2 });
      assert.equal(response.status, 400);
    }
    for (const instance of [0, 1]) {
      const denied = await request('login', { email: 'invalid-email', password: 'invalid' }, undefined, { instance });
      assert.equal(denied.status, 429);
      assert.ok(Number(denied.retryAfter) > 0);
    }
    assert.equal((await rows('SELECT attempts FROM rate_limits WHERE id=?', loginKey))[0].attempts, 35);
  });

  test('serverless requests expire unpaid holds without a background interval', async () => {
    // Stop the standalone server so its one-second interval cannot mask a
    // missing expiry pass in the serverless handler.
    await stopApi(servers[0]);
    const held = await ok('book', booking('B10', 259200000), member, { instance: 1 });
    await databases[0].transact(tx => tx.run('UPDATE bookings SET expiry=? WHERE id=?', new Date(Date.now() - 60000).toISOString(), held.booking.id));
    await ok('health', undefined, undefined, { instance: 1 });
    assert.equal((await rows('SELECT state FROM bookings WHERE id=?', held.booking.id))[0].state, 'EXPIRED');
    assert.equal((await rows('SELECT state FROM payments WHERE id=?', held.payment.id))[0].state, 'VOID');
  });
});
