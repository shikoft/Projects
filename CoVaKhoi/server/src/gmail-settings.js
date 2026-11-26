import { mailTemplateDefaults as defaults } from './mail-template-defaults.js';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { emailAddress, line, requireThat } from './common.js';

function encryptionKey() {
  let key = process.env.GMAIL_CONFIG_KEY;
  if (!key) {
    requireThat(!process.env.VERCEL && !process.env.DATABASE_URL, 'Đặt GMAIL_CONFIG_KEY trên máy chủ trước khi lưu Gmail.', 503);
    const path = resolve(process.env.DATA_DIR || 'data', 'gmail.key');
    try {
      writeFileSync(path, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
    } catch (error) { if (error.code !== 'EEXIST') throw error; }
    key = readFileSync(path, 'utf8').trim();
  }
  requireThat(/^[\da-f]{64}$/i.test(key), 'GMAIL_CONFIG_KEY cần 64 ký tự hex.', 503);
  return Buffer.from(key, 'hex');
}

export async function templates(tx) {
  const rows = await tx.all('SELECT kind,subject,body FROM mail_templates');
  return { ...defaults, ...Object.fromEntries(rows.map(row => [row.kind,row])) };
}

export async function saveTemplate(tx, b) {
  requireThat(Object.hasOwn(defaults,b.kind), 'Loại thư không hợp lệ.');
  const subject = line(b.subject, 180);
  const body = String(b.body || '').trim();
  requireThat(body.length > 0 && body.length <= 6000, 'Nội dung cần từ 1 đến 6000 ký tự.');
  requireThat(b.kind === 'notice' || body.includes('{{otp}}'), 'Nội dung thư cần có {{otp}} để gửi mã.');
  await tx.run('INSERT INTO mail_templates (kind,subject,body) VALUES (?,?,?) ON CONFLICT (kind) DO UPDATE SET subject=excluded.subject,body=excluded.body', b.kind,subject,body);
}

export async function gmailStatus(tx) {
  const row = await tx.one("SELECT sender,displayname FROM gmail_settings WHERE id='gmail'");
  return { ...(row || { sender: process.env.GMAIL_USER || '', displayname: 'Cỏ & Khói' }), templates: await templates(tx) };
}

export async function saveGmail(tx, body) {
  const sender = emailAddress(body.sender);
  const displayname = line(body.displayname, 80);
  const previous = await tx.one("SELECT * FROM gmail_settings WHERE id='gmail'");
  let secret = previous?.secret;
  if (body.appPassword) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
    const password = line(body.appPassword, 128).replace(/\s/g, '');
    requireThat(password.length === 16, 'Nhập mật khẩu ứng dụng Gmail gồm 16 ký tự.');
    const data = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
    secret = [iv, cipher.getAuthTag(), data].map(b => b.toString('base64')).join('.');
  } else {
    requireThat(previous?.sender === sender && secret, 'Nhập mật khẩu ứng dụng của địa chỉ gửi.');
  }
  await tx.run('INSERT INTO gmail_settings (id,sender,displayname,secret) VALUES (?,?,?,?) ON CONFLICT (id) DO UPDATE SET sender=excluded.sender,displayname=excluded.displayname,secret=excluded.secret',
    'gmail', sender, displayname, secret);
}

export async function gmailCredentials(tx) {
  const row = await tx.one("SELECT * FROM gmail_settings WHERE id='gmail'");
  if (!row) return { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD, name: 'Cỏ & Khói' };
  const [iv, tag, data] = row.secret.split('.').map(v => Buffer.from(v, 'base64'));
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAuthTag(tag);
  return { user: row.sender, name: row.displayname, pass: Buffer.concat([cipher.update(data), cipher.final()]).toString('utf8') };
}
