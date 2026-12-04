import { assertPublicUrl, USER_AGENT, type FetchDeps } from "./index.js";

/**
 * GIPHY (stickers/GIFs) como «guinda» opcional. Reglas del proyecto:
 * - Apagado por defecto; clasificación `g`; por defecto solo STICKERS (suelen ser ilustraciones, no escenas con personas reales).
 * - La búsqueda usa palabras genéricas elegidas por el código (nunca texto de la noticia ni nombres).
 * - La clave solo viaja a api.giphy.com por HTTPS y nunca aparece en errores ni logs.
 * - Las descargas solo de *.giphy.com, con límite de tamaño y comprobación de firma GIF.
 * - Atribución obligatoria en el vídeo («GIF vía GIPHY») y el vídeo sigue pasando por aprobación humana.
 */
export const GIPHY_CREDIT = "GIF vía GIPHY";
const API = "https://api.giphy.com/v1";

export interface GiphyOptions extends FetchDeps {
  apiKey: string;
  rating?: "g" | "pg";
  kind?: "stickers" | "gifs";
  limit?: number;
  lang?: string;
}
export interface GiphyGif {
  id: string;
  title: string;
  pageUrl: string;
  gifUrl: string;
  width: number;
  height: number;
  username?: string;
  kind: "stickers" | "gifs";
}

/** Presupuesto de llamadas (la clave de desarrollo permite 100 por hora): ventana deslizante en memoria. */
export class RateBudget {
  private stamps: number[] = [];
  constructor(
    private readonly max = 90,
    private readonly windowMs = 3_600_000,
    private readonly now: () => number = Date.now
  ) {}
  take(): boolean {
    const t = this.now();
    this.stamps = this.stamps.filter((s) => t - s < this.windowMs);
    if (this.stamps.length >= this.max) return false;
    this.stamps.push(t);
    return true;
  }
  get left(): number {
    const t = this.now();
    return this.max - this.stamps.filter((s) => t - s < this.windowMs).length;
  }
}
export const defaultBudget = new RateBudget();

/** Palabras de búsqueda genéricas (inglés) según la categoría y el tono. Nunca derivadas del texto de la noticia. */
const WORDS: Record<string, string[]> = {
  economy: ["money", "coins", "piggy bank"],
  politics: ["vote", "ballot box", "debate"],
  society: ["people", "together", "community"],
  local: ["city", "bicycle", "street"],
  sports: ["goal", "trophy", "celebrate"],
  technology: ["computer", "robot", "typing"],
  world: ["globe", "world", "earth"],
  culture: ["music", "dance", "applause"],
  science: ["science", "microscope", "idea"],
  other: ["news", "wow", "thinking"]
};
export function reactionQuery(category: string, urgency: number, pick = 0): string {
  if (urgency >= 0.8) return ["breaking news", "alert", "siren"][pick % 3]!;
  const list = WORDS[category] ?? WORDS.other!;
  return list[pick % list.length]!;
}

const clean = (q: string) =>
  q
    .toLowerCase()
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);

export class GiphyError extends Error {
  constructor(
    m: string,
    readonly rateLimited = false
  ) {
    super(m);
    this.name = "GiphyError";
  }
}

type Img = { url?: string; width?: string; height?: string; size?: string };
export async function searchGiphy(
  query: string,
  o: GiphyOptions,
  budget: RateBudget = defaultBudget
): Promise<GiphyGif[]> {
  const q = clean(query);
  if (!q) throw new GiphyError("Búsqueda vacía");
  if (!o.apiKey) throw new GiphyError("GIPHY_API_KEY no está configurada");
  if (!budget.take()) throw new GiphyError("Presupuesto de llamadas a GIPHY agotado (100 por hora)", true);
  const kind = o.kind ?? "stickers";
  const u = new URL(`${API}/${kind}/search`);
  u.search = new URLSearchParams({
    api_key: o.apiKey,
    q,
    limit: String(Math.min(25, o.limit ?? 10)),
    rating: o.rating ?? "g",
    lang: o.lang ?? "es",
    bundle: "messaging_non_clips"
  }).toString();
  let res: Response;
  try {
    res = await (o.fetch ?? fetch)(u, {
      headers: { "user-agent": USER_AGENT, accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(o.timeoutMs ?? 15_000)
    });
  } catch {
    throw new GiphyError("No se pudo contactar con GIPHY");
  } // el mensaje original podría incluir la URL con la clave
  if (res.status === 429) throw new GiphyError("GIPHY respondió 429 (límite de llamadas)", true);
  if (res.status === 401 || res.status === 403) throw new GiphyError(`GIPHY rechazó la clave (HTTP ${res.status})`);
  if (!res.ok) throw new GiphyError(`GIPHY respondió HTTP ${res.status}`);
  const body = (await res.json().catch(() => ({}))) as {
    data?: {
      id?: string;
      title?: string;
      url?: string;
      username?: string;
      rating?: string;
      images?: Record<string, Img>;
    }[];
  };
  const out: GiphyGif[] = [];
  for (const g of body.data ?? []) {
    if (!g.id || (o.rating !== "pg" && g.rating && g.rating !== "g")) continue;
    const img = [g.images?.fixed_height, g.images?.fixed_width, g.images?.downsized].find(
      (x) => x?.url && Number(x.size ?? 0) <= 2_500_000
    );
    if (!img?.url) continue;
    out.push({
      id: g.id,
      title: (g.title ?? "").slice(0, 120),
      pageUrl: g.url ?? `https://giphy.com/gifs/${g.id}`,
      gifUrl: img.url,
      width: Number(img.width) || 200,
      height: Number(img.height) || 200,
      username: g.username || undefined,
      kind
    });
  }
  return out;
}

const HOST = /(^|\.)giphy\.com$/i;
export async function downloadGif(
  g: Pick<GiphyGif, "gifUrl">,
  o: FetchDeps & { maxBytes?: number } = {}
): Promise<Buffer> {
  const u = await assertPublicUrl(g.gifUrl, o.lookup);
  if (!HOST.test(u.hostname)) throw new GiphyError("El GIF no está en un servidor de GIPHY");
  const max = o.maxBytes ?? 3 * 1024 * 1024;
  const res = await (o.fetch ?? fetch)(u, {
    redirect: "error",
    headers: { "user-agent": USER_AGENT, accept: "image/gif" },
    signal: AbortSignal.timeout(o.timeoutMs ?? 30_000)
  });
  if (!res.ok) throw new GiphyError(`Descarga de GIPHY: HTTP ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > max) throw new GiphyError("GIF demasiado grande");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > max) throw new GiphyError("GIF demasiado grande");
  const magic = buf.subarray(0, 6).toString("latin1");
  if (magic !== "GIF87a" && magic !== "GIF89a") throw new GiphyError("El archivo descargado no es un GIF");
  return buf;
}
