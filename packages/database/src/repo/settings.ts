/** Ajustes: contexto del canal, visuales, suscripciones a feeds. */
import type { Pool } from "pg";
import { audit, withTx } from "./core.js";

export async function getSetting<T>(pool: Pool, key: string): Promise<T | undefined> {
  return (await pool.query<{ value: T }>("SELECT value FROM system_settings WHERE key=$1", [key])).rows[0]?.value;
}

export async function setSetting(pool: Pool, key: string, value: unknown): Promise<void> {
  await pool.query(
    "INSERT INTO system_settings (key, value, updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
    [key, JSON.stringify(value)]
  );
}

/**
 * Contexto predeterminado de una cuenta (p. ej. el canal «porquecae»): instrucción fija para el guion y duración objetivo del vídeo.
 * Se guarda en `system_settings` (no en `social_accounts.config`, que se reescribe al reconectar la cuenta). Solo UNA cuenta puede ser la
 * predeterminada: es la que se aplica a los vídeos nuevos.
 */
export interface ChannelContext {
  text: string;
  seconds: number;
  default: boolean;
}

const CTX_PREFIX = "channel_context:";

export async function getChannelContext(pool: Pool, accountId: string): Promise<ChannelContext | undefined> {
  return getSetting<ChannelContext>(pool, `${CTX_PREFIX}${accountId}`);
}

export async function listChannelContexts(pool: Pool): Promise<Record<string, ChannelContext>> {
  const rows = (
    await pool.query<{ key: string; value: ChannelContext }>(
      "SELECT key, value FROM system_settings WHERE key LIKE $1",
      [`${CTX_PREFIX}%`]
    )
  ).rows;
  return Object.fromEntries(rows.map((r) => [r.key.slice(CTX_PREFIX.length), r.value]));
}

/** Guarda (o borra con `null`) el contexto de una cuenta. Si es el predeterminado, quita la marca a las demás. */
export async function setChannelContext(pool: Pool, accountId: string, ctx: ChannelContext | null): Promise<void> {
  await withTx(pool, async (c) => {
    if (!ctx) {
      await c.query("DELETE FROM system_settings WHERE key=$1", [`${CTX_PREFIX}${accountId}`]);
      return;
    }
    if (ctx.default)
      await c.query(
        "UPDATE system_settings SET value = jsonb_set(value, '{default}', 'false'), updated_at=now() WHERE key LIKE $1 AND key <> $2",
        [`${CTX_PREFIX}%`, `${CTX_PREFIX}${accountId}`]
      );
    await c.query(
      "INSERT INTO system_settings (key, value, updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
      [`${CTX_PREFIX}${accountId}`, JSON.stringify(ctx)]
    );
  });
}

/** El contexto predeterminado (de la cuenta marcada), si lo hay. */
export async function getDefaultChannelContext(
  pool: Pool
): Promise<(ChannelContext & { accountId: string }) | undefined> {
  const r = (
    await pool.query<{ key: string; value: ChannelContext }>(
      "SELECT key, value FROM system_settings WHERE key LIKE $1 AND value->>'default'='true' ORDER BY updated_at DESC LIMIT 1",
      [`${CTX_PREFIX}%`]
    )
  ).rows[0];
  return r ? { ...r.value, accountId: r.key.slice(CTX_PREFIX.length) } : undefined;
}

/**
 * Contexto elegido para UN vídeo al crearlo: el id de una cuenta con contexto, o «none» (sin contexto). Si no se eligió nada se usa el
 * predeterminado. Se guarda aparte del artículo (en `system_settings`) y lo lee el análisis editorial.
 */
/** Fondos elegidos AL CREAR el vídeo (casillas «sin imágenes de fondo» y «parallax»). Se aplican al análisis; el editor puede cambiarlos. */
export type ArticleVisuals = { images: boolean; parallax: boolean };

/** Lee la elección del cuerpo de una petición; `undefined` si no viene o no es válida (entonces manda la configuración). */
export function parseArticleVisuals(v: unknown): ArticleVisuals | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.images !== "boolean") return undefined;
  return { images: o.images, parallax: o.images && o.parallax === true };
}

export async function setArticleVisuals(pool: Pool, articleId: string, v: ArticleVisuals): Promise<void> {
  await setSetting(pool, `article_visuals:${articleId}`, v);
}

export async function getArticleVisuals(pool: Pool, articleId: string): Promise<ArticleVisuals | undefined> {
  return parseArticleVisuals(await getSetting<unknown>(pool, `article_visuals:${articleId}`));
}

export type ArticleContextChoice = string | "none";

export async function setArticleContext(
  pool: Pool,
  articleId: string,
  choice: ArticleContextChoice | null
): Promise<void> {
  if (choice === null) await pool.query("DELETE FROM system_settings WHERE key=$1", [`article_context:${articleId}`]);
  else await setSetting(pool, `article_context:${articleId}`, choice);
}

/** Contexto que se aplica a un artículo: su elección, o el predeterminado; `undefined` si no hay (o se eligió «none»). */
export async function resolveArticleContext(
  pool: Pool,
  articleId: string
): Promise<(ChannelContext & { accountId: string; label: string; origin: "elegido" | "predeterminado" }) | undefined> {
  const choice = await getSetting<string>(pool, `article_context:${articleId}`);
  if (choice === "none") return undefined;
  const label = async (id: string) =>
    (
      await pool.query<{ label: string; platform: string }>("SELECT label, platform FROM social_accounts WHERE id=$1", [
        id
      ])
    ).rows[0];
  if (choice) {
    const c = await getChannelContext(pool, choice);
    const a = c ? await label(choice) : undefined;
    if (c && a) return { ...c, accountId: choice, label: a.label, origin: "elegido" };
  }
  const d = await getDefaultChannelContext(pool);
  if (!d) return undefined;
  const a = await label(d.accountId);
  return a ? { ...d, label: a.label, origin: "predeterminado" } : undefined;
}

/** Suscripciones a feeds (ids del catálogo) que sondea el workflow de n8n. */
export interface FeedSubscriptions {
  ids: string[];
  maxItems: number;
}

export async function getFeedSubscriptions(pool: Pool): Promise<FeedSubscriptions> {
  const v = await getSetting<Partial<FeedSubscriptions>>(pool, "feed_subscriptions");
  return {
    ids: Array.isArray(v?.ids) ? v!.ids!.filter((x) => typeof x === "string") : [],
    maxItems: Math.min(20, Math.max(1, Number(v?.maxItems ?? 3)))
  };
}

export async function saveFeedSubscriptions(pool: Pool, s: FeedSubscriptions, by = "operator"): Promise<void> {
  await withTx(pool, async (c) => {
    await c.query(
      "INSERT INTO system_settings (key, value, updated_at) VALUES ('feed_subscriptions',$1,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
      [JSON.stringify(s)]
    );
    await audit(c, by, "feeds.subscriptions_saved", "feed_subscriptions", undefined, {
      count: s.ids.length,
      maxItems: s.maxItems
    });
  });
}
