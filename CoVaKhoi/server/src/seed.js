import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { id, now, passwordHash } from './common.js';
export const defaults = {
  otpResendSeconds: 10,
  brand: 'Cỏ & Khói',
  address: '',
  hours: '07:00 – 22:00',
  bank: '',
  account: '',
  holder: '',
  qr: false,
  deposit: 30000,
  duration: 120,
  grace: 15,
  hold: 10,
  fee: 15000,
  earn: 10000,
  zones: {},
  birthdayGift: 10000,
  silver: 500000,
  gold: 1500000,
};
export async function seed(tx) {
  await tx.run("UPDATE users SET role='STAFF' WHERE role IN ('RECEPTION','CASHIER','BARISTA')");
  if (await tx.one('SELECT id FROM config LIMIT 1')) return;
  await tx.add('config', { id: 'store', data: JSON.stringify(defaults) });
  for (const [r, email, title, key] of [
    ['ADMIN', 'admin@covakhoi.local', 'Quản trị', 'ADMIN_PASSWORD'],
    ['STAFF', 'staff@covakhoi.local', 'Nhân viên', 'STAFF_PASSWORD'],
  ]) {
    const pass = process.env[key] || randomBytes(12).toString('base64url');
    if (pass.length < 10) throw new Error(key + ' phải có ít nhất 10 ký tự.');
    await tx.add('users', {
      id: id(),
      email,
      passhash: passwordHash(pass),
      name: title,
      phone: '',
      role: r,
      active: 1,
      created: now(),
    });
    if (!process.env[key]) console.log('Tài khoản lần đầu | ' + email + ' | ' + pass);
  }
  const ingredients = [
    ['bean', 'Hạt cà phê', 'g', 18000, 2000, 210],
    ['tea', 'Trà lá', 'g', 9000, 700, 150],
    ['matcha', 'Bột matcha', 'g', 4000, 450, 850],
    ['milk', 'Sữa tươi', 'ml', 55000, 5000, 32],
    ['fruit', 'Trái cây', 'g', 27000, 2800, 49],
    ['syrup', 'Syrup', 'ml', 6000, 500, 52],
    ['pastry', 'Bánh thành phẩm', 'phần', 60, 8, 13000],
  ];
  await tx.addMany('ingredients', ingredients.map(([key, name, unit, q, min, cost]) => ({
    id: key, name, unit, quantity: q, minqty: min, unitcost: cost,
  })));
  const { products } = JSON.parse(
    readFileSync(new URL('../../mock-api/db.json', import.meta.url), 'utf8')
  );
  await tx.addMany('products', products.map(p => ({ ...p, recipe: JSON.stringify(p.recipe) })));
  await tx.addMany('tableshop', Array.from({ length: 12 }, (_, index) => {
    const i = index + 1;
    return {
      id: 'B' + String(i).padStart(2, '0'),
      name: 'Bàn ' + String(i).padStart(2, '0'),
      capacity: i < 5 ? 2 : i < 10 ? 4 : 6,
      area: i <= 6 ? 'Trong nhà' : 'Sân vườn',
      state: 'AVAILABLE',
      visit: '',
      version: 0,
    };
  }));
  const rewards = [
    ['Giảm 5.000đ', 100, 'FIXED', 5000],
    ['Giảm 10%', 250, 'PERCENT', 10],
    ['Tặng topping', 500, 'TOPPING', 5000],
    ['Tặng một ly Latte Cỏ & Khói', 800, 'LATTE', 45000],
  ];
  await tx.addMany('rewards', rewards.map(([title, points, kind, value]) => ({
    id: id(), title, points, kind, value, active: 1,
  })));
}
export const config = async tx => ({
  ...defaults,
  ...JSON.parse((await tx.one("SELECT data FROM config WHERE id='store'")).data),
});
