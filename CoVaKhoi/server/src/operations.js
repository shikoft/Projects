import { gmailStatus, saveGmail, saveTemplate } from './gmail-settings.js';
import { requestContactChange, recordOtpFailure } from './account-security.js';
import bankCodes from './bank-codes.json' with { type: 'json' };
import {
  id,
  now,
  requireThat,
  line,
  integer,
  choice,
  emailAddress,
  passwordHash,
  passwordMatches,
  hash,
  phoneNumber,
} from './common.js';
import { config } from './seed.js';
import { menuPolicy, saveProductToppings } from './menu-options.js';
import { period, publicTables } from './booking.js';
import { showPayment, balance } from './payments.js';
import { deletionColumns, deletionJoin } from './account-deletion.js';
export const cleanUser = u =>
  u
    ? { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, active: u.active, ...(u.deletion_state?{deletionState:u.deletion_state,deletionDue:u.deletion_due}:{}) }
    : null;
export async function account(tx, u, compact = false) {
  const cfg = await config(tx);
  const profile = await tx.one('SELECT birthday FROM profiles WHERE uid=?', u.id);
  const paid = await tx.one(
    "SELECT COALESCE(SUM(total-fee),0) AS spend FROM orders WHERE uid=? AND state='COMPLETED'",
    u.id
  );
  const spend = Number(paid.spend);
  return {
    birthday: profile?.birthday || '',
    spend,
    tier: spend >= cfg.gold ? 'Vàng' : spend >= cfg.silver ? 'Bạc' : 'Thành viên',
    user: cleanUser(u),
    wallet: await balance(tx, u.id, 'WALLET'),
    points: await balance(tx, u.id, 'POINTS'),
    ...(compact ? { orderCount: Number((await tx.one('SELECT COUNT(*) AS n FROM orders WHERE uid=?',u.id)).n) } : {}),
    ledger: compact ? [] : await tx.all('SELECT * FROM ledger WHERE uid=? ORDER BY created DESC', u.id),
    vouchers: await tx.all('SELECT * FROM vouchers WHERE uid=? ORDER BY id', u.id),
    rewards: await tx.all('SELECT * FROM rewards WHERE active=1 ORDER BY points'),
    orders: compact ? [] : await tx.all(
      'SELECT id,total,state,phone,created FROM orders WHERE uid=? ORDER BY created DESC', u.id
    ),
    bookings: compact ? [] : await tx.all(
      "SELECT b.id,b.tableid,b.guests,b.startat,b.endat,b.state,b.deposit,b.phone,b.created " +
      "FROM bookings b JOIN member_bookings m ON m.bookingid=b.id WHERE m.uid=? ORDER BY b.startat DESC", u.id
    ),
    payments: compact ? [] : (
      await tx.all(
        "SELECT * FROM payments WHERE purpose='TOPUP' AND target=? ORDER BY created DESC",
        u.id
      )
    ).map(showPayment),
  };
}
export async function workplace(tx, u, compact = false) {
  const stamp = now();
  const orders = compact ? [] : await tx.all('SELECT * FROM orders ORDER BY created DESC');
  const payments = compact ? [] : await tx.all('SELECT * FROM payments ORDER BY created DESC');
  const bookings = compact ? [] : await tx.all('SELECT * FROM bookings ORDER BY startat DESC');
  const visits = new Map((await tx.all("SELECT id,visit FROM tableshop WHERE state='OCCUPIED'")).map(t => [t.id, t.visit]));
  return {
    orders: orders.map(o => ({
      ...o,
      lines: JSON.parse(o.lines),
      payment: payments.find(p => p.purpose === 'ORDER' && p.target === o.id),
    })),
    tables: (await publicTables(tx, stamp, stamp)).map(t => ({ ...t, visit: visits.get(t.id) || '' })),
    bookings: bookings.map(b => ({
          ...b,
          state: b.state === 'HOLD' && b.expiry < stamp ? 'EXPIRED' : b.state,
          payment: payments.find(p => p.purpose === 'BOOKING' && p.target === b.id),
        })),
    payments: payments
      .filter(p => u.role === 'ADMIN' || p.purpose !== 'TOPUP')
      .map(showPayment),
    shift: await tx.one("SELECT * FROM shifts WHERE uid=? AND endat=''", u.id),
    roster: compact ? [] : await tx.all('SELECT * FROM roster WHERE uid=? ORDER BY startat DESC', u.id),
  };
}
export async function adminData(tx, compact = false) {
  const cfg=await config(tx);
  return {
    gmail: await gmailStatus(tx),
    config: cfg,
    products: (await tx.all('SELECT * FROM products ORDER BY id')).map(p=>({...p,customization:menuPolicy(p,cfg)})),
    ingredients: await tx.all('SELECT * FROM ingredients ORDER BY name'),
    stocklog: compact ? [] : await tx.all('SELECT * FROM stocklog ORDER BY created DESC LIMIT 250'),
    users: (await tx.all('SELECT u.*, '+deletionColumns+' FROM users u'+deletionJoin+'ORDER BY u.created DESC')).map(cleanUser),
    rewards: await tx.all('SELECT * FROM rewards ORDER BY points'),
    expenses: compact ? [] : await tx.all('SELECT * FROM expenses ORDER BY created DESC'),
    promos: await tx.all('SELECT * FROM promos ORDER BY startat DESC'),
    shifts: compact ? [] : await tx.all('SELECT * FROM shifts ORDER BY startat DESC'),
    roster: compact ? [] : await tx.all('SELECT * FROM roster ORDER BY startat DESC'),
    audit: compact ? [] : await tx.all('SELECT * FROM audit ORDER BY created DESC LIMIT 200'),
    feedback: compact ? [] : await tx.all('SELECT * FROM feedback ORDER BY created DESC LIMIT 100'),
  };
}
export async function report(tx, start, end) {
  const [a, b] = period(start, end);
  const sales = await tx.all(
    'SELECT * FROM saleslog WHERE created>=? AND created<? ORDER BY created',
    a,
    b
  );
  const expense = await tx.all('SELECT amount FROM expenses WHERE created>=? AND created<?', a, b);
  const usage = await tx.all(
    'SELECT delta,cost,reason FROM stocklog WHERE delta<0 AND created>=? AND created<?',
    a,
    b
  );
  const payments = await tx.all(
    'SELECT purpose,method,amount,state FROM payments WHERE paidat>=? AND paidat<?',
    a,
    b
  );
  const cashRefunds = await tx.all(
    "SELECT p.amount FROM audit a JOIN payments p ON p.id=a.target WHERE a.action='refund-finish' AND a.created>=? AND a.created<?",
    a,
    b
  );
  const refundsWallet = await tx.all(
    "SELECT delta FROM ledger WHERE kind='WALLET' AND reference LIKE 'refund-%' AND created>=? AND created<?",
    a,
    b
  );
  const sum = (rows, f) => rows.reduce((s, r) => s + f(r), 0);
  const gross = sum(sales, r => r.gross),
    net = sum(sales, r => r.net),
    discount = sum(sales, r => r.discount);
  const cost = sum(usage, r => -r.delta * r.cost),
    expenses = sum(expense, r => r.amount),
    fees = sum(sales, r => r.fee);
  const volume = sales.filter(x => x.gross > 0).length;
  const byHour = Array(24).fill(0),
    items = {};
  for (const r of sales) {
    const h = (new Date(r.created).getUTCHours() + 7) % 24;
    byHour[h] += r.net;
    const o = await tx.one('SELECT lines FROM orders WHERE id=?', r.orderid);
    for (const l of JSON.parse(o.lines))
      items[l.name] = (items[l.name] || 0) + (r.gross < 0 ? -1 : 1) * l.qty;
  }
  return {
    gross,
    net,
    discount,
    fees,
    cost,
    expenses,
    profit: net - cost - expenses,
    volume,
    average: volume
      ? Math.round(
          sum(
            sales.filter(r => r.gross > 0),
            r => r.net
          ) / volume
        )
      : 0,
    receipts: sum(
      payments.filter(x => x.method !== 'WALLET'),
      r => r.amount
    ),
    refunded: sum(cashRefunds, r => r.amount) + sum(refundsWallet, r => r.delta),
    byHour,
    top: Object.entries(items)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 8),
  };
}
export async function adminAction(tx, u, b) {
  if (b.action === 'mail-reset' || b.action === 'mail-contact' || b.action === 'mail-notice') return saveTemplate(tx, { ...b, kind: b.action.slice(5) });
  if (b.action === 'gmail') return saveGmail(tx, b);
  if (b.action === 'product-toppings') return saveProductToppings(tx,b);
  if (b.action === 'config') {
    const cfg = await config(tx);
    for (const k of ['brand', 'address', 'hours', 'bank', 'account', 'holder'])
      if (k in b) cfg[k] = line(b[k], k === 'address' ? 250 : 100, k === 'brand' ? 1 : 0);
    for (const [k, min, max] of [
      ['otpResendSeconds', 1, 3600],
      ['deposit', 1000, 5000000],
      ['duration', 15, 480],
      ['hold', 1, 60],
      ['grace', 0, 120],
      ['fee', 0, 200000],
      ['earn', 100, 1000000],
    ])
      if (k in b) cfg[k] = integer(b[k], min, max);
    if ('bank' in b || 'account' in b) cfg.qr = Boolean(cfg.bank || cfg.account);
    if ('zones' in b) {
      let z;
      try {
        z = JSON.parse(b.zones);
      } catch {
        requireThat(false, 'Danh sách khu vực phải là JSON hợp lệ.');
      }
      requireThat(
        z && typeof z === 'object' && !Array.isArray(z) && Object.keys(z).length <= 25,
        'Tối đa 25 khu vực.'
      );
      for (const [name, fee] of Object.entries(z)) {
        line(name, 60);
        integer(fee, 0, 200000);
      }
      cfg.zones = z;
    }
    for (const key of ['birthdayGift', 'silver', 'gold'])
      if (key in b) cfg[key] = integer(b[key], 0, 100000000);
    requireThat(cfg.gold >= cfg.silver, 'Ngưỡng hạng Vàng phải từ hạng Bạc trở lên.');
    if ('bank' in b) cfg.bank = bankCodes[cfg.bank.trim().toUpperCase()] || cfg.bank.trim();
    if (cfg.qr)
      requireThat(
        /^\d{6}$/.test(cfg.bank) && /^\d{4,25}$/.test(cfg.account),
        'Cần mã ngân hàng VietQR hợp lệ hoặc BIN 6 số, số tài khoản nhận tiền.'
      );
    await tx.run('UPDATE config SET data=? WHERE id=?', JSON.stringify(cfg), 'store');
  } else if (b.action === 'stock') {
    const ing = await tx.one('SELECT * FROM ingredients WHERE id=?', b.ingredient);
    requireThat(ing, 'Nguyên liệu không tồn tại.');
    const delta = integer(b.delta, -1000000, 1000000);
    requireThat(delta !== 0 && ing.quantity + delta >= 0, 'Tồn kho sau điều chỉnh không hợp lệ.');
    const cost = delta > 0 ? integer(b.cost, 0, 1000000) : ing.unitcost;
    const average =
      delta > 0
        ? Math.round((ing.quantity * ing.unitcost + delta * cost) / (ing.quantity + delta))
        : ing.unitcost;
    await tx.run(
      'UPDATE ingredients SET quantity=quantity+?,unitcost=? WHERE id=?',
      delta,
      average,
      ing.id
    );
    await tx.add('stocklog', {
      id: id(),
      ingredient: ing.id,
      delta,
      cost,
      reason: line(b.reason),
      supplier: line(b.supplier || '', 140, 0),
      actor: u.id,
      created: now(),
    });
  } else if (b.action === 'ingredient') {
    await tx.add('ingredients', {
      id: id('NL'),
      name: line(b.name),
      unit: line(b.unit, 20),
      quantity: 0,
      minqty: integer(b.minqty, 0, 100000),
      unitcost: 0,
    });
  } else if (b.action === 'expense') {
    await tx.add('expenses', {
      id: id('CP'),
      title: line(b.title),
      category: line(b.category, 60),
      amount: integer(b.amount, 1, 1000000000),
      created: now(),
      actor: u.id,
    });
  } else if (b.action === 'product') {
    let recipe;
    try {
      recipe = JSON.parse(line(b.recipe, 3000));
    } catch {
      requireThat(false, 'Công thức phải là JSON hợp lệ.');
    }
    requireThat(
      recipe &&
        typeof recipe === 'object' &&
        !Array.isArray(recipe) &&
        Object.keys(recipe).length > 0,
      'Thiếu công thức.'
    );
    for (const [k, n] of Object.entries(recipe)) {
      integer(n, 1, 10000);
      requireThat(
        await tx.one('SELECT id FROM ingredients WHERE id=?', k),
        'Mã nguyên liệu không hợp lệ.'
      );
    }
    const vals = [
      line(b.name),
      line(b.category, 60),
      integer(b.price, 1000, 2000000),
      line(b.description, 400, 0),
      choice(
        b.image,
        [
          'latte',
          'espresso',
          'tea',
          'berry',
          'matcha',
          'milk',
          'cacao',
          'juice',
          'smoothie',
          'cake',
        ].map(k => '/images/' + k + '.webp')
      ),
      JSON.stringify(recipe),
      b.active ? 1 : 0,
    ];
    if (b.id)
      await tx.run(
        'UPDATE products SET name=?,category=?,price=?,description=?,image=?,recipe=?,active=? WHERE id=?',
        ...vals,
        b.id
      );
    else
      await tx.add(
        'products',
        Object.fromEntries(
          ['id', 'name', 'category', 'price', 'description', 'image', 'recipe', 'active'].map(
            (k, i) => [k, [id('M'), ...vals][i]]
          )
        )
      );
  } else if (b.action === 'staff') {
    const email = emailAddress(b.email);
    requireThat(
      !(await tx.one('SELECT id FROM users WHERE email=?', email)),
      'Email đã có tài khoản.'
    );
    await tx.add('users', {
      id: id(),
      email,
      passhash: passwordHash(line(b.password, 128, 10)),
      name: line(b.name, 100),
      phone: '',
      role: 'STAFF',
      active: 1,
      created: now(),
    });
  } else if (b.action === 'user-active') {
    const person = await tx.one('SELECT * FROM users WHERE id=?', b.id);
    requireThat(person && person.role !== 'ADMIN', 'Không thể đổi trạng thái quản trị viên.');
    requireThat(!(await tx.one('SELECT uid FROM account_deletions WHERE uid=?',person.id)),'Tài khoản đang chờ xóa hoặc đã xóa. Dùng chức năng quản lý yêu cầu xóa.',409);
    await tx.run('UPDATE users SET active=? WHERE id=?', b.active ? 1 : 0, b.id);
    await tx.run('DELETE FROM sessions WHERE uid=?', b.id);
  } else if (b.action === 'schedule') {
    const [startat, endat] = period(b.start, b.end);
    const worker = await tx.one(
      "SELECT id FROM users WHERE id=? AND active=1 AND role<>'CUSTOMER'",
      b.uid
    );
    requireThat(worker, 'Không tìm thấy nhân viên.');
    requireThat(
      !(await tx.one(
        'SELECT id FROM roster WHERE uid=? AND startat<? AND endat>?',
        b.uid,
        endat,
        startat
      )),
      'Trùng ca làm việc.'
    );
    await tx.add('roster', {
      id: id(),
      uid: b.uid,
      startat,
      endat,
      note: line(b.note || '', 180, 0),
    });
  } else if (b.action === 'reward') {
    const kind = choice(b.kind, ['FIXED', 'PERCENT', 'TOPPING', 'LATTE']),
      val = integer(b.value, 1, kind === 'PERCENT' ? 100 : 1000000);
    const data = {
      title: line(b.title),
      points: integer(b.points, 1, 100000),
      kind,
      value: val,
      active: b.active ? 1 : 0,
    };
    if (b.id)
      await tx.run(
        'UPDATE rewards SET title=?,points=?,kind=?,value=?,active=? WHERE id=?',
        ...Object.values(data),
        b.id
      );
    else await tx.add('rewards', { id: id(), ...data });
  } else if (b.action === 'promo') {
    const [startat, endat] = period(b.start, b.end);
    const kind = choice(b.kind, ['PERCENT', 'BUY2GET1']);
    await tx.add('promos', {
      id: id(),
      title: line(b.title),
      kind,
      value: kind === 'PERCENT' ? integer(b.value, 1, 100) : 0,
      startat,
      endat,
      active: 1,
    });
  } else if (b.action === 'promo-stop') await tx.run('UPDATE promos SET active=0 WHERE id=?', b.id);
  else requireThat(false, 'Thao tác không hợp lệ.');
}
export async function shiftAction(tx, u, b) {
  const open = await tx.one("SELECT * FROM shifts WHERE uid=? AND endat=''", u.id);
  if (b.action === 'open') {
    requireThat(!open, 'Đang có ca mở.', 409);
    await tx.add('shifts', {
      id: id(),
      uid: u.id,
      startat: now(),
      endat: '',
      opening: integer(b.amount, 0, 1000000000),
      counted: 0,
      expected: 0,
    });
  } else {
    choice(b.action, ['close']);
    requireThat(open, 'Chưa mở ca.');
    const entries = await tx.all(
      "SELECT p.amount,a.action FROM payments p JOIN audit a ON a.target=p.id WHERE a.actor=? AND a.created>=? AND a.action IN ('pay','refund-finish') AND p.method IN ('CASH','COD','COUNTER')",
      u.id,
      open.startat
    );
    const expected = entries.reduce(
      (s, r) => s + (r.action === 'pay' ? 1 : -1) * r.amount,
      open.opening
    );
    await tx.run(
      'UPDATE shifts SET endat=?,counted=?,expected=? WHERE id=?',
      now(),
      integer(b.amount, 0, 1000000000),
      expected,
      open.id
    );
  }
}

export async function profileAction(tx, user, b) {
  if (b.action === 'contact-request' || b.action === 'contact-confirm') {
    const pending = b.action === 'contact-confirm' &&
      await tx.one('SELECT * FROM member_contact_changes WHERE uid=? AND old_email=? AND expires>?', user.id, user.email, now());
    if (b.action === 'contact-confirm') {
      requireThat(pending, 'Mã xác nhận sai hoặc đã hết hạn.');
      if (pending.old_digest !== hash(String(b.oldCode || '').trim()) ||
        (pending.new_digest && pending.new_digest !== hash(String(b.newCode || '').trim())))
        return recordOtpFailure(tx, 'contact', user.id);
    } else {
      requireThat(passwordMatches(line(b.current, 128), user.passhash), 'Mật khẩu hiện tại chưa đúng.');
    }
    const email = pending ? pending.new_email : emailAddress(b.email);
    const phone = pending ? pending.phone : phoneNumber(b.phone);
    requireThat(email !== user.email || phone !== user.phone, 'Bạn chưa thay đổi thông tin liên hệ.');
    requireThat(!(await tx.one('SELECT id FROM users WHERE email=? AND id<>?', email, user.id)),
      'Email này đã được sử dụng.', 409);
    if (b.action === 'contact-request') return requestContactChange(tx, user, email, phone);
    await tx.run('DELETE FROM member_contact_changes WHERE uid=?', user.id);
    if (phone !== user.phone)
      await tx.run('INSERT INTO member_original_phone (uid,phone) VALUES (?,?) ON CONFLICT (uid) DO NOTHING',
        user.id, user.phone);
    await tx.run('UPDATE users SET email=?,phone=? WHERE id=?', email, phone, user.id);
    if (email !== user.email) await tx.run('DELETE FROM password_resets WHERE uid=?', user.id);
    return;
  }
  const day = now().slice(0, 10);
  if (b.action === 'birthday') {
    const date = line(b.birthday, 10);
    requireThat(
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date &&
        date < day,
      'Ngày sinh không hợp lệ.'
    );
    requireThat(
      !(await tx.one('SELECT uid FROM profiles WHERE uid=?', user.id)),
      'Ngày sinh đã được khai báo.',
      409
    );
    await tx.add('profiles', { uid: user.id, birthday: date, grantedyear: '' });
  } else {
    choice(b.action, ['birthday-gift']);
    const p = await tx.one('SELECT * FROM profiles WHERE uid=?', user.id);
    const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10),
      year = today.slice(0, 4);
    const cfg = await config(tx);
    requireThat(
      cfg.birthdayGift > 0 &&
        p &&
        p.birthday.slice(5, 7) === today.slice(5, 7) &&
        p.grantedyear !== year,
      'Quà sinh nhật áp dụng một lần trong tháng sinh.'
    );
    await tx.add('vouchers', {
      id: id('VC'),
      uid: user.id,
      reward: 'birthday',
      title: 'Quà sinh nhật ' + year,
      kind: 'FIXED',
      value: cfg.birthdayGift,
      state: 'AVAILABLE',
    });
    await tx.run('UPDATE profiles SET grantedyear=? WHERE uid=?', year, user.id);
  }
}
