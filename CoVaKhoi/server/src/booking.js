import { id, now, integer, line, choice, phoneNumber, requireThat } from './common.js';
import { config } from './seed.js';
import { newPayment, refund, showPayment } from './payments.js';

export function period(start, end) {
  const a = new Date(start),
    b = new Date(end);
  requireThat(Number.isFinite(+a) && Number.isFinite(+b) && +b > +a, 'Khung giờ không hợp lệ.');
  return [a.toISOString(), b.toISOString()];
}
export async function publicTables(tx, start, end) {
  const stamp = now();
  const list = await tx.all('SELECT * FROM tableshop ORDER BY id');
  const busy = await tx.all(
    "SELECT tableid,startat,endat,state,id FROM bookings WHERE endat>? AND (state IN ('CONFIRMED','CHECKED_IN') OR (state='HOLD' AND expiry>?)) ORDER BY startat",
    stamp,
    stamp
  );
  return list.map(t => {
    const entries = busy.filter(b => b.tableid === t.id);
    const active = entries.find(
      b => b.startat <= stamp && b.endat > stamp && b.state === 'CONFIRMED'
    );
    const overlaps = entries.some(b => b.startat < end && b.endat > start);
    return {
      ...t,
      visit: undefined,
      stateNow: t.state === 'AVAILABLE' && active ? 'RESERVED' : t.state,
      busy: overlaps || t.state === 'MAINTENANCE' || (start <= stamp && t.state !== 'AVAILABLE'),
      next: entries.find(b => b.state === 'CONFIRMED')?.startat || null,
    };
  });
}
export async function book(tx, b) {
  const cfg = await config(tx),
    [startat, endat] = period(b.start, b.end);
  requireThat(
    +new Date(startat) >= Date.now() - 30000 &&
      +new Date(endat) > Date.now() &&
      +new Date(endat) - new Date(startat) <= 8 * 3600000 &&
      +new Date(startat) < Date.now() + 180 * 86400000,
    'Chọn một khung giờ tương lai, tối đa 8 tiếng trong 180 ngày tới.'
  );
  requireThat(typeof b.tableid === 'string' && b.tableid.trim(), 'Vui lòng chọn bàn muốn đặt.');
  const tableid = line(b.tableid, 40);
  requireThat(Number.isSafeInteger(b.guests) && b.guests >= 1, 'Số khách không hợp lệ.');
  const tables = await publicTables(tx, startat, endat);
  const table = tables.find(t => t.id === tableid);
  requireThat(table, 'Không tìm thấy bàn đã chọn. Hãy chọn lại.', 409);
  requireThat(!table.busy, 'Bàn đã chọn không còn trống trong khung giờ này. Hãy chọn bàn hoặc giờ khác.', 409);
  requireThat(b.guests <= table.capacity, 'Bàn đã chọn không đủ chỗ cho số khách.');
  const row = {
    id: id('B'),
    tableid: table.id,
    name: line(b.name, 100),
    phone: phoneNumber(b.phone),
    guests: integer(b.guests, 1, table.capacity),
    startat,
    endat,
    expiry: new Date(Math.min(Date.now() + cfg.hold * 60000, Date.parse(endat))).toISOString(),
    state: 'HOLD',
    deposit: cfg.deposit,
    created: now(),
  };
  await tx.add('bookings', row);
  const payment = await newPayment(tx, 'BOOKING', row.id, row.deposit, choice(b.method || (cfg.qr ? 'QR' : 'COUNTER'), ['QR', 'COUNTER']));
  return { booking: row, payment: showPayment(payment) };
}
export async function bookingAction(tx, b) {
  const row = await tx.one('SELECT * FROM bookings WHERE id=?', b.id);
  requireThat(row, 'Không tìm thấy lịch đặt.', 404);
  const t = await tx.one('SELECT * FROM tableshop WHERE id=?', row.tableid);
  const payment = await tx.one(
    "SELECT * FROM payments WHERE purpose='BOOKING' AND target=?",
    row.id
  );
  const stamp = now();
  const cfg = await config(tx);
  if (b.action === 'CHECK_IN') {
    requireThat(
      row.state === 'CONFIRMED' &&
        row.startat <= stamp &&
        stamp < row.endat &&
        t.state === 'AVAILABLE',
      'Chưa tới giờ, lịch chưa xác nhận hoặc bàn chưa trống.',
      409
    );
    await tx.run(
      "UPDATE tableshop SET state='OCCUPIED',visit=?,version=version+1 WHERE id=?",
      row.id,
      t.id
    );
    await tx.run("UPDATE bookings SET state='CHECKED_IN' WHERE id=?", row.id);
  } else if (b.action === 'NO_SHOW') {
    requireThat(
      row.state === 'CONFIRMED' && Date.now() >= +new Date(row.startat) + cfg.grace * 60000,
      'Chưa đủ điều kiện ghi nhận vắng.',
      409
    );
    await tx.run("UPDATE bookings SET state='NO_SHOW' WHERE id=?", row.id);
  } else {
    choice(b.action, ['CANCEL']);
    requireThat(['HOLD', 'CONFIRMED'].includes(row.state), 'Lịch đã được xử lý.', 409);
    await tx.run("UPDATE bookings SET state='CANCELLED' WHERE id=?", row.id);
    await refund(tx, payment);
  }
}
export async function tableAction(tx, b) {
  const t = await tx.one('SELECT * FROM tableshop WHERE id=?', b.id);
  requireThat(t && t.version === b.version, 'Bàn vừa thay đổi. Hãy tải lại.', 409);
  const allowed = {
    AVAILABLE: ['OCCUPIED', 'MAINTENANCE'],
    OCCUPIED: ['CLEANING'],
    CLEANING: ['AVAILABLE'],
    MAINTENANCE: ['AVAILABLE'],
  };
  requireThat(allowed[t.state].includes(b.state), 'Bước chuyển bàn không hợp lệ.', 409);
  if (b.state === 'OCCUPIED') await ensureSeatable(tx, t);
  if (t.state === 'OCCUPIED') {
    requireThat(t.visit, 'Bàn thiếu lượt phục vụ. Liên hệ quản trị.', 409);
    const open = await tx.one(
      "SELECT id FROM orders WHERE (visit=? OR (tableid=? AND visit='')) AND state NOT IN ('COMPLETED','CANCELLED')",
      t.visit, t.id
    );
    requireThat(!open, 'Còn đơn đang phục vụ tại bàn.', 409);
    const dep = await tx.one(
      "SELECT * FROM payments WHERE purpose='BOOKING' AND target=?",
      t.visit
    );
    if (dep) await refund(tx, dep);
    await tx.run("UPDATE bookings SET state='FINISHED' WHERE id=? AND state='CHECKED_IN'", t.visit);
  }
  await tx.run(
    'UPDATE tableshop SET state=?,visit=?,version=version+1 WHERE id=?',
    b.state,
    b.state === 'OCCUPIED' ? id('V') : '',
    t.id
  );
}
export async function ensureSeatable(tx, t) {
  requireThat(t && ['AVAILABLE', 'OCCUPIED'].includes(t.state), 'Bàn chưa sẵn sàng.', 409);
  if (t.state === 'OCCUPIED') {
    requireThat(t.visit, 'Bàn thiếu lượt phục vụ.', 409);
    return;
  }
  const active = await tx.one(
    "SELECT id FROM bookings WHERE tableid=? AND startat<=? AND endat>? AND (state='CONFIRMED' OR (state='HOLD' AND expiry>?))",
    t.id,
    now(),
    now(),
    now()
  );
  requireThat(!active, 'Bàn đến giờ giữ chỗ. Xử lý lịch và check-in trước.', 409);
}
