import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";

const LOCK_ID = 727_001; // advisory lock: evita migraciones concurrentes

/** Aplica las migraciones pendientes, en orden y de forma idempotente. Devuelve las aplicadas. */
export async function migrate(pool: Pool, dir: string): Promise<string[]> {
  const files = (await readdir(dir)).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
    );
    const done = new Set(
      (await client.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name)
    );
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = await readFile(path.join(dir, f), "utf8");
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`Migración ${f} fallida: ${(e as Error).message}`, { cause: e });
      }
      applied.push(f);
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]).catch(() => undefined);
    client.release();
  }
  return applied;
}

/**
 * Protección: los tests destructivos (`DROP SCHEMA`) solo pueden ejecutarse contra una BD cuyo nombre acabe en `_test` Y que esté en
 * esta misma máquina (127.0.0.1, ::1 o localhost): una BD «_test» de otro servidor nunca se toca.
 */
export function assertTestDatabase(url: string): string {
  const u = new URL(url);
  const name = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (!name.endsWith("_test"))
    throw new Error(`TEST_DATABASE_URL debe apuntar a una BD que acabe en "_test" (recibido: "${name}")`);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!["127.0.0.1", "::1", "localhost"].includes(host))
    throw new Error(`TEST_DATABASE_URL debe ser una BD local (127.0.0.1/localhost), no «${host}»`);
  return url;
}
