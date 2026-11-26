import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

function adapter(execute, query) {
  const all = (sql, ...args) => query(sql, args);
  return {
    all,
    one: async (sql, ...args) => (await all(sql, ...args))[0],
    run: (sql, ...args) => execute(sql, args),
    // Column and table names come exclusively from service code.
    add: (table, row) =>
      execute(
        'INSERT INTO ' +
          table +
          ' (' +
          Object.keys(row).join(',') +
          ') VALUES (' +
          Object.keys(row)
            .map(() => '?')
            .join(',') +
          ')',
        Object.values(row)
      ),
  };
}
export async function openDatabase() {
  const statements = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')
    .split(';')
    .map(s => s.trim())
    .filter(Boolean);
  if (process.env.DATABASE_URL) {
    const { PrismaClient } = await import('@prisma/client');
    const client = new PrismaClient();
    const bind = sql => {
      let i = 0;
      return sql.replace(/\?/g, () => '$' + ++i);
    };
    const wrap = con =>
      adapter(
        (s, a) => con.$executeRawUnsafe(bind(s), ...a),
        (s, a) => con.$queryRawUnsafe(bind(s), ...a)
      );
    try {
      await client.$transaction(async con => {
        const tx = wrap(con);
        // Multiple function instances can initialize the same PostgreSQL schema.
        await tx.run('SELECT pg_advisory_xact_lock(193481307)');
        for (const statement of statements) await tx.run(statement);
        await tx.run("INSERT INTO gate VALUES ('store',0) ON CONFLICT (id) DO NOTHING");
      }, { timeout: 20000 });
    } catch (error) {
      await client.$disconnect();
      throw error;
    }
    return {
      transact: (fn, write = true) =>
        client.$transaction(
          async con => {
            const tx = wrap(con);
            if (write) await tx.one("SELECT id FROM gate WHERE id='store' FOR UPDATE");
            return fn(tx);
          },
          { timeout: 20000 }
        ),
      close: () => client.$disconnect(),
      engine: 'PostgreSQL',
    };
  }
  const { DatabaseSync } = await import('node:sqlite');
  const dir = resolve(process.env.DATA_DIR || 'data');
  mkdirSync(dir, { recursive: true });
  const con = new DatabaseSync(resolve(dir, 'cafe.sqlite'));
  con.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  for (const s of statements) con.exec(s);
  const db = adapter(
    (s, a) => con.prepare(s).run(...a),
    (s, a) => con.prepare(s).all(...a)
  );
  let queue = Promise.resolve();
  function transact(fn, write = true) {
    const job = queue.then(async () => {
      con.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
      try {
        const result = await fn(db);
        con.exec('COMMIT');
        return result;
      } catch (e) {
        con.exec('ROLLBACK');
        throw e;
      }
    });
    queue = job.catch(() => {});
    return job;
  }
  return { transact, close: () => con.close(), engine: 'SQLite' };
}
