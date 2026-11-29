import { createHash, timingSafeEqual } from 'node:crypto';
import { config } from './seed.js';
import { id, now, requireThat, integer, line } from './common.js';

export async function balance(tx, uid, kind) {
  const row = await tx.one(
    'SELECT COALESCE(SUM(delta),0) AS total FROM ledger WHERE uid=? AND kind=?',
    uid,
    kind
  );
  return Number(row.total);
}
export async function postLedger(tx, uid, kind, delta, reference) {
  if (!delta || (await tx.one('SELECT id FROM ledger WHERE reference=?', reference))) return;
  await tx.add('ledger', { id: id(), uid, kind, delta, reference, created: now() });
}
export function showPayment(p) {
  if (!p) return null;
  const qr = p.method === 'QR' && p.state === 'PENDING' && p.bank && p.account;
  const query = new URLSearchParams({
    amount: String(p.amount),
    addInfo: p.id,
    accountName: p.holder,
  });
  return {
    ...p,
    qrUrl: qr
      ? 'https://img.vietqr.io/image/' +
        encodeURIComponent(p.bank) +
        '-' +
        encodeURIComponent(p.account) +
        '-compact2.svg?' +
        query
      : '',
  };
}
export async function newPayment(tx, purpose, target, amount, method) {
  const cfg = await config(tx);
  if (method === 'QR')
    requireThat(cfg.qr && cfg.bank && cfg.account, 'Cửa hàng chưa bật VietQR.');
  const p = {
    id: id('CK'),
    purpose,
    target,
    amount,
    method,
    state: 'PENDING',
    bank: method === 'QR' ? cfg.bank : '',
    account: method === 'QR' ? cfg.account : '',
    holder: method === 'QR' ? cfg.holder : '',
    providerid: null,
    created: now(),
    paidat: '',
  };
  await tx.add('payments', p);
  return showPayment(p);
}
async function award(tx, order) {
  if (!order?.uid || order.state === 'CANCELLED') return;
  const cfg = await config(tx);
  await postLedger(
    tx,
    order.uid,
    'POINTS',
    Math.floor((order.total - order.fee) / cfg.earn),
    'earn-' + order.id
  );
}
export async function reconcilePurchasePoints(tx) {
  const orders = await tx.all(
    "SELECT o.* FROM orders o JOIN payments p ON p.target=o.id AND p.purpose='ORDER' " +
    "WHERE p.state='PAID' AND o.uid<>'' AND o.state<>'CANCELLED' " +
    "AND NOT EXISTS (SELECT 1 FROM ledger l WHERE l.reference='earn-' || o.id)"
  );
  for (const order of orders) await award(tx, order);
}
export async function settle(tx, p, provider = p?.providerid ?? null) {
  requireThat(p, 'Không tìm thấy phiếu thanh toán.', 404);
  requireThat(p.state === 'PENDING', 'Phiếu đã được xử lý.', 409);
  if (p.purpose === 'BOOKING') {
    const b = await tx.one('SELECT * FROM bookings WHERE id=?', p.target);
    requireThat(
      b.state === 'HOLD' && b.expiry > now() && b.endat > now(),
      'Lịch giữ bàn đã hết hạn.',
      409
    );
    await tx.run("UPDATE bookings SET state='CONFIRMED' WHERE id=?", b.id);
  }
  if (p.purpose === 'TOPUP') await postLedger(tx, p.target, 'WALLET', p.amount, 'topup-' + p.id);
  await tx.run(
    "UPDATE payments SET state='PAID',paidat=?,providerid=? WHERE id=?",
    now(),
    provider,
    p.id
  );
  if (p.purpose === 'ORDER')
    await award(tx, await tx.one('SELECT * FROM orders WHERE id=?', p.target));
}
export async function refund(tx, p) {
  if (!p) return;
  if (p.state === 'PENDING') return tx.run("UPDATE payments SET state='VOID' WHERE id=?", p.id);
  if (p.state !== 'PAID') return;
  let manualWallet=false;
  if (p.purpose === 'ORDER') {
    const o = await tx.one('SELECT * FROM orders WHERE id=?', p.target);
    if(p.method==='WALLET') {
      manualWallet=!!(await tx.one("SELECT uid FROM account_deletions WHERE uid=? AND state='DELETED'",o.uid));
      if(!manualWallet) await postLedger(tx,o.uid,'WALLET',p.amount,'refund-'+p.id);
    }
    const earned = await tx.one('SELECT delta FROM ledger WHERE reference=?', 'earn-' + o.id);
    if (earned) await postLedger(tx, o.uid, 'POINTS', -earned.delta, 'reverse-' + o.id);
  }
  await tx.run(
    'UPDATE payments SET state=? WHERE id=?',
    (p.method === 'WALLET' && !manualWallet) || p.amount === 0 ? 'REFUNDED' : 'REFUND_DUE',
    p.id
  );
}
export async function webhook(tx, payload, auth) {
  const key = process.env.SEPAY_API_KEY;
  const digest = s => createHash('sha256').update(String(s)).digest();
  requireThat(
    key && timingSafeEqual(digest(auth), digest('Apikey ' + key)),
    'Không xác thực được webhook.',
    401
  );
  if (payload.transferType !== 'in') return { success: true };
  const provider = 'SEPAY-' + line(String(payload.id ?? ''), 80);
  if (await tx.one('SELECT id FROM payments WHERE providerid=?', provider))
    return { success: true };
  const code = [payload.code, payload.content]
    .map(value => String(value ?? '').toUpperCase().match(/\bCK[A-F0-9]{18}\b/)?.[0])
    .find(Boolean);
  if (!code) return { success: true };
  const p = await tx.one('SELECT * FROM payments WHERE id=?', code);
  if (!p) return { success: true };
  requireThat(
    p.method === 'QR' &&
      String(payload.accountNumber) === p.account &&
      Number(payload.transferAmount) === p.amount,
    'Giao dịch cần đối soát thủ công.',
    409
  );
  // A late receipt is recorded for repayment. It must never reopen an expired table.
  let late = p.state === 'VOID';
  if (p.purpose === 'BOOKING') {
    const b = await tx.one('SELECT * FROM bookings WHERE id=?', p.target);
    late =
      late ||
      (p.state === 'PENDING' && (b.state !== 'HOLD' || b.expiry <= now() || b.endat <= now()));
  }
  if (late)
    await tx.run(
      "UPDATE payments SET state='REFUND_DUE',providerid=?,paidat=? WHERE id=?",
      provider,
      now(),
      p.id
    );
  else if (p.state === 'PAID' && !p.providerid)
    await tx.run('UPDATE payments SET providerid=? WHERE id=?', provider, p.id);
  else await settle(tx, p, provider);
  return { success: true };
}
export async function redeem(tx, user, b) {
  const r = await tx.one('SELECT * FROM rewards WHERE id=? AND active=1', b.id);
  requireThat(r, 'Ưu đãi không còn áp dụng.');
  requireThat((await balance(tx, user.id, 'POINTS')) >= r.points, 'Chưa đủ điểm.');
  const voucher = id('VC');
  await postLedger(tx, user.id, 'POINTS', -r.points, 'redeem-' + voucher);
  await tx.add('vouchers', {
    id: voucher,
    uid: user.id,
    reward: r.id,
    title: r.title,
    kind: r.kind,
    value: r.value,
    state: 'AVAILABLE',
  });
  return { voucher };
}
export async function topUp(tx, user, b) {
  const amount = integer(b.amount, 10000, 10000000);
  return { payment: await newPayment(tx, 'TOPUP', user.id, amount, 'QR') };
}
