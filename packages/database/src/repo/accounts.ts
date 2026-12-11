/** Cuentas: credenciales cifradas, candado por cuenta y alta. */
import type { Platform } from "@cms/contracts";
import type { Pool } from "pg";
import { audit, withTx } from "./core.js";

/** Guarda credenciales rotadas (p. ej. un refresh token de un solo uso). Fusiona con las existentes. */
export async function updateAccountCredentials(
  pool: Pool,
  accountId: string,
  merge: (current: Record<string, string>) => Record<string, string>,
  crypt: { decrypt(b: Buffer): string; encrypt(s: string): Buffer }
): Promise<void> {
  await withTx(pool, async (c) => {
    const r = await c.query<{ credentials_encrypted: Buffer }>(
      "SELECT credentials_encrypted FROM social_accounts WHERE id=$1 FOR UPDATE",
      [accountId]
    );
    if (!r.rows[0]) return;
    const next = merge(JSON.parse(crypt.decrypt(r.rows[0].credentials_encrypted)) as Record<string, string>);
    await c.query("UPDATE social_accounts SET credentials_encrypted=$2 WHERE id=$1", [
      accountId,
      crypt.encrypt(JSON.stringify(next))
    ]);
    await audit(c, "worker", "account.credentials_rotated", accountId, undefined, { keys: Object.keys(next) });
  });
}

/** Credenciales cifradas ACTUALES de una cuenta (tras un posible token rotado por otro trabajo). */
export async function loadAccountCredentials(pool: Pool, accountId: string): Promise<Buffer | undefined> {
  return (
    await pool.query<{ credentials_encrypted: Buffer }>(
      "SELECT credentials_encrypted FROM social_accounts WHERE id=$1",
      [accountId]
    )
  ).rows[0]?.credentials_encrypted;
}

/** No se pudo tomar el candado de la cuenta a tiempo: otro trabajo la está usando (reintentable). */
export class AccountBusyError extends Error {
  constructor(accountId: string) {
    super(`La cuenta ${accountId} está ocupada por otro trabajo; se reintentará`);
    this.name = "AccountBusyError";
  }
}

/**
 * Ejecuta `fn` con un candado de Postgres EXCLUSIVO por cuenta (pg_advisory_lock de sesión). Los refresh tokens de un solo uso (X, TikTok…)
 * no pueden renovarse a la vez desde dos trabajos: el segundo usaría un token ya gastado. Quien espera más de `waitMs` recibe AccountBusyError.
 */
export async function withAccountLock<T>(
  pool: Pool,
  accountId: string,
  fn: () => Promise<T>,
  waitMs = 300_000
): Promise<T> {
  const c = await pool.connect();
  let locked = false;
  try {
    await c.query(`SET lock_timeout = ${Math.max(1, Math.floor(waitMs))}`);
    try {
      await c.query("SELECT pg_advisory_lock(hashtextextended('cms:account:' || $1, 0))", [accountId]);
      locked = true;
    } catch (e) {
      if ((e as { code?: string }).code === "55P03") throw new AccountBusyError(accountId);
      throw e;
    }
    return await fn();
  } finally {
    if (locked)
      await c
        .query("SELECT pg_advisory_unlock(hashtextextended('cms:account:' || $1, 0))", [accountId])
        .catch(() => undefined);
    await c.query("RESET lock_timeout").catch(() => undefined);
    c.release();
  }
}

export async function getAccountSecrets(pool: Pool, id: string) {
  return (
    await pool.query<{
      id: string;
      platform: Platform;
      label: string;
      config: Record<string, unknown>;
      credentials_encrypted: Buffer;
    }>("SELECT id, platform, label, config, credentials_encrypted FROM social_accounts WHERE id=$1", [id])
  ).rows[0];
}

export async function setAccountEnabled(pool: Pool, id: string, enabled: boolean): Promise<boolean> {
  return withTx(pool, async (c) => {
    const r = await c.query("UPDATE social_accounts SET enabled=$2 WHERE id=$1", [id, enabled]);
    if (r.rowCount === 1) await audit(c, "operator", enabled ? "account.enabled" : "account.disabled", id);
    return r.rowCount === 1;
  });
}

export async function listAccounts(pool: Pool) {
  return (await pool.query("SELECT id, platform, label, enabled, config FROM social_accounts ORDER BY created_at"))
    .rows;
}

export async function addAccount(
  pool: Pool,
  a: { platform: Platform; label: string; credentials: Buffer; config: object; enabled: boolean }
): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO social_accounts (platform, label, credentials_encrypted, config, enabled) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (platform, label) DO UPDATE SET credentials_encrypted=EXCLUDED.credentials_encrypted, config=EXCLUDED.config, enabled=EXCLUDED.enabled
     RETURNING id`,
    [a.platform, a.label, a.credentials, JSON.stringify(a.config), a.enabled]
  );
  return r.rows[0]!.id;
}
