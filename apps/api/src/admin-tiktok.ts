import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { getAccountSecrets, updateAccountCredentials } from "@cms/database";
import { TikTokPublisher, parseTikTokOptions, type TikTokCreatorInfo } from "@cms/publisher-tiktok";
import { decrypt, encrypt, parseKey } from "@cms/secrets";

/** Solo para tests: sustituye la conexión con TikTok. */
export const tiktokDeps: { fetch?: typeof fetch } = {};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cache = new Map<string, { at: number; info: TikTokCreatorInfo }>();
const TTL = 30_000;

/** Olvida los ajustes del creador guardados de una cuenta: al desconectarla o reconectarla no puede quedar nada de la sesión anterior. */
export function forgetTikTokCreator(accountId: string): void {
  cache.delete(accountId);
}

/**
 * Pantalla de publicación de TikTok (Content Sharing Guidelines): consulta de los ajustes vigentes del creador (nickname, privacidades
 * permitidas, interacciones desactivadas, duración máxima) y validación de lo que el usuario eligió a mano antes de enviar nada.
 */
export function registerAdminTikTok(app: FastifyInstance, config: Config, pool: Pool) {
  const key = (): Buffer | null => {
    try {
      return config.CREDENTIALS_ENCRYPTION_KEY ? parseKey(config.CREDENTIALS_ENCRYPTION_KEY) : null;
    } catch {
      return null;
    }
  };

  app.get<{ Params: { id: string } }>("/v1/admin/accounts/:id/tiktok/creator", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const k = key();
    if (!k) return reply.code(503).send({ error: "no_encryption_key", message: "Falta CREDENTIALS_ENCRYPTION_KEY." });
    const row = await getAccountSecrets(pool, req.params.id);
    if (!row || row.platform !== "tiktok") return reply.code(404).send({ error: "not_found" });
    const hit = cache.get(row.id);
    if (hit && Date.now() - hit.at < TTL) return { ...hit.info, cached: true };
    const c = JSON.parse(decrypt(k, row.credentials_encrypted)) as Record<string, string>;
    const pub = new TikTokPublisher({
      clientKey: String(c.clientKey ?? ""),
      clientSecret: String(c.clientSecret ?? ""),
      refreshToken: String(c.refreshToken ?? ""),
      fetch: tiktokDeps.fetch,
      onRotate: (patch) =>
        updateAccountCredentials(pool, row.id, (cur) => ({ ...cur, ...patch }), {
          decrypt: (b) => decrypt(k, b),
          encrypt: (s) => encrypt(k, s)
        })
    });
    const r = await pub.queryCreatorInfo();
    if (!r.ok) return reply.code(502).send({ error: "tiktok_error", message: r.error });
    cache.set(row.id, { at: Date.now(), info: r.info });
    return { ...r.info, cached: false };
  });
}

export interface TikTokPublishCheck {
  /** Ajustes validados por cuenta de TikTok (accountId → opciones). */
  options: Record<string, Record<string, unknown>>;
  /** Motivo si falta algo: se responde 400 sin crear ningún trabajo. */
  error?: string;
}

/**
 * Antes de encolar: cada cuenta de TikTok necesita ajustes elegidos A MANO (la privacidad no tiene valor por defecto) y el consentimiento
 * expreso del usuario para enviar el archivo a TikTok. Las demás redes no cambian.
 */
export async function checkTikTokPublish(
  pool: Pool,
  accountIds: string[],
  body: { options?: Record<string, unknown>; consent?: boolean }
): Promise<TikTokPublishCheck> {
  const rows = (
    await pool.query<{ id: string }>(
      "SELECT id FROM social_accounts WHERE id = ANY($1::uuid[]) AND platform='tiktok'",
      [accountIds]
    )
  ).rows;
  const out: TikTokPublishCheck = { options: {} };
  if (!rows.length) return out;
  if (body.consent !== true)
    return { ...out, error: "Falta tu consentimiento expreso para enviar el vídeo a TikTok (casilla «Autorizo…»)." };
  for (const { id } of rows) {
    const o = parseTikTokOptions(body.options?.[id]);
    if (!o) return { ...out, error: "Elige la privacidad de TikTok a mano: no hay valor por defecto." };
    if (o.brandedContent && o.privacy === "SELF_ONLY")
      return { ...out, error: "TikTok no permite contenido de marca con visibilidad privada." };
    out.options[id] = { ...o };
  }
  return out;
}
