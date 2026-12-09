/**
 * EMBEDDINGS (BGE-M3, multilingüe, 1024 dim.) para decidir por SIGNIFICADO donde las regex y las listas de palabras se quedan cortas:
 * relevancia de las fuentes frente al tema, cifras equivalentes entre sitios y forma/icono más cercano a una frase del guion.
 * Todo es opcional: sin `EMBED_URL`, o si el servicio falla, `embedTexts` devuelve undefined y quien llama usa su camino heurístico de siempre.
 */
export interface EmbedOptions {
  baseUrl: string;
  model?: string;
  /** ollama: /api/embed; openai: /v1/embeddings (llama-server, vLLM, TEI en modo OpenAI). */
  api?: "ollama" | "openai";
  apiKey?: string;
  /** Ollama: calcula en CPU (no compite con el LLM por la GPU). */
  cpu?: boolean;
  timeoutMs?: number;
  fetcher?: typeof fetch;
}
export type Embedder = (texts: string[]) => Promise<number[][] | undefined>;

const CACHE = new Map<string, number[]>();
const CACHE_MAX = 9000;
const norm = (v: number[]): number[] => {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
};
/** Similitud coseno de dos vectores ya normalizados. */
export const cosine = (a: number[], b: number[]): number => {
  let s = 0;
  for (let i = 0; i < a.length && i < b.length; i++) s += a[i]! * b[i]!;
  return s;
};

/** Vectores normalizados de los textos (con caché por texto) o undefined si el servicio no está o falla. */
export async function embedTexts(texts: string[], o: EmbedOptions): Promise<number[][] | undefined> {
  if (!o.baseUrl || !texts.length) return texts.length ? undefined : [];
  const model = o.model || "bge-m3";
  const clip = texts.map((t) => String(t).replace(/\s+/g, " ").trim().slice(0, 1200));
  const key = (t: string) => `${model}|${t}`;
  const missing = [...new Set(clip.filter((t) => !CACHE.has(key(t))))];
  if (missing.length) {
    try {
      const api = o.api ?? "ollama";
      const url = new URL(api === "ollama" ? "/api/embed" : "/v1/embeddings", o.baseUrl);
      const body =
        api === "ollama"
          ? { model, input: missing, ...(o.cpu !== false ? { options: { num_gpu: 0 } } : {}), keep_alive: "30m" }
          : { model, input: missing };
      const r = await (o.fetcher ?? fetch)(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...(o.apiKey ? { authorization: `Bearer ${o.apiKey}` } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(o.timeoutMs ?? 30_000)
      });
      if (!r.ok) return undefined;
      const j = (await r.json()) as { embeddings?: number[][]; data?: { embedding: number[] }[] };
      const vecs = api === "ollama" ? j.embeddings : j.data?.map((d) => d.embedding);
      if (!vecs || vecs.length !== missing.length || vecs.some((v) => !Array.isArray(v) || !v.length)) return undefined;
      if (CACHE.size + missing.length > CACHE_MAX) CACHE.clear();
      missing.forEach((t, k) => CACHE.set(key(t), norm(vecs[k]!)));
    } catch {
      return undefined;
    }
  }
  return clip.map((t) => CACHE.get(key(t))!);
}

/** Embedder listo para usar (o undefined si no hay servicio configurado). */
export function makeEmbedder(o: Partial<EmbedOptions> & { baseUrl?: string }): Embedder | undefined {
  if (!o.baseUrl) return undefined;
  const opts = o as EmbedOptions;
  return (texts) => embedTexts(texts, opts);
}

/** Los `k` elementos más cercanos a `query` (similitud ≥ `min`), o undefined si no hay embeddings. */
export async function nearest<T>(
  embed: Embedder | undefined,
  query: string,
  items: { item: T; text: string }[],
  k: number,
  min = 0.3
): Promise<{ item: T; score: number }[] | undefined> {
  if (!embed || !items.length) return undefined;
  const v = await embed([query, ...items.map((x) => x.text)]);
  if (!v) return undefined;
  return items
    .map((x, i) => ({ item: x.item, score: cosine(v[0]!, v[i + 1]!) }))
    .filter((x) => x.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
