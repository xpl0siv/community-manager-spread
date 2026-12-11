import { cosine, type Embedder } from "@cms/ai";
/**
 * Búsqueda web (SearXNG propio, solo por la red interna de Docker) para que el guionista use datos de hoy.
 * La URL sale de la configuración del administrador, nunca de datos externos. Lo devuelto es TEXTO de referencia:
 * no se ejecuta ni se obedece (los resultados pueden traer instrucciones; el guionista las trata como datos).
 */
export interface WebHit {
  title: string;
  url: string;
  content: string;
}
export type Fetcher = typeof fetch;

const clean = (s: unknown, n: number) =>
  String(s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

export async function webSearch(
  query: string,
  o: { baseUrl: string; language?: string; limit?: number; timeoutMs?: number; fetcher?: Fetcher }
): Promise<WebHit[]> {
  const q = query.trim().slice(0, 200);
  if (!q) return [];
  const u = new URL("/search", o.baseUrl);
  u.searchParams.set("q", q);
  u.searchParams.set("format", "json");
  u.searchParams.set("language", o.language ?? "es");
  const r = await (o.fetcher ?? fetch)(u, { signal: AbortSignal.timeout(o.timeoutMs ?? 12_000) });
  if (!r.ok) throw new Error(`búsqueda: HTTP ${r.status}`);
  const j = (await r.json()) as { results?: { title?: unknown; url?: unknown; content?: unknown }[] };
  const seen = new Set<string>();
  const out: WebHit[] = [];
  for (const x of j.results ?? []) {
    let host = "";
    try {
      const pu = new URL(String(x.url));
      if (!/^https?:$/.test(pu.protocol)) continue;
      host = pu.hostname;
    } catch {
      continue;
    }
    const content = clean(x.content, 320);
    if (!content || seen.has(host)) continue; // un resultado por sitio: más variedad de fuentes
    seen.add(host);
    out.push({ title: clean(x.title, 120), url: String(x.url).slice(0, 300), content });
    if (out.length >= (o.limit ?? 5)) break;
  }
  return out;
}

/** Bloque «DATOS DE LA WEB» para el prompt del guionista (con la fuente de cada dato). Vacío si no hay nada. */
export function factsBlock(hits: WebHit[]): string {
  if (!hits.length) return "";
  return hits
    .map((h, k) => `[${k + 1}] ${h.title} (${new URL(h.url).hostname}): ${h.content}`)
    .join("\n")
    .slice(0, 2400);
}

// ───────────────────────── investigación: cifras contrastadas y con fecha ─────────────────────────
export interface WebHitD extends WebHit {
  /** Fecha de publicación (AAAA-MM-DD) si el buscador la da. */
  date?: string;
  /** Otros sitios que contaban lo mismo y se descartaron como duplicados (corroboración). */
  also?: number;
}
const UNITS: [RegExp, string][] = [
  [/^(?:%|por ?ciento)$/i, "%"],
  [/^(?:€|euros?|eur)$/i, "€"],
  [/^(?:\$|d[oó]lares?|usd)$/i, "$"],
  [/^millon(?:es)?$/i, "M"],
  [/^mil millones$/i, "MM"],
  [/^(?:km|kil[oó]metros?)$/i, "km"],
  [/^(?:toneladas?|t)$/i, "t"],
  [/^(?:kg|kilos?)$/i, "kg"],
  [/^(?:litros?|l)$/i, "l"],
  [/^(?:metros?|m)$/i, "m"],
  [/^(?:°c|grados)$/i, "°C"],
  [/^a[nñ]os$/i, "años"],
  [/^(?:d[ií]as)$/i, "días"],
  [/^horas$/i, "horas"],
  [/^minutos$/i, "min"],
  [/^personas$/i, "personas"],
  [/^habitantes$/i, "habitantes"],
  [/^(?:miles)$/i, "miles"]
];
const FIG =
  /(\d{1,3}(?:[. ]\d{3})+(?:,\d+)?|\d+(?:,\d+)?)\s?(%|por ?ciento|€|euros?|\$|d[oó]lares?|mil millones|millon(?:es)?|miles|km|kil[oó]metros?|toneladas?|kg|kilos?|litros?|metros?|°C|grados|a[nñ]os|d[ií]as|horas|minutos|personas|habitantes)((?:\/\p{L}+)?)(?![\p{L}\d])/giu;
export interface Figure {
  /** Cómo se lee en el texto («2,90 €»). */
  text: string;
  value: number;
  unit: string;
  sentence: string;
  hosts: string[];
  urls: string[];
  /** Año más reciente mencionado en la frase o fecha de la fuente. */
  year?: number;
  date?: string;
}

const yearOf = (s: string): number | undefined => {
  const ys = [...s.matchAll(/\b(20[0-3]\d)\b/g)].map((m) => Number(m[1]));
  return ys.length ? Math.max(...ys) : undefined;
};

/** Cifras con unidad que aparecen en los textos de la búsqueda, agrupadas por valor+unidad con los sitios distintos que las dan. */
export function extractFigures(hits: WebHitD[], _now = new Date()): Figure[] {
  const map = new Map<string, Figure>();
  for (const h of hits) {
    let host = "";
    try {
      host = new URL(h.url).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    const text = `${h.title}. ${h.content}`;
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      for (const m of sentence.matchAll(FIG)) {
        const base = UNITS.find(([rx]) => rx.test(m[2]!.trim()))?.[1];
        if (!base) continue;
        const unit = base + (m[3] ?? ""); // «€/MWh» no es lo mismo que «€»
        const value = Number(m[1]!.replace(/[. ](?=\d{3}\b)/g, "").replace(",", "."));
        if (!Number.isFinite(value)) continue;
        // «2025 años»: un año suelto no es una cifra
        if (/^(años|días)$/.test(base) && value > 200) continue;
        const key = `${+value.toPrecision(6)}|${unit}`;
        const y = yearOf(sentence) ?? (h.date ? Number(h.date.slice(0, 4)) : undefined);
        const f = map.get(key) ?? {
          text: m[0].trim(),
          value,
          unit,
          sentence: sentence.trim().slice(0, 200),
          hosts: [],
          urls: [],
          year: y,
          date: h.date
        };
        if (!f.hosts.includes(host)) {
          f.hosts.push(host);
          f.urls.push(h.url);
        }
        if (y && (!f.year || y > f.year)) f.year = y;
        if (h.date && (!f.date || h.date > f.date)) f.date = h.date;
        map.set(key, f);
      }
    }
  }
  return [...map.values()];
}

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre"
];
export const todayEs = (now = new Date()) => `${now.getDate()} de ${MONTHS[now.getMonth()]} de ${now.getFullYear()}`;

export interface Research {
  /** Bloque para el prompt del guionista (vacío si no hay nada). */
  facts: string;
  verified: Figure[];
  single: Figure[];
  stale: Figure[];
  sources: { title: string; url: string }[];
}

/** Clasifica las cifras: contrastadas (2+ sitios distintos y no antiguas), de una sola fuente, y antiguas (de hace más de un año). */
export function classifyFigures(figs: Figure[], now = new Date()): Pick<Research, "verified" | "single" | "stale"> {
  const cur = now.getFullYear();
  const old = (f: Figure) => !!f.year && f.year < cur - 1;
  const fresh = figs.filter((f) => !old(f));
  const byHosts = (a: Figure, b: Figure) => b.hosts.length - a.hosts.length || (b.year ?? 0) - (a.year ?? 0);
  return {
    verified: fresh
      .filter((f) => f.hosts.length >= 2)
      .sort(byHosts)
      .slice(0, 6),
    single: fresh
      .filter((f) => f.hosts.length < 2)
      .sort(byHosts)
      .slice(0, 5),
    stale: figs.filter(old).slice(0, 3)
  };
}

export function researchBlock(
  r: Pick<Research, "verified" | "single" | "stale">,
  hits: WebHitD[],
  now = new Date()
): string {
  const fmt = (f: Figure) =>
    `- ${f.text} — «${f.sentence.slice(0, 140)}» [${f.hosts.slice(0, 3).join(", ")}]${f.year ? ` (${f.year})` : ""}`;
  const lines = [
    `HOY ES ${todayEs(now)}. Las cifras son lo que más retiene: usa las contrastadas y di de dónde y de cuándo.`,
    r.verified.length
      ? `CIFRAS CONTRASTADAS (las dan 2 o más sitios distintos; úsalas como dato):\n${r.verified.map(fmt).join("\n")}`
      : "",
    r.single.length
      ? `CIFRAS DE UNA SOLA FUENTE (solo con «según [sitio]», nunca como hecho):\n${r.single.map(fmt).join("\n")}`
      : "",
    r.stale.length
      ? `CIFRAS ANTIGUAS (de hace más de un año: no las uses como actuales):\n${r.stale.map(fmt).join("\n")}`
      : "",
    !r.verified.length && !r.single.length
      ? "No hay cifras fiables en la búsqueda: escribe sin números inventados."
      : "",
    hits.length
      ? `FUENTES:\n${hits
          .slice(0, 5)
          .map(
            (h, k) =>
              `[${k + 1}] ${h.title} (${new URL(h.url).hostname.replace(/^www\./, "")}${h.date ? `, ${h.date}` : ""}${h.also ? `; la misma noticia en ${h.also} sitio${h.also > 1 ? "s" : ""} más` : ""}): ${h.content.slice(0, 160)}`
          )
          .join("\n")}`
      : ""
  ];
  return lines.filter(Boolean).join("\n\n").slice(0, 3200);
}

/** Dos resultados con esta similitud cuentan la misma noticia (agencia replicada en varios sitios). */
const DUP = 0.66;
/**
 * Fuentes ordenadas por cercanía de significado al tema, sin las que hablan de otra cosa y SIN DUPLICADOS (BGE-M3, una sola llamada): si dos resultados
 * cuentan lo mismo se queda el más relevante (a igualdad, el más reciente) y se anota cuántos sitios lo repetían (`also`), porque que varios sitios
 * coincidan es corroboración, no relleno. Sin embeddings devuelve las mismas.
 */
export async function rankHits(topic: string, hits: WebHitD[], embed?: Embedder): Promise<WebHitD[]> {
  if (!embed || hits.length < 2) return hits;
  const v = await embed([topic, ...hits.map((h) => `${h.title}. ${h.content}`)]);
  if (!v) return hits;
  const sc = hits.map((h, i) => ({ h, v: v[i + 1]!, s: cosine(v[0]!, v[i + 1]!) }));
  const best = Math.max(...sc.map((x) => x.s));
  const ranked = sc
    .filter((x) => x.s >= Math.max(0.4, best - 0.22))
    .sort(
      (a, b) => b.s - a.s + (Math.abs(b.s - a.s) < 0.02 ? (b.h.date ?? "").localeCompare(a.h.date ?? "") * 0.001 : 0)
    );
  const kept: { h: WebHitD; v: number[]; also: number }[] = [];
  for (const x of ranked) {
    const dup = kept.find((k) => cosine(k.v, x.v) >= DUP);
    if (dup) dup.also++;
    else kept.push({ h: x.h, v: x.v, also: 0 });
  }
  return kept.map((k) => (k.also ? { ...k.h, also: k.also } : k.h));
}

/**
 * Cifras por significado: se descartan las de una frase que no habla del tema, y se fusionan las que son la MISMA cifra dicha por sitios distintos
 * (mismo tipo de unidad, valor casi igual y frases equivalentes: «181 000 muertos» y «unos 181.200 fallecidos»), sumando sus sitios para contrastarlas.
 */
export async function refineFigures(topic: string, figs: Figure[], embed?: Embedder): Promise<Figure[]> {
  if (!embed || !figs.length) return figs;
  const v = await embed([topic, ...figs.map((f) => f.sentence)]);
  if (!v) return figs;
  const rel = figs
    .map((f, i) => ({ f: { ...f, hosts: [...f.hosts], urls: [...f.urls] }, v: v[i + 1]!, s: cosine(v[0]!, v[i + 1]!) }))
    .filter((x) => x.s >= 0.3);
  const out: typeof rel = [];
  for (const x of rel.sort((a, b) => b.s - a.s)) {
    const twin = out.find(
      (o) =>
        o.f.unit === x.f.unit &&
        Math.abs(o.f.value - x.f.value) <= 0.02 * Math.max(Math.abs(o.f.value), Math.abs(x.f.value)) &&
        cosine(o.v, x.v) >= 0.8
    );
    if (!twin) {
      out.push(x);
      continue;
    }
    x.f.hosts.forEach((h, k) => {
      if (!twin.f.hosts.includes(h)) {
        twin.f.hosts.push(h);
        twin.f.urls.push(x.f.urls[k] ?? "");
      }
    });
    if (x.f.year && (!twin.f.year || x.f.year > twin.f.year)) twin.f.year = x.f.year;
    if (x.f.date && (!twin.f.date || x.f.date > twin.f.date)) twin.f.date = x.f.date;
  }
  return out.map((x) => x.f);
}

const cache = new Map<string, { at: number; r: Research }>();
/** Busca el tema con varias consultas (último año), cruza las cifras entre sitios y devuelve el bloque para el guionista. Caché de 15 min por tema. */
export async function research(
  topic: string,
  o: { baseUrl: string; language?: string; now?: Date; fetcher?: Fetcher; embed?: Embedder }
): Promise<Research> {
  const now = o.now ?? new Date();
  const key = `${o.language ?? "es"}|${topic.trim().toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && now.getTime() - hit.at < 15 * 60_000) return hit.r;
  const t = topic.trim().slice(0, 160);
  const queries = [t, `${t} cifras datos`, `${t} ${now.getFullYear()}`];
  const seen = new Set<string>();
  let hits: WebHitD[] = [];
  const settled = await Promise.allSettled(queries.map((q) => webSearchD(q, { ...o, timeRange: "year", limit: 8 })));
  for (const s of settled)
    if (s.status === "fulfilled")
      for (const h of s.value)
        if (!seen.has(h.url)) {
          seen.add(h.url);
          hits.push(h);
        }
  if (!hits.length && settled.every((s) => s.status === "rejected")) throw new Error("búsqueda no disponible");
  hits = await rankHits(t, hits, o.embed);
  const cls = classifyFigures(await refineFigures(t, extractFigures(hits, now), o.embed), now);
  const r: Research = {
    ...cls,
    facts: researchBlock(cls, hits, now),
    sources: hits.slice(0, 6).map((h) => ({ title: h.title, url: h.url }))
  };
  cache.set(key, { at: now.getTime(), r });
  return r;
}

/** Como `webSearch` pero conserva la fecha de publicación, admite filtro de tiempo y no limita a un resultado por sitio (hacen falta varios para contrastar). */
export async function webSearchD(
  query: string,
  o: {
    baseUrl: string;
    language?: string;
    limit?: number;
    timeoutMs?: number;
    fetcher?: Fetcher;
    timeRange?: "day" | "month" | "year";
  }
): Promise<WebHitD[]> {
  const q = query.trim().slice(0, 200);
  if (!q) return [];
  const u = new URL("/search", o.baseUrl);
  u.searchParams.set("q", q);
  u.searchParams.set("format", "json");
  u.searchParams.set("language", o.language ?? "es");
  if (o.timeRange) u.searchParams.set("time_range", o.timeRange);
  const r = await (o.fetcher ?? fetch)(u, { signal: AbortSignal.timeout(o.timeoutMs ?? 12_000) });
  if (!r.ok) throw new Error(`búsqueda: HTTP ${r.status}`);
  const j = (await r.json()) as {
    results?: { title?: unknown; url?: unknown; content?: unknown; publishedDate?: unknown }[];
  };
  const out: WebHitD[] = [];
  const seenUrl = new Set<string>();
  for (const x of j.results ?? []) {
    try {
      const pu = new URL(String(x.url));
      if (!/^https?:$/.test(pu.protocol) || seenUrl.has(pu.href)) continue;
      seenUrl.add(pu.href);
    } catch {
      continue;
    }
    const content = clean(x.content, 500);
    if (!content) continue;
    const d =
      typeof x.publishedDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(x.publishedDate)
        ? x.publishedDate.slice(0, 10)
        : undefined;
    out.push({ title: clean(x.title, 120), url: String(x.url).slice(0, 300), content, date: d });
    if (out.length >= (o.limit ?? 8)) break;
  }
  return out;
}
