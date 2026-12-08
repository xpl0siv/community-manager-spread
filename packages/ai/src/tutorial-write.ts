import { chat, type ChatRequest } from "./llm.js";
import { stripThink } from "./think.js";
import { checkTutorialScript, tutorialDefs } from "./tutorial.js";

/**
 * ESCRITURA POR BLOQUES de un tutorial. Un modelo local pequeño entrega ~80 palabras sin estructura cuando se le pide un guion largo de una vez:
 * aquí se le pide por partes, cada una corta y con su propia comprobación y reintento: GANCHO (1) → un BLOQUE por concepto (n) → CIERRE (1).
 * Cada bloque lleva su analogía, cómo se ve en el gráfico, cómo se lee, cuándo falla y una regla práctica; el cierre trae el puente, el resumen,
 * el aviso educativo y la pregunta. El conjunto se ensambla y se comprueba entero (`checkTutorialScript`).
 */
const STYLE = `Estilo de clase: frases de 8 a 16 palabras (nunca más de 25), una idea por frase, tono cercano y claro en segunda persona (tú), sin jerga sin explicar, sin exageraciones ni promesas de ganancias; nunca digas «compra» ni «vende». No inventes precios, cifras de mercado ni fechas; ejemplos genéricos sin números reales. Responde SOLO con el texto, sin títulos, listas ni comillas.`;

const hookSystem = (names: string[], lang: string) =>
  `Eres profesor de bolsa y guionista de vídeos tutoriales verticales para principiantes. Escribe en ${lang} SOLO el gancho de apertura (2 frases, 20-35 palabras en total): la primera, de 18 palabras o menos, es una pregunta o una situación cotidiana que el espectador reconozca y que lleve a estos conceptos: ${names.join(", ")}. La segunda promete lo que va a aprender. Sin saludos ni rodeos. ${STYLE}`;

const blockSystem = (name: string, def: string, spec: string, lang: string, first: boolean, prev?: string) =>
  `Eres profesor de bolsa y guionista de vídeos tutoriales verticales para principiantes. Escribe en ${lang} SOLO el bloque que explica «${name}» (definición de apoyo: ${def}${spec ? ` Ficha de apoyo — ${spec}` : ""}). De 5 a 7 frases y 65-95 palabras, en este orden: (1) ${first ? "di" : `une con lo anterior${prev ? ` («${prev}»)` : ""} en media frase y di`} su nombre exacto «${name}» y qué es; (2) una analogía sencilla y cotidiana; (3) cómo se ve en el gráfico: qué mirar y dónde; (4) cómo se lee: qué suele indicar; (5) cuándo falla o el error típico del principiante; (6) una regla práctica de una frase. Apóyate en la ficha para cada punto, redactándola con tus palabras y alargándola con naturalidad (no la copies tal cual), sin contradecirla ni añadir cifras. ${STYLE}`;

const outroSystem = (names: string[], lang: string) =>
  `Eres profesor de bolsa y guionista de vídeos tutoriales verticales para principiantes. Escribe en ${lang} SOLO el cierre (3 a 5 frases, 35-65 palabras): ${names.length > 1 ? `una frase puente que explique cómo se combinan ${names.join(" y ")}; ` : ""}un resumen de una frase; la aclaración de que es contenido educativo y no un consejo de inversión; y termina con una pregunta a la audiencia. ${STYLE}`;

export interface WriteOpts {
  baseUrl: string;
  model: string;
  fetch?: typeof fetch;
  numCtx?: number;
  timeoutMs?: number;
  lang: string;
  clean: (s: string) => string;
}
type Msg = { role: string; content: string };

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Comprueba un bloque suelto: nombra el concepto, tiene cuerpo suficiente y no pasa de frases largas ni recomienda. */
export function blockIssues(text: string, name: string, min = 45): string[] {
  const out = checkTutorialScript(text, [name], 1).filter(
    (x) => !/demasiado (corto|largo)|pregunta a la audiencia/.test(x)
  );
  if (words(text) < min) out.push(`es demasiado corto (${words(text)} palabras; apunta a 65-95)`);
  return out;
}

export async function writeTutorialScript(
  content: string,
  opts: WriteOpts
): Promise<{ script: string; calls: number; notes: string[]; stats?: unknown; retryErrors: string[] }> {
  const defs = tutorialDefs(content);
  const names = defs.map((d) => d.name);
  const notes: string[] = [];
  const retryErrors: string[] = [];
  let calls = 0;
  let stats: unknown;
  const ask = async (system: string, user: string, maxTokens: number, check: (t: string) => string[]) => {
    const messages: Msg[] = [
      { role: "system", content: system },
      { role: "user", content: user }
    ];
    let best = "";
    for (let k = 0; k < 3; k++) {
      calls++;
      const req: ChatRequest = {
        baseUrl: opts.baseUrl,
        model: opts.model,
        messages,
        maxTokens,
        temperature: 0.4,
        numCtx: opts.numCtx,
        timeoutMs: opts.timeoutMs,
        fetch: opts.fetch
      } as ChatRequest;
      const r = await chat(req);
      stats = r.stats ?? stats;
      const text = opts.clean(stripThink(r.content));
      const issues = check(text);
      if (!best || issues.length <= check(best).length) best = text;
      if (!issues.length) return { text, issues: [] as string[] };
      retryErrors.push(issues.join("; "));
      messages.push(
        { role: "assistant", content: text },
        {
          role: "user",
          content: `Revisión: ${issues.join("; ")}. Reescribe el texto COMPLETO corrigiéndolo. Responde solo con el texto.`
        }
      );
    }
    return { text: best, issues: check(best) };
  };
  const ctx = `Conceptos del tutorial, en orden: ${names.join(", ")}.`;
  const hook = await ask(hookSystem(names, opts.lang), ctx, 160, (t) =>
    words(t) < 12
      ? [`es demasiado corto (${words(t)} palabras)`]
      : /\bcompra\b|\bvende\b/i.test(t)
        ? ["recomienda comprar o vender"]
        : []
  );
  const parts = [hook.text];
  if (hook.issues.length) notes.push(`Tutorial: el gancho ${hook.issues[0]}`);
  for (let k = 0; k < defs.length; k++) {
    const d = defs[k]!;
    const b = await ask(
      blockSystem(d.name, d.def, d.spec, opts.lang, k === 0, k > 0 ? defs[k - 1]!.name : undefined),
      `${ctx} Escribe ahora el bloque de «${d.name}».`,
      360,
      (t) => blockIssues(t, d.name)
    );
    parts.push(b.text);
    if (b.issues.length) notes.push(`Tutorial: el bloque de «${d.name}» ${b.issues[0]}`);
  }
  const outro = await ask(outroSystem(names, opts.lang), `${ctx} Escribe el cierre.`, 220, (t) => [
    ...(/\?/.test(t.slice(-120)) ? [] : ["no termina con una pregunta a la audiencia"]),
    ...(words(t) < 20 ? [`es demasiado corto (${words(t)} palabras)`] : [])
  ]);
  parts.push(outro.text);
  if (outro.issues.length) notes.push(`Tutorial: el cierre ${outro.issues[0]}`);
  const script = parts
    .join(" ")
    .replace(/\s{2,}/g, " ")
    .trim();
  for (const i of checkTutorialScript(script, names, names.length)) notes.push(`Tutorial: el guion ${i}`);
  return { script, calls, notes, stats, retryErrors };
}
