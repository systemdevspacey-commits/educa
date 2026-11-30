import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

const globalDb = globalThis as unknown as { educaPool?: Pool };
export const pool = globalDb.educaPool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000,
});
const transactionContext = new AsyncLocalStorage<PoolClient>();
export async function query<T extends QueryResultRow = Record<string, unknown>>(sql: string, values: unknown[] = []) {
  if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL em .env.local.');
  return (transactionContext.getStore() ?? pool).query<T>(sql, values);
}
export async function transaction<T>(fn: () => Promise<T>): Promise<T> {
  if (transactionContext.getStore()) return fn();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await transactionContext.run(client, fn);
    await client.query('COMMIT');
    return result;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

// Keeps the existing learning queries parameterized while PostgreSQL owns storage.
class Statement {
  constructor(private sql: string, private values: unknown[] = []) {}
  bind(...values: unknown[]) { return new Statement(this.sql, values); }
  private execute<T extends QueryResultRow>() {
    let index = 0;
    return query<T>(this.sql.replace(/\?/g, () => `$${++index}`), this.values);
  }
  async all<T extends QueryResultRow = Record<string, unknown>>() { return { results: (await this.execute<T>()).rows }; }
  async first<T extends QueryResultRow = Record<string, unknown>>() { return (await this.execute<T>()).rows[0] ?? null; }
  async run() { return { meta: { changes: (await this.execute()).rowCount ?? 0 } }; }
}
export const database = {
  prepare: (sql: string) => new Statement(sql),
  batch: (statements: Statement[]) => transaction(() => Promise.all(statements.map(s => s.run()))),
};
