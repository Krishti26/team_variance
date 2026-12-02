import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

let sqlite;
let neonQuery;

if (process.env.DATABASE_URL) {
  const { neon } = await import('@neondatabase/serverless');
  neonQuery = neon(process.env.DATABASE_URL);
} else {
  const root = fileURLToPath(new URL('.', import.meta.url));
  const dbPath = resolve(root, process.env.DB_PATH || 'data/leadzam.sqlite');
  mkdirSync(resolve(dbPath, '..'), { recursive: true });
  sqlite = new DatabaseSync(dbPath);
}

function postgresPlaceholders(query) {
  let index = 0;
  return query.replace(/\?/g, () => `$${++index}`);
}

export async function initializeDatabase(schema) {
  if (!neonQuery) {
    sqlite.exec(schema);
    return;
  }

  const statements = schema
    .split(';')
    .map(statement => statement.replace(/^\s*--.*$/gm, '').trim())
    .filter(statement => statement && !/^PRAGMA\b/i.test(statement));
  for (const statement of statements) {
    const postgresStatement = statement.replace(
      /\bTEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\b/g,
      'TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)'
    ).replace(/\bexpires_at INTEGER NOT NULL\b/g, 'expires_at BIGINT NOT NULL');
    await neonQuery.query(postgresStatement);
  }
}

function postgresQuery(query) {
  return postgresPlaceholders(query).replace(/\bCURRENT_TIMESTAMP\b/g, 'CURRENT_TIMESTAMP::text');
}

export async function get(query, ...params) {
  if (neonQuery) {
    const rows = await neonQuery.query(postgresQuery(query), params);
    return rows[0];
  }
  return sqlite.prepare(query).get(...params);
}

export async function all(query, ...params) {
  if (neonQuery) return neonQuery.query(postgresQuery(query), params);
  return sqlite.prepare(query).all(...params);
}

export async function run(query, ...params) {
  if (neonQuery) return neonQuery.query(postgresQuery(query), params);
  return sqlite.prepare(query).run(...params);
}
