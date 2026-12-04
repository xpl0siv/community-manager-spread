import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { USER_AGENT, type FetchDeps, type ImageCandidate } from "./index.js";

/**
 * Pixabay (https://pixabay.com/api/docs/): imágenes con la licencia de contenido de Pixabay (uso libre, atribución recomendada).
 * Condiciones de la API que se respetan aquí:
 *  - límite de 100 peticiones / 60 s por clave: ventana propia + cabeceras X-RateLimit-* (si Remaining llega a 0 se espera al Reset);
 *  - las respuestas se guardan en caché 24 h (memoria y, si se indica, disco);
 *  - sin descargas masivas: una consulta por tema y una sola imagen descargada por consulta (nunca hotlinking: se baja y se normaliza);
 *  - se muestra el origen: el crédito «Pixabay · autor» va en el vídeo y se guarda en `article_visuals`.
 */
export const PIXABAY_CREDIT = "Imágenes: Pixabay";
const TTL_MS = 24 * 3600 * 1000;

export interface PixabayOptions extends FetchDeps {
  apiKey: string;
  cacheDir?: string;
  orientation?: "vertical" | "horizontal" | "all";
  now?: () => number;
}

class Limiter {
  private stamps: number[] = [];
  private blockedUntil = 0;
  reset() {
    this.stamps = [];
    this.blockedUntil = 0;
  }
  constructor(
    private max = 100,
    private windowMs = 60_000
  ) {}
  /** true si se puede hacer una petición ahora (y la cuenta). */
  take(now: number): boolean {
    if (now < this.blockedUntil) return false;
    this.stamps = this.stamps.filter((t) => now - t < this.windowMs);
    if (this.stamps.length >= this.max - 2) return false; // margen de 2 por otras instancias
    this.stamps.push(now);
    return true;
  }
  /** Cabeceras de Pixabay: si no quedan peticiones, se bloquea hasta el reinicio. */
  observe(h: Headers, now: number) {
    const rem = Number(h.get("x-ratelimit-remaining")),
      reset = Number(h.get("x-ratelimit-reset"));
    if (Number.isFinite(rem) && rem <= 1)
      this.blockedUntil = now + (Number.isFinite(reset) && reset > 0 ? reset * 1000 : this.windowMs);
  }
}
export const pixabayLimiter = new Limiter();
const memory = new Map<string, { at: number; hits: ImageCandidate[] }>();

const keyOf = (q: string, orientation: string) =>
  createHash("sha256").update(`${q.toLowerCase()}|${orientation}`).digest("hex").slice(0, 40);

export async function searchPixabay(query: string, o: PixabayOptions): Promise<ImageCandidate[]> {
  const q = query
    .replace(/[^\p{L}\p{N} \-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  if (!q || !o.apiKey) return [];
  const now = (o.now ?? Date.now)();
  const orientation = o.orientation ?? "vertical",
    k = keyOf(q, orientation);
  const hit = memory.get(k);
  if (hit && now - hit.at < TTL_MS) return hit.hits;
  const file = o.cacheDir ? path.join(o.cacheDir, `pixabay-${k}.json`) : undefined;
  if (file) {
    try {
      const c = JSON.parse(await readFile(file, "utf8")) as { at: number; hits: ImageCandidate[] };
      if (now - c.at < TTL_MS) {
        memory.set(k, c);
        return c.hits;
      }
    } catch {
      /* sin caché */
    }
  }
  if (!pixabayLimiter.take(now))
    throw new Error("Pixabay: límite de 100 peticiones/60 s alcanzado; se reintentará más tarde");
  const u = new URL("https://pixabay.com/api/");
  u.search = new URLSearchParams({
    key: o.apiKey,
    q,
    image_type: "photo",
    orientation,
    safesearch: "true",
    per_page: "20",
    min_width: "720"
  }).toString();
  const res = await (o.fetch ?? fetch)(u, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(o.timeoutMs ?? 20_000)
  });
  pixabayLimiter.observe(res.headers, now);
  if (res.status === 429) throw new Error("Pixabay: demasiadas peticiones (429)");
  if (!res.ok) throw new Error(`Pixabay respondió ${res.status}`); // la clave nunca se incluye en el mensaje
  const body = (await res.json()) as { hits?: Record<string, unknown>[] };
  const hits: ImageCandidate[] = [];
  for (const r of body.hits ?? []) {
    const url =
      typeof r.largeImageURL === "string" ? r.largeImageURL : typeof r.webformatURL === "string" ? r.webformatURL : "";
    if (!url.startsWith("https://")) continue;
    hits.push({
      url,
      license: "pixabay",
      provider: "pixabay",
      landingUrl: typeof r.pageURL === "string" ? r.pageURL : undefined,
      creator: typeof r.user === "string" ? r.user.slice(0, 80) : undefined,
      title: typeof r.tags === "string" ? r.tags.slice(0, 120) : undefined,
      thumbUrl:
        typeof r.webformatURL === "string" && r.webformatURL.startsWith("https://") ? r.webformatURL : undefined,
      width: typeof r.imageWidth === "number" ? r.imageWidth : undefined,
      height: typeof r.imageHeight === "number" ? r.imageHeight : undefined
    });
  }
  memory.set(k, { at: now, hits });
  if (file) {
    try {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify({ at: now, hits }));
    } catch {
      /* caché opcional */
    }
  }
  return hits;
}

/** Solo para tests. */
export const _resetPixabay = () => {
  memory.clear();
  pixabayLimiter.reset();
};
