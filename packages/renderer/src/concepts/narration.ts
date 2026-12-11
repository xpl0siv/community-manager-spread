/** Frases, anclas y tiempos de la narración de cada concepto. */
import { CONCEPTS, CONCEPT_BY_ID } from "./catalog.js";
import type { ConceptId } from "./catalog.js";

// ───────────────────────── sincronía con la narración ─────────────────────────
export const sNorm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export const escRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const splitSentences = (script: string) =>
  script.split(/(?<=[.!?…])\s+(?=[¿¡"«“A-ZÁÉÍÓÚÑÜ0-9])/).filter((s) => s.trim());

// «EE.UU. fue» o «3.5» no cortan
const LEAD =
  "(?:ahora|y|pero|primero|segundo|tercero|despues|luego|por ultimo|empecemos por|veamos|pasemos a|vamos con|(?:primer|segundo|tercer|cuarto|primero|tercero)\\s+(?:indicador|concepto|herramienta|patron|nivel)\\s*:?)";

/**
 * Frase en la que EMPIEZA la explicación de un concepto: la que arranca con su nombre (con artículo o un conector: «El MACD resta…»,
 * «Ahora el soporte…»). El gancho («¿Sabías que el soporte y el MACD…?») los nombra a todos de pasada y no debe anclar ninguna escena.
 */
export function conceptSentence(sentences: string[], label: string): number {
  const nl = escRx(sNorm(label));
  const clean = (s: string) => sNorm(s).replace(/^[¿¡"«\s]+/, "");
  const starts = new RegExp(`^(?:${LEAD}\\s+)*(?:(?:el|la|los|las|un|una)\\s+)?${nl}(?![a-z])`);
  let i = sentences.findIndex((s, k) => k > 0 && starts.test(clean(s)));
  if (i < 0) i = sentences.findIndex((s, k) => k > 0 && clean(s).includes(sNorm(label)));
  if (i < 0) i = sentences.findIndex((s) => clean(s).includes(sNorm(label)));
  return i;
}

/** Primeras palabras de la frase (con las que la voz la empieza): es el ancla que se busca en la narración. */
export const sentenceAnchor = (s: string) =>
  s
    .replace(/^[¿¡"«\s]+/, "")
    .split(/\s+/)
    .slice(0, 4)
    .join(" ")
    .replace(/[,.;:!?…»"]+$/, "");

export const LINE_WORDS =
  /linea|nivel|recta|banda|media|senal|histograma|zona|canal|cuello|figura|stop|objetivo|horizontal|dos lineas|se ve|grafico/;

export const RING_WORDS =
  /cruce|cruza|rebota|rotura|ruptura|confirm|aguant|pierde|sombra|sobrecompra|sobreventa|toca|suele indicar|sugiere|senal de|impulso/;

/**
 * Cuándo aparece cada elemento del gráfico, como fracción de la escena, siguiendo a la voz: las líneas/el indicador cuando se nombra «cómo se ve»
 * y el anillo cuando se explica «cómo se lee». Se supone un ritmo de habla uniforme (palabras acumuladas). Devuelve undefined si no hay texto.
 */
export function conceptBeats(blockSentences: string[]): { lines: number; ring: number } | undefined {
  if (blockSentences.length < 2) return undefined;
  const words = blockSentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  const total = words.reduce((a, b) => a + b, 0) || 1;
  const before = (k: number) => words.slice(0, k).reduce((a, b) => a + b, 0) / total;
  const norm = blockSentences.map(sNorm);
  // 1) una frase que dice «cómo se ve en el gráfico»; 2) si no, la propia definición cuando nombra el elemento («…con su línea de señal y un histograma»),
  // hacia la mitad de la frase; 3) la primera frase posterior que nombre un elemento
  const see = norm.findIndex((s, k) => k >= 1 && /se ve|grafico|veras|ves /.test(s));
  const first = LINE_WORDS.test(norm[0]!) && /linea|histograma|media|banda|nivel|recta|zona/.test(norm[0]!);
  const li = norm.findIndex((s, k) => k >= 1 && LINE_WORDS.test(s));
  const lines = see >= 1 ? before(see) : first ? (words[0]! * 0.5) / total : before(li >= 1 ? li : 1);
  const lineIdx = see >= 1 ? see : first ? 0 : li >= 1 ? li : 1;
  const ri = norm.findIndex((s, k) => k > lineIdx && RING_WORDS.test(s));
  const ring = before(ri > 0 ? ri : Math.min(blockSentences.length - 1, lineIdx + 2));
  return { lines: Math.min(lines, 0.7), ring: Math.min(Math.max(ring, lines + 0.12), 0.88) };
}

// ───────────────────────── plan de clase (lo escribe el guionista) ─────────────────────────
export interface LessonIn {
  parts: {
    kind: "hook" | "block" | "outro";
    concept?: string;
    label?: string;
    sentences: { role: string; text: string }[];
  }[];
}

const wsNorm = (s: string) => s.replace(/\s+/g, " ").trim();

/** El plan solo vale si sus frases SON el guion (si se editó el guion a mano, el plan se ignora y se usan las reglas por palabras). */
export function lessonMatchesScript(lesson: LessonIn | undefined, script: string): boolean {
  if (!lesson?.parts?.length) return false;
  const joined = lesson.parts.flatMap((p) => p.sentences.map((s) => s.text)).join(" ");
  return wsNorm(joined) === wsNorm(script);
}

/** Cuándo entra cada elemento según el PAPEL de las frases del bloque: las líneas con «se_ve» y la señal con «se_lee». */
export function lessonBeats(sentences: { role: string; text: string }[]): { lines: number; ring: number } | undefined {
  const words = sentences.map((s) => s.text.split(/\s+/).filter(Boolean).length);
  const total = words.reduce((a, b) => a + b, 0) || 1;
  const before = (k: number) => words.slice(0, k).reduce((a, b) => a + b, 0) / total;
  const see = sentences.findIndex((s) => s.role === "se_ve");
  const read = sentences.findIndex((s) => s.role === "se_lee");
  if (see < 0 && read < 0) return undefined;
  const lines = see >= 0 ? before(see) : before(Math.max(0, read - 1));
  const ring = read >= 0 ? before(read) : Math.min(0.88, lines + 0.2);
  return { lines: Math.min(lines, 0.7), ring: Math.min(Math.max(ring, lines + 0.12), 0.88) };
}

/** Concepto del registro de un bloque del plan: por su id o, si falta, por su nombre. */
export function lessonConcept(part: {
  concept?: string;
  label?: string;
}): { kind: ConceptId; label: string } | undefined {
  const byId = part.concept ? CONCEPT_BY_ID.get(part.concept) : undefined;
  const c = byId ?? CONCEPTS.find((x) => part.label && sNorm(x.label) === sNorm(part.label));
  return c ? { kind: c.id, label: part.label ?? c.label } : undefined;
}
