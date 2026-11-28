import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { hash } from '../../server/src/common.js';

// These tests only use a fresh temporary database and synthetic customer data.
const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve('playwright', {
  paths: [process.cwd(), process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES].filter(Boolean),
}));
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || chromium.executablePath();
const browserOptions = {
  skip: !existsSync(executablePath) &&
    'Chromium is unavailable. Run npx playwright install chromium or set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.',
};
const adminPassword = randomBytes(20).toString('hex');
const memberPassword = randomBytes(10).toString('hex');
const memberEmail = 'browser-check@example.test';
const memberPhone = '0901234567';
let dataDir, server, origin, browser, adminSession;
let serverErrors = '';

async function request(route, data, session) {
  const response = await fetch(origin + '/api/' + route, {
    method: data === undefined ? 'GET' : 'POST',
    headers: {
      ...(data === undefined ? {} : {
        'Content-Type': 'application/json',
        'Idempotency-Key': randomUUID(),
      }),
      ...(session ? { Cookie: session } : {}),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await response.json();
  assert.equal(response.status, 200, route + ': ' + JSON.stringify(body));
  return { body, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

async function pageFor(size = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport: size });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors };
}

async function login(page, email, password) {
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email', { exact: true }).fill(email);
  await dialog.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    dialog.getByRole('button', { name: 'Đăng nhập', exact: true }).click(),
  ]);
}

async function screenshot(page, name) {
  if (!process.env.E2E_ARTIFACT_DIR) return;
  const directory = resolve(process.env.E2E_ARTIFACT_DIR);
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: join(directory, name + '.png'), fullPage: true });
}

before(async () => {
  if (browserOptions.skip) return;
  assert.ok(existsSync('client/dist/index.html'), 'Run npm run build before browser tests.');
  dataDir = await mkdtemp(join(tmpdir(), 'covakhoi-browser-'));
  server = spawn(process.execPath, ['server/src/index.js'], {
    env: {
      ...process.env,
      DATABASE_URL: '',
      DATA_DIR: dataDir,
      HOST: '127.0.0.1',
      PORT: '0',
      PUBLIC_ORIGIN: '',
      COOKIE_SECURE: 'false',
      ADMIN_PASSWORD: adminPassword,
      STAFF_PASSWORD: randomBytes(20).toString('hex'),
      GMAIL_USER: '',
      GMAIL_APP_PASSWORD: '',
      SEPAY_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', chunk => { serverErrors += chunk; });
  origin = await new Promise((accept, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timeout.')), 15000);
    server.stdout.on('data', chunk => {
      const address = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (address) { clearTimeout(timer); accept(address); }
    });
    server.once('exit', code => {
      clearTimeout(timer);
      reject(new Error('Server exited: ' + code + '\n' + serverErrors));
    });
  });
  adminSession = (await request('login', {
    email: 'admin@covakhoi.local', password: adminPassword,
  })).cookie;
  const challenge = (await request('captcha', {})).body;
  const fixture = new DatabaseSync(join(dataDir, 'cafe.sqlite'));
  fixture.prepare('UPDATE captchas SET digest=? WHERE id=?')
    .run(hash(challenge.key + 'abcde'), challenge.key);
  fixture.close();
  await request('register', {
    name: 'Khách kiểm thử', email: memberEmail, phone: memberPhone,
    password: memberPassword, confirmPassword: memberPassword,
    captchaKey: challenge.key, captcha: 'abcde',
  });
  browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
});

after(async () => {
  await browser?.close();
  if (server && server.exitCode === null) {
    const stopped = once(server, 'exit');
    server.kill('SIGTERM');
    await stopped;
  }
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

test('staff can manage all tables without any bookings and POS requires a table', browserOptions, async () => {
  const { context, page, errors } = await pageFor();
  try {
    await page.goto(origin + '/staff');
    await login(page, 'admin@covakhoi.local', adminPassword);
    await page.goto(origin + '/staff');
    await page.getByRole('button', { name: 'Bàn & lịch đặt', exact: true }).click();
    await page.getByRole('heading', { name: 'Quản lý trạng thái bàn' }).waitFor();
    assert.equal((await request('work', undefined, adminSession)).body.bookings.length, 0);
    assert.equal(await page.locator('.tiles .tile').count(), 12);
    await screenshot(page, 'staff-tables-without-bookings');

    await page.getByRole('button', { name: 'Bán tại quầy', exact: true }).click();
    await page.getByLabel('Hình thức').selectOption('DINE_IN');
    await page.locator('.poslist button').first().click();
    await page.getByRole('dialog').getByRole('button', { name: /Thêm món/ }).click();
    assert.equal(await page.getByRole('button', { name: 'Lập đơn tại quầy' }).isDisabled(), true);
    const table = (await request('work', undefined, adminSession)).body.tables
      .find(t => t.stateNow === 'AVAILABLE' && !t.busy);
    await page.getByLabel('Bàn phục vụ').selectOption(table.id);
    const created = page.waitForResponse(r => r.url().endsWith('/api/pos') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Lập đơn tại quầy' }).click();
    const response = await created;
    assert.equal(response.status(), 200);
    const order = await response.json();
    const stored = (await request('work', undefined, adminSession)).body.orders.find(o => o.id === order.id);
    assert.equal(stored.tableid, table.id);
    assert.ok(stored.visit);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('guest checkout records table and current visit before payment', browserOptions, async () => {
  const { context, page, errors } = await pageFor();
  try {
    const table=(await request('work',undefined,adminSession)).body.tables.find(t=>t.state==='AVAILABLE'&&!t.busy);
    await request('table',{id:table.id,state:'OCCUPIED',version:table.version},adminSession);
    const active=(await request('work',undefined,adminSession)).body.tables.find(t=>t.id===table.id);
    await page.goto(origin+'/menu');
    await page.locator('.cards .product .add').first().click();
    await page.getByRole('dialog').getByRole('button',{name:/Thêm món/}).click();
    await page.goto(origin+'/checkout');
    await page.getByRole('button',{name:'Tại quán',exact:true}).click();
    await page.getByLabel('Họ tên',{exact:true}).fill('Khách kiểm thử');
    await page.getByLabel('Điện thoại',{exact:true}).fill('0907654321');
    await page.getByLabel('Bàn phục vụ').selectOption(table.id);
    await page.getByLabel('Mã phục vụ tại bàn').fill(active.visit);
    const created=page.waitForResponse(r=>r.url().endsWith('/api/orders')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Đặt món tại quán',exact:true}).click();
    const response=await created;assert.equal(response.status(),200);
    const order=await response.json();assert.equal(order.tableid,table.id);
    await page.getByRole('dialog').getByRole('link',{name:/Theo dõi đơn hàng/}).click();
    await page.getByText('Bàn · '+table.id,{exact:true}).waitFor();
    const stored=(await request('work',undefined,adminSession)).body.orders.find(o=>o.id===order.id);
    assert.equal(stored.visit,active.visit);
    await screenshot(page,'order-with-table');
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
});

test('booking uses the configured deposit hold and table board is not duplicated', browserOptions, async () => {
  await request('manage', { action: 'config', hold: 7 }, adminSession);
  const { context, page, errors } = await pageFor();
  try {
    await page.goto(origin + '/booking');
    await login(page, memberEmail, memberPassword);
    await page.getByText('Hoàn tất cọc trong 7 phút (không quá giờ kết thúc lịch) để xác nhận lịch.', { exact: true }).waitFor();
    const submitBooking = page.getByRole('button', { name: 'Giữ bàn · thanh toán trong 7 phút', exact: true });
    const choice = page.locator('button[aria-label^="Chọn bàn "]:enabled').first();
    await choice.waitFor();
    assert.equal(await submitBooking.isDisabled(), true);
    await choice.click();
    assert.equal(await choice.getAttribute('aria-pressed'), 'true');
    await page.getByLabel('Số khách').fill('1');
    assert.equal(await submitBooking.isDisabled(), true);
    await page.getByLabel('Số khách').fill('2');
    const chosen = page.locator('button[aria-label^="Chọn bàn "]:enabled').first();
    await chosen.waitFor();
    const chosenId = (await chosen.getAttribute('aria-label')).split(' ')[2];
    await chosen.click();
    const sentAt = Date.now();
    const created = page.waitForResponse(r => r.url().endsWith('/api/book') && r.request().method() === 'POST');
    await submitBooking.click();
    const response = await created;
    assert.equal(response.status(), 200);
    const { booking } = await response.json();
    assert.equal(booking.tableid, chosenId);
    assert.ok(Date.parse(booking.expiry) >= sentAt + 7 * 60000 - 1000);
    assert.ok(Date.parse(booking.expiry) <= Date.now() + 7 * 60000 + 1000);
    await screenshot(page, 'booking-confirmation');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }

  const admin = await pageFor();
  try {
    await admin.page.goto(origin + '/staff');
    await login(admin.page, 'admin@covakhoi.local', adminPassword);
    await admin.page.goto(origin + '/staff');
    await admin.page.getByRole('button', { name: 'Bàn & lịch đặt', exact: true }).click();
    await admin.page.getByRole('heading', { name: 'Quản lý trạng thái bàn' }).waitFor();
    assert.equal(await admin.page.locator('.tiles .tile').count(), 12);
    assert.deepEqual(admin.errors, []);
  } finally { await admin.context.close(); }
});

test('public pages remain usable at a 390px mobile viewport', browserOptions, async () => {
  const { context, page, errors } = await pageFor({ width: 390, height: 844 });
  try {
    await page.goto(origin + '/');
    await page.getByRole('button', { name: 'Điều hướng', exact: true }).click();
    await page.locator('.mainnav').getByRole('link', { name: 'Thực đơn', exact: true }).click();
    await page.getByRole('heading', { name: 'Thực đơn', exact: true }).waitFor();
    assert.equal(await page.locator('.cards .product').count(), 12);
    await page.getByRole('button', { name: 'Trang 2', exact: true }).click();
    assert.equal(await page.locator('.cards .product').count(), 12);
    await page.getByLabel('Số mục mỗi trang – món').selectOption('24');
    assert.equal(await page.locator('.cards .product').count(), 24);
    await page.getByLabel('Tìm thức uống').fill('khong-co-mon-test');
    await page.getByText('Chưa có món phù hợp.').waitFor();
    await page.getByLabel('Tìm thức uống').fill('');
    assert.equal(await page.locator('.cards .product').count(), 24);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.locator('.cards .product .add').first().click();
    await page.getByRole('dialog').getByRole('button', { name: /Thêm món/ }).click();
    await screenshot(page, 'mobile-menu');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test('menu customization shows only per-product options and allows editing cart line',browserOptions,async()=>{
  const {context,page,errors}=await pageFor();
  try{
    await page.goto(origin+'/menu');
    await page.getByRole('button',{name:'Thêm Espresso',exact:true}).click();
    let modal=page.getByRole('dialog');
    assert.equal(await modal.getByLabel('Kích cỡ').count(),0);
    assert.equal(await modal.getByLabel('Đá',{exact:true}).count(),0);
    assert.deepEqual(await modal.getByLabel('Topping riêng của món').locator('option').allTextContents(),['Không','Shot espresso · +5.000 ₫']);
    await modal.getByLabel('Topping riêng của món').selectOption('Shot espresso');
    await modal.getByRole('button',{name:/Thêm món/}).click();
    await page.goto(origin+'/checkout');
    await page.getByRole('button',{name:'Sửa tùy chọn',exact:true}).click();
    modal=page.getByRole('dialog');
    assert.equal(await modal.getByLabel('Topping riêng của món').inputValue(),'Shot espresso');
    await modal.getByLabel('Topping riêng của món').selectOption('Không');
    await modal.getByRole('button',{name:/Cập nhật món/}).click();
    await page.goto(origin+'/menu');
    await page.getByLabel('Tìm thức uống').fill('tra dao');
    await page.getByRole('button',{name:'Thêm Trà đào cam sả',exact:true}).click();
    modal=page.getByRole('dialog');
    const options=await modal.getByLabel('Topping riêng của món').locator('option').allTextContents();
    assert.ok(options.some(v=>v.includes('Thêm đào')));
    assert.ok(options.every(v=>!v.includes('Shot espresso')));
    await modal.getByRole('button',{name:'Đóng',exact:true}).click();
    await page.getByLabel('Tìm thức uống').fill('banh tiramisu');
    await page.getByRole('button',{name:'Thêm Bánh tiramisu',exact:true}).click();
    modal=page.getByRole('dialog');
    assert.equal(await modal.getByLabel('Topping riêng của món').count(),0);
    assert.equal(await modal.getByLabel('Kích cỡ').count(),0);
    assert.equal(await modal.getByLabel('Đường',{exact:true}).count(),0);
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
});
