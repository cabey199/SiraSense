import pg from 'pg';

const { Pool } = pg;
const postgresUrl = process.env.POSTGRES_URL ?? (process.env.DATABASE_URL?.startsWith('postgres') ? process.env.DATABASE_URL : undefined);

export const databaseConfigured = Boolean(postgresUrl);
const pool = databaseConfigured
  ? new Pool({ connectionString: postgresUrl, max: 5, idleTimeoutMillis: 10_000 })
  : null;

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []) {
  if (!pool) throw new Error('DATABASE_URL is not configured');
  return pool.query<T>(text, values);
}

export async function closeDatabase() {
  if (pool) await pool.end();
}
