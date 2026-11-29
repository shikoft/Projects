import { gmailCredentials, templates } from './gmail-settings.js';
import { config } from './seed.js';
import svgCaptcha from 'svg-captcha';
import nodemailer from 'nodemailer';
import { randomInt } from 'node:crypto';
import { hash, id, now, requireThat } from './common.js';

export async function challenge(tx) {
  const captcha = svgCaptcha.create({ size: 5, noise: 3, ignoreChars: '0oO1Il' });
  const key = id();
  await tx.run('DELETE FROM captchas WHERE expires<=?', now());
  await tx.add('captchas', { id: key, digest: hash(key + captcha.text.toLowerCase()), expires: new Date(Date.now() + 300000).toISOString() });
  return { key, image: 'data:image/svg+xml;base64,' + Buffer.from(captcha.data).toString('base64') };
}

export async function verifyCaptcha(tx, body) {
  const key = String(body.captchaKey || '');
  const row = await tx.one('SELECT digest FROM captchas WHERE id=? AND expires>?', key, now());
  await tx.run('DELETE FROM captchas WHERE id=?', key);
  return row && row.digest === hash(key + String(body.captcha || '').trim().toLowerCase());
}

async function gmail(tx) {
  const { user, pass, name } = await gmailCredentials(tx);
  requireThat(user && pass, 'Quán chưa cấu hình Gmail gửi thư tài khoản.', 503);
  return nodemailer.createTransport({ service: 'gmail', auth: { user, pass }, connectionTimeout: 3000, greetingTimeout: 3000, socketTimeout: 5000 }, { from: { name, address: user } });
}

async function send(tx, mail, to, kind, values = {}) {
  const template = (await templates(tx))[kind];
  return deliver(mail, template, to, values);
}

async function deliver(mail, template, to, values = {}) {
  const render = value => value.replace(/{{(otp|label)}}/g, (_, key) => values[key] || '');
  const subject = render(template.subject), text = render(template.body);
  try {
    const escape = value => value.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
    const body = escape(template.body).replace(/{{(otp|label)}}/g, (_, key) => {
      const value = escape(values[key] || '');
      return key === 'otp' ? '<strong style="display:inline-block;background:#173343;color:white;padding:12px 18px;border-radius:8px;letter-spacing:5px;font-size:24px">' + value + '</strong>' : value;
    }).replace(/\n/g, '<br>');
    const html = '<div style="background:#edf4f6;padding:20px;font-family:Arial,sans-serif;color:#183342"><div style="max-width:520px;margin:auto;background:white;border-radius:14px;overflow:hidden"><div style="background:#173343;color:white;padding:16px 24px;font-size:18px"><b>Cỏ &amp; Khói</b></div><div style="padding:24px;line-height:1.6"><h2 style="margin:0 0 16px;font-size:21px">' + escape(subject) + '</h2>' + body + '</div></div></div>';
    await mail.sendMail({ to, subject, text, html });
  } catch {
    requireThat(false, 'Gmail chưa gửi được thư. Vui lòng thử lại sau.', 503);
  }
}

const otp = () => String(randomInt(1000000)).padStart(6, '0');

export async function recordOtpFailure(tx, kind, uid) {
  const { failures } = await tx.one(
    'INSERT INTO email_otp_attempts (kind,uid,failures) VALUES (?,?,1) ON CONFLICT (kind,uid) DO UPDATE SET failures=email_otp_attempts.failures+1 RETURNING failures',
    kind, uid
  );
  if (failures >= 5) {
    const table = kind === 'reset' ? 'password_resets' : kind === 'delete' ? 'account_delete_codes' : 'member_contact_changes';
    await tx.run('DELETE FROM ' + table + ' WHERE uid=?', uid);
  }
  return { otpError: 'Mã xác nhận sai hoặc đã hết hạn.' };
}

function remainingSeconds(previous, seconds) {
  if (!previous) return 0;
  return Math.max(0, Math.ceil((Date.parse(previous.created) + seconds * 1000 - Date.now()) / 1000));
}

export async function requestReset(tx, email) {
  const mail = await gmail(tx);
  const user = await tx.one("SELECT u.id FROM users u LEFT JOIN account_deletions d ON d.uid=u.id WHERE u.email=? AND u.role='CUSTOMER' AND (u.active=1 OR (d.state='PENDING' AND d.previous_active=1))", email);
  const { otpResendSeconds } = await config(tx);
  if (!user) return otpResendSeconds;
  const previous = await tx.one('SELECT created FROM password_resets WHERE uid=?', user.id);
  const remaining = remainingSeconds(previous, otpResendSeconds);
  if (remaining) return remaining;
  const token = otp();
  await tx.run("DELETE FROM email_otp_attempts WHERE kind='reset' AND uid=?", user.id);
  await tx.run('DELETE FROM password_resets WHERE uid=? OR expires<=?', user.id, now());
  await tx.add('password_resets', { uid: user.id, digest: hash(user.id + ":" + token), created: now(), expires: new Date(Date.now() + 15 * 60000).toISOString() });
  await send(tx, mail, email, 'reset', { otp: token });
  return otpResendSeconds;
}

export async function preparePasswordNotice(tx, email) {
  // Resolve database-backed settings before commit. The returned callback must
  // run afterward, so SMTP can never hold the transaction or reverse a password.
  let mail, template;
  try {
    mail = await gmail(tx);
    template = (await templates(tx)).notice;
  } catch {
    return async () => {
      console.warn('PASSWORD_NOTICE_UNAVAILABLE');
      return false;
    };
  }
  return async () => {
    let timer;
    try {
      await Promise.race([
        deliver(mail, template, email),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('PASSWORD_NOTICE_TIMEOUT')), 8000);
        }),
      ]);
      return true;
    } catch {
      console.warn('PASSWORD_NOTICE_UNAVAILABLE');
      return false;
    } finally {
      clearTimeout(timer);
      try { mail.close?.(); } catch { /* Delivery outcome must not affect the account. */ }
    }
  };
}

export async function passwordNotice(tx, email) {
  return (await preparePasswordNotice(tx, email))();
}
export async function requestContactChange(tx, user, email, phone) {
  const previous = await tx.one('SELECT created FROM member_contact_changes WHERE uid=?', user.id);
  const { otpResendSeconds } = await config(tx);
  const remaining = remainingSeconds(previous, otpResendSeconds);
  requireThat(!remaining, 'Vui lòng đợi ' + remaining + ' giây trước khi gửi lại mã.', 429);
  await tx.run("DELETE FROM email_otp_attempts WHERE kind='contact' AND uid=?", user.id);
  const oldCode = otp();
  const newCode = email !== user.email ? otp() : '';
  const mail = await gmail(tx);
  const deliver = (to, code, label) => send(tx, mail, to, 'contact', { otp: code, label });
  await tx.run('DELETE FROM member_contact_changes WHERE uid=?', user.id);
  await tx.add('member_contact_changes', {
    uid: user.id, old_email: user.email, new_email: email, phone,
    old_digest: hash(oldCode), new_digest: newCode ? hash(newCode) : '',
    created: now(), expires: new Date(Date.now() + 15 * 60000).toISOString(),
  });
  await deliver(user.email, oldCode, 'email hiện tại');
  if (newCode) await deliver(email, newCode, 'email mới');
}


export async function requestDeletionCode(tx,user) {
  const {otpResendSeconds}=await config(tx);
  const previous=await tx.one('SELECT created FROM account_delete_codes WHERE uid=?',user.id);
  const remaining=remainingSeconds(previous,otpResendSeconds);
  if(remaining)return remaining;
  const token=otp(), stamp=now();
  const mail=await gmail(tx);
  await tx.run('DELETE FROM account_delete_codes WHERE uid=?',user.id);
  await tx.run("DELETE FROM email_otp_attempts WHERE kind='delete' AND uid=?",user.id);
  await tx.add('account_delete_codes',{uid:user.id,email:user.email,digest:hash(user.id+':delete:'+token),created:stamp,expires:new Date(Date.now()+15*60000).toISOString()});
  await deliver(mail,{subject:'Cỏ & Khói · Xác nhận yêu cầu xóa tài khoản',body:'Mã xác nhận xóa tài khoản: {{otp}}\nMã có hiệu lực trong 15 phút. Nếu không phải bạn, bỏ qua thư này và đổi mật khẩu. Chỉ khi xác nhận mã, thời hạn chờ 10 ngày mới bắt đầu.'},user.email,{otp:token});
  return otpResendSeconds;
}
export async function prepareDeletionNotice(tx,email,deadline) {
  let mail;
  try {mail=await gmail(tx);} catch {return async()=>false;}
  return async()=>{
    let timer;
    try{
      await Promise.race([deliver(mail,{subject:'Cỏ & Khói · Tài khoản đang chờ xóa',body:'Đã ghi nhận yêu cầu xóa tài khoản. Hạn hủy: '+new Date(deadline).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'long',timeStyle:'short'})+' (giờ Việt Nam).\nNếu yêu cầu do nhầm lẫn hoặc người khác thực hiện, hãy đăng nhập, đổi mật khẩu nếu cần và chọn Hủy yêu cầu xóa tài khoản trước hạn. Nếu không đăng nhập được, hãy liên hệ quán.'},email),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('DELETION_NOTICE_TIMEOUT')),8000);})]);
      return true;
    }catch{console.warn('DELETION_NOTICE_UNAVAILABLE');return false;}
    finally{clearTimeout(timer);try{mail.close?.();}catch{}}
  };
}
