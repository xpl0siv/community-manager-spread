import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Catálogo CERRADO de conceptos (tabla de la persona propietaria, en borrador) para elegir qué clip/icono ilustra cada frase.
 * `concepts-es.csv` es la tabla original sin tocar; `concepts-es.refined.csv` añade `en` (consulta de stock), `visual`, `ambiguo`
 * y el vecino más cercano según BGE-M3. Nada de esto lo escribe una IA en tiempo de ejecución: son datos revisados que lee nuestro código.
 */
export interface Concept {
  id: string;
  category: string;
  sub: string;
  name: string;
  en: string;
  visual: boolean;
  ambiguous: string;
  terms: string[];
  parent: string;
}

const dir = (f: string) => fileURLToPath(new URL(`../data/${f}`, import.meta.url));
const parse = (f: string) =>
  readFileSync(dir(f), "utf8")
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => l.split(";"));

/** Quita acentos, pasa a minúsculas y reduce plurales/derivados simples a un tallo comparable. */
export const stem = (w: string): string => {
  const s = w
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zñ0-9]/g, "");
  return s.replace(/^([a-zñ0-9]{3,}?)(es|s)$/, "$1"); // misma regla que el ancla de clips del render (native.ts)
};
const toks = (t: string) => t.split(/\s+/).map(stem).filter(Boolean);

let cache: Concept[] | undefined;
export function loadConcepts(): Concept[] {
  if (cache) return cache;
  const raw = parse("concepts-es.csv").slice(1);
  const ref = new Map(
    parse("concepts-es.refined.csv")
      .slice(1)
      .map((r) => [r[0]!, r])
  );
  cache = raw.map((r) => {
    const x = ref.get(r[0]!) ?? [];
    const syn = (r[5] ?? "")
      .split(",")
      .map((s) => s.replace(/\(.*?\)/g, "").trim())
      .filter((s) => s && s !== "—" && s.length > 2);
    return {
      id: r[0]!,
      category: r[1]!,
      sub: r[2]!,
      name: r[3]!,
      en: x[4] ?? r[3]!,
      visual: x[5] === "1",
      ambiguous: x[6] ?? "",
      terms: [r[3]!, ...syn],
      parent: r[6] ?? ""
    };
  });
  return cache;
}

export interface ConceptHit {
  concept: Concept;
  /** Posición (en palabras) donde aparece en la frase. */
  at: number;
}

/** Conceptos visuales que aparecen literalmente (nombre o sinónimo, sin acentos ni plurales) en una frase. Los ambiguos exigen ≥ 1 pista de su categoría. */
export function detectConcepts(sentence: string, list: Concept[] = loadConcepts()): ConceptHit[] {
  const w = toks(sentence);
  const hits: ConceptHit[] = [];
  for (const c of list) {
    if (!c.visual) continue;
    for (const term of c.terms) {
      const t = toks(term);
      if (!t.length) continue;
      const i = w.findIndex((_, k) => t.every((x, j) => w[k + j] === x));
      if (i >= 0) {
        hits.push({ concept: c, at: i });
        break;
      }
    }
  }
  // un término largo («energía solar») absorbe al corto («energía») si coinciden en la misma posición
  return hits
    .filter(
      (h) =>
        !hits.some(
          (o) =>
            o !== h &&
            o.at <= h.at &&
            o.concept.terms[0]!.length > h.concept.terms[0]!.length &&
            o.concept.terms[0]!.toLowerCase().includes(h.concept.terms[0]!.toLowerCase())
        )
    )
    .sort((a, b) => a.at - b.at);
}

/** Categorías distintas del catálogo que toca un texto (para comprobar que un guion cubre las que se pidieron). */
export const categoriesTouched = (text: string): string[] => [
  ...new Set(
    text
      .split(/(?<=[.!?…])\s+/)
      .flatMap((s) => detectConcepts(s))
      .map((h) => h.concept.category)
  )
];

/** Categorías cuyo material de stock suele ser una persona (caras, gestos): no se piden como clip, para no retratar a nadie. */
const NO_CLIP_CATEGORIES = new Set(["Emociones"]);

export interface ClipConcept {
  name: string;
  category: string;
  query: string;
  terms: string[];
  /** Frase del guion que lo dice (el render ancla el clip a ella). */
  sentence: string;
}

/**
 * Elige hasta `n` conceptos para pedir clips: de categorías distintas, repartidos a lo largo del guion y nunca de la primera ni de la última frase
 * (esas escenas —portada y cierre— no llevan clip). `sentences` es el guion ya partido en frases.
 */
export function pickClipConcepts(sentences: string[], n = 3, list: Concept[] = loadConcepts()): ClipConcept[] {
  const cand: ClipConcept[] = [];
  sentences.slice(1, -1).forEach((s) => {
    for (const h of detectConcepts(s, list)) {
      const c = h.concept;
      if (NO_CLIP_CATEGORIES.has(c.category) || cand.some((w) => w.category === c.category)) continue;
      cand.push({ name: c.name, category: c.category, query: c.en, terms: c.terms, sentence: s });
    }
  });
  if (cand.length <= n) return cand;
  return Array.from({ length: n }, (_, q) => cand[Math.round((q * (cand.length - 1)) / (n - 1))]!);
}
