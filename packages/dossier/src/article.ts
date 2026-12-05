import { INSTRUMENTS, normName, type Instrument, type SeriesFull } from "@cms/market";
import { rankInstruments } from "./build.js";
import { companyCandidates } from "./candidates.js";
import { buildChecks, contrastBlock, ownData, pruneScript, type Check } from "./contrast.js";
import { pool } from "./topic.js";

export interface ArticleContrast {
  /** Texto para anteponer al artículo antes de que el modelo escriba el guion. Vacío si no hay nada que contrastar. */
  block: string;
  checks: Check[];
  /** Datos propios en texto, y alias de los valores contrastados: sirven para podar después el guion. */
  own: string[];
  aliases: string[];
}

/**
 * Contraste de CUALQUIER artículo (no solo del formato de bolsa): si nombra valores, índices o criptomonedas se descargan sus series y se
 * comprueba cada cifra. Sin instrumentos o sin red devuelve vacío y el flujo sigue como siempre. Nunca lanza.
 */
export async function contrastArticle(
  a: { title: string; content: string; url: string; published?: string; source?: string },
  deps: {
    series: (i: Instrument, days: number) => Promise<SeriesFull>;
    lookup?: (name: string) => Promise<Instrument | undefined>;
  },
  timeoutMs = 20_000
): Promise<ArticleContrast> {
  const empty: ArticleContrast = { block: "", checks: [], own: [], aliases: [] };
  // el contraste nunca retrasa el guion más de `timeoutMs`: si la red va lenta se sigue sin él
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<ArticleContrast>((r) => {
    timer = setTimeout(() => r(empty), timeoutMs);
  });
  try {
    return await Promise.race([run(a, deps), limit]);
  } finally {
    clearTimeout(timer);
  }
}

async function run(
  a: { title: string; content: string; url: string; published?: string; source?: string },
  deps: {
    series: (i: Instrument, days: number) => Promise<SeriesFull>;
    lookup?: (name: string) => Promise<Instrument | undefined>;
  }
): Promise<ArticleContrast> {
  try {
    const hit = { title: a.title, url: a.url, source: a.source, published: a.published, text: a.content };
    const extra: Instrument[] = [];
    if (deps.lookup) {
      const catalog = new Set(INSTRUMENTS.flatMap((i) => i.aliases.map(normName)));
      const names = companyCandidates([hit], (k) => catalog.has(k), 2);
      for (const i of await pool(names, 2, async (n) => deps.lookup!(n).catch(() => undefined)))
        if (i && !extra.some((x) => x.id === i.id)) extra.push(i);
    }
    const ranked = rankInstruments([hit], extra).slice(0, 3);
    if (!ranked.length) return { block: "", checks: [], own: [], aliases: [] };
    const got: { i: Instrument; s: SeriesFull }[] = [];
    await pool(ranked, 2, async ({ i }) => {
      try {
        got.push({ i, s: await deps.series(i, 120) });
      } catch {
        /* sin serie no se contrasta ese valor */
      }
    });
    const checks = buildChecks(got, [hit]);
    const own = got.map(({ s }) => ownData(s));
    return {
      block: contrastBlock(checks, own),
      checks,
      own,
      aliases: got.flatMap(({ i }) => [...i.aliases, i.ticker, i.name])
    };
  } catch {
    return { block: "", checks: [], own: [], aliases: [] };
  }
}

/** Texto de lo verificado (confirmado, datos propios y cifra real de cada corrección) para decidir qué cifras del guion se mantienen. */
export function verifiedTextOf(checks: Check[], own: string[]): string {
  return [...checks.map((c) => (c.verdict === "ok" ? `${c.said} ${c.real}` : c.real)), ...own].join(" ");
}

interface PrunableAnalysis {
  script: string;
  notes?: string[];
  reviewReasons?: string[];
  needsHumanReview?: boolean;
  scenes?: { anchor?: string | null }[];
}

/**
 * «Si algo no se puede contrastar, se omite y p'alante»: poda del guion las frases con cifras de mercado sin verificar o desmentidas, y deja
 * constancia (nota para quien revisa). Si el guion quedaría demasiado corto, no lo toca y pide revisión. Devuelve las frases omitidas.
 */
export function omitUnverified(a: PrunableAnalysis, o: Parameters<typeof pruneScript>[1]): string[] {
  const r = pruneScript(a.script, o);
  if (r.tooShort) {
    (a.reviewReasons ??= []).push(
      "Contraste: hay cifras de mercado sin verificar y el guion quedaría demasiado corto al omitirlas; revísalo."
    );
    a.needsHumanReview = true;
    return [];
  }
  if (!r.omitted.length) return [];
  a.script = r.script;
  // las escenas anclan a frases literales del guion: si el ancla estaba en lo omitido, la escena se coloca por orden
  const gone = r.omitted.join(" ").toLowerCase();
  for (const sc of a.scenes ?? []) if (sc.anchor && gone.includes(sc.anchor.toLowerCase())) sc.anchor = undefined;
  (a.notes ??= []).push(
    ...r.omitted.slice(0, 4).map((x) => `Omitido del guion por no poder contrastarse: «${x.slice(0, 140)}»`)
  );
  return r.omitted;
}

/** Igual que `verifiedTextOf` para un dossier: SOLO cifras calculadas (nunca los extractos de la noticia, que pueden traer la cifra falsa). */
export function verifiedTextOfDossier(d: {
  hook: { value: string };
  own: string[];
  checks: Check[];
  tickers: { last: number; sincePct: number; fromPeakPct: number; events: { dayMovePct: number }[] }[];
  ranking?: { all: { pct: number }[] };
  comparison?: { rows: { dayPct: number; weekPct?: number; monthPct?: number }[] };
}): string {
  const f = (n: number) => Math.abs(n).toFixed(2).replace(".", ",");
  return [
    d.hook.value,
    verifiedTextOf(d.checks, d.own),
    ...d.tickers.flatMap((t) => [
      `${f(t.last)} €`,
      `${f(t.sincePct)} %`,
      `${f(t.fromPeakPct)} %`,
      ...t.events.map((e) => `${f(e.dayMovePct)} %`)
    ]),
    ...(d.ranking?.all ?? []).map((r) => `${f(r.pct)} %`),
    ...(d.comparison?.rows ?? []).flatMap((r) =>
      [r.dayPct, r.weekPct, r.monthPct].filter((x): x is number => x !== undefined).map((x) => `${f(x)} %`)
    )
  ].join(" ");
}

/**
 * Texto base cuando el dossier NO puede llevar gráficos de bolsa (sin valores con serie o formato no válido): las noticias leídas con su fuente
 * más el contraste y los datos propios si los hay. Así el vídeo se puede crear igualmente como una noticia normal, sin bloquear a nadie.
 */
export function fallbackContent(
  d: { topic: string; checks?: Check[]; own?: string[]; sources: { source: string; title: string }[] },
  hits: { title: string; source?: string; text: string }[]
): string {
  const block = contrastBlock(d.checks ?? [], d.own ?? []);
  const news = hits
    .filter((h) => h.text.trim() || h.title.trim())
    .slice(0, 6)
    .map((h) => `Según ${h.source || "la fuente"}: ${h.title}. ${h.text.replace(/\s+/g, " ").trim().slice(0, 1500)}`);
  const parts = [`Tema: ${d.topic}.`, ...(block ? [block] : []), ...news];
  if (d.sources.length) parts.push(`Fuentes:\n${d.sources.map((x) => `- ${x.source}: ${x.title}`).join("\n")}`);
  return parts.join("\n\n");
}

/** Fechas (ISO) que figuran en el informe: hechos, sesiones, comparativa, contraste, fecha de los datos y publicación de las fuentes. */
export function verifiedDatesOfDossier(d: {
  asOf: string;
  tickers: { asOf: string; events: { date: string }[] }[];
  comparison?: { rows: { date: string; sessionDate: string }[] };
  checks?: { date?: string }[];
  sources?: { published: string }[];
}): Set<string> {
  const out = new Set<string>([d.asOf]);
  for (const t of d.tickers) {
    out.add(t.asOf);
    for (const e of t.events) out.add(e.date);
  }
  for (const r of d.comparison?.rows ?? []) {
    out.add(r.date);
    out.add(r.sessionDate);
  }
  for (const c of d.checks ?? []) if (c.date) out.add(c.date);
  for (const s of d.sources ?? []) if (s.published) out.add(s.published);
  return out;
}
