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

const ROLES = ["definicion", "analogia", "se_ve", "se_lee", "falla", "regla"] as const;
const blockSystem = (name: string, def: string, spec: string, lang: string, first: boolean, prev?: string) =>
  `Eres profesor de bolsa y guionista de vídeos tutoriales verticales para principiantes. Escribe en ${lang} el bloque que explica «${name}» (definición de apoyo: ${def}${spec ? ` Ficha de apoyo — ${spec}` : ""}). Responde SOLO con un objeto JSON, sin texto fuera de él, con esta forma: {"frases":[{"rol":"definicion","texto":"…"},{"rol":"analogia","texto":"…"},{"rol":"se_ve","texto":"…"},{"rol":"se_lee","texto":"…"},{"rol":"falla","texto":"…"},{"rol":"regla","texto":"…"}]}. Una o dos frases por rol, en ESE orden, 65-95 palabras en total: definicion = ${first ? "di" : `une con lo anterior${prev ? ` («${prev}»)` : ""} en media frase y di`} su nombre exacto «${name}» y qué es; analogia = una analogía sencilla y cotidiana; se_ve = cómo se ve en el gráfico (qué mirar y dónde: de esta frase depende cuándo aparece el dibujo); se_lee = cómo se lee, qué suele indicar (cuándo se señala la jugada clave); falla = cuándo falla o el error típico del principiante; regla = una regla práctica de una frase. Apóyate en la ficha para cada punto, redactándola con tus palabras y alargándola con naturalidad (no la copies tal cual), sin contradecirla ni añadir cifras. ${STYLE.replace(" Responde SOLO con el texto, sin títulos, listas ni comillas.", "")}`;

/** Lee el JSON de un bloque (con vallas de código, texto alrededor o comillas tipográficas); devuelve las frases con su papel o undefined. */
export function parseBlockJson(raw: string): { role: string; text: string }[] | undefined {
  const m = /\{[\s\S]*\}/.exec(raw.replace(/```[a-z]*\n?|```/gi, ""));
  if (!m) return undefined;
  try {
    const j = JSON.parse(m[0].replace(/[“”]/g, '"')) as { frases?: { rol?: unknown; texto?: unknown }[] };
    if (!Array.isArray(j.frases)) return undefined;
    const out = j.frases
      .map((f, i) => ({
        role:
          typeof f?.rol === "string" && (ROLES as readonly string[]).includes(f.rol)
            ? f.rol
            : (ROLES[Math.min(i, ROLES.length - 1)] as string),
        text: typeof f?.texto === "string" ? f.texto.replace(/\s+/g, " ").trim() : ""
      }))
      .filter((f) => f.text);
    return out.length ? out : undefined;
  } catch {
    return undefined;
  }
}
/** Si el modelo no devolvió JSON: se parte el texto plano en frases y se les asigna el papel por orden (definición, analogía, se ve, se lee, falla, regla). */
export function rolesByOrder(text: string): { role: string; text: string }[] {
  const sents = text
    .match(/[^.!?…]+[.!?…]*/g)
    ?.map((x) => x.trim())
    .filter(Boolean) ?? [text];
  return sents.map((t, i) => ({ role: ROLES[Math.min(i, ROLES.length - 1)] as string, text: t }));
}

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

export interface LessonPartOut {
  kind: "hook" | "block" | "outro";
  concept?: string;
  label?: string;
  sentences: { role: string; text: string }[];
}

export async function writeTutorialScript(
  content: string,
  opts: WriteOpts
): Promise<{
  script: string;
  lesson: { parts: LessonPartOut[] };
  calls: number;
  notes: string[];
  stats?: unknown;
  retryErrors: string[];
}> {
  const defs = tutorialDefs(content);
  const names = defs.map((d) => d.name);
  const notes: string[] = [];
  const retryErrors: string[] = [];
  let calls = 0;
  let stats: unknown;
  /** Una petición con reintento por los avisos. En modo `json` se lee {"frases":[{rol,texto}]} y, si el modelo no lo devuelve, se usa el texto plano con roles por orden. */
  const ask = async (system: string, user: string, maxTokens: number, check: (t: string) => string[], json = false) => {
    const messages: Msg[] = [
      { role: "system", content: system },
      { role: "user", content: user }
    ];
    type Try = { text: string; sentences?: { role: string; text: string }[]; parsed: boolean };
    let best: Try | undefined;
    const read = (raw: string): Try => {
      const think = stripThink(raw);
      const p = json ? parseBlockJson(think) : undefined;
      if (p) return { text: p.map((x) => x.text).join(" "), sentences: p, parsed: true };
      return { text: opts.clean(think), parsed: false };
    };
    for (let k = 0; k < 3; k++) {
      calls++;
      const req = {
        baseUrl: opts.baseUrl,
        model: opts.model,
        messages,
        maxTokens,
        temperature: 0.4,
        numCtx: opts.numCtx,
        timeoutMs: opts.timeoutMs,
        fetch: opts.fetch,
        ...(json ? { json: true } : {})
      } as ChatRequest;
      const r = await chat(req);
      stats = r.stats ?? stats;
      const t = read(r.content);
      const issues = check(t.text);
      if (!best || issues.length <= check(best.text).length) best = t;
      if (!issues.length) return { ...t, issues: [] as string[] };
      retryErrors.push(issues.join("; "));
      messages.push(
        { role: "assistant", content: r.content },
        {
          role: "user",
          content: `Revisión: ${issues.join("; ")}. Reescribe ${json ? "el JSON COMPLETO" : "el texto COMPLETO"} corrigiéndolo. Responde solo con ${json ? "el JSON" : "el texto"}.`
        }
      );
    }
    return { ...best!, issues: check(best!.text) };
  };
  const ctx = `Conceptos del tutorial, en orden: ${names.join(", ")}.`;
  const parts: LessonPartOut[] = [];
  const sentences = (text: string, roleOf: (i: number, n: number) => string) => {
    const ss = text
      .match(/[^.!?…]+[.!?…]*/g)
      ?.map((x) => x.trim())
      .filter(Boolean) ?? [text];
    return ss.map((t, i) => ({ role: roleOf(i, ss.length), text: t }));
  };
  const hook = await ask(hookSystem(names, opts.lang), ctx, 160, (t) =>
    words(t) < 12
      ? [`es demasiado corto (${words(t)} palabras)`]
      : /\bcompra\b|\bvende\b/i.test(t)
        ? ["recomienda comprar o vender"]
        : []
  );
  parts.push({ kind: "hook", sentences: sentences(hook.text, () => "gancho") });
  if (hook.issues.length) notes.push(`Tutorial: el gancho ${hook.issues[0]}`);
  for (let k = 0; k < defs.length; k++) {
    const d = defs[k]!;
    const b = await ask(
      blockSystem(d.name, d.def, d.spec, opts.lang, k === 0, k > 0 ? defs[k - 1]!.name : undefined),
      `${ctx} Escribe ahora el bloque de «${d.name}».`,
      520,
      (t) => blockIssues(t, d.name),
      true
    );
    parts.push({ kind: "block", concept: d.id, label: d.name, sentences: b.sentences ?? rolesByOrder(b.text) });
    if (!b.parsed)
      notes.push(
        `Tutorial: el bloque de «${d.name}» no llegó en JSON; los papeles de las frases se asignaron por orden`
      );
    if (b.issues.length) notes.push(`Tutorial: el bloque de «${d.name}» ${b.issues[0]}`);
  }
  const outro = await ask(outroSystem(names, opts.lang), `${ctx} Escribe el cierre.`, 220, (t) => [
    ...(/\?/.test(t.slice(-120)) ? [] : ["no termina con una pregunta a la audiencia"]),
    ...(words(t) < 20 ? [`es demasiado corto (${words(t)} palabras)`] : [])
  ]);
  parts.push({
    kind: "outro",
    sentences: sentences(outro.text, (i) => (i === 0 && names.length > 1 ? "puente" : "cierre"))
  });
  if (outro.issues.length) notes.push(`Tutorial: el cierre ${outro.issues[0]}`);
  const script = parts
    .flatMap((p) => p.sentences.map((x) => x.text))
    .join(" ")
    .replace(/\s{2,}/g, " ")
    .trim();
  for (const i of checkTutorialScript(script, names, names.length)) notes.push(`Tutorial: el guion ${i}`);
  return { script, lesson: { parts }, calls, notes, stats, retryErrors };
}
