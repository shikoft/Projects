import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

export const now = () => new Date().toISOString();
export const id = (prefix = '') => prefix + randomBytes(9).toString('hex').toUpperCase();
export const hash = value => createHash('sha256').update(value).digest('hex');
export const json = value => JSON.stringify(value);
export function requireThat(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}
export function line(value, max = 180, min = 1) {
  requireThat(
    typeof value === 'string' && value.trim().length >= min && value.trim().length <= max,
    'Nội dung trống hoặc vượt giới hạn.'
  );
  return value.trim();
}
export function integer(value, min, max) {
  requireThat(
    Number.isSafeInteger(value) && value >= min && value <= max,
    'Giá trị số ngoài giới hạn.'
  );
  return value;
}
export function choice(value, list) {
  requireThat(list.includes(value), 'Lựa chọn không hợp lệ.');
  return value;
}
export function phoneNumber(value) {
  const result = line(value, 24)
    .replace(/[\s.-]/g, '')
    .replace(/^\+84/, '0');
  requireThat(/^0\d{9}$/.test(result), 'Nhập số điện thoại Việt Nam gồm 10 số.');
  return result;
}
export function emailAddress(value) {
  const result = line(value, 140).toLowerCase();
  requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result), 'Email không hợp lệ.');
  return result;
}
export function passwordHash(value) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(value, salt, 64).toString('hex');
}
export function passwordMatches(value, stored) {
  const [salt, digest] = stored.split(':');
  return timingSafeEqual(scryptSync(value, salt, 64), Buffer.from(digest, 'hex'));
}
export const permissions = {
  ADMIN: ['tables', 'pos', 'orders', 'kitchen', 'pay', 'admin'],
  STAFF: ['tables', 'pos', 'orders', 'kitchen', 'pay'],
  CUSTOMER: [],
};
export function permit(user, permission) {
  requireThat(user, 'Vui lòng đăng nhập.', 401);
  requireThat(
    permissions[user.role]?.includes(permission),
    'Tài khoản chưa được cấp quyền này.',
    403
  );
}
