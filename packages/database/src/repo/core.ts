/** Conexión, transacciones, cola de salida y auditoría. */
import pg from "pg";
import type { Pool, PoolClient } from "pg";

export type Db = Pool;

export const { Pool: PgPool } = pg;

export function createPool(url: string): Pool {
  return new PgPool({ connectionString: url, max: 10 });
}

export async function withTx<T>(pool: Pool, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

export async function enqueue(c: PoolClient, queue: string, payload: object): Promise<void> {
  await c.query("INSERT INTO outbox (queue, payload) VALUES ($1, $2)", [queue, JSON.stringify(payload)]);
}

export async function audit(
  c: PoolClient,
  actor: string,
  action: string,
  target: string,
  correlationId?: string,
  detail?: object
) {
  await c.query("INSERT INTO audit_logs (actor, action, target, correlation_id, detail) VALUES ($1,$2,$3,$4,$5)", [
    actor,
    action,
    target,
    correlationId ?? null,
    detail ? JSON.stringify(detail) : null
  ]);
}
