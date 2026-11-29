import { challenge, verifyCaptcha, requestReset, preparePasswordNotice, recordOtpFailure } from './account-security.js';
import {
  id,
  choice,
  now,
  hash,
  line,
  phoneNumber,
  emailAddress,
  passwordMatches,
  passwordHash,
  permissions,
  permit,
  requireThat,
} from './common.js';
import { config } from './seed.js';
import { accountDeletion, sweepAccountDeletions, deletionColumns, deletionJoin, loginAllowed, assertNotDeleting } from './account-deletion.js';
import { publicMenuProduct } from './menu-options.js';
import { clientAddress, consumeRateLimit } from './rate-limit.js';
import { book, publicTables, bookingAction, tableAction, period } from './booking.js';
import { pagedList, memberPayment } from './pagination.js';
import { createOrder, orderAction, quotation, track, selectSeat } from './orders.js';
import { settle, topUp, redeem, webhook } from './payments.js';
import {
  account,
  adminAction,
  adminData,
  cleanUser,
  workplace,
  report,
  shiftAction,
  profileAction,
} from './operations.js';

function sessionCookie(value, seconds) {
  return (
    'ck_session=' +
    value +
    '; Path=/; HttpOnly; SameSite=Lax' +
    (seconds === null ? '' : '; Max-Age=' + seconds) +
    ((process.env.VERCEL || process.env.COOKIE_SECURE === 'true') ? '; Secure' : '')
  );
}
async function body(req) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    requireThat(bytes <= 65536, 'Dữ liệu quá lớn.', 413);
    chunks.push(chunk);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    requireThat(v && typeof v === 'object' && !Array.isArray(v), 'Dữ liệu không hợp lệ.');
    return v;
  } catch {
    requireThat(false, 'JSON không hợp lệ.');
  }
}
export function api(db, notify, hasSocket) {
  return async (req, res, url) => {
    const route = url.pathname.slice(5),
      stamp = now();
    const post = req.method === 'POST',
      ip = clientAddress(req);
    requireThat(post || req.method === 'GET', 'Phương thức không hỗ trợ.', 405);
    if (post) {
      requireThat(
        (req.headers['content-type'] || '').split(';')[0] === 'application/json',
        'Cần gửi JSON.',
        415
      );
      if (req.headers.origin) {
        const origin = req.headers.origin;
        const same =
          origin === 'http://' + req.headers.host ||
          origin === 'https://' + req.headers.host ||
          origin === process.env.PUBLIC_ORIGIN;
        requireThat(same, 'Nguồn yêu cầu không hợp lệ.', 403);
      }
    }
    const b = post ? await body(req) : Object.fromEntries(url.searchParams);
    if (route === 'track' || ['login', 'register', 'captcha', 'forgot-password', 'reset-password', 'account-deletion'].includes(route)) {
      const limit = await consumeRateLimit(db, ip + '-' + route, route === 'track' ? 100 : 35);
      if (!limit.allowed) res.setHeader('Retry-After', String(limit.retryAfter));
      requireThat(limit.allowed, 'Thử lại sau ít phút.', 429);
    }
    const sid = String(req.headers.cookie || '').match(
      /(?:^|;\s*)ck_session=([A-F0-9]{36})(?:;|$)/
    )?.[1];
    const afterCommit = [];
    await sweepAccountDeletions(db);
    const result = await db.transact(async tx => {
      const user = sid
        ? await tx.one(
            'SELECT u.*, '+deletionColumns+' FROM sessions s JOIN users u ON s.uid=u.id'+deletionJoin+"WHERE s.id=? AND s.expires>? AND (u.active=1 OR (u.role='CUSTOMER' AND d.state='PENDING' AND d.previous_active=1))",
            hash(sid),
            stamp
          )
        : null;
      const auth = () => requireThat(user, 'Vui lòng đăng nhập.', 401);
      const staff = () => {
        auth();
        requireThat(user.role !== 'CUSTOMER', 'Khu vực dành cho nhân viên.', 403);
      };
      const member = () => {
        auth();
        requireThat(user.role === 'CUSTOMER', 'Cần tài khoản thành viên.', 403);
      };
      if (!post) {
        if (route === 'health') {
          await tx.one('SELECT 1 AS ready');
          return { status: 'ok', database: db.engine };
        }
        if (route === 'bootstrap') {
          const cfg = await config(tx);
          return {
            realtime: process.env.VERCEL ? 'poll' : hasSocket?.() ? 'socket' : 'events',
            user: cleanUser(user),
            permissions: user ? permissions[user.role] : [],
            config: {
              brand: cfg.brand,
              address: cfg.address,
              hours: cfg.hours,
              deposit: cfg.deposit,
              duration: cfg.duration,
              fee: cfg.fee,
              zones: cfg.zones,
              qr: cfg.qr,
              hold: cfg.hold,
              earn: cfg.earn,
            },
            products: (await tx.all(
              'SELECT id,name,category,description,price,image FROM products WHERE active=1 ORDER BY id'
            )).map(p=>publicMenuProduct(p,cfg)),
            promos: await tx.all(
              'SELECT title,kind,value FROM promos WHERE active=1 AND startat<=? AND endat>?',
              stamp,
              stamp
            ),
          };
        }
        if (route === 'tables') {
          const [a, z] = period(b.start || stamp, b.end || new Date(Date.now() + 7200000));
          return publicTables(tx, a, z);
        }
        if (route === 'list') return pagedList(tx, user, b);
        if (route === 'member-payment') return memberPayment(tx, user, b);
        if (route === 'account') {
          member();
          return account(tx, user, b.compact === '1');
        }
        if (route === 'work') {
          staff();
          return workplace(tx, user, b.compact === '1');
        }
        if (route === 'manage') {
          permit(user, 'admin');
          return adminData(tx, b.compact === '1');
        }
        if (route === 'report') {
          permit(user, 'admin');
          return report(tx, b.start, b.end);
        }
      } else {
        if(route==='account-deletion') {
          const outcome=await accountDeletion(tx,user,b,afterCommit);
          if(outcome.logout) res.setHeader('Set-Cookie',sessionCookie('',0));
          return outcome;
        }
        if(!['logout','login','register','captcha','forgot-password','reset-password','password','track','quote','webhooks/sepay'].includes(route)) assertNotDeleting(user);
        if (route === 'webhooks/sepay') return webhook(tx, b, req.headers.authorization);
        if (route === 'seat') return selectSeat(tx, b, user);
        if (route === 'track') return track(tx, b);
        if (route === 'quote') {
          const kind=choice(b.kind || 'DELIVERY', ['DELIVERY', 'DINE_IN','TAKEAWAY']);
          if(kind==='TAKEAWAY') permit(user,'pos');
          const { lines, subtotal, discount, fee, total } = await quotation(
            tx, user?.role === 'CUSTOMER' ? user : null, b, kind
          );
          return { lines: lines.map(({recipe,...row})=>row), subtotal, discount, fee, total };
        }
        if (route === 'captcha') return challenge(tx);
        if (route === 'forgot-password') {
          const retryAfter = await requestReset(tx, emailAddress(b.email));
          return { ok: true, retryAfter };
        }
        if (route === 'reset-password') {
          const target = await tx.one(
            "SELECT u.*, r.digest AS reset_digest FROM password_resets r JOIN users u ON u.id=r.uid"+deletionJoin+"WHERE u.email=? AND r.expires>? AND u.role='CUSTOMER' AND (u.active=1 OR (d.state='PENDING' AND d.previous_active=1))",
            emailAddress(b.email), stamp
          );
          requireThat(target, 'Mã khôi phục sai hoặc đã hết hạn.');
          const code = String(b.token || '').trim();
          if (!/^\d{6}$/.test(code) || target.reset_digest !== hash(target.id + ':' + code))
            return recordOtpFailure(tx, 'reset', target.id);
          await tx.run('UPDATE users SET passhash=? WHERE id=?', passwordHash(line(b.password, 25, 8)), target.id);
          await tx.run('DELETE FROM sessions WHERE uid=?', target.id);
          await tx.run('DELETE FROM password_resets WHERE uid=?', target.id);
          await tx.run('DELETE FROM member_contact_changes WHERE uid=?', target.id);
          await tx.run('DELETE FROM account_delete_codes WHERE uid=?', target.id);
          afterCommit.push(await preparePasswordNotice(tx, target.email));
          return { ok: true };
        }
        if (route === 'login' || route === 'register') {
          const email = emailAddress(b.email);
          const attempts = await tx.one('SELECT failures FROM login_failures WHERE email=?', email);
          if ((route === 'register' || attempts?.failures > 5) && !(await verifyCaptcha(tx, b)))
            return { authError: 'Vui lòng nhập CAPTCHA mới.', captchaRequired: true };
          let person = await tx.one('SELECT u.*, '+deletionColumns+' FROM users u'+deletionJoin+'WHERE u.email=?', email);
          if (route === 'register') {
            requireThat(typeof b.password === 'string' && b.password === b.confirmPassword, 'Mật khẩu nhập lại chưa khớp.');
            requireThat(!person, 'Email đã đăng ký.', 409);
            requireThat(typeof b.password === 'string' && b.password.trim().length >= 8 && b.password.trim().length <= 25, 'Mật khẩu phải có từ 8 đến 25 ký tự.');
            person = {
              id: id(),
              email,
              passhash: passwordHash(line(b.password, 25, 8)),
              name: line(b.name, 100),
              phone: phoneNumber(b.phone),
              role: 'CUSTOMER',
              active: 1,
              created: now(),
            };
            await tx.add('users', person);
          } else if (!loginAllowed(person) || typeof b.password !== 'string' || b.password.length > 128 ||
                     !passwordMatches(b.password.trim(), person.passhash)) {
            await tx.run('INSERT INTO login_failures (email,failures) VALUES (?,1) ON CONFLICT (email) DO UPDATE SET failures=login_failures.failures+1', email);
            return { authError: 'Email hoặc mật khẩu chưa đúng.', captchaRequired: (attempts?.failures || 0) + 1 > 5 };
          }
          await tx.run('DELETE FROM login_failures WHERE email=?', email);
          const key = id() + id();
          if (sid) await tx.run('DELETE FROM sessions WHERE id=?', hash(sid));
          await tx.run('DELETE FROM sessions WHERE expires<=?', stamp);
          await tx.add('sessions', {
            id: hash(key),
            uid: person.id,
            expires: new Date(Date.now() + 7 * 86400000).toISOString(),
          });
          res.setHeader('Set-Cookie', sessionCookie(key, route === 'login' && b.remember === false ? null : 604800));
          return { user: cleanUser(person) };
        }
        if (route === 'logout') {
          if (sid) await tx.run('DELETE FROM sessions WHERE id=?', hash(sid));
          res.setHeader('Set-Cookie', sessionCookie('', 0));
          return { ok: true };
        }
        if (route === 'password') {
          auth();
          requireThat(
            passwordMatches(line(b.current, 128), user.passhash),
            'Mật khẩu hiện tại chưa đúng.'
          );
          await tx.run(
            'UPDATE users SET passhash=? WHERE id=?',
            passwordHash(user.role === 'CUSTOMER' ? line(b.password, 25, 8) : line(b.password, 128, 10)),
            user.id
          );
          await tx.run('DELETE FROM password_resets WHERE uid=?', user.id);
          await tx.run('DELETE FROM member_contact_changes WHERE uid=?', user.id);
          await tx.run('DELETE FROM account_delete_codes WHERE uid=?', user.id);
          if (user.role === 'CUSTOMER') afterCommit.push(await preparePasswordNotice(tx, user.email));
          await tx.run('DELETE FROM sessions WHERE uid=? AND id<>?', user.id, hash(sid));
          return { ok: true };
        }
        if (['orders', 'pos', 'book', 'topup', 'redeem'].includes(route)) {
          if (route === 'pos') permit(user, 'pos');
          if (route === 'book') requireThat(user, 'Đăng nhập để đặt cọc bàn.', 401);
          if (route === 'topup' || route === 'redeem') member();
          const key =
            route +
            '-' +
            (user?.id || 'guest') +
            '-' +
            line(req.headers['idempotency-key'] || '', 80, 16);
          const fingerprint = hash(JSON.stringify(b));
          const existing = await tx.one('SELECT * FROM requests WHERE id=?', key);
          if (existing) {
            requireThat(
              existing.fingerprint === fingerprint,
              'Yêu cầu đã được dùng cho nội dung khác.',
              409
            );
            return JSON.parse(existing.result);
          }
          let value;
          if (route === 'book') {
            value = await book(tx, b);
            if (user.role === 'CUSTOMER') await tx.add('member_bookings', { bookingid: value.booking.id, uid: user.id });
          }
          else if (route === 'topup') value = await topUp(tx, user, b);
          else if (route === 'redeem') value = await redeem(tx, user, b);
          else value = await createOrder(tx, user, b, route === 'pos');
          await tx.add('requests', {
            id: key,
            fingerprint,
            result: JSON.stringify(value),
            created: stamp,
          });
          if (user)
            await tx.add('audit', {
              id: id(),
              actor: user.id,
              action: route,
              target: value.id || value.booking?.id || value.payment?.id || value.voucher || '',
              created: stamp,
            });
          return value;
        }
        const log = async (action, target) =>
          tx.add('audit', {
            id: id(),
            actor: user.id,
            action,
            target: target || '',
            created: stamp,
          });
        if (route === 'table') {
          permit(user, 'tables');
          await tableAction(tx, b);
        } else if (route === 'booking-action') {
          permit(user, 'tables');
          await bookingAction(tx, b);
        } else if (route === 'order-action') {
          if (['PREPARING', 'READY'].includes(b.state)) permit(user, 'kitchen');
          else permit(user, 'orders');
          await orderAction(tx, user, b);
        } else if (route === 'pay') {
          permit(user, 'pay');
          const p = await tx.one('SELECT * FROM payments WHERE id=?', b.id);
          if (p?.purpose === 'TOPUP') permit(user, 'admin');
          requireThat(b.verified === true, 'Cần xác nhận đã kiểm tra giao dịch.');
          await settle(tx, p);
        } else if (route === 'refund-finish') {
          permit(user, 'pay');
          const p = await tx.one('SELECT * FROM payments WHERE id=?', b.id);
          requireThat(
            p?.state === 'REFUND_DUE' && b.verified === true,
            'Chỉ ghi nhận sau khi đã hoàn tiền.'
          );
          await tx.run("UPDATE payments SET state='REFUNDED' WHERE id=?", b.id);
        } else if (route === 'manage') {
          permit(user, 'admin');
          await adminAction(tx, user, b);
        } else if (route === 'shift') {
          staff();
          await shiftAction(tx, user, b);
        } else if (route === 'profile') {
          member();
          const outcome = await profileAction(tx, user, b);
          if (outcome?.otpError) return outcome;
        } else if (route === 'feedback') {
          member();
          await tx.add('feedback', {
            id: id(),
            uid: user.id,
            message: line(b.message, 900),
            created: stamp,
          });
        } else requireThat(false, 'API không tồn tại.', 404);
        await log(route === 'manage' ? b.action : route, b.id || b.ingredient);
        return { ok: true };
      }
      requireThat(false, 'API không tồn tại.', 404);
    }, post && !['track', 'quote'].includes(route));
    // Notifications use no transaction after commit and cannot undo an accepted password change.
    for (const send of afterCommit) {
      const sent=await send();
      if(route==='account-deletion') result.noticeSent=sent;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    requireThat(!result.otpError, result.otpError);
    if (result.authError) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: result.authError, captchaRequired: result.captchaRequired }));
      return;
    }
    res.end(JSON.stringify(result));
    if (post && !['track', 'quote', 'login', 'logout', 'register', 'password'].includes(route))
      notify();
  };
}
