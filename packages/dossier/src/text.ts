/** Extracción de menciones con fecha y cifra de un texto (sin IA: reglas fijas y literales). */

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const MONTHS: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12
};
const pad = (n: number) => String(n).padStart(2, "0");
const valid = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** Frases de un texto (corta por . ? ! y saltos de línea, sin partir decimales ni abreviaturas de una letra). */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡«"“0-9])/u)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);
}

/** Fecha de publicación (ISO o RFC 822) → YYYY-MM-DD, o undefined. */
export function publishedDate(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : undefined;
}

/**
 * Fecha explícita en una frase: ISO (2026-07-14), 14/07/2026, «14 de julio de 2026», «14 de julio» (el año se toma de `fallbackYear`)
 * o «July 14, 2026». Devuelve la primera que sea una fecha de calendario válida.
 */
export function dateInSentence(sentence: string, fallbackYear: number): string | undefined {
  const s = strip(sentence);
  let m: RegExpExecArray | null;
  if ((m = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(s)) && valid(+m[1]!, +m[2]!, +m[3]!)) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/.exec(s)) && valid(+m[3]!, +m[2]!, +m[1]!))
    return `${m[3]}-${pad(+m[2]!)}-${pad(+m[1]!)}`;
  const names = Object.keys(MONTHS).join("|");
  if ((m = new RegExp(`\\b(\\d{1,2})\\s+de\\s+(${names})(?:\\s+de\\s+(20\\d{2}))?\\b`).exec(s))) {
    const y = m[3] ? +m[3] : fallbackYear;
    if (valid(y, MONTHS[m[2]!]!, +m[1]!)) return `${y}-${pad(MONTHS[m[2]!]!)}-${pad(+m[1]!)}`;
  }
  if ((m = new RegExp(`\\b(${names})\\s+(\\d{1,2})(?:,\\s*(20\\d{2}))?\\b`).exec(s))) {
    const y = m[3] ? +m[3] : fallbackYear;
    if (valid(y, MONTHS[m[1]!]!, +m[2]!)) return `${y}-${pad(MONTHS[m[1]!]!)}-${pad(+m[2]!)}`;
  }
  return undefined;
}

const UP =
  /\b(sube|subio|suben|subieron|sube?n?do|se dispara|se disparo|disparan|dispara|se revaloriza|revaloriza|gana|gano|ganan|escala|escalo|repunta|repunto|salta|salto|rebota|rebote|avanza|avanzo|alza|revalorizacion|revalorizado|acumula un alza|repunte|ganancia|sobe|soars|surges|jumps|rises|climbs|gains|rallies)\b/;
const DOWN =
  /\b(cae|cayo|caen|cayeron|se desploma|se desplomo|desploma|se hunde|se hundio|hunde|pierde|perdio|pierden|baja|bajo|bajan|retrocede|retrocedio|caida|descenso|retroceso|perdida|desplome|tumba|se deja|cede|cedio|plunges|falls|drops|slides|sinks|tumbles|slumps)\b/;

/**
 * Porcentaje con signo que la frase atribuye al movimiento: «sube un 51 %» → +51, «cae un 12,5 %» → −12,5, «−7 %» → −7. Si hay varias cifras se
 * toma la primera que aparece DESPUÉS del alias; si no se puede saber el signo (ni explícito ni por el verbo), devuelve undefined.
 */
export function statedPct(sentence: string, aliasIndex = 0): number | undefined {
  const rest = sentence.slice(Math.max(0, aliasIndex));
  const m = /([+\-−–])?\s?(\d{1,3}(?:[.,]\d{1,2})?)\s?(?:%|por ciento|percent)/i.exec(rest);
  if (!m) return undefined;
  const n = Number(m[2]!.replace(",", "."));
  if (!Number.isFinite(n)) return undefined;
  if (m[1]) return m[1] === "+" ? n : -n;
  const before = strip(rest.slice(0, m.index));
  const upM = [...before.matchAll(new RegExp(UP, "g"))].pop();
  const dnM = [...before.matchAll(new RegExp(DOWN, "g"))].pop();
  if (upM && (!dnM || upM.index! > dnM.index!)) return n;
  if (dnM) return -n;
  return undefined;
}

/** Frases que hablan de una variación ACUMULADA («alza del 22 % desde…», «acumula»), no del movimiento de un día: no son un hecho de sesión. */
export const SINCE_RE = /(desde|acumula|en lo que va|se ha revalorizado|revalorizacion|respecto)/;

/** ¿La frase habla de un movimiento (sube, cae, se dispara…)? Sin cifra, solo así una mención cuenta como hecho de mercado. */
export function hasMoveVerb(sentence: string): boolean {
  const n = strip(sentence);
  return new RegExp(UP.source).test(n) || new RegExp(DOWN.source).test(n);
}
/** Años de 4 cifras que cita la frase (1990-2099). */
export const yearsIn = (sentence: string): number[] =>
  [...sentence.matchAll(/\b(19[89]\d|20\d{2})\b/g)].map((m) => Number(m[1]));
