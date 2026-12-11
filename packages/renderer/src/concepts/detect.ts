/** Detección de conceptos y movimientos en el texto. */
import { text } from "./scene.js";
import { CONCEPTS, CONCEPT_BY_ID, W } from "./catalog.js";
import type { ConceptId } from "./catalog.js";

const strip = (s: string) => s.normalize("NFC").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");

/** Conceptos nombrados en el texto, en orden de aparición, con el literal; gana el más largo cuando uno contiene a otro («cabeza y hombros invertido» frente a «cabeza y hombros»). */
function detectWithPos(text: string, max: number): { kind: ConceptId; label: string; at: number }[] {
  const t = text.normalize("NFC");
  const flat = strip(t);
  if (flat.length !== t.length) return [];
  const hits: { kind: string; label: string; at: number; end: number }[] = [];
  for (const c of CONCEPTS) {
    if (!c.rx) continue;
    const m = c.rx.exec(flat);
    if (m)
      hits.push({
        kind: c.id,
        label: t.slice(m.index, m.index + m[0].length),
        at: m.index,
        end: m.index + m[0].length
      });
  }
  const kept = hits.filter(
    (h) => !hits.some((o) => o !== h && o.at <= h.at && o.end >= h.end && o.end - o.at > h.end - h.at)
  );
  return kept
    .sort((x, y) => x.at - y.at)
    .slice(0, max)
    .map(({ kind, label, at }) => ({ kind, label, at }));
}

/**
 * Movimientos macro (euríbor, IPC, Ibex, petróleo…) nombrados con un verbo de subida o bajada: reutilizan la ilustración de tendencia alcista/bajista de
 * los tutoriales de bolsa (la dirección sale del texto, el literal es la propia frase). NO forman parte de `detectConcepts`: solo se usan en vídeos de
 * economía, para que «el mercado sube» no convierta cualquier noticia en un tutorial.
 */
const MACRO = {
  uptrend: W(
    "(?:euribor|ipc|inflacion|ibex(?:\\s*35)?|bolsa|bolsas|mercados?|tipos(?:\\s+de\\s+interes)?|bonos?|petroleo|brent|oro|dolar|euro|bitcoin|acciones|cotizacion|prima\\s+de\\s+riesgo)\\s+(?:\\S+\\s+){0,2}(?:sube|suben|subio|subida|repunta|repuntan|escala|escalan|se\\s+dispara|se\\s+disparan|rebota|rebotan|avanza|avanzan|al\\s+alza)"
  ),
  downtrend: W(
    "(?:euribor|ipc|inflacion|ibex(?:\\s*35)?|bolsa|bolsas|mercados?|tipos(?:\\s+de\\s+interes)?|bonos?|petroleo|brent|oro|dolar|euro|bitcoin|acciones|cotizacion|prima\\s+de\\s+riesgo)\\s+(?:\\S+\\s+){0,2}(?:baja|bajan|bajo|bajada|cae|caen|cayo|caida|se\\s+desploma|se\\s+desploman|desplome|retrocede|retroceden|cede|ceden|pierde|pierden|a\\s+la\\s+baja)"
  )
} as const;

export function detectMacroMoves(text: string, max = 2): { kind: ConceptId; label: string }[] {
  const t = text.normalize("NFC");
  const flat = strip(t);
  if (flat.length !== t.length) return [];
  const hits: { kind: ConceptId; label: string; at: number }[] = [];
  for (const kind of ["uptrend", "downtrend"] as const) {
    const m = MACRO[kind].exec(flat);
    if (m) hits.push({ kind, label: t.slice(m.index, m.index + m[0].length), at: m.index });
  }
  return hits
    .sort((a, b) => a.at - b.at)
    .slice(0, max)
    .map(({ kind, label }) => ({ kind, label }));
}

export function detectConcepts(text: string, max = 3): { kind: ConceptId; label: string }[] {
  return detectWithPos(text, max).map(({ kind, label }) => ({ kind, label }));
}

/** Compatibilidad: el primer concepto nombrado. */
export const detectCandleConcepts = detectConcepts;

export const detectCandlePattern = (text: string) => detectConcepts(text, 1)[0];

/**
 * Qué conceptos lleva un vídeo. Si la persona los eligió (ids válidos), esos (hasta 4), ordenados de menos a más nivel y con el literal
 * del texto si aparece (si no, el nombre del catálogo); si no, los que nombre el texto (hasta 3, en orden de aparición).
 */
export function selectConcepts(text: string, chosen?: string[]): { kind: ConceptId; label: string }[] {
  const ids = [...new Set((chosen ?? []).filter((id) => CONCEPT_BY_ID.has(id)))].slice(0, 4);
  if (!ids.length) return detectConcepts(text, 3);
  // las escenas siguen el orden en que la voz los nombra; los que no aparecen en el texto van al final, de menos a más nivel
  const found = new Map(detectWithPos(text, 40).map((d) => [d.kind, d]));
  return ids
    .map((id, k) => ({ id, k, c: CONCEPT_BY_ID.get(id)!, f: found.get(id) }))
    .sort((a, b) => (a.f && b.f ? a.f.at - b.f.at : a.f ? -1 : b.f ? 1 : a.c.level - b.c.level || a.k - b.k))
    .map(({ id, c, f }) => ({ kind: id, label: f?.label ?? c.label }));
}
