import { expireBookings } from './expiry.js';
import { sweepAccountDeletions } from './account-deletion.js';
import http from 'node:http';
import { existsSync, statSync, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, sep, extname } from 'node:path';
import { openDatabase } from './db.js';
import { api } from './api.js';
import { reconcilePurchasePoints } from './payments.js';
import { seed } from './seed.js';

const db = await openDatabase();
await db.transact(async tx => {
  await seed(tx);
  await reconcilePurchasePoints(tx);
});
await db.transact(expireBookings);
setInterval(() => db.transact(expireBookings).catch(console.error), 1000).unref();
setInterval(()=>sweepAccountDeletions(db).catch(error=>console.error(error.name,'ACCOUNT_DELETION_SWEEP_FAILED')),60000).unref();
const root = fileURLToPath(new URL('../../client/', import.meta.url));
const site = resolve(root, 'dist');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};
const clients = new Set();
let io;
const handleApi = api(
  db,
  () => {
    for (const c of clients) c.write('data: change\n\n');
    io?.emit('store-change');
  },
  () => Boolean(io)
);
async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (url.pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no',
      });
      res.write(': ready\n\n');
      clients.add(res);
      const timer = setInterval(() => res.write(': ping\n\n'), 25000);
      res.on('close', () => {
        clearInterval(timer);
        clients.delete(res);
      });
      return;
    }
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405).end();
      return;
    }
    const decoded = decodeURIComponent(url.pathname);
    const rel = decoded.replace(/^\/+/, '');
    const candidates = [resolve(site, rel)];
    let path = candidates.find(
      p =>
        p.startsWith(site + sep) &&
        existsSync(p) &&
        statSync(p).isFile()
    );
    if (!path && !extname(rel)) path = resolve(site, 'index.html');
    if (!path || !existsSync(path)) {
      res.writeHead(404).end('Không tìm thấy');
      return;
    }
    res.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
    if (req.method === 'HEAD') return res.end();
    createReadStream(path)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch (e) {
    if (!e.status) console.error(e.message);
    res.writeHead(e.status || 500, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ error: e.status ? e.message : 'Không xử lý được yêu cầu.' }));
  }
}
let server;
try {
  const { default: express } = await import('express');
  const app = express();
  app.disable('x-powered-by');
  app.use(handler);
  server = http.createServer(app);
  const { Server } = await import('socket.io');
  io = new Server(server, { serveClient: true });
} catch (e) {
  if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
  server = http.createServer(handler);
}
const host = process.env.HOST || '127.0.0.1',
  port = Number(process.env.PORT || 3000);
server.once('error', async error => {
  if (error.code !== 'EADDRINUSE') {
    console.error(error);
    await db.close();
    process.exit(1);
  }
  const address = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '[::1]' : host.includes(':') ? '[' + host + ']' : host;
  const url = 'http://' + address + ':' + port;
  let alreadyRunning = false;
  try {
    const response = await fetch(url + '/api/bootstrap', { signal: AbortSignal.timeout(2500) });
    if (response.ok) {
      const data = await response.json();
      alreadyRunning = Array.isArray(data.products) && Array.isArray(data.promos) && typeof data.config?.brand === 'string'
        && ['socket', 'events'].includes(data.realtime);
    }
  } catch {
    // The listener may belong to another application.
  }
  if (alreadyRunning) console.log('Cỏ & Khói đang chạy tại ' + url);
  else console.error('Cổng ' + port + ' đang được sử dụng. Hãy chọn PORT khác trong .env.');
  await db.close();
  process.exit(alreadyRunning ? 0 : 1);
});
server.listen(port, host, () =>
  console.log('Cỏ & Khói | http://' + host + ':' + server.address().port + ' | ' + db.engine)
);
async function stop() {
  for (const c of clients) c.end();
  io?.close();
  server.close();
  await db.close();
  process.exit();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
