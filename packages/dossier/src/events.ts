import type { SeriesFull } from "@cms/market";
import { indexOnOrAfter, pct, shortDate, signedPct } from "./moves.js";
import { dateInSentence, splitSentences, yearsIn } from "./text.js";

/**
 * Hechos con fecha (elecciones, reuniones de bancos centrales…) cuya fecha NO la pone el modelo: se busca en las fuentes y se decide por consenso
 * (Wikipedia pesa doble; varios medios coinciden). Con la fecha, la reacción del mercado sale de la serie real. Todo determinista.
 */
export interface EventAsk {
  label: string;
  query: string;
  year?: number;
}
export interface EventDate {
  label: string;
  date?: string;
  confidence: "alta" | "media" | "ninguna";
  source?: string;
  url?: string;
  excerpt?: string;
  note?: string;
}
export interface HitLike {
  title: string;
  url: string;
  source?: string;
  summary?: string;
  content?: string;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const hostOf = (h: HitLike) => {
  try {
    return h.source || new URL(h.url).hostname.replace(/^www\./, "");
  } catch {
    return h.source || h.url;
  }
};
const isWiki = (h: HitLike) => /wikipedia/i.test(h.source ?? "") || /wikipedia\.org/.test(h.url);

/** Busca la fecha de cada hecho: frases de las fuentes que nombran el hecho y dan una fecha completa del año pedido; gana la fecha con más peso. */
export async function resolveEventDates(
  asks: EventAsk[],
  deps: {
    search: (q: string) => Promise<HitLike[]>;
    wiki?: (q: string) => Promise<HitLike[]>;
    read?: (h: HitLike) => Promise<string>;
  }
): Promise<EventDate[]> {
  const out: EventDate[] = [];
  for (const ask of asks) {
    const keys = strip(ask.label)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 5 && !/^\d+$/.test(w));
    const hits: HitLike[] = [];
    for (const f of [deps.wiki, deps.search]) {
      if (!f) continue;
      try {
        hits.push(...(await f(ask.query)).slice(0, 4));
      } catch {
        /* una fuente que falla no impide usar las demás */
      }
    }
    const votes = new Map<string, { w: number; hosts: Set<string>; best: { h: HitLike; s: string; w: number } }>();
    for (const h of hits) {
      let text = h.content || "";
      if (!text && deps.read) text = await deps.read(h).catch(() => "");
      text ||= `${h.title}. ${h.summary ?? ""}`;
      const w = isWiki(h) ? 2 : 1;
      const seen = new Set<string>(); // un voto por fuente y fecha
      for (const s of splitSentences(text)) {
        const n = strip(s);
        if (keys.length && !keys.some((k) => n.includes(k))) continue;
        const d = dateInSentence(s, ask.year ?? new Date().getUTCFullYear());
        if (!d || (ask.year && Number(d.slice(0, 4)) !== ask.year)) continue;
        // con año pedido, la frase debe NOMBRAR ese año (en la fecha o en el texto): «el 29 de noviembre» sin año no se atribuye a unas elecciones de 2023
        if (ask.year && !yearsIn(s).includes(ask.year)) continue;
        if (seen.has(d)) continue;
        seen.add(d);
        const v = votes.get(d) ?? { w: 0, hosts: new Set<string>(), best: { h, s, w } };
        v.w += w;
        v.hosts.add(hostOf(h));
        if (w > v.best.w) v.best = { h, s, w };
        votes.set(d, v);
      }
    }
    const ranked = [...votes.entries()].sort((a, b) => b[1].w - a[1].w);
    if (!ranked.length) {
      out.push({ label: ask.label, confidence: "ninguna", note: "No se encontró su fecha en las fuentes" });
      continue;
    }
    const [date, v] = ranked[0]!;
    const rival = ranked[1];
    const disputed = !!rival && rival[1].w >= v.w * 0.6;
    out.push({
      label: ask.label,
      date,
      confidence: v.hosts.size >= 2 && !disputed ? "alta" : "media",
      source: v.best.h.source || hostOf(v.best.h),
      url: v.best.h.url,
      excerpt: v.best.s.slice(0, 300),
      ...(disputed
        ? {
            note: `Fechas discrepantes en las fuentes (${shortDate(date)} y ${shortDate(rival![0])}): se usa la más respaldada`
          }
        : v.hosts.size < 2
          ? { note: "Solo una fuente respalda esta fecha" }
          : {})
    });
  }
  return out;
}

export interface EventReaction {
  label: string;
  /** Fecha del hecho y sesión en la que el mercado pudo reaccionar (la primera con fecha ≥ la del hecho). */
  date: string;
  sessionDate: string;
  dayPct: number;
  weekPct?: number;
  monthPct?: number;
  confidence: "alta" | "media";
  source: string;
  url: string;
  excerpt: string;
}
export interface Comparison {
  title: string;
  ticker: string;
  name: string;
  currency: string;
  kind: string;
  rows: EventReaction[];
  /** Frase calculada que resume la comparación (sin modelo). */
  summary: string;
}

/** Reacción del mercado: sesión de la fecha (o la siguiente) frente al cierre anterior, y a 5 y 21 sesiones. */
export function reactionAt(s: SeriesFull, date: string) {
  const i = indexOnOrAfter(s.dates, date);
  if (i < 1) return undefined;
  const base = s.closes[i - 1]!;
  const at = (k: number) => (i + k - 1 < s.closes.length ? pct(base, s.closes[i + k - 1]!) : undefined);
  return {
    sessionDate: s.dates[i]!,
    dayPct: +pct(base, s.closes[i]!).toFixed(2),
    weekPct: at(5) === undefined ? undefined : +at(5)!.toFixed(2),
    monthPct: at(21) === undefined ? undefined : +at(21)!.toFixed(2)
  };
}

export function buildComparison(
  s: SeriesFull,
  dates: EventDate[],
  title: string
): { comparison?: Comparison; warnings: string[] } {
  const warnings: string[] = [];
  const rows: EventReaction[] = [];
  for (const e of dates) {
    if (!e.date || e.confidence === "ninguna") {
      warnings.push(`${e.label}: ${e.note ?? "sin fecha"}.`);
      continue;
    }
    if (e.date < s.dates[0]! || e.date > s.dates[s.dates.length - 1]!) {
      warnings.push(`${e.label} (${e.date}): la serie de ${s.ticker} no cubre esa fecha.`);
      continue;
    }
    const r = reactionAt(s, e.date);
    if (!r) {
      warnings.push(`${e.label} (${e.date}): sin sesión de referencia en la serie de ${s.ticker}.`);
      continue;
    }
    if (e.note) warnings.push(`${e.label}: ${e.note}.`);
    rows.push({
      label: e.label,
      date: e.date,
      ...r,
      confidence: e.confidence === "alta" ? "alta" : "media",
      source: e.source ?? "",
      url: e.url ?? "",
      excerpt: e.excerpt ?? ""
    });
  }
  if (!rows.length) return { warnings };
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const summary = rows
    .map((r) => `${r.label}: ${signedPct(r.dayPct, 1)} en la sesión del ${shortDate(r.sessionDate)}`)
    .join("; ");
  return {
    comparison: {
      title,
      ticker: s.ticker,
      name: s.name,
      currency: s.currency,
      kind: s.kind,
      rows,
      summary: `${s.name} — ${summary}.`
    },
    warnings
  };
}
