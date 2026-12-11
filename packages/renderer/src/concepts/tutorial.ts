/** Tutoriales: resumen, contenido, prerrequisitos y plan de curso. */
import { CONCEPT_SPECS } from "../concept-specs.js";
import { CONCEPTS, CONCEPT_BY_ID, FAMILY_LABEL } from "./catalog.js";
import type { ConceptDef, ConceptFamily } from "./catalog.js";
import { conceptScreen } from "./steps.js";

/** Texto para el guionista: qué conceptos explicar, con su definición; sin cifras de mercado. */
export function conceptBrief(ids: string[]): string {
  const defs = ids.map((id) => CONCEPT_BY_ID.get(id)).filter((c): c is ConceptDef => !!c);
  return defs.map((c) => `- ${c.label}: ${c.def}`).join("\n");
}

/** Como `conceptBrief`, más la ficha didáctica de cada concepto (analogía, cómo se ve, cómo se lee, cuándo falla y regla): el «spec» que amplía la petición. */
export function conceptBriefFull(ids: string[]): string {
  const defs = ids.map((id) => CONCEPT_BY_ID.get(id)).filter((c): c is ConceptDef => !!c);
  return defs
    .map((c) => {
      const f = CONCEPT_SPECS[c.id];
      return [
        `- ${c.label} [${c.id}]: ${c.def}`,
        ...(f
          ? [
              `  · Analogía: ${f.analogy}`,
              `  · Cómo se ve: ${f.see}`,
              `  · Cómo se lee: ${f.read}`,
              `  · Cuándo falla: ${f.fail}`,
              `  · Regla práctica: ${f.tip}`
            ]
          : []),
        `  · En pantalla (habla solo de esto, en este orden): ${conceptScreen(c.id)}`
      ].join("\n");
    })
    .join("\n");
}

export const TUTORIAL_MARK = "TUTORIAL DE BOLSA";

/** Título del vídeo de un tutorial: una sola idea → «Qué es …»; varias → «… explicado fácil». */
export function tutorialTitle(ids: string[]): string {
  const labels = ids
    .filter((id) => CONCEPT_BY_ID.has(id))
    .sort((a, b) => CONCEPT_BY_ID.get(a)!.level - CONCEPT_BY_ID.get(b)!.level)
    .map((id) => CONCEPT_BY_ID.get(id)!.label);
  if (labels.length === 1) return `Qué es ${labels[0]}`.slice(0, 100);
  return `${labels.slice(0, -1).join(", ")} y ${labels.at(-1)}: explicado fácil`.slice(0, 100);
}

/**
 * Texto base de un vídeo tutorial (tema libre SIN contraste de fuentes): el guionista recibe qué conceptos explicar (de menos a más nivel),
 * su definición y las reglas. Lleva una línea `CONCEPTOS_IDS:` que lee el worker para dibujar las escenas del registro.
 */
export function tutorialContent(ids: string[], extra?: string, example?: { id: string; name: string }): string {
  const valid = [...new Set(ids.filter((id) => CONCEPT_BY_ID.has(id)))].slice(0, 4);
  const sorted = [...valid].sort((a, b) => CONCEPT_BY_ID.get(a)!.level - CONCEPT_BY_ID.get(b)!.level);
  const e = (extra ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  return [
    `${TUTORIAL_MARK} (tema libre, sin contraste de fuentes: es una explicación didáctica, no una noticia).`,
    `CONCEPTOS_IDS: ${valid.join(",")}`,
    "OBJETIVO: explica con palabras sencillas, para quien empieza, los conceptos siguientes y en este orden. Di el nombre exacto de cada concepto (tal como figura abajo) justo cuando empieces a explicarlo.",
    "CONCEPTOS:",
    conceptBriefFull(sorted),
    "REGLAS: no inventes precios, cifras de mercado ni fechas; no recomiendes comprar ni vender; explica cómo se lee, cuándo falla (señales falsas, confirmar con otras herramientas) y termina con una pregunta a la audiencia.",
    e ? `TEMA ADICIONAL (libre): ${e}` : "",
    // ejemplo real: el vídeo enseña las velas de verdad de un valor; el guion NO describe lo que muestran (no las ve: no se inventa nada)
    example
      ? `EJEMPLO_REAL: ${example.id}\nEJEMPLO REAL: el vídeo mostrará velas reales de ${example.name.replace(/\s+/g, " ").slice(0, 60)} con los indicadores; puedes decir «lo vemos con datos reales de ${example.name.replace(/\s+/g, " ").slice(0, 60)}», pero no describas precios, subidas ni señales de ese gráfico.`
      : "",
    prereqNote(valid)
  ]
    .filter(Boolean)
    .join("\n");
}

/** Ids de conceptos de un texto base de tutorial (vacío si no lo es). */
export function parseTutorial(content: string): { ids: string[]; example?: string } | undefined {
  if (!content.includes(TUTORIAL_MARK)) return undefined;
  const m = /^CONCEPTOS_IDS:\s*([a-z_,\s]*)$/m.exec(content);
  const ids = (m?.[1] ?? "")
    .split(/[\s,]+/)
    .filter((id) => CONCEPT_BY_ID.has(id))
    .slice(0, 4);
  const ex = /^EJEMPLO_REAL:\s*([A-Za-z0-9_.^=-]{1,40})$/m.exec(content)?.[1];
  return ex ? { ids, example: ex } : { ids };
}

/** Requisitos previos que faltan en una selección: lo que cada concepto da por sabido y no se ha elegido (directos, sin repetir). */
export function missingPrereqs(
  ids: string[]
): { id: string; label: string; missing: { id: string; label: string }[] }[] {
  const chosen = new Set(ids);
  return ids.flatMap((id) => {
    const c = CONCEPT_BY_ID.get(id);
    const miss = (c?.requires ?? []).filter((r) => !chosen.has(r) && CONCEPT_BY_ID.has(r));
    return c && miss.length
      ? [{ id, label: c.label, missing: miss.map((r) => ({ id: r, label: CONCEPT_BY_ID.get(r)!.label })) }]
      : [];
  });
}

/** Línea para el guionista: lo que se da por sabido (se menciona en una frase, no se explica). */
function prereqNote(ids: string[]): string {
  const miss = [...new Set(missingPrereqs(ids).flatMap((m) => m.missing.map((x) => x.label)))];
  return miss.length
    ? `SE DA POR SABIDO (de otro vídeo; menciónalo en una frase si hace falta, sin explicarlo): ${miss.join(", ")}.`
    : "";
}

/**
 * Plan de curso (serie de vídeos): todos los conceptos del catálogo en episodios de hasta 3, de menos a más nivel y agrupados por familia.
 * Cada episodio solo da por sabido lo de episodios ANTERIORES (o lo explica antes dentro del mismo). Determinista: sin modelo.
 */
export function coursePlan(
  max = 3
): { n: number; level: number; family: ConceptFamily; ids: string[]; title: string }[] {
  const famOrder = Object.keys(FAMILY_LABEL) as ConceptFamily[];
  const out: { n: number; level: number; family: ConceptFamily; ids: string[]; title: string }[] = [];
  const done = new Set<string>();
  const levels = [...new Set(CONCEPTS.map((c) => c.level))].sort((a, b) => a - b);
  for (const lv of levels)
    for (const fam of famOrder) {
      // dentro del grupo, primero lo que otros del grupo necesitan (orden topológico estable)
      let pend = CONCEPTS.filter((c) => c.level === lv && c.family === fam);
      const ordered: ConceptDef[] = [];
      while (pend.length) {
        const ready = pend.filter((c) =>
          (c.requires ?? []).every(
            (r) => done.has(r) || ordered.some((o) => o.id === r) || !pend.some((p) => p.id === r)
          )
        );
        const next = ready.length ? ready : pend; // un ciclo (no debería haberlo) no bloquea el plan
        ordered.push(next[0]!);
        pend = pend.filter((p) => p !== next[0]);
      }
      for (let k = 0; k < ordered.length; k += max) {
        const ids = ordered.slice(k, k + max).map((c) => c.id);
        out.push({ n: out.length + 1, level: lv, family: fam, ids, title: tutorialTitle(ids) });
      }
      ordered.forEach((c) => done.add(c.id));
    }
  return out;
}
