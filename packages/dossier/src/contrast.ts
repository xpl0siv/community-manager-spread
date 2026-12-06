import type { Instrument, SeriesFull } from "@cms/market";
import { mentionsOf } from "./build.js";
import { fmtNum, indexOnOrAfter, pct, pickSession, shortDate, signedPct, tolerance } from "./moves.js";
import { SINCE_RE, dateInSentence, publishedDate, splitSentences, yearsIn } from "./text.js";
import type { DossierHit } from "./types.js";

/**
 * Contraste de las afirmaciones de una noticia con DATOS REALES (series de precios). Una fuente que sale en prensa no es verdad por eso:
 * cada cifra con instrumento y fecha se compara con la serie y se dice si cuadra o cuál es la cifra real. Todo determinista (sin modelo).
 * Qué se puede contrastar aquí: movimiento de un día, variación «desde» una fecha y precio/nivel actual. Lo demás queda sin contrastar.
 */
export type CheckKind = "day" | "since" | "price";
export interface Check {
  kind: CheckKind;
  ticker: string;
  name: string;
  /** Frase literal de la noticia. */
  excerpt: string;
  source: string;
  url: string;
  /** Lo que dice la noticia, ya legible («−3,6 %»). */
  said: string;
  /** Lo que dicen los datos, ya legible («+0,0 %, cierre 19.394»). */
  real: string;
  verdict: "ok" | "wrong";
  /** Fecha de la sesión de referencia (YYYY-MM-DD), si procede. */
  date?: string;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const money = (n: number, cur: string, kind?: string) =>
  `${new Intl.NumberFormat("es-ES", { maximumFractionDigits: n >= 100 ? 0 : 2 }).format(n)} ${kind === "index" ? "puntos" : cur === "EUR" ? "€" : cur === "USD" ? "$" : cur}`;

/** «65,96 €», «19.466 puntos», «41 dólares» → número. Solo cifras con unidad de precio/nivel. */
export function priceIn(sentence: string): number | undefined {
  const m = sentence.match(/(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)\s?(€|euros?|\$|dólares|dolares|puntos)/i);
  if (!m) return undefined;
  const n = Number(m[1]!.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function buildChecks(instruments: { i: Instrument; s: SeriesFull }[], hits: DossierHit[], max = 10): Check[] {
  const out: Check[] = [];
  for (const { i, s } of instruments) {
    const re = new RegExp(`(?<![a-z0-9])(?:${i.aliases.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`);
    const last = s.closes[s.closes.length - 1]!;
    // 1) movimiento de un día y variación «desde» una fecha (frases con fecha y cifra %)
    for (const m of mentionsOf(i, hits)) {
      if (m.statedPct === undefined) continue;
      if (SINCE_RE.test(strip(m.excerpt))) {
        const k = indexOnOrAfter(s.dates, m.date);
        if (k < 1) continue;
        const real = pct(s.closes[k - 1]!, last);
        out.push({
          kind: "since",
          ticker: i.ticker,
          name: i.name,
          excerpt: m.excerpt,
          source: m.source,
          url: m.url,
          said: signedPct(m.statedPct, 1),
          real: `${signedPct(real, 1)} desde el cierre previo al ${shortDate(m.date)} (hoy ${money(last, s.currency, s.kind)})`,
          verdict: Math.abs(real - m.statedPct) <= tolerance(m.statedPct) ? "ok" : "wrong",
          date: m.date
        });
        continue;
      }
      const pick = pickSession(s, m.date, m.statedPct);
      if (!pick) continue;
      const date = s.dates[pick.index]!;
      out.push({
        kind: "day",
        ticker: i.ticker,
        name: i.name,
        excerpt: m.excerpt,
        source: m.source,
        url: m.url,
        said: signedPct(m.statedPct, 1),
        real: `${signedPct(pick.move, 2)} el ${shortDate(date)} (cierre ${money(s.closes[pick.index]!, s.currency, s.kind)})`,
        verdict: Math.abs(pick.move - m.statedPct) <= tolerance(m.statedPct) ? "ok" : "wrong",
        date
      });
    }
    // 2) precio o nivel actual: frases que nombran el valor con una cifra de precio
    for (const h of hits) {
      const pub = publishedDate(h.published);
      for (const sent of splitSentences(h.text)) {
        if (!re.test(strip(sent))) continue;
        // objetivos y previsiones («podría llegar a 20.000 puntos») no son un precio que contrastar
        if (/(podr[ií]a|llegar|alcanzar|superar|objetivo|previs|espera|rozar|apunta|proyecta|estim)/.test(strip(sent)))
          continue;
        const p = priceIn(sent);
        if (p === undefined) continue;
        // se acepta si coincide con el último cierre o con alguno de los 10 últimos (±1,5 %)
        const recent = s.closes.slice(-10);
        const near = recent.findIndex((c) => Math.abs(c - p) / c <= 0.015);
        out.push({
          kind: "price",
          ticker: i.ticker,
          name: i.name,
          excerpt: sent,
          source: h.source ?? "",
          url: h.url,
          said: fmtNum(p, p >= 100 ? 0 : 2),
          real:
            near >= 0 && near === recent.length - 1
              ? `${money(last, s.currency, s.kind)} (último cierre, ${shortDate(s.dates[s.dates.length - 1]!)})`
              : near >= 0
                ? `${money(last, s.currency, s.kind)} hoy; esa cifra fue el cierre del ${shortDate(s.dates[s.dates.length - 10 + near]!)}`
                : `${money(last, s.currency, s.kind)} (último cierre, ${shortDate(s.dates[s.dates.length - 1]!)})`,
          verdict: near >= 0 ? "ok" : "wrong",
          date: pub
        });
      }
    }
  }
  // sin duplicados (mismo valor + misma frase + mismo tipo) y los errores primero
  const seen = new Set<string>();
  return out
    .filter((c) => {
      const k = `${c.kind}|${c.ticker}|${c.excerpt}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => (a.verdict === b.verdict ? 0 : a.verdict === "wrong" ? -1 : 1))
    .slice(0, max);
}

/** Datos propios de la serie para reescribir con ellos: último cierre y variaciones a 1, 5 y 21 sesiones. */
export function ownData(s: SeriesFull): string {
  const n = s.closes.length;
  const last = s.closes[n - 1]!;
  const v = (k: number) => (n > k ? signedPct(pct(s.closes[n - 1 - k]!, last), 1) : undefined);
  const parts = [`cierre ${money(last, s.currency, s.kind)} (${shortDate(s.asOf)})`];
  const d1 = v(1),
    d5 = v(5),
    d21 = v(21);
  if (d1) parts.push(`${d1} en la sesión`);
  if (d5) parts.push(`${d5} en 5 sesiones`);
  if (d21) parts.push(`${d21} en 21 sesiones`);
  return `${s.name} (${s.ticker}, ${s.source}): ${parts.join("; ")}.`;
}

export const CONTRAST_MARK = "CONTRASTE DE DATOS";

/** Bloque de texto que se antepone al artículo: lo confirmado, las correcciones y los datos propios. Vacío si no hay nada que contrastar. */
export function contrastBlock(checks: Check[], own: string[]): string {
  if (!checks.length && !own.length) return "";
  const lines = [`${CONTRAST_MARK} (series reales; esta parte manda sobre lo que diga la noticia):`];
  for (const c of checks.filter((x) => x.verdict === "wrong"))
    lines.push(
      `- CORRECCIÓN ${c.ticker}: ${c.source || "la noticia"} dice ${c.said} («${c.excerpt.slice(0, 160)}»), pero los datos reales dan ${c.real}. Usa la cifra real y no repitas la falsa.`
    );
  for (const c of checks.filter((x) => x.verdict === "ok"))
    lines.push(`- CONFIRMADO ${c.ticker}: ${c.said} cuadra con los datos (${c.real}).`);
  for (const o of own) lines.push(`- DATO PROPIO ${o}`);
  return lines.join("\n");
}

/** Cifras (%, precios, puntos) de un texto, ya como números: «19.466 puntos» → 19466, «−3,62 %» → 3.62 (siempre en valor absoluto). */
export function figuresIn(text: string): number[] {
  const out: number[] = [];
  const re = /(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)\s?(%|por ciento|€|euros?|\$|dólares|dolares|puntos)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const n = Number(m[1]!.replace(/\./g, "").replace(",", "."));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}
// un guion redondea: «11 %» por 10,6 % o «37 %» por 36,9 % son la misma cifra; un decimal («3,6» por 3,62) también
const sameFigure = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(0.06, Math.abs(b) * 0.015, Number.isInteger(a) ? 0.5001 : 0);

export interface ScriptProblem {
  sentence: string;
  reason: string;
}

/**
 * Frases del guion con algo que NO se puede contrastar: una cifra desmentida, una cifra de mercado (%, precio, puntos) que no figura entre las
 * verificadas o una fecha que no está en los datos. En `anyFigure` (guion de un dossier, todo él sobre mercado) cuenta cualquier cifra; si no, solo
 * las de frases que nombran un valor contrastado. Con ello el modelo recibe QUÉ corregir y, si no lo corrige, se omite.
 */
export function scriptProblems(
  script: string,
  o: {
    verifiedText: string;
    refuted: string[];
    aliases: string[];
    anyFigure?: boolean;
    /** Fechas (ISO) que figuran en los datos: una fecha del guion fuera de ellas es un problema. */
    allowedDates?: Set<string>;
    year?: number;
  }
): ScriptProblem[] {
  const ok = figuresIn(o.verifiedText);
  const bad = o.refuted.flatMap((r) => figuresIn(r.replace(/(\d)\s?%?$/, "$1 %")));
  const al = o.aliases.map((a) => strip(a)).filter(Boolean);
  const out: ScriptProblem[] = [];
  for (const s of splitSentences(script)) {
    const figs = figuresIn(s);
    const mentions = al.some((a) => new RegExp(`(?<![a-z0-9])${esc(a)}(?![a-z0-9])`).test(strip(s)));
    const unknown = figs.filter((f) => !ok.some((v) => sameFigure(f, v)));
    if (figs.some((f) => bad.some((b) => sameFigure(f, b)) && !ok.some((v) => sameFigure(f, v)))) {
      out.push({ sentence: s.trim(), reason: "repite una cifra que los datos desmienten" });
      continue;
    }
    if ((o.anyFigure || mentions) && unknown.length) {
      out.push({ sentence: s.trim(), reason: `la cifra ${unknown[0]} no figura en los datos verificados` });
      continue;
    }
    if (o.allowedDates) {
      const ys = yearsIn(s);
      // si la frase nombra un año («las de 2023 … el 24 de julio») ese es el año de la fecha; si no, el del informe
      const d = dateInSentence(s, ys.length === 1 ? ys[0]! : (o.year ?? new Date().getUTCFullYear()));
      // sin año en la frase («el 24 de julio», dicho de unas elecciones de 2023) basta con que ese día y mes figuren en los datos
      const sameDay = (a: string) => a.slice(5) === d?.slice(5);
      if (d && !o.allowedDates.has(d) && (yearsIn(s).length > 0 || ![...o.allowedDates].some(sameDay)))
        out.push({ sentence: s.trim(), reason: `la fecha ${d} no figura en los datos verificados` });
    }
  }
  return out;
}

/**
 * Lo que no se puede contrastar se OMITE y se sigue: quita del guion las frases con problemas (ver `scriptProblems`). Las demás se quedan. Si
 * quedaran menos de 2 frases, no se toca nada (el guion sin cifras no se puede construir): se avisa para revisión.
 */
export function pruneScript(
  script: string,
  o: Parameters<typeof scriptProblems>[1]
): { script: string; omitted: string[]; tooShort: boolean } {
  const problems = scriptProblems(script, o);
  if (!problems.length) return { script, omitted: [], tooShort: false };
  const bad = new Set(problems.map((p) => p.sentence));
  const keep = splitSentences(script)
    .map((s) => s.trim())
    .filter((s) => !bad.has(s));
  if (keep.length < 2) return { script, omitted: [], tooShort: true };
  return { script: keep.join(" "), omitted: [...bad], tooShort: false };
}

/**
 * Cifras en % que solo da UNA fuente cuando hay varias: no se pueden contrastar con una serie, pero conviene saberlo (la noticia puede estar
 * equivocada, como el «−3,62 %» que era de otras elecciones). Solo informa: no omite nada por sí sola.
 */
export function singleSourceFigures(
  hits: { source?: string; url: string; text: string }[],
  max = 4
): { value: string; source: string; sources: number }[] {
  const host = (h: { source?: string; url: string }) => {
    try {
      return h.source || new URL(h.url).hostname.replace(/^www\./, "");
    } catch {
      return h.source || h.url;
    }
  };
  const all = new Set(hits.map(host));
  if (all.size < 2) return [];
  const by = new Map<string, { raw: string; who: Set<string> }>();
  for (const h of hits) {
    for (const m of h.text.matchAll(/(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)\s?(%|por ciento)/gi)) {
      const n = Number(m[1]!.replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(n) || n === 0) continue;
      const key = n.toFixed(1);
      const cur = by.get(key) ?? { raw: `${m[1]} %`, who: new Set<string>() };
      cur.who.add(host(h));
      by.set(key, cur);
    }
  }
  return [...by.values()]
    .filter((c) => c.who.size === 1)
    .slice(0, max)
    .map((c) => ({ value: c.raw, source: [...c.who][0]!, sources: all.size }));
}
