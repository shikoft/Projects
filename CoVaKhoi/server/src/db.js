import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Increment this only with a reviewed schema migration. gate.version records a completed initialization.
const schemaVersion = 1;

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
    addMany: (table, rows) => {
      if (!rows.length) return Promise.resolve(0);
      const columns = Object.keys(rows[0]);
      return execute(
        'INSERT INTO ' + table + ' (' + columns.join(',') + ') VALUES ' +
          rows.map(() => '(' + columns.map(() => '?').join(',') + ')').join(','),
        rows.flatMap(row => columns.map(column => row[column]))
      );
    },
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
        const existing = await tx.one("SELECT to_regclass('gate')::text AS name");
        const gate = existing?.name ? await tx.one("SELECT version FROM gate WHERE id='store'") : null;
        if (gate?.version === schemaVersion) {
          // Additive, idempotent migration; keep version 1 readable by prior builds.
          for (const statement of statements.filter(s => /^CREATE (TABLE|INDEX) IF NOT EXISTS account_(deletions|delete_codes)/.test(s))) await tx.run(statement);
          return;
        }
        if (gate?.version > schemaVersion) throw new Error('DATABASE_SCHEMA_VERSION_UNSUPPORTED');
        for (const statement of statements) await tx.run(statement);
        await tx.run("INSERT INTO gate VALUES ('store',0) ON CONFLICT (id) DO NOTHING");
        await tx.run("UPDATE gate SET version=? WHERE id='store'", schemaVersion);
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
