/**
 * GUION LITERAL: la persona escribe el guion completo en «Tema» y ESE es el texto que se locuta y se monta, sin modelo que lo reescriba,
 * resuma ni «contraste». El análisis (categoría, lugar, cifras, escenas) sale del propio guion con el mismo código determinista del modo
 * rápido; los textos del vídeo siguen saliendo literales del guion (que aquí es la fuente).
 */
export const LITERAL_MARK = "GUION LITERAL";
const START = "GUION:\n";
const BRIEF_MARK = "DIRECCION_JSON: ";

/** Texto base de un guion literal. Con `tutorial` lleva además las marcas de clase (escenas de conceptos, sin fotos) que lee el worker. */
export function literalContent(
  script: string,
  tutorial?: { mark: string; ids: string[] },
  /** Dirección propuesta por un LLM (JSON ya validado): se guarda junto al guion y la lee el análisis. */
  brief?: unknown
): string {
  const s = script
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return [
    `${LITERAL_MARK} (lo escribió la persona: se locuta tal cual, sin reescribir).`,
    ...(tutorial?.ids.length
      ? [`${tutorial.mark} (clase con guion propio).`, `CONCEPTOS_IDS: ${tutorial.ids.join(",")}`]
      : []),
    ...(brief ? [`${BRIEF_MARK}${JSON.stringify(brief).replace(/\s*\n\s*/g, " ")}`] : []),
    `${START}${s}`
  ].join("\n");
}

/** El guion literal de un texto base (`undefined` si no lo es). Un solo párrafo: la voz y los subtítulos no usan saltos de línea. */
export function literalScript(content: string): string | undefined {
  if (!content.startsWith(LITERAL_MARK)) return undefined;
  const i = content.indexOf(START);
  if (i < 0) return undefined;
  const s = content
    .slice(i + START.length)
    .replace(/\s+/g, " ")
    .trim();
  return s || undefined;
}

/** La dirección (JSON sin validar) que acompaña a un guion literal, o `undefined`. Quien la use debe validarla. */
export function literalBrief(content: string): unknown {
  if (!content.startsWith(LITERAL_MARK)) return undefined;
  const m = new RegExp(`^${BRIEF_MARK}(.*)$`, "m").exec(
    content.slice(0, content.indexOf(START) >= 0 ? content.indexOf(START) : 0)
  );
  if (!m) return undefined;
  try {
    return JSON.parse(m[1]!);
  } catch {
    return undefined;
  }
}

/** Palabras admitidas en un guion literal (≈ 5 s a ≈ 3 min de voz). */
export const LITERAL_WORDS: [number, number] = [12, 480];
