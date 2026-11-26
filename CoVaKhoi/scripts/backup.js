import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const dir = resolve('backups');
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
if (process.env.DATABASE_URL) {
  const dest = resolve(dir, 'cafe-' + stamp + '.dump');
  const url = new URL(process.env.DATABASE_URL);
  const result = spawnSync('pg_dump', ['--format=custom', '--file', dest], {
    stdio: 'inherit',
    env: {
      ...process.env,
      PGHOST: url.hostname,
      PGPORT: url.port || '5432',
      PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
      PGUSER: decodeURIComponent(url.username),
      PGPASSWORD: decodeURIComponent(url.password),
    },
  });
  if (result.error || result.status !== 0)
    throw Error('Sao lưu thất bại. Kiểm tra pg_dump và quyền kết nối.');
  console.log(dest);
} else {
  const { DatabaseSync } = await import('node:sqlite');
  const file = resolve(process.env.DATA_DIR || 'data', 'cafe.sqlite');
  if (!existsSync(file)) throw Error('Chưa có dữ liệu để sao lưu.');
  const db = new DatabaseSync(file);
  const dest = resolve(dir, 'cafe-' + stamp + '.sqlite');
  db.prepare('VACUUM INTO ?').run(dest);
  db.close();
  console.log(dest);
}
