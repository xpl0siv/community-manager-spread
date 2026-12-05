import { INSTRUMENTS, type Instrument, type SeriesFull } from "@cms/market";
import { SINCE_RE, dateInSentence, hasMoveVerb, publishedDate, splitSentences, statedPct, yearsIn } from "./text.js";
import { clampDossier } from "./clamp.js";
import { buildChecks, contrastBlock, ownData } from "./contrast.js";
import { fmtNum, monthYear, pickSession, shortDate, signedPct, sinceSession, tolerance } from "./moves.js";
import type { BalanceRow, Dossier, DossierEvent, DossierHit, DossierTicker, RankingRow } from "./types.js";

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const aliasRe = (i: Instrument) =>
  new RegExp(`(?<![a-z0-9])(?:${i.aliases.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`, "g");

/** Una mención con fecha y (si la hay) cifra: candidata a hecho. Se verifica después contra la serie real. */
export interface Mention {
  instrumentId: string;
  date: string;
  excerpt: string;
  statedPct?: number;
  source: string;
  url: string;
}

/** Instrumentos del catálogo cerrado nombrados en las noticias, con una puntuación (el título pesa ×3). */
export function rankInstruments(hits: DossierHit[], extra: Instrument[] = []): { i: Instrument; score: number }[] {
  const out: { i: Instrument; score: number }[] = [];
  for (const i of [...INSTRUMENTS, ...extra]) {
    const re = aliasRe(i);
    let score = 0;
    for (const h of hits) score += (strip(h.title).match(re) ?? []).length * 3 + (strip(h.text).match(re) ?? []).length;
    if (score >= 2) out.push({ i, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Frases que nombran el instrumento y dicen una fecha (propia o la de publicación de la noticia). */
export function mentionsOf(i: Instrument, hits: DossierHit[]): Mention[] {
  const re = aliasRe(i);
  const out: Mention[] = [];
  for (const h of hits) {
    const pub = publishedDate(h.published);
    const year = pub ? Number(pub.slice(0, 4)) : new Date().getUTCFullYear();
    for (const s of splitSentences(h.text)) {
      re.lastIndex = 0;
      const m = re.exec(strip(s));
      if (!m) continue;
      const explicit = dateInSentence(s, year);
      // sin fecha propia, la frase cuenta con la de la noticia SALVO que hable de otro año («las de julio de 2023»): es historia, no el hecho de hoy
      if (!explicit && yearsIn(s).some((y) => y !== year)) continue;
      const date = explicit ?? pub;
      if (!date) continue;
      out.push({
        instrumentId: i.id,
        date,
        excerpt: s.slice(0, 240),
        statedPct: statedPct(s, m.index),
        source: h.source ?? hostOf(h.url),
        url: h.url
      });
    }
  }
  return out;
}
const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** Un movimiento de al menos este tamaño (%) en un día es noticia aunque la frase no dé cifra. */
const SIGNIFICANT = 4;
/** La cifra de la noticia y la de la serie coinciden si difieren menos que esto (puntos porcentuales o 25 % de la cifra, lo mayor). */

/** Convierte menciones en hechos verificados con la serie. Descarta las que no tienen sesión o no son relevantes; marca las que no coinciden. */
export function eventsFor(s: SeriesFull, mentions: Mention[], max = 3): DossierEvent[] {
  const byDate = new Map<string, DossierEvent>();
  for (const m of mentions) {
    // «alza del 22 % desde…» es una variación acumulada: se contrasta aparte (ver contrast.ts), no es un movimiento de un día
    if (SINCE_RE.test(strip(m.excerpt))) continue;
    const pick = pickSession(s, m.date, m.statedPct);
    if (!pick) continue;
    const date = s.dates[pick.index]!;
    const ok =
      m.statedPct === undefined
        ? Math.abs(pick.move) >= SIGNIFICANT
        : Math.abs(pick.move - m.statedPct) <= tolerance(m.statedPct);
    if (m.statedPct === undefined && (!ok || !hasMoveVerb(m.excerpt))) continue; // sin cifra: solo vale si la frase habla de un movimiento y la serie lo confirma
    const ev: DossierEvent = {
      date,
      excerpt: m.excerpt,
      source: m.source,
      url: m.url,
      statedPct: m.statedPct,
      dayMovePct: +pick.move.toFixed(2),
      label: `${shortDate(date)} ${signedPct(pick.move)}`,
      verified: ok,
      note: ok
        ? undefined
        : `La noticia dice ${signedPct(m.statedPct!, 1)} y la serie da ${signedPct(pick.move, 1)} ese día`
    };
    // varias frases sobre la misma sesión: gana la que cuadra con la serie (una errónea no tapa a la buena)
    const prev = byDate.get(date);
    if (!prev || (!prev.verified && ev.verified)) byDate.set(date, ev);
  }
  return [...byDate.values()]
    .sort((a, b) => Math.abs(b.dayMovePct) - Math.abs(a.dayMovePct))
    .slice(0, max)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Serie reducida para dibujar (sin perder las sesiones de los hechos). */
function reduce(s: SeriesFull, keep: string[], max = 120): { dates: string[]; points: number[] } {
  const n = s.closes.length;
  const keepIdx = new Set(keep.map((d) => s.dates.indexOf(d)).filter((i) => i >= 0));
  const step = Math.max(1, Math.ceil(n / max));
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if (i % step === 0 || i === n - 1 || keepIdx.has(i)) idx.push(i);
  return { dates: idx.map((i) => s.dates[i]!), points: idx.map((i) => +s.closes[i]!.toFixed(4)) };
}

export function tickerFor(s: SeriesFull, events: DossierEvent[]): DossierTicker {
  const first = events[0] ? s.dates.indexOf(events[0].date) : Math.max(1, s.closes.length - 30);
  const { sincePct, fromPeakPct } = sinceSession(s, Math.max(1, first));
  const r = reduce(
    s,
    events.map((e) => e.date)
  );
  return {
    id: s.id,
    ticker: s.ticker,
    name: s.name,
    currency: s.currency,
    kind: s.kind,
    proxy: s.proxy,
    symbol: s.symbol,
    provider: s.provider,
    source: s.source,
    dates: r.dates,
    points: r.points,
    last: s.closes[s.closes.length - 1]!,
    asOf: s.asOf,
    events,
    sincePct: +sincePct.toFixed(2),
    fromPeakPct: +fromPeakPct.toFixed(2)
  };
}

const upper = (s: string) => s.toLocaleUpperCase("es-ES");
const cur = (t: DossierTicker) => (t.currency === "USD" ? "$" : t.currency === "EUR" ? "€" : t.currency);
const money = (t: DossierTicker) => `${fmtNum(t.last, t.last >= 100 ? 0 : 2)} ${cur(t)}`;

/** «Balance»: una fila por valor con lo que ha pasado desde el hecho y, si procede, la última noticia con su fuente. */
export function balanceOf(tickers: DossierTicker[], hits: DossierHit[]): BalanceRow[] {
  const rows: BalanceRow[] = tickers.map((t) => {
    const peak = t.fromPeakPct <= -10 ? `, pero ${signedPct(t.fromPeakPct)} desde su máximo` : "";
    return {
      kind: "ticker",
      label: `${t.ticker}: ${signedPct(t.sincePct)}`,
      text: `sobre el cierre previo al primer hecho${peak}`,
      tone: t.sincePct >= 0 ? "up" : "down"
    };
  });
  const dated = hits
    .map((h) => ({ h, d: publishedDate(h.published) }))
    .filter((x): x is { h: DossierHit; d: string } => !!x.d)
    .sort((a, b) => b.d.localeCompare(a.d))[0];
  if (dated)
    rows.push({
      kind: "news",
      label: monthYear(dated.d),
      text: `«${dated.h.title}»`,
      tone: "news",
      source: dated.h.source ?? hostOf(dated.h.url)
    });
  return rows;
}

/** Cierre del vídeo: una frase hecha SOLO con las cifras calculadas (no la escribe ningún modelo). */
export function verdictOf(tickers: DossierTicker[]): string {
  const ups = tickers.filter((t) => t.sincePct >= 0);
  const downs = tickers.filter((t) => t.sincePct < 0);
  if (!tickers.length) return "Sin datos suficientes para un veredicto.";
  if (ups.length && downs.length)
    return `${ups[0]!.name} sigue ${signedPct(ups[0]!.sincePct)}; ${downs[0]!.name} está ${signedPct(downs[0]!.sincePct)}. No todo se quedó pegado.`;
  if (ups.length) return `${ups[0]!.name} mantiene ${signedPct(ups[0]!.sincePct)} desde el primer hecho.`;
  return `${downs[0]!.name} cotiza ${signedPct(downs[0]!.sincePct)} respecto al primer hecho.`;
}

export interface BuildInput {
  topic: string;
  hits: DossierHit[];
  series: Map<string, SeriesFull>;
  now?: Date;
  maxTickers?: number;
  /** Instrumentos hallados por búsqueda (fuera del catálogo). */
  extra?: Instrument[];
  /** Ids cuya serie se pidió de verdad: los demás instrumentos citados no se descargaron y no deben avisar de «sin serie». */
  attempted?: Set<string>;
}

/** Dossier completo: instrumentos → hechos verificados con la serie → gancho, balance y veredicto. Todo determinista. */
export function buildDossier(inp: BuildInput): Dossier {
  const now = inp.now ?? new Date();
  const warnings: string[] = [];
  const ranked = rankInstruments(inp.hits, inp.extra);
  const tickers: DossierTicker[] = [];
  for (const { i } of ranked) {
    if (tickers.length >= (inp.maxTickers ?? 4)) break;
    const s = inp.series.get(i.id);
    if (!s) {
      if (inp.attempted && !inp.attempted.has(i.id)) continue;
      warnings.push(`Sin serie de precios para ${i.ticker}: no se incluye.`);
      continue;
    }
    const evs = eventsFor(s, mentionsOf(i, inp.hits));
    for (const e of evs) if (!e.verified && e.note) warnings.push(`${i.ticker} (${e.date}): ${e.note}.`);
    if (!evs.length) {
      warnings.push(`Ningún hecho con fecha y movimiento verificable para ${i.ticker}.`);
      continue;
    }
    tickers.push(tickerFor(s, evs));
  }
  // los gráficos salen en el orden en que se nombran en las noticias (relato), no por puntuación
  const firstAt = (t: DossierTicker) => {
    const i = [...INSTRUMENTS, ...(inp.extra ?? [])].find((x) => x.id === t.id);
    if (!i) return Infinity;
    const re = aliasRe(i);
    const txt = strip(inp.hits.map((h) => `${h.title}. ${h.text}`).join(" "));
    re.lastIndex = 0;
    return re.exec(txt)?.index ?? Infinity;
  };
  tickers.sort((a, b) => firstAt(a) - firstAt(b));
  // contraste de las cifras de las noticias con las series de los valores incluidos
  const withSeries = tickers.flatMap((t) => {
    const i = [...INSTRUMENTS, ...(inp.extra ?? [])].find((x) => x.id === t.id);
    const s = inp.series.get(t.id);
    return i && s ? [{ i, s }] : [];
  });
  const checks = buildChecks(withSeries, inp.hits);
  const own = withSeries.map(({ s }) => ownData(s));
  const all = tickers.flatMap((t) => t.events.map((e) => ({ t, e })));
  // el gancho sale de un hecho VERIFICADO; mejor uno que la noticia cuenta con cifra (un movimiento que alguien afirma) que uno solo deducido de la serie
  const verifiedEvents = all.filter((x) => x.e.verified);
  const withClaim = verifiedEvents.filter((x) => x.e.statedPct !== undefined);
  const best = (withClaim.length ? withClaim : verifiedEvents).sort(
    (a, b) => Math.abs(b.e.dayMovePct) - Math.abs(a.e.dayMovePct)
  )[0];
  const years = all.map((x) => Number(x.e.date.slice(0, 4)));
  const y0 = years.length ? Math.min(...years) : now.getUTCFullYear();
  const y1 = now.getUTCFullYear();
  if (!best) warnings.push("Ningún hecho verificado: no hay cifra para el gancho.");
  const dossier: Dossier = {
    topic: inp.topic,
    kicker: `REPASO · ${y0 === y1 ? y1 : `${y0} – ${y1}`}`,
    headline: upper(inp.topic.replace(/\s+/g, " ").trim()).slice(0, 48),
    hook: best
      ? {
          value: signedPct(best.e.dayMovePct),
          text: "en un solo día. ¿Y ahora?",
          tone: best.e.dayMovePct >= 0 ? "up" : "down"
        }
      : { value: "", text: "", tone: "up" },
    tickers,
    balance: balanceOf(tickers, inp.hits),
    verdict: { text: verdictOf(tickers) },
    sources: inp.hits.map((h) => ({
      title: h.title,
      url: h.url,
      source: h.source ?? hostOf(h.url),
      published: publishedDate(h.published) ?? ""
    })),
    asOf: tickers[0]?.asOf ?? now.toISOString().slice(0, 10),
    checks,
    own,
    warnings
  };
  return clampDossier(dossier);
}

/** Ranking de rentabilidad (suben / caen) de un conjunto de series entre dos fechas (por defecto, desde el 1 de enero del año de `now`). */
export function buildRanking(series: SeriesFull[], now: Date, title = "Rentabilidad"): NonNullable<Dossier["ranking"]> {
  const year = now.getUTCFullYear();
  const from = `${year}-01-01`;
  const rows: RankingRow[] = [];
  for (const s of series) {
    let i = s.dates.findIndex((d) => d >= from);
    if (i < 0) continue;
    const base = i > 0 ? s.closes[i - 1]! : s.closes[i]!; // cierre previo al año
    rows.push({
      ticker: s.ticker,
      name: s.name,
      pct: +(((s.closes[s.closes.length - 1]! - base) / base) * 100).toFixed(1)
    });
  }
  const all = rows.sort((a, b) => b.pct - a.pct);
  return {
    title: `${title} en ${year}`,
    period: `desde el 31/12/${year - 1}`,
    up: all.filter((r) => r.pct > 0).slice(0, 3),
    down: all
      .filter((r) => r.pct < 0)
      .slice(-3)
      .reverse(),
    all
  };
}

/**
 * Texto base para que el modelo escriba el guion: SOLO hechos y cifras ya verificados (con su fuente). El modelo no calcula nada: si el guion
 * trae una cifra que no está aquí, la comprobación del guion la marca para revisión.
 */
export function dossierFacts(d: Dossier): string {
  const lines: string[] = [`Tema: ${d.topic}.`, `Datos de mercado al ${d.asOf}.`];
  for (const t of d.tickers) {
    lines.push(
      `${t.name} (${t.ticker}): cotiza a ${money(t)}; ${signedPct(t.sincePct)} desde el cierre previo al primer hecho; ${signedPct(t.fromPeakPct)} desde su máximo posterior.`
    );
    for (const e of t.events)
      lines.push(
        `El ${shortDate(e.date)} ${t.ticker} se movió ${signedPct(e.dayMovePct)} en un día${e.verified ? "" : " (la noticia da otra cifra; cifra de la serie)"}. Según ${e.source}: ${e.excerpt}`
      );
  }
  if (d.comparison) {
    lines.push(`Reacción de ${d.comparison.name} (${d.comparison.ticker}) en cada hecho, según las series reales:`);
    for (const r of d.comparison.rows)
      lines.push(
        `- ${r.label} (${shortDate(r.date)}${r.confidence === "media" ? ", fecha con una sola fuente o discrepante" : ""}; fecha según ${r.source || "las fuentes"}): ${signedPct(r.dayPct, 1)} en la sesión del ${shortDate(r.sessionDate)}${r.weekPct === undefined ? "" : `, ${signedPct(r.weekPct, 1)} a 5 sesiones`}${r.monthPct === undefined ? "" : `, ${signedPct(r.monthPct, 1)} a 21 sesiones`}.`
      );
    lines.push(d.comparison.summary);
  }
  const cb = contrastBlock(d.checks ?? [], d.own ?? []);
  if (cb) lines.push(cb);
  if (d.hook.value) lines.push(`El mayor movimiento en un día fue ${d.hook.value}.`);
  lines.push(d.verdict.text);
  return lines.join("\n");
}

/**
 * ¿Hay material para el vídeo? Un valor con serie y (una cifra verificada para el gancho O un contraste con la noticia). Si la noticia mentía,
 * esa es la historia: se cuenta con los datos reales aunque ningún hecho haya salido verificado.
 */
export function dossierReady(d: Pick<Dossier, "tickers" | "hook" | "checks"> & { comparison?: unknown }): boolean {
  const cmp = d.comparison as { rows?: unknown[] } | undefined;
  return (d.tickers.length > 0 && (!!d.hook.value || (d.checks ?? []).length > 0)) || (cmp?.rows?.length ?? 0) > 0;
}
