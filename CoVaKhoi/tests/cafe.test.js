import { DatabaseSync } from 'node:sqlite';
import { hash } from '../server/src/common.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';

let dir, server, url, admin, staff, member, userId, sku;
const pass = randomBytes(16).toString('hex'),
  secret = randomBytes(24).toString('hex');
const memberPass = randomBytes(8).toString('hex');
const phone = '0901234567';
const isoAt = ms => new Date(Date.now() + ms).toISOString();
async function start() {
  server = spawn(process.execPath, ['--import', './tests/gmail-fixture.js', 'server/src/index.js'], {
    env: {
      ...process.env,
      DATABASE_URL: '',
      HOST: '127.0.0.1',
      PORT: '0',
      DATA_DIR: dir,
      ADMIN_PASSWORD: pass,
      STAFF_PASSWORD: pass,
      SEPAY_API_KEY: secret,
      GMAIL_USER: 'sender@example.test',
      GMAIL_APP_PASSWORD: 'test-only',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('Hết giờ khởi động')), 15000);
    server.stdout.on('data', chunk => {
      const m = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (m) {
        url = m[0];
        clearTimeout(t);
        ok();
      }
    });
    server.once('exit', code => {
      clearTimeout(t);
      no(new Error('Máy chủ dừng ' + code));
    });
  });
}
async function stop() {
  if (server && server.exitCode === null) {
    const p = once(server, 'exit');
    server.kill();
    await p;
  }
}
async function call(path, data, session, extra = {}) {
  const r = await fetch(url + '/api/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    headers: {
      ...(data === undefined
        ? {}
        : { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() }),
      ...(session ? { Cookie: session } : {}),
      ...extra,
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get('set-cookie')?.split(';')[0],
  };
}
async function good(path, data, session, extra) {
  if (path === 'book' && !session) session = member;
  const r = await call(path, data, session, extra);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
async function login(email) {
  const r = await call('login', { email, password: pass });
  assert.equal(r.status, 200);
  return r.cookie;
}
const item = () => ({ id: sku, qty: 1, size: 'S' });
const delivery = (over = {}) => ({
  kind: 'DELIVERY',
  name: 'Khách thử',
  phone,
  address: '10 Nguyễn Huệ',
  method: 'COD',
  items: [item()],
  ...over,
});
async function steps(id, states) {
  for (const state of states) await good('order-action', { id, state }, admin);
}
async function testCaptcha() {
  const { key, image } = await good('captcha', {});
  assert.ok(image.startsWith('data:image/svg+xml;base64,'));
  const db = new DatabaseSync(join(dir, 'cafe.sqlite'));
  try {
    db.prepare('UPDATE captchas SET digest=? WHERE id=?').run(hash(key + 'abcde'), key);
  } finally { db.close(); }
  return { captchaKey: key, captcha: 'abcde' };
}
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'covakhoi-test-'));
  await start();
  admin = await login('admin@covakhoi.local');
  staff = await login('staff@covakhoi.local');
  assert.equal((await call('register', { email: 'member@example.test' })).status, 401);
  const mismatch = await call('register', {
    ...(await testCaptcha()),
    email: 'member@example.test',
    name: 'Thành viên',
    phone,
    password: memberPass,
    confirmPassword: 'different-password',
  });
  assert.equal(mismatch.status, 400);
  assert.match(mismatch.data.error, /chưa khớp/);
  const r = await call('register', {
    ...(await testCaptcha()),
    confirmPassword: memberPass,
    email: 'member@example.test',
    name: 'Thành viên',
    phone,
    password: memberPass,
  });
  member = r.cookie;
  userId = r.data.user.id;
  sku = (await good('bootstrap')).products[0].id;
});
after(async () => {
  await stop();
  if (dir) await rm(dir, { force: true, recursive: true });
});
test('48 món và các đường dẫn giao diện tải từ bản đóng gói', async () => {
  const boot = await good('bootstrap');
  assert.equal(boot.products.length, 48);
  for (const path of [
    '/',
    '/menu',
    '/booking',
    '/track-order/DH',
    '/staff',
    '/admin',
    '/account',
    '/checkout',
  ]) {
    const r = await fetch(url + path);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /id="root"/);
  }
  for (const path of [
    ...new Set(boot.products.map(p => p.image)),
    '/fonts/Poppins-Regular.ttf',
    '/vendor/react-dom.min.js',
  ])
    assert.equal((await fetch(url + path)).status, 200, path);
});
test('phân quyền API, kiểm tra nguồn và phiên', async () => {
  assert.equal((await call('manage')).status, 401);
  assert.equal((await call('manage', undefined, staff)).status, 403);
  assert.equal((await call('work', undefined, member)).status, 403);
  assert.equal((await call('manage', { action: 'config', fee: 1 }, staff)).status, 403);
  assert.equal(
    (await call('manage', { action: 'config', fee: 1 }, admin, { Origin: 'https://other.example' }))
      .status,
    403
  );
});
test('đơn khách vãng lai, tính giá máy chủ và gửi lại sau mất kết nối', async () => {
  const key = randomUUID(),
    b = delivery({ items: [{ ...item(), price: 1 }] });
  const [x, y] = await Promise.all([
    good('orders', b, null, { 'Idempotency-Key': key }),
    good('orders', b, null, { 'Idempotency-Key': key }),
  ]);
  assert.equal(x.id, y.id);
  assert.equal(x.total, 44000);
  assert.equal((await call('track', { code: x.id, phone: '0988888888' })).status, 404);
  assert.equal((await good('track', { code: x.id, phone })).state, 'PENDING');
  await steps(x.id, ['CONFIRMED', 'PREPARING', 'READY', 'SHIPPING']);
  assert.equal((await call('order-action', { id: x.id, state: 'COMPLETED' }, admin)).status, 409);
  await good('pay', { id: x.payment.id, verified: true }, admin);
  await steps(x.id, ['COMPLETED']);
  assert.equal((await good('track', { code: x.id, phone })).payment.state, 'PAID');
});
test('hai lịch giao nhau chỉ có một lượt giữ, giờ sát nhau vẫn đặt được', async () => {
  const b = {
    tableid: 'B02',
    start: isoAt(7200000),
    end: isoAt(10800000),
    name: 'A',
    phone,
    guests: 2,
  };
  const attempts = await Promise.all([call('book', b, member), call('book', b, member)]);
  assert.deepEqual(attempts.map(x => x.status).sort(), [200, 409]);
  const { booking, payment } = attempts.find(x => x.status === 200).data;
  await good('pay', { id: payment.id, verified: true }, admin);
  const t = (await good('work', undefined, admin)).tables.find(t => t.id === 'B02');
  assert.equal(t.stateNow, 'AVAILABLE');
  await good('book', { ...b, start: b.end, end: isoAt(14400000) });
  assert.equal(
    (await call('booking-action', { id: booking.id, action: 'CHECK_IN' }, staff)).status,
    409
  );
});
test('đến giờ giữ bàn, check-in, trả bàn, hoàn cọc và phiên bản bàn', async () => {
  const r = await good('book', {
    tableid: 'B03',
    start: isoAt(-5000),
    end: isoAt(3600000),
    name: 'B',
    phone,
    guests: 2,
  });
  await good('pay', { id: r.payment.id, verified: true }, admin);
  const table = async () => (await good('work', undefined, admin)).tables.find(t => t.id === 'B03');
  assert.equal((await table()).stateNow, 'RESERVED');
  assert.equal(
    (await call('pos', { kind: 'DINE_IN', method: 'CASH', tableid: 'B03', items: [item()] }, staff))
      .status,
    409
  );
  await good('booking-action', { id: r.booking.id, action: 'CHECK_IN' }, staff);
  const t = await table();
  assert.equal(t.stateNow, 'OCCUPIED');
  const o = await good(
    'pos',
    { kind: 'DINE_IN', method: 'CASH', tableid: 'B03', items: [item()] },
    staff
  );
  assert.equal(
    (await call('table', { id: t.id, state: 'CLEANING', version: t.version }, staff)).status,
    409
  );
  await steps(o.id, ['CANCELLED']);
  await good('table', { id: t.id, state: 'CLEANING', version: t.version }, staff);
  assert.equal(
    (await call('table', { id: t.id, state: 'AVAILABLE', version: t.version }, staff)).status,
    409
  );
  await good('table', { id: t.id, state: 'AVAILABLE', version: (await table()).version }, staff);
  assert.equal((await good('track', { code: r.booking.id, phone })).payment.state, 'REFUND_DUE');
  await good('refund-finish', { id: r.payment.id, verified: true }, admin);
});
test('VietQR, webhook xác thực, nạp ví một lần, tích điểm, voucher và hoàn ví', async () => {
  await good(
    'manage',
    {
      action: 'config',
      qr: true,
      bank: 'vcb',
      account: '0000000000',
      holder: 'TEST',
      earn: 100,
    },
    admin
  );
  const { payment } = await good('topup', { amount: 150000 }, member);
  assert.match(payment.qrUrl, /970436-/);
  assert.match(payment.qrUrl, /compact2.svg/);
  const b = {
    id: 111,
    code: "SEPAY",
    content: payment.id,
    transferType: 'in',
    accountNumber: '0000000000',
    transferAmount: 150000,
  };
  assert.equal((await call('webhooks/sepay', b)).status, 401);
  const h = { Authorization: 'Apikey ' + secret };
  assert.equal((await call('webhooks/sepay', { ...b, transferAmount: 1 }, null, h)).status, 409);
  const approval = { id: payment.id, verified: true };
  assert.equal((await good('account', undefined, member)).wallet, 0);
  assert.equal((await call('pay', approval, staff)).status, 403);
  assert.ok(!(await good('work', undefined, staff)).payments.some(p => p.id === payment.id));
  const replies = await Promise.all([
    good('webhooks/sepay', b, null, h),
    good('webhooks/sepay', b, null, h),
  ]);
  assert.equal(replies.length, 2);
  assert.equal((await call('pay', approval, admin)).status, 409);
  assert.equal((await good('account', undefined, member)).wallet, 150000);
  const order = await good('orders', delivery({ method: 'WALLET' }), member);
  assert.equal(order.payment.state, 'PAID');
  assert.equal((await good('account', undefined, member)).points, 290);
  await steps(order.id, ['CONFIRMED', 'PREPARING', 'READY', 'SHIPPING', 'COMPLETED']);
  const a = await good('account', undefined, member);
  assert.equal(a.points, 290);
  assert.equal(a.wallet, 106000);
  const { voucher } = await good('redeem', { id: a.rewards[0].id }, member);
  const discounted = await good('orders', delivery({ method: 'WALLET', voucher }), member);
  assert.equal(discounted.total, 39000);
  await steps(discounted.id, ['CANCELLED']);
  assert.equal((await good('account', undefined, member)).wallet, 106000);
  await steps(order.id, ['CANCELLED']);
  const fin = await good('account', undefined, member);
  assert.equal(fin.wallet, 150000);
  assert.equal(fin.points, -100);
  assert.equal(fin.vouchers[0].state, 'AVAILABLE');
});
test('thiếu kho khi bắt đầu pha chế sẽ rollback toàn bộ', async () => {
  const catalog = await good('manage', undefined, admin);
  const milk = catalog.ingredients.find(i => i.id === 'milk');
  await good(
    'manage',
    { action: 'stock', ingredient: 'milk', delta: -milk.quantity, reason: 'Kiểm kê' },
    admin
  );
  const before = (await good('manage', undefined, admin)).ingredients.find(
    i => i.id === 'bean'
  ).quantity;
  const o = await good(
    'pos',
    { kind: 'TAKEAWAY', method: 'CASH', items: [{ id: 'M06', qty: 1 }] },
    staff
  );
  assert.equal((await call('order-action', { id: o.id, state: 'PREPARING' }, admin)).status, 409);
  assert.equal(
    (await good('manage', undefined, admin)).ingredients.find(i => i.id === 'bean').quantity,
    before
  );
  assert.equal(
    (await good('work', undefined, admin)).orders.find(x => x.id === o.id).state,
    'CONFIRMED'
  );
});
test('quản lý ca, báo cáo và dữ liệu sau khi khởi động lại', async () => {
  await good('shift', { action: 'open', amount: 100000 }, admin);
  const o = await good('pos', { kind: 'TAKEAWAY', method: 'CASH', items: [item()] }, admin);
  await good('pay', { id: o.payment.id, verified: true }, admin);
  await good('shift', { action: 'close', amount: 129000 }, admin);
  await good(
    'manage',
    { action: 'expense', category: 'Khác', title: 'Điện', amount: 25000 },
    admin
  );
  const report = await good(
    'report?' + new URLSearchParams({ start: isoAt(-86400000), end: isoAt(86400000) }),
    undefined,
    admin
  );
  assert.equal(report.expenses, 25000);
  assert.equal(report.net, 44000);
  assert.equal(report.profit, report.net - report.cost - report.expenses);
  assert.equal((await good('manage', undefined, admin)).shifts[0].expected, 129000);
  await stop();
  await start();
  assert.equal((await good('account', undefined, member)).wallet, 150000);
});
test('phí khu vực, báo giá, khuyến mại, hạng và quà sinh nhật một lần', async () => {
  await good(
    'manage',
    { action: 'config', zones: '{"Nội thành":22000}', silver: 10000, gold: 30000 },
    admin
  );
  const promo = {
    action: 'promo',
    title: 'Giờ vui',
    kind: 'PERCENT',
    value: 10,
    start: isoAt(-60000),
    end: isoAt(3600000),
  };
  await good('manage', promo, admin);
  assert.equal((await call('orders', delivery())).status, 400);
  const q = await good('quote', { items: [item()], zone: 'Nội thành' });
  assert.equal(q.fee, 22000);
  assert.equal(q.discount, 2900);
  const o = await good('orders', delivery({ zone: 'Nội thành' }));
  assert.equal(q.total, o.total);
  const birthday = '2000-' + new Date(Date.now() + 7 * 3600000).toISOString().slice(5, 7) + '-02';
  await good('profile', { action: 'birthday', birthday }, member);
  await good('profile', { action: 'birthday-gift' }, member);
  assert.equal((await call('profile', { action: 'birthday-gift' }, member)).status, 400);
});
test('nhân viên báo món và thu tiền, xác nhận trễ và hoàn tiền thay vì chiếm bàn mới', async () => {
  await good(
    'manage',
    {
      action: 'staff',
      email: 'bar@example.test',
      password: pass,
      name: 'Pha chế',

    },
    admin
  );
  const bar = await login('bar@example.test');
  const o = await good('pos', { kind: 'TAKEAWAY', items: [item()], method: 'CASH' }, staff);

  await good('order-action', { id: o.id, state: 'PREPARING' }, bar);
  await good('pay', { id: o.payment.id, verified: true }, bar);
  const b = {
    tableid: 'B04',
    start: isoAt(7200000),
    end: isoAt(10800000),
    name: 'C',
    phone,
    guests: 2,
  };
  const old = await good('book', b);
  await good('booking-action', { id: old.booking.id, action: 'CANCEL' }, staff);
  const current = await good('book', b);
  const msg = {
    id: 585,
    code: old.payment.id,
    transferType: 'in',
    accountNumber: '0000000000',
    transferAmount: old.payment.amount,
  };
  await good('webhooks/sepay', msg, null, { Authorization: 'Apikey ' + secret });
  assert.equal((await good('track', { code: old.booking.id, phone })).payment.state, 'REFUND_DUE');
  assert.equal((await good('track', { code: current.booking.id, phone })).state, 'HOLD');
});

test('khách tại quán dùng mã lượt phục vụ, gọi thêm món và trả bàn', async () => {
  const b = delivery({ kind: 'DINE_IN', method: 'QR', address: '' });
  const quote = await good('quote', b);
  assert.equal(quote.fee, 0);
  assert.equal((await call('orders', b)).status, 400);
  const table = (await good('tables')).find(t => !t.busy && t.id === 'B01');
  assert.ok(table);
  await good('table', {id:table.id,state:'OCCUPIED',version:table.version},staff);
  const occupied = (await good('work',undefined,staff)).tables.find(t=>t.id===table.id);
  assert.ok(occupied.visit);
  assert.equal((await good('tables')).find(t=>t.id===table.id).visit,undefined);
  assert.equal((await call('orders',{...b,tableid:table.id,visitCode:'wrong'})).status,403);
  const args={...b,tableid:table.id,visitCode:occupied.visit,expectedTotal:quote.total};
  const order=await good('orders',args);
  const other=await good('orders',{...args,method:'CASH'});
  assert.equal(order.tableid,table.id);assert.equal(other.tableid,table.id);
  await good('pay',{id:order.payment.id,verified:true},admin);
  await steps(order.id,['CONFIRMED','PREPARING','READY','COMPLETED']);
  assert.equal((await call('table',{id:table.id,version:occupied.version,state:'CLEANING'},staff)).status,409);
  await steps(other.id,['CANCELLED']);
  await good('table',{id:table.id,version:occupied.version,state:'CLEANING'},staff);
  await good('table',{id:table.id,version:occupied.version+1,state:'AVAILABLE'},staff);
  assert.equal((await good('tables')).find(t=>t.id===table.id).state,'AVAILABLE');
  assert.equal((await call('orders',args)).status,409);
});

test('đặt cọc cần tài khoản và sử dụng thời hạn cấu hình', async () => {
  const request={start:isoAt(86400000),end:isoAt(90000000),name:'Khách cọc',phone,guests:2};
  assert.equal((await call('book',request)).status,401);
  const cfg=(await good('bootstrap')).config;
  assert.equal((await call('book',request,member)).status,400);
  const r=await good('book',{...request,tableid:'B10'},member);
  assert.equal(r.booking.tableid,'B10');
  assert.ok(Math.abs(Date.parse(r.booking.expiry)-Date.parse(r.booking.created)-cfg.hold*60000)<150);
});

test('CAPTCHA sau sáu lần đăng nhập sai và đếm lại sau đăng nhập thành công', async () => {
  const email = 'member@example.test';
  for (let n = 1; n <= 6; n++) {
    const r = await call('login', { email, password: 'incorrect' });
    assert.equal(r.status, 401);
    assert.equal(r.data.captchaRequired, n > 5);
  }
  assert.equal((await call('login', { email, password: memberPass })).status, 401);
  await good('login', { email, password: memberPass, ...(await testCaptcha()) });
  assert.equal((await call('login', { email, password: 'incorrect' })).data.captchaRequired, false);
});

test('khôi phục bằng mã Gmail một lần, thu hồi phiên và báo đổi mật khẩu', async () => {
  const email = 'member@example.test';
  const mail = async () => (await readFile(join(dir, 'mail.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.equal((await good('forgot-password', { email })).retryAfter, 10);
  await good('manage', { action: 'config', otpResendSeconds: 12 }, admin);
  const retry = await good('forgot-password', { email });
  assert.ok(retry.retryAfter > 0 && retry.retryAfter <= 12);
  assert.equal((await mail()).length, 1);
  const letter = (await mail()).at(-1);
  assert.equal(letter.to, email);
  const token = letter.text.match(/\b\d{6}\b/)[0];
  const password = randomBytes(4).toString('hex');
  await good('reset-password', { email, token, password });
  assert.equal((await call('reset-password', { email, token, password })).status, 400);
  assert.equal((await call('account', undefined, member)).status, 401);
  assert.match((await mail()).at(-1).subject, /đã thay đổi/);
  const session = await call('login', { email, password });
  assert.equal(session.status, 200);
  await good('password', { current: password, password: memberPass }, session.cookie);
  assert.equal((await mail()).length, 3);
});

test('đổi thông tin liên hệ cần mã từ cả hai email khi đổi địa chỉ', async () => {
  const email = 'member@example.test';
  const session = (await call('login', { email, password: memberPass })).cookie;
  const update = { email: 'new-member@example.test', phone: '0901234568', current: memberPass };
  assert.equal((await call('profile', { ...update, action: 'contact' }, session)).status, 400);
  await good('profile', { ...update, action: 'contact-request' }, session);
  assert.equal((await good('account', undefined, session)).user.email, email);
  const letters = (await readFile(join(dir, 'mail.jsonl'), 'utf8')).trim().split('\n').slice(-2).map(line => JSON.parse(line));
  assert.deepEqual(letters.map(letter => letter.to), [email, update.email]);
  const [oldCode, newCode] = letters.map(letter => letter.text.match(/\b\d{6}\b/)[0]);
  const confirm = { action: 'contact-confirm', oldCode, newCode };
  assert.equal((await call('profile', { ...confirm, newCode: 'invalid' }, session)).status, 400);
  await good('profile', confirm, session);
  assert.equal((await call('profile', confirm, session)).status, 400);
  const account = await good('account', undefined, session);
  assert.equal(account.user.email, update.email);
  assert.equal(account.user.phone, update.phone);
  await good('login', { email: update.email, password: memberPass });
});

test('chỉ quản trị viên được cấu hình Gmail, thông tin trả về không chứa mật khẩu', async () => {
  const config = { action: 'gmail', sender: 'shop@example.test', displayname: 'Cỏ & Khói', appPassword: 'abcdefghijklmnop' };
  assert.equal((await call('manage', config, staff)).status, 403);
  await good('manage', config, admin);
  const { gmail } = await good('manage', undefined, admin);
  assert.ok(gmail.templates.reset.body.includes('{{otp}}'));
  const { templates, ...settings } = gmail;
  assert.deepEqual(settings, { sender: config.sender, displayname: config.displayname });
  await good('manage', { ...config, appPassword: '', displayname: 'Quán' }, admin);
  await good('forgot-password', { email: 'new-member@example.test' });
});

test('server pagination protects roles, exposes full audit history and clamps bounds', async () => {
  const db = new DatabaseSync(join(dir, 'cafe.sqlite'));
  try {
    const insert = db.prepare('INSERT INTO audit (id,actor,action,target,created) VALUES (?,?,?,?,?)');
    db.exec('BEGIN');
    for (let i = 0; i < 265; i++) insert.run('PAGING-' + String(i).padStart(4,'0'), userId, 'fixture', '', '2025-01-01T00:00:00.000Z');
    db.exec('COMMIT');
  } finally { db.close(); }
  const route = 'list?resource=admin-audit&pageSize=10&page=';
  assert.equal((await call(route+'1')).status,401);
  assert.equal((await call(route+'1',undefined,staff)).status,403);
  const first = await good(route+'1',undefined,admin);
  const second = await good(route+'2',undefined,admin);
  assert.ok(first.total >= 265);
  assert.equal(first.rows.length,10);
  assert.equal(first.pages,Math.ceil(first.total/10));
  assert.ok(second.rows.every(x => !first.rows.some(y => y.id===x.id)));
  const last = await good(route+'9999',undefined,admin);
  assert.equal(last.page,last.pages);
  assert.ok(last.rows.length>0 && last.rows.length<=10);
  assert.equal((await call('list?resource=admin-audit&pageSize=500',undefined,admin)).status,400);
  assert.equal((await call('list?resource=staff-topups',undefined,staff)).status,403);
  assert.equal((await call('list?resource=member-orders',undefined,staff)).status,403);
  const compact = await good('manage?compact=1',undefined,admin);
  assert.equal(compact.audit.length,0);
  assert.ok(compact.products.length>0);
  const staffOrders=await good('list?resource=staff-orders&filter=ALL&pageSize=6',undefined,staff);
  assert.ok(staffOrders.rows.length<=6);
  assert.ok(staffOrders.rows.every(x=>Array.isArray(x.lines)));
  const work=await good('work?compact=1',undefined,staff);
  assert.equal(work.orders.length,0);
});
test('client page bounds clamp deleted pages and handle empty lists', async () => {
  const {pageBounds} = await import('../client/src/pagination.js');
  assert.deepEqual(pageBounds(48,2,12),{page:2,pages:4,start:12,end:24});
  assert.deepEqual(pageBounds(13,9,12),{page:2,pages:2,start:12,end:13});
  assert.deepEqual(pageBounds(0,5,12),{page:1,pages:1,start:0,end:0});
});


test('menu: each SKU has explicit options; API rejects wrong topping and protects ingredient recipe',async()=>{
  const boot=await good('bootstrap');
  assert.equal(boot.products.length,48);
  const byId=id=>boot.products.find(p=>p.id===id).customization;
  assert.deepEqual(byId('M01').sizes.map(s=>s.value),['S']);
  assert.deepEqual(byId('M01').ice,['Không']);
  assert.ok(byId('M01').toppings.some(t=>t.name==='Shot espresso'));
  assert.ok(byId('M13').toppings.some(t=>t.name==='Thêm đào'));
  assert.ok(!byId('M13').toppings.some(t=>t.name==='Shot espresso'));
  assert.deepEqual(byId('M45').toppings.map(t=>t.name),['Không']);
  for(const p of boot.products) for(const t of p.customization.toppings) assert.equal(t.recipe,undefined);
  const quote=items=>call('quote',{kind:'DINE_IN',items});
  for(const invalid of [
    {id:'M01',size:'L'},{id:'M01',ice:'Vừa'},{id:'M13',topping:'Shot espresso'},
    {id:'M23',topping:'Trân châu'},{id:'M45',size:'M'},{id:'M45',topping:'Thêm sữa tươi'},
    {id:'M45',sugar:'50%'},{id:'M06',qty:0},{id:'missing'}
  ]) assert.equal((await quote([{qty:1,...invalid}])).status,400,JSON.stringify(invalid));
  const q=await good('quote',{kind:'DINE_IN',items:[{id:'M06',size:'M',topping:'Shot espresso',qty:2,price:1}]});
  assert.equal(q.subtotal,112000);
  assert.equal(q.lines[0].price,56000);
  assert.equal(q.lines[0].toppingPrice,5000);
  assert.equal(q.lines[0].recipe,undefined);
  const cake=await good('quote',{kind:'DINE_IN',items:[{id:'M45',qty:1,size:'S',sugar:'100%',ice:'Vừa',topping:'Không'}]});
  assert.equal(cake.lines[0].sugar,'Không áp dụng');
  assert.equal(cake.lines[0].ice,'Không áp dụng');
  assert.equal((await call('quote',{kind:'TAKEAWAY',items:[{id:'M01',qty:1}]})).status,401);
  const pos=await good('quote',{kind:'TAKEAWAY',items:[{id:'M01',qty:1}]},staff);
  assert.equal(pos.fee,0);
});
test('menu: admin configures one SKU independently, validates real stock and resets just that SKU',async()=>{
  const before=(await good('manage',undefined,admin)).config;
  const b={action:'product-toppings',id:'M13',toppings:[{name:'Thêm cam đặc biệt',price:7000,ingredient:'fruit',quantity:50}]};
  assert.equal((await call('manage',b,staff)).status,403);
  assert.equal((await call('manage',{...b,toppings:[{...b.toppings[0],ingredient:'missing'}]},admin)).status,400);
  assert.equal((await call('manage',{...b,id:'M45'},admin)).status,400);
  assert.equal((await call('manage',{...b,toppings:[b.toppings[0],b.toppings[0]]},admin)).status,400);
  await good('manage',b,admin);
  const fresh=await good('bootstrap');
  assert.deepEqual(fresh.products.find(p=>p.id==='M13').customization.toppings.map(t=>[t.name,t.price]),[['Không',0],['Thêm cam đặc biệt',7000]]);
  assert.ok(fresh.products.find(p=>p.id==='M14').customization.toppings.some(t=>t.name==='Thêm vải'));
  const q=await good('quote',{kind:'DINE_IN',items:[{id:'M13',qty:1,topping:'Thêm cam đặc biệt'}]});
  assert.equal(q.lines[0].price,49000);
  assert.equal((await call('quote',{kind:'DINE_IN',items:[{id:'M13',qty:1,topping:'Thêm đào'}]})).status,400);
  const cfg=(await good('manage',undefined,admin)).config;
  assert.equal(cfg.deposit,before.deposit);assert.equal(cfg.bank,before.bank);assert.equal(cfg.account,before.account);
  await good('manage',{action:'product-toppings',id:'M13',reset:true},admin);
  assert.ok((await good('bootstrap')).products.find(p=>p.id==='M13').customization.toppings.some(t=>t.name==='Thêm đào'));
});


test('account deletion: password + email OTP, ten-day hold, cancellation, expiry and staff authorization',async()=>{
  const email='delete-customer@example.test',password='delete-test-123';
  const fresh=await call('register',{...(await testCaptcha()),email,password,confirmPassword:password,name:'Delete customer',phone});
  assert.equal(fresh.status,200);
  let session=fresh.cookie;const uid=fresh.data.user.id;
  const req={action:'request-code',current:password};
  assert.equal((await call('account-deletion',req)).status,401);
  assert.equal((await call('account-deletion',{...req,current:'wrong'},session)).status,403);
  await good('account-deletion',req,session);
  const mail=()=>readFile(join(dir,'mail.jsonl'),'utf8').then(x=>x.trim().split('\n').map(JSON.parse));
  const first=(await mail()).findLast(m=>m.to===email&&m.subject.includes('Xác nhận yêu cầu xóa'));
  const code=first.text.match(/\b\d{6}\b/)[0];
  const confirm={action:'confirm',current:password,confirm:'XOA',code};
  assert.equal((await call('account-deletion',{...confirm,code:code==='000000'?'111111':'000000'},session)).status,400);
  const at=Date.now();
  const pending=await good('account-deletion',confirm,session);
  assert.equal(pending.state,'PENDING');assert.ok(Date.parse(pending.deadline)>=at+864000000);
  assert.ok(Date.parse(pending.deadline)<Date.now()+864000000+2000);
  assert.equal((await good('bootstrap',undefined,session)).user,null);
  assert.equal((await call('manage',{action:'user-active',id:uid,active:true},admin)).status,409);
  const relog=await call('login',{email,password});assert.equal(relog.status,200);assert.equal(relog.data.user.deletionState,'PENDING');session=relog.cookie;
  assert.equal((await call('topup',{amount:50000},session)).status,409);
  assert.equal((await call('orders',delivery(),session)).status,409);
  assert.equal((await call('account-deletion',{action:'admin-request',id:uid,current:pass,confirm:'XOA'},staff)).status,403);
  await good('account-deletion',{action:'cancel',current:password},session);
  assert.equal((await good('bootstrap',undefined,session)).user.deletionState,undefined);
  // Prevent deletion of real outstanding value.
  const db=new DatabaseSync(join(dir,'cafe.sqlite'));
  try {
    db.prepare('INSERT INTO ledger (id,uid,kind,delta,reference,created) VALUES (?,?,?,?,?,?)').run('DELETE-WALLET',uid,'WALLET',10000,'delete-test-wallet',isoAt(0));
    assert.equal((await call('account-deletion',req,session)).status,409);
    db.prepare('DELETE FROM ledger WHERE id=?').run('DELETE-WALLET');
  }finally{db.close();}
  const adminPending=await good('account-deletion',{action:'admin-request',id:uid,current:pass,confirm:'XOA'},admin);
  assert.equal(adminPending.state,'PENDING');
  await good('health');
  assert.equal((await good('manage',undefined,admin)).users.find(u=>u.id===uid).deletionState,'PENDING');
  // Advance only this isolated fixture to exercise expiration, not production.
  const d=new DatabaseSync(join(dir,'cafe.sqlite'));
  try{d.prepare('UPDATE account_deletions SET deadline=?,retry_at=? WHERE uid=?').run(isoAt(-2000),isoAt(-2000),uid);}finally{d.close();}
  await good('health');
  const archived=(await good('manage',undefined,admin)).users.find(u=>u.id===uid);
  assert.equal(archived.deletionState,'DELETED');assert.equal(archived.active,0);
  assert.notEqual(archived.email,email);assert.equal(archived.phone,'');
  assert.equal((await call('login',{email,password})).status,401);
  const reuse=await call('register',{...(await testCaptcha()),email,password,confirmPassword:password,name:'New account',phone});
  assert.equal(reuse.status,200);assert.notEqual(reuse.data.user.id,uid);
  await good('manage',{action:'staff',name:'Deletion staff',email:'delete-staff@example.test',password:pass},admin);
  const worker=(await good('manage',undefined,admin)).users.find(u=>u.email==='delete-staff@example.test');
  const workerSession=await login(worker.email);
  await good('shift',{action:'open',amount:10000},workerSession);
  const delWorker={action:'admin-request',id:worker.id,current:pass,confirm:'XOA'};
  assert.equal((await call('account-deletion',delWorker,admin)).status,409);
  await good('shift',{action:'close',amount:10000},workerSession);
  assert.equal((await good('account-deletion',delWorker,admin)).state,'DELETED');
  assert.equal((await good('bootstrap',undefined,workerSession)).user,null);
  assert.equal((await call('manage',{action:'user-active',id:worker.id,active:true},admin)).status,409);
  const administrator=(await good('bootstrap',undefined,admin)).user;
  assert.equal((await call('account-deletion',{...delWorker,id:administrator.id},admin)).status,403);
});
