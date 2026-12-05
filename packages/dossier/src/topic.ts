import type { Instrument, SeriesFull } from "@cms/market";
import { INSTRUMENTS, normName } from "@cms/market";
import { clampDossier } from "./clamp.js";
import { singleSourceFigures } from "./contrast.js";
import { companyCandidates } from "./candidates.js";
import { balanceOf, buildDossier, buildRanking, rankInstruments, tickerFor, verdictOf } from "./build.js";
import { dayMove, shortDate, signedPct } from "./moves.js";
import type { Dossier, DossierEvent, DossierHit } from "./types.js";

/** Noticia tal como la devuelve el buscador (titular, fuente, fecha y resumen o texto del feed). */
export interface NewsHitLike {
  title: string;
  url: string;
  source?: string;
  published?: string;
  summary?: string;
  content?: string;
}
export interface TopicDeps {
  search: (topic: string) => Promise<NewsHitLike[]>;
  /** Texto de la noticia (página completa o, si no se puede leer, el del feed). Puede lanzar: se usa el resumen. */
  read: (hit: NewsHitLike) => Promise<string>;
  series: (i: Instrument, days: number) => Promise<SeriesFull>;
  /** Busca una acción por el nombre que cita la noticia (fuera del catálogo). Sin ella solo se usa el catálogo. */
  lookup?: (name: string) => Promise<Instrument | undefined>;
  now?: () => Date;
}

/** Ejecuta `fn` sobre cada elemento con como mucho `n` a la vez (respeta los límites de las APIs gratuitas). */
export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      for (;;) {
        const k = next++;
        if (k >= items.length) return;
        out[k] = await fn(items[k]!);
      }
    })
  );
  return out;
}

/**
 * Tema → dossier: busca noticias, lee su texto, detecta los instrumentos (catálogo cerrado) y los hechos con fecha, descarga las series reales y
 * verifica cada hecho contra la serie. Ningún modelo interviene en las cifras. Los fallos de red se convierten en avisos, no en errores.
 */
export async function analyzeTopic(
  topic: string,
  deps: TopicDeps,
  o: { maxHits?: number; maxTickers?: number; ranking?: boolean; days?: number; hitsOut?: DossierHit[] } = {}
): Promise<Dossier> {
  const now = (deps.now ?? (() => new Date()))();
  const warnings: string[] = [];
  let found: NewsHitLike[] = [];
  try {
    found = (await deps.search(topic)).slice(0, o.maxHits ?? 8);
  } catch (e) {
    warnings.push(`No se pudieron buscar noticias: ${(e as Error).message}`);
  }
  const hits: DossierHit[] = await pool(found, 3, async (h) => {
    let text = "";
    try {
      text = await deps.read(h);
    } catch {
      /* se usa el resumen */
    }
    return {
      title: h.title,
      url: h.url,
      source: h.source,
      published: h.published,
      text: text || h.content || h.summary || ""
    };
  });
  o.hitsOut?.push(...hits); // quien lo pide conserva el texto leído (para seguir aunque el dossier salga sin gráficos)
  const days = o.days ?? 400;
  // empresas citadas que no están en el catálogo: se buscan en Yahoo con coincidencia estricta de nombre
  const extra: Instrument[] = [];
  if (deps.lookup) {
    const catalog = new Set(INSTRUMENTS.flatMap((i) => i.aliases.map(normName)));
    const names = companyCandidates(hits, (k) => catalog.has(k));
    const found2 = await pool(names, 2, async (n) => deps.lookup!(n).catch(() => undefined));
    for (const i of found2)
      if (i && !extra.some((x) => x.id === i.id) && !INSTRUMENTS.some((x) => x.id === i.id)) extra.push(i);
  }
  const ranked = rankInstruments(hits, extra).slice(0, (o.maxTickers ?? 4) + 1);
  const series = new Map<string, SeriesFull>();
  await pool(ranked, 2, async ({ i }) => {
    try {
      series.set(i.id, await deps.series(i, days));
    } catch (e) {
      warnings.push(`Sin serie de ${i.ticker}: ${(e as Error).message}`);
    }
  });
  const d = buildDossier({
    topic,
    hits,
    series,
    now,
    maxTickers: o.maxTickers,
    extra,
    attempted: new Set(ranked.map((r) => r.i.id))
  });
  d.warnings.unshift(...warnings);
  // cifras en % que solo aparecen en una de varias fuentes: sin corroborar (informativo)
  for (const f of singleSourceFigures(hits))
    d.warnings.push(`La cifra ${f.value} solo aparece en 1 de ${f.sources} fuentes (${f.source}): sin corroborar.`);
  if (!hits.length) d.warnings.push("No hay noticias del tema: el dossier queda vacío.");
  if (o.ranking) {
    const set = INSTRUMENTS.filter((i) =>
      ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "AMD", "SPY", "QQQ", "GLD", "BTC", "ETH"].includes(i.id)
    );
    const got: SeriesFull[] = [];
    await pool(set, 2, async (i) => {
      try {
        got.push(series.get(i.id) ?? (await deps.series(i, days)));
      } catch {
        /* el ranking se hace con lo que haya */
      }
    });
    if (got.length >= 3) d.ranking = buildRanking(got, now);
    else d.warnings.push("Ranking omitido: faltan series de precios.");
  }
  return clampDossier(d);
}

/**
 * Datos del día del render: los hechos (fechas, extractos, fuentes) son los ya verificados; se vuelven a calcular el precio actual, lo que ha
 * pasado desde el primer hecho, el balance y el veredicto con las series de HOY. Si falta una serie se deja ese valor como estaba.
 */
export function refreshDossier(d: Dossier, fresh: Map<string, SeriesFull>, now = new Date()): Dossier {
  const tickers = d.tickers.map((t) => {
    const s = fresh.get(t.id);
    if (!s) return t;
    const events: DossierEvent[] = t.events.map((e) => {
      const i = s.dates.indexOf(e.date);
      const mv = i >= 1 ? dayMove(s, i) : undefined;
      return mv === undefined
        ? e
        : { ...e, dayMovePct: +mv.toFixed(2), label: `${shortDate(e.date)} ${signedPct(mv)}` };
    });
    return tickerFor(s, events);
  });
  const news = d.balance.filter((r) => r.kind === "news");
  return {
    ...d,
    tickers,
    balance: [...balanceOf(tickers, []), ...news],
    verdict: { text: verdictOf(tickers) },
    asOf: tickers[0]?.asOf ?? now.toISOString().slice(0, 10)
  };
}
