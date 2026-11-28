import { requireThat, permit } from './common.js';
import { showPayment } from './payments.js';

const sizes = [6, 10, 12, 20, 24, 48, 50];
function positive(value, fallback, label) {
  if (value === undefined) return fallback;
  requireThat(/^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0, label + ' không hợp lệ.');
  return Number(value);
}
export function pageRequest(b) {
  const page = positive(b.page, 1, 'Trang');
  const size = positive(b.pageSize, 10, 'Kích thước trang');
  requireThat(sizes.includes(size), 'Kích thước trang không hợp lệ.');
  return { page, size };
}
async function sqlPage(tx, spec, b) {
  const { page: requested, size } = pageRequest(b);
  const params = spec.params || [];
  const count = await tx.one('SELECT COUNT(*) AS n FROM ' + spec.from, ...params);
  const total = Number(count.n);
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(requested, pages);
  const rows = await tx.all('SELECT ' + (spec.select || '*') + ' FROM ' + spec.from + ' ORDER BY ' + spec.order + ' LIMIT ? OFFSET ?', ...params, size, (page - 1) * size);
  return { rows: spec.map ? await spec.map(rows) : rows, page, pageSize: size, total, pages };
}
async function attachPayments(tx, rows, purpose) {
  if (!rows.length) return [];
  const payments = await tx.all('SELECT * FROM payments WHERE purpose=? AND target IN (' + rows.map(() => '?').join(',') + ')', purpose, ...rows.map(r => r.id));
  const byTarget = new Map(payments.map(p => [p.target, p]));
  return rows.map(r => purpose === 'ORDER'
    ? { ...r, lines: JSON.parse(r.lines), payment: byTarget.get(r.id) || null }
    : { ...r, state: r.state === 'HOLD' && r.expiry < new Date().toISOString() ? 'EXPIRED' : r.state, payment: byTarget.get(r.id) || null });
}
// SQL identifiers and clauses are fixed server-side. Values are bound parameters.
export async function pagedList(tx, user, b) {
  const resource = b.resource;
  const adminSpecs = {
    'admin-stocklog': ['stocklog', 'created DESC, id DESC'],
    'admin-audit': ['audit', 'created DESC, id DESC'],
    'admin-feedback': ['feedback', 'created DESC, id DESC'],
    'admin-expenses': ['expenses', 'created DESC, id DESC'],
    'admin-roster': ['roster', 'startat DESC, id DESC'],
    'admin-shifts': ['shifts', 'startat DESC, id DESC'],
  };
  if (Object.hasOwn(adminSpecs, resource)) {
    permit(user, 'admin');
    const [from, order] = adminSpecs[resource];
    return sqlPage(tx, { from, order }, b);
  }
  if (typeof resource === 'string' && resource.startsWith('member-')) {
    requireThat(user, 'Vui lòng đăng nhập.', 401);
    requireThat(user.role === 'CUSTOMER', 'Cần tài khoản thành viên.', 403);
    const params = [user.id];
    const specs = {
      'member-orders': { from: 'orders WHERE uid=?', select: 'id,total,state,phone,created', order: 'created DESC,id DESC', params },
      'member-bookings': { from: 'bookings b JOIN member_bookings m ON m.bookingid=b.id WHERE m.uid=?', select: 'b.id,b.tableid,b.guests,b.startat,b.endat,b.state,b.deposit,b.phone,b.created', order: 'b.startat DESC,b.id DESC', params },
      'member-ledger': { from: 'ledger WHERE uid=?', order: 'created DESC,id DESC', params },
      'member-topups': { from: "payments WHERE purpose='TOPUP' AND target=?", order: 'created DESC,id DESC', params, map: rows => rows.map(showPayment) },
    };
    requireThat(Object.hasOwn(specs, resource), 'Danh sách không tồn tại.', 404);
    return sqlPage(tx, specs[resource], b);
  }
  if (typeof resource === 'string' && resource.startsWith('staff-')) {
    requireThat(user, 'Vui lòng đăng nhập.', 401);
    requireThat(user.role !== 'CUSTOMER', 'Khu vực dành cho nhân viên.', 403);
    if (resource === 'staff-orders') {
      const filter = b.filter || 'OPEN';
      requireThat(['ALL','OPEN','PENDING','CONFIRMED','PREPARING','READY','SHIPPING','COMPLETED','CANCELLED'].includes(filter), 'Trạng thái không hợp lệ.');
      const from = filter === 'ALL' ? 'orders' : filter === 'OPEN' ? "orders WHERE state NOT IN ('CANCELLED','COMPLETED')" : 'orders WHERE state=?';
      return sqlPage(tx, { from, params: ['ALL','OPEN'].includes(filter) ? [] : [filter], order: 'created DESC,id DESC', map: rows => attachPayments(tx, rows, 'ORDER') }, b);
    }
    if (resource === 'staff-bookings') return sqlPage(tx, { from: 'bookings', order: 'startat DESC,id DESC', map: rows => attachPayments(tx, rows, 'BOOKING') }, b);
    if (resource === 'staff-payments' || resource === 'staff-topups') {
      if (resource === 'staff-topups') permit(user, 'admin');
      return sqlPage(tx, { from: resource === 'staff-topups' ? "payments WHERE purpose='TOPUP'" : "payments WHERE purpose<>'TOPUP'", order: 'created DESC,id DESC', map: rows => rows.map(showPayment) }, b);
    }
    if (resource === 'staff-roster') return sqlPage(tx, { from: 'roster WHERE uid=?', params: [user.id], order: 'startat DESC,id DESC' }, b);
  }
  requireThat(false, 'Danh sách không tồn tại.', 404);
}
export async function memberPayment(tx, user, b) {
  requireThat(user, 'Vui lòng đăng nhập.', 401);
  requireThat(user.role === 'CUSTOMER', 'Cần tài khoản thành viên.', 403);
  const p = await tx.one("SELECT * FROM payments WHERE id=? AND purpose='TOPUP' AND target=?", b.id || '', user.id);
  requireThat(p, 'Không tìm thấy phiếu.', 404);
  return showPayment(p);
}
