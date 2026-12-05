import type { NewsHit } from "./article.js";

/**
 * Búsqueda «polivalente» a partir de un texto libre (un tema, un párrafo o una noticia pegada): se sacan las entidades (nombres propios, siglas,
 * cifras con nombre como «IBEX 35») y las palabras clave, se lanzan varias consultas y, tras leer lo encontrado, una segunda ronda busca los nombres
 * NUEVOS que aparecen en los resultados («atar cabos»). Todo determinista: el modelo no interviene en lo que se busca ni en lo que se acepta.
 */
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const STOP = new Set(
  (
    "el la los las un una unos unas de del al y e o u a en con por para sin sobre entre hasta desde tras que se su sus lo le les es son fue fueron ha han " +
    "hay ser esta este estos estas ese esa eso como pero mas menos muy ya no si tambien segun ademas porque cuando donde quien cual cuyo mismo otra otro " +
    "sesion posterior misma mismo tiene tienen puede pueden hace hacen sido siendo ante bajo contra durante mediante hacia cada todo toda todos todas " +
    "lunes martes miercoles jueves viernes sabado domingo enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre " +
    "the and for with from that this have has was were are will would their about after before"
  ).split(" ")
);
const NOT_ENTITY = new Set(
  (
    "según además también ayer hoy pero sin embargo este esta estos estas ante tras durante mientras aunque cuando como entonces así ahora luego " +
    "después antes finalmente mañana anoche ahí allí aquí desde hasta sobre entre por para con según nuevo nueva esto eso aquello todo todos " +
    "primer primera segundo segunda tercero según además asimismo incluso sino porque pues además tampoco"
  )
    .split(" ")
    .map(norm)
    .concat(["el", "la", "los", "las", "un", "una"])
);

export interface SearchPlan {
  /** Nombre corto para el tema (≤ 80 caracteres). */
  title: string;
  entities: string[];
  keywords: string[];
  /** Consultas a lanzar en la primera ronda (como mucho 5, de ≤ 100 caracteres). */
  queries: string[];
}

const words = (s: string) => s.split(/\s+/).filter(Boolean);
const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, ""));

/** Nombres propios («Indra», «Cinco Días»), siglas y siglas con cifra («IBEX 35»), ordenados por frecuencia y posición. */
export function extractEntities(text: string, max = 6): string[] {
  const found = new Map<string, { shown: string; n: number; first: number }>();
  const add = (shown: string, index: number, weight = 1) => {
    const key = norm(shown);
    if (key.length < 3 || NOT_ENTITY.has(key) || STOP.has(key)) return;
    const cur = found.get(key) ?? { shown: shown.trim(), n: 0, first: index };
    cur.n += weight;
    found.set(key, cur);
  };
  // «según X»: X es la FUENTE de la afirmación, no el protagonista: pesa poco para decidir qué buscar
  const viaSource = (i: number) => /seg[uú]n\s+$/i.test(text.slice(Math.max(0, i - 8), i));
  // siglas con cifra opcional: IBEX 35, OCU, BCE
  for (const m of text.matchAll(/\b[A-ZÁÉÍÓÚÑ]{2,}(?:\s\d{1,4})?\b/g))
    add(m[0], m.index ?? 0, viaSource(m.index ?? 0) ? 0.3 : 1);
  // nombres propios de 1-3 palabras
  for (const m of text.matchAll(/\p{Lu}[\p{L}&\-]{2,}(?:[ \t]+\p{Lu}[\p{L}&\-]{2,}){0,2}/gu)) {
    let shown = m[0].replace(/[.\-]+$/, "");
    let at = m.index ?? 0;
    // «Según Cinco Días» → «Cinco Días» (y se marca como fuente)
    const parts = shown.split(/\s+/);
    let src = viaSource(at);
    while (parts.length && NOT_ENTITY.has(norm(parts[0]!))) {
      if (norm(parts[0]!) === "segun") src = true;
      at += parts[0]!.length + 1;
      parts.shift();
    }
    shown = parts.join(" ");
    if (!shown || /^[A-ZÁÉÍÓÚÑ]{2,}$/.test(shown)) continue; // ya cubierto por las siglas
    add(shown, at, src ? 0.3 : 1);
  }
  // quita las que están contenidas en otra más larga («Cinco» en «Cinco Días»)
  const all = [...found.entries()];
  const keep = all.filter(([k]) => !all.some(([k2]) => k2 !== k && k2.includes(k) && k2.length > k.length));
  return keep
    .sort((a, b) => b[1].n - a[1].n || a[1].first - b[1].first)
    .slice(0, max)
    .map(([, v]) => v.shown);
}

/** Palabras clave (sustantivos largos y frecuentes) que no son entidades ni palabras vacías. */
export function extractKeywords(text: string, entities: string[], max = 5): string[] {
  const ent = new Set(entities.flatMap((e) => norm(e).split(" ")));
  const count = new Map<string, number>();
  for (const w of norm(text).split(" ")) {
    if (w.length < 5 || STOP.has(w) || ent.has(w) || /^\d+$/.test(w) || /(arse|erse|irse)$/.test(w)) continue; // sin verbos con pronombre
    count.set(w, (count.get(w) ?? 0) + 1);
  }
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, max)
    .map(([w]) => w);
}

export function planSearch(input: string): SearchPlan {
  const text = input.replace(/\s+/g, " ").trim();
  if (!text) return { title: "", entities: [], keywords: [], queries: [] };
  const short = words(text).length <= 12 && text.length <= 100;
  const entities = extractEntities(text);
  const keywords = extractKeywords(text, entities);
  if (short) return { title: clip(text, 80), entities, keywords, queries: [text] };
  const first = clip(
    words((text.split(/(?<=[.!?])\s/)[0] ?? text).replace(/^seg[uú]n [^,]+,\s*/i, ""))
      .slice(0, 14)
      .join(" "),
    100
  );
  const e = entities;
  const qs = [
    e.slice(0, 3).join(" "),
    [...e.slice(0, 2), ...keywords.slice(0, 2)].join(" "),
    first,
    ...e.slice(0, 2).map((x) => `${x} ${keywords[0] ?? ""}`.trim())
  ]
    .map((q) => clip(q.replace(/\s+/g, " ").trim(), 100))
    .filter((q) => q.length >= 3);
  const seen = new Set<string>();
  const queries = qs.filter((q) => (seen.has(norm(q)) ? false : (seen.add(norm(q)), true))).slice(0, 5);
  const title = clip(e.length ? e.slice(0, 2).join(" · ") : words(text).slice(0, 8).join(" "), 80);
  return { title, entities, keywords, queries: queries.length ? queries : [clip(text, 100)] };
}

export interface ResearchResult {
  plan: SearchPlan;
  /** Todas las consultas lanzadas (primera y segunda ronda) con cuántos resultados nuevos aportó cada una. */
  searched: { q: string; n: number; round: 1 | 2; error?: string }[];
  hits: NewsHit[];
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/**
 * Investiga un texto: ronda 1 con las consultas del plan; ronda 2 con los nombres NUEVOS que salen en varios titulares («atar cabos»).
 * Une los resultados sin duplicados y ordena por relevancia (cuántas entidades del texto nombra cada noticia y en cuántas consultas salió).
 */
export async function researchNews(
  input: string,
  search: (q: string) => Promise<NewsHit[]>,
  o: {
    limit?: number;
    maxQueries?: number;
    /** Consultas extra (p. ej. las que propone el modelo local): van primero. */ queries?: string[];
  } = {}
): Promise<ResearchResult> {
  const base = planSearch(input);
  const seenQ = new Set<string>();
  const merged = [...(o.queries ?? []), ...base.queries]
    .map((q) => q.replace(/\s+/g, " ").trim().slice(0, 100))
    .filter((q) => q.length >= 3 && (seenQ.has(norm(q)) ? false : (seenQ.add(norm(q)), true)));
  const plan: SearchPlan = { ...base, queries: merged.slice(0, o.maxQueries ?? 6) };
  const searched: ResearchResult["searched"] = [];
  const byKey = new Map<string, { hit: NewsHit; queries: number }>();
  const run = async (qs: string[], round: 1 | 2) => {
    const out = await Promise.all(
      qs.map(async (q) => {
        try {
          return { q, hits: await search(q) };
        } catch (e) {
          return { q, hits: [] as NewsHit[], error: (e as Error).message.slice(0, 120) };
        }
      })
    );
    for (const r of out) {
      let fresh = 0;
      for (const h of r.hits) {
        const key = hostOf(h.url) + "|" + norm(h.title).slice(0, 60);
        const cur = byKey.get(key);
        if (cur) cur.queries++;
        else {
          byKey.set(key, { hit: h, queries: 1 });
          fresh++;
        }
      }
      searched.push({ q: r.q, n: fresh, round, ...(r.error ? { error: r.error } : {}) });
    }
  };
  await run(plan.queries, 1);
  // ronda 2: nombres que aparecen en ≥ 2 titulares/resúmenes y no estaban en el texto → «entidad principal + nombre nuevo»
  if (plan.queries.length) {
    const known = new Set([...plan.entities, ...plan.keywords].flatMap((x) => norm(x).split(" ")));
    const tally = new Map<string, { shown: string; n: number }>();
    for (const { hit } of byKey.values()) {
      for (const e of extractEntities(`${hit.title}. ${hit.summary ?? ""}`, 8)) {
        const k = norm(e);
        if (!k || k.split(" ").every((w) => known.has(w))) continue;
        const c = tally.get(k) ?? { shown: e, n: 0 };
        c.n++;
        tally.set(k, c);
      }
    }
    const lead = plan.entities[0] ?? plan.keywords[0] ?? "";
    const extra = [...tally.values()]
      .filter((c) => c.n >= 2)
      .sort((a, b) => b.n - a.n)
      .slice(0, 2)
      .map((c) => clip(`${lead} ${c.shown}`.trim(), 100))
      .filter((q) => !searched.some((s) => norm(s.q) === norm(q)));
    if (lead && extra.length) await run(extra, 2);
  }
  const ents = plan.entities.map(norm);
  const scored = [...byKey.values()].map(({ hit, queries }) => {
    const t = norm(`${hit.title} ${hit.summary ?? ""}`);
    const matches = ents.filter((e) => e && t.includes(e)).length;
    return { hit, score: matches * 2 + queries };
  });
  scored.sort((a, b) => b.score - a.score);
  return { plan, searched, hits: scored.slice(0, o.limit ?? 12).map((s) => s.hit) };
}
