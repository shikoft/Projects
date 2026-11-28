import { id, now, integer, line, phoneNumber, choice, requireThat } from './common.js';
import { newPayment, showPayment, balance, postLedger, settle, refund } from './payments.js';
import { ensureSeatable } from './booking.js';
import { config } from './seed.js';

async function priceLine(tx, input) {
  const p = await tx.one('SELECT * FROM products WHERE id=? AND active=1', input.id);
  requireThat(p, 'Món tạm ngừng bán.');
  const isCake = p.category === 'Bánh ngọt';
  const size = choice(input.size || 'S', isCake ? ['S'] : ['S', 'M', 'L']);
  const topping = choice(
    input.topping || 'Không',
    isCake ? ['Không'] : ['Không', 'Trân châu', 'Kem sữa']
  );
  const qty = integer(input.qty, 1, 30);
  const recipe = JSON.parse(p.recipe);
  for (const k of Object.keys(recipe))
    recipe[k] = Math.ceil(recipe[k] * { S: 1, M: 1.2, L: 1.45 }[size]);
  if (topping !== 'Không')
    recipe[topping === 'Kem sữa' ? 'milk' : 'syrup'] =
      (recipe[topping === 'Kem sữa' ? 'milk' : 'syrup'] || 0) + 20;
  const price = p.price + { S: 0, M: 6000, L: 12000 }[size] + (topping === 'Không' ? 0 : 5000);
  return {
    id: p.id,
    name: p.name,
    price,
    qty,
    size,
    topping,
    sugar: choice(input.sugar || '100%', ['0%', '50%', '100%']),
    ice: choice(input.ice || 'Vừa', ['Không', 'Ít', 'Vừa']),
    note: line(input.note || '', 150, 0),
    recipe,
  };
}
export async function quotation(tx, customer, b, kind = 'DELIVERY') {
  const cfg = await config(tx);
  requireThat(
    Array.isArray(b.items) && b.items.length > 0 && b.items.length <= 40,
    'Giỏ hàng trống hoặc quá lớn.'
  );
  const lines = [];
  for (const item of b.items) lines.push(await priceLine(tx, item));
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  let discount = 0;
  integer(subtotal, 0, 1000000000);
  const promos = await tx.all(
    'SELECT * FROM promos WHERE active=1 AND startat<=? AND endat>?',
    now(),
    now()
  );
  for (const p of promos) {
    let amount = Math.floor((subtotal * p.value) / 100);
    if (p.kind === 'BUY2GET1') {
      const prices = lines.flatMap(l => Array(l.qty).fill(l.price)).sort((a, b) => a - b);
      amount = prices.slice(0, Math.floor(prices.length / 3)).reduce((a, b) => a + b, 0);
    }
    discount = Math.max(amount, discount);
  }
  if (b.voucher) {
    requireThat(customer, 'Đăng nhập để dùng voucher.');
    const v = await tx.one(
      "SELECT * FROM vouchers WHERE id=? AND uid=? AND state='AVAILABLE'",
      b.voucher,
      customer.id
    );
    requireThat(v, 'Voucher không hợp lệ.');
    let amt = v.kind === 'PERCENT' ? Math.floor((subtotal * v.value) / 100) : v.value;
    if (v.kind === 'TOPPING')
      amt = lines.some(l => l.topping !== 'Không') ? Math.min(5000, v.value) : 0;
    if (v.kind === 'LATTE')
      amt = lines.some(l => l.id === 'M06')
        ? Math.min(lines.find(l => l.id === 'M06').price, v.value)
        : 0;
    requireThat(amt > 0, 'Giỏ hàng chưa có món áp dụng cho voucher.');
    discount += amt;
  }
  discount = Math.min(subtotal, discount);
  const zones = Object.keys(cfg.zones);
  if (kind === 'DELIVERY' && zones.length)
    requireThat(zones.includes(b.zone), 'Chọn khu vực giao hàng.');
  const fee = kind === 'DELIVERY' ? (zones.length ? cfg.zones[b.zone] : cfg.fee) : 0;
  return { lines, subtotal, discount, fee, total: subtotal - discount + fee };
}
// A walk-in table is opened by staff. A checked-in booking uses its booking id as visit.
// Do not disclose visit codes through the public tables endpoint.
async function activeTable(tx, b, user, staff = false) {
  requireThat(typeof b.tableid === 'string' && b.tableid.trim(), 'Chọn bàn phục vụ.');
  const tableid = line(b.tableid, 40);
  const t = await tx.one('SELECT * FROM tableshop WHERE id=?', tableid);
  requireThat(t && t.state === 'OCCUPIED' && t.visit, 'Bàn chưa được nhân viên mở hoặc đã kết thúc. Vui lòng chọn lại.', 409);
  if (!staff) {
    const owned = user?.role === 'CUSTOMER' && await tx.one(
      "SELECT b.id FROM bookings b JOIN member_bookings m ON m.bookingid=b.id WHERE b.id=? AND b.tableid=? AND b.state='CHECKED_IN' AND m.uid=?",
      t.visit, t.id, user.id
    );
    requireThat(owned || (typeof b.visitCode === 'string' && b.visitCode.trim().toUpperCase() === t.visit),
      'Mã phục vụ không đúng hoặc đã hết hiệu lực. Xin mã mới từ nhân viên.', 403);
  }
  return t;
}
async function posTable(tx, tableid) {
  requireThat(typeof tableid === 'string' && tableid.trim(), 'Chọn bàn cho đơn dùng tại quán.');
  const t = await tx.one('SELECT * FROM tableshop WHERE id=?', line(tableid, 40));
  await ensureSeatable(tx, t);
  if (t.state === 'OCCUPIED') {
    requireThat(t.visit, 'Bàn có khách nhưng thiếu lượt phục vụ. Liên hệ quản trị.', 409);
    return t;
  }
  const visit = id('V');
  await tx.run("UPDATE tableshop SET state='OCCUPIED',visit=?,version=version+1 WHERE id=?", visit, t.id);
  return { ...t, visit };
}
export async function createOrder(tx, user, b, pos = false) {
  const kind = choice(b.kind, pos ? ['DINE_IN', 'TAKEAWAY'] : ['DELIVERY', 'DINE_IN']);
  const customer = pos
    ? b.memberEmail
      ? await tx.one(
          "SELECT * FROM users WHERE email=? AND role='CUSTOMER' AND active=1",
          line(b.memberEmail, 140).toLowerCase()
        )
      : null
    : user?.role === 'CUSTOMER'
    ? user
    : null;
  if (pos && b.memberEmail) requireThat(customer, 'Không tìm thấy thành viên.');
  const { lines, subtotal, discount, fee, total } = await quotation(tx, customer, b, kind);
  if (b.expectedTotal !== undefined) {
    requireThat(
      b.expectedTotal === total,
      'Giá hoặc ưu đãi vừa thay đổi. Vui lòng tải lại giỏ hàng để xác nhận tổng mới.',
      409
    );
  }
  if (b.voucher) await tx.run("UPDATE vouchers SET state='USED' WHERE id=?", b.voucher);
  const method = choice(b.method, kind !== 'DELIVERY' ? ['CASH', 'QR', 'WALLET'] : ['COD', 'QR', 'WALLET']);
  let tableid = '',
    visit = '';
  if (kind === 'DINE_IN') {
    const t = pos ? await posTable(tx, b.tableid) : await activeTable(tx, b, user);
    tableid = t.id;
    visit = t.visit;
  }
  const row = {
    id: id('DH'),
    uid: customer?.id || '',
    tableid,
    visit,
    kind,
    name: pos ? customer?.name || 'Khách tại quầy' : line(b.name, 100),
    phone: pos ? customer?.phone || '' : phoneNumber(b.phone),
    address: kind !== 'DELIVERY' ? '' : line(b.address, 250, 5) + (b.zone ? ' · ' + b.zone : ''),
    lines: JSON.stringify(lines),
    subtotal,
    fee,
    discount,
    total,
    cost: 0,
    method,
    state: pos ? 'CONFIRMED' : 'PENDING',
    voucher: b.voucher || '',
    created: now(),
    completed: '',
  };
  await tx.add('orders', row);
  let p = await newPayment(tx, 'ORDER', row.id, total, method);
  if (method === 'WALLET') {
    requireThat(
      customer && (!pos || b.memberAuthorized === true),
      'Thanh toán ví cần thành viên xác nhận.'
    );
    if (pos) {
      const { passwordMatches } = await import('./common.js');
      requireThat(
        passwordMatches(line(b.memberPassword, 128), customer.passhash),
        'Mật khẩu thành viên chưa đúng.',
        403
      );
    }
    requireThat((await balance(tx, customer.id, 'WALLET')) >= total, 'Số dư ví không đủ.');
    await postLedger(tx, customer.id, 'WALLET', -total, 'buy-' + row.id);
    await settle(tx, p);
  } else if (total === 0) await settle(tx, p);
  p = showPayment(await tx.one('SELECT * FROM payments WHERE id=?', p.id));
  return { id: row.id, kind, tableid: row.tableid, payment: p, total, phone: row.phone };
}
// Recover unassigned legacy orders; a valid current visit cannot be moved.
export async function selectSeat(tx, b, user) {
  const staff = ['ADMIN','STAFF'].includes(user?.role);
  const code = line(b.code || '', 40).toUpperCase();
  const order = staff
    ? await tx.one('SELECT * FROM orders WHERE id=?', code)
    : await tx.one('SELECT * FROM orders WHERE id=? AND phone=?', code, phoneNumber(b.phone));
  requireThat(order && order.kind === 'DINE_IN', 'Đơn hoặc số điện thoại chưa đúng.', 404);
  requireThat(!['COMPLETED','CANCELLED'].includes(order.state), 'Đơn đã kết thúc.', 409);
  const t = await activeTable(tx, b, user, staff);
  if (order.tableid === t.id && order.visit === t.visit) return { tableid: t.id };
  if (order.tableid || order.visit) {
    // Only staff may repair a legacy link that no longer represents an active visit.
    const current = order.visit && await tx.one("SELECT id FROM tableshop WHERE visit=? AND state='OCCUPIED'", order.visit);
    requireThat(staff && !current, 'Đơn đã có lượt phục vụ đang hoạt động.', 409);
  }
  await tx.run('UPDATE orders SET visit=?,tableid=? WHERE id=?', t.visit, t.id, order.id);
  return { tableid: t.id };
}
export async function consume(tx, order, user) {
  let cost = 0;
  const amounts = {};
  for (const l of JSON.parse(order.lines))
    for (const [k, v] of Object.entries(l.recipe)) amounts[k] = (amounts[k] || 0) + l.qty * v;
  for (const [key, qty] of Object.entries(amounts)) {
    const ing = await tx.one('SELECT * FROM ingredients WHERE id=?', key);
    requireThat(ing && ing.quantity >= qty, 'Thiếu nguyên liệu ' + (ing?.name || key) + '.', 409);
    cost += ing.unitcost * qty;
    await tx.run('UPDATE ingredients SET quantity=quantity-? WHERE id=?', qty, key);
    await tx.add('stocklog', {
      id: id(),
      ingredient: key,
      delta: -qty,
      cost: ing.unitcost,
      reason: 'Pha chế ' + order.id,
      supplier: '',
      actor: user.id,
      created: now(),
    });
  }
  await tx.run('UPDATE orders SET cost=? WHERE id=?', cost, order.id);
}
export function nextState(o) {
  return {
    PENDING: 'CONFIRMED',
    CONFIRMED: 'PREPARING',
    PREPARING: 'READY',
    READY: o.kind === 'DELIVERY' ? 'SHIPPING' : 'COMPLETED',
    SHIPPING: 'COMPLETED',
  }[o.state];
}
export async function orderAction(tx, user, b) {
  const o = await tx.one('SELECT * FROM orders WHERE id=?', b.id);
  requireThat(o, 'Không tìm thấy đơn.', 404);
  const p = await tx.one("SELECT * FROM payments WHERE purpose='ORDER' AND target=?", o.id);
  if (b.state === 'CANCELLED') {
    requireThat(
      o.state !== 'CANCELLED' && (o.state !== 'COMPLETED' || user.role === 'ADMIN'),
      'Không thể hủy đơn này.',
      409
    );
    await refund(tx, p);
    if (o.voucher) await tx.run("UPDATE vouchers SET state='AVAILABLE' WHERE id=?", o.voucher);
  } else {
    requireThat(b.state === nextState(o), 'Trạng thái đơn đã đổi. Hãy tải lại.', 409);
    if (o.kind === 'DINE_IN') {
      const t = await tx.one('SELECT * FROM tableshop WHERE id=?', o.tableid);
      requireThat(t && t.state === 'OCCUPIED' && t.visit && t.visit === o.visit,
        'Đơn tại quán chưa gắn lượt phục vụ hợp lệ. Gắn bàn trước khi xử lý.', 409);
    }
    if (b.state === 'PREPARING') await consume(tx, o, user);
    if (b.state === 'COMPLETED')
      requireThat(p.state === 'PAID', 'Xác nhận đã thu tiền trước khi hoàn tất.', 409);
  }
  await tx.run(
    'UPDATE orders SET state=?,completed=? WHERE id=?',
    b.state,
    b.state === 'COMPLETED' ? now() : o.completed,
    o.id
  );
  if (b.state === 'COMPLETED' || (b.state === 'CANCELLED' && o.state === 'COMPLETED')) {
    const sign = b.state === 'COMPLETED' ? 1 : -1;
    await tx.add('saleslog', {
      id: id(),
      orderid: o.id,
      gross: sign * o.subtotal,
      discount: sign * o.discount,
      fee: sign * o.fee,
      net: sign * o.total,
      created: now(),
    });
  }
}
export async function track(tx, b) {
  const phone = phoneNumber(b.phone);
  const code = line(b.code, 40).toUpperCase();
  const o = await tx.one('SELECT * FROM orders WHERE id=? AND phone=?', code, phone);
  if (o) {
    const p = await tx.one("SELECT * FROM payments WHERE purpose='ORDER' AND target=?", o.id);
    const lines = JSON.parse(o.lines).map(({ recipe, ...rest }) => rest);
    return {
      type: 'order',
      id: o.id,
      kind: o.kind,
      tableid: o.tableid,
      state: o.state,
      total: o.total,
      lines,
      payment: showPayment(p),
      created: o.created,
    };
  }
  const r = await tx.one('SELECT * FROM bookings WHERE id=? AND phone=?', code, phone);
  requireThat(r, 'Mã hoặc số điện thoại chưa đúng.', 404);
  return {
    type: 'booking',
    expiry: r.expiry,
    id: r.id,
    state: r.state === 'HOLD' && r.expiry <= now() ? 'EXPIRED' : r.state,
    start: r.startat,
    end: r.endat,
    table: r.tableid,
    total: r.deposit,
    payment: showPayment(
      await tx.one("SELECT * FROM payments WHERE purpose='BOOKING' AND target=?", r.id)
    ),
  };
}
