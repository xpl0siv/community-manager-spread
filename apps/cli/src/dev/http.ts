import type { DevCtx } from "./context.js";

/** Llamada JSON a la API local con la clave del .env; lanza con el mensaje de error de la API si no es 2xx. */
export async function api(ctx: DevCtx, p: string, init?: RequestInit): Promise<any> {
  const headers = { "x-api-key": ctx.config.API_KEY, "content-type": "application/json" };
  const r = await fetch(`${ctx.base}${p}`, {
    ...init,
    headers: { ...headers, ...init?.headers },
    signal: AbortSignal.timeout(15_000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p}: ${(j as { error?: string }).error ?? r.status}`);
  return j as any;
}

/** Sonda de disponibilidad: nunca lanza, solo dice si la URL responde 2xx en 2 s. */
export async function ping(url: string, headers?: Record<string, string>): Promise<boolean> {
  try {
    return (await fetch(url, { headers, signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

export const healthy = (ctx: DevCtx): Promise<boolean> => ping(`${ctx.base}/health`);

/** Ids de los feeds suscritos para n8n (vacío si la API no responde). */
export async function subscribedIds(ctx: DevCtx): Promise<Set<string>> {
  try {
    return new Set(((await api(ctx, "/v1/feeds/subscriptions")).items as { id: string }[]).map((x) => x.id));
  } catch {
    return new Set();
  }
}
