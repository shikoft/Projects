const freshKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join(
    ''
  );
export const fmt = n => new Intl.NumberFormat('vi-VN').format(Number(n) || 0) + ' ₫';
export const dt = s =>
  s
    ? new Date(s).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
export const localTime = d => new Date(+d + 7 * 3600000).toISOString().slice(0, 16);
export const iso = s => new Date(s + ':00+07:00').toISOString();
export const labels = {
  AVAILABLE: 'Trống',
  RESERVED: 'Đang giữ bàn',
  OCCUPIED: 'Có khách',
  CLEANING: 'Chờ dọn',
  MAINTENANCE: 'Bảo trì',
  HOLD: 'Chờ cọc',
  EXPIRED: 'Hết hạn',
  CHECKED_IN: 'Đã đến',
  FINISHED: 'Đã trả bàn',
  NO_SHOW: 'Vắng mặt',
  CONFIRMED: 'Đã xác nhận',
  PENDING: 'Chờ xử lý',
  CANCELLED: 'Đã hủy',
  PREPARING: 'Đang pha',
  READY: 'Sẵn sàng',
  SHIPPING: 'Đang giao',
  COMPLETED: 'Hoàn tất',
  PAID: 'Đã thanh toán',
  VOID: 'Đã hủy phiếu',
  REFUND_DUE: 'Chờ hoàn tiền',
  REFUNDED: 'Đã hoàn',
  TAKEAWAY: 'Mang đi',
  DINE_IN: 'Tại bàn',
  DELIVERY: 'Giao hàng',
  CASH: 'Tiền mặt',
  QR: 'VietQR',
  COD: 'Khi nhận hàng',
  WALLET: 'Ví thành viên',
  COUNTER: 'Cọc tại quầy',
  ADMIN: 'Quản trị',
  STAFF: 'Nhân viên',
  CUSTOMER: 'Thành viên',
  ORDER: 'Đơn hàng',
  BOOKING: 'Cọc bàn',
  TOPUP: 'Nạp ví',
  POINTS: 'Điểm',
  FIXED: 'Giảm tiền',
  PERCENT: 'Giảm %',
  TOPPING: 'Tặng topping',
  LATTE: 'Tặng latte',
  BUY2GET1: 'Mua 2 tặng 1',
};
export const label = key => labels[key] || key;
export async function api(path, data, key) {
  const opts = { credentials: 'same-origin' };
  if (data !== undefined)
    Object.assign(opts, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key || freshKey() },
      body: JSON.stringify(data),
    });
  const response = await fetch('/api/' + path, opts);
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'Không kết nối được máy chủ.'), { captchaRequired: result.captchaRequired });
  return result;
}
export function formData(e) {
  return Object.fromEntries(new FormData(e.currentTarget));
}
export const next = o =>
  ({
    PENDING: 'CONFIRMED',
    CONFIRMED: 'PREPARING',
    PREPARING: 'READY',
    READY: o.kind === 'DELIVERY' ? 'SHIPPING' : 'COMPLETED',
    SHIPPING: 'COMPLETED',
  }[o.state]);
export async function createOnce(path, data) {
  const bytes = new TextEncoder().encode(path + JSON.stringify(data));
  const digest = crypto.subtle
    ? new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    : null;
  const short = () =>
    bytes.reduce((h, b) => Math.imul(h ^ b, 16777619) >>> 0, 2166136261).toString(16);
  const k =
    'ck-request-' +
    (digest ? Array.from(digest, n => n.toString(16).padStart(2, '0')).join('') : short());
  const token = sessionStorage.getItem(k) || freshKey();
  sessionStorage.setItem(k, token);
  const result = await api(path, data, token);
  sessionStorage.removeItem(k);
  return result;
}
