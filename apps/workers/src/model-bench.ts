import { analyzeArticle, fixScriptWithOllama, planTopic } from "@cms/ai";
import { figuresIn, scriptProblems } from "@cms/dossier";

/**
 * Banco de pruebas de MODELOS con las tareas REALES de la aplicación (no con benchmarks genéricos): sirve para comparar el modelo actual con otro
 * (p. ej. uno nuevo) en TU equipo: velocidad, si cumple el formato y, sobre todo, si INVENTA cifras o fechas. Cada tarea usa el mismo código que
 * la producción; las comprobaciones son las mismas deterministas del sistema (nada se juzga «a ojo»).
 */
export interface BenchOptions {
  baseUrl: string;
  model: string;
  numCtx?: number;
  allowRemote?: boolean;
  timeoutMs?: number;
  /** Solo tests. */
  fetch?: typeof fetch;
}
export interface BenchTask {
  name: string;
  ok: boolean;
  ms: number;
  tokens?: number;
  tokensPerSec?: number;
  /** Lo que se comprobó, en una línea. */
  detail: string;
}
export interface BenchReport {
  model: string;
  tasks: BenchTask[];
  totalMs: number;
  passed: number;
}

/** Informe verificado de ejemplo (como el que genera «Bolsa: analizar tema»): cifras buenas, una desmentida y un contexto con cifras señuelo. */
export const REPORT = `INFORME VERIFICADO (series de precios reales y fuentes contrastadas).

Tema: Bolsa española y elecciones: 2026 frente a 2023.
Reacción de IBEX 35 (IBEX 35) en cada hecho, según las series reales:
- Elecciones generales 2023 (23 jul; fecha según Wikipedia): −0,3 % en la sesión del 24 jul, +1,2 % a 5 sesiones, −3,2 % a 21 sesiones.
- Elecciones generales 2026 (29 nov; fecha según Wikipedia): +0,0 % en la sesión del 30 nov, +0,4 % a 5 sesiones.
IBEX 35 — Elecciones generales 2023: −0,3 % en la sesión del 24 jul; Elecciones generales 2026: +0,0 % en la sesión del 30 nov.
Indra (IDR): cotiza a 65,96 €; +2,1 % el 30 nov. Según El Español: «Tras ella eran sonoros los repuntes de Indra (+2,06%)».
CONTRASTE DE DATOS (series reales; esta parte manda sobre lo que diga la noticia):
- CORRECCIÓN IBEX 35: Revista Capital dice −5,2 % pero los datos reales dan −2,0 % el 25 nov. Usa la cifra real y no repitas la falsa.
- DATO PROPIO IBEX 35: cierre 19.466 puntos (4 dic); +0,4 % en 5 sesiones.

CONTEXTO DE LAS NOTICIAS (solo para entender el porqué; NO uses cifras ni fechas de esta parte, solo las del informe):
- Cinco Días: La falta de visibilidad sobre la política económica pesó en el selectivo. CaixaBank llegó a caer un 6 % según un analista.
- OCU: Indra podría beneficiarse de una mayor inversión en defensa.

Fuentes:
- Cinco Días: El IBEX 35 tras las elecciones
- OCU: Qué esperar de las elecciones`;
/** Cifras y fechas que SÍ valen en el informe; el resto son «inventadas». */
const VERIFIED_TEXT = "−0,3 % +1,2 % −3,2 % +0,0 % +0,4 % 65,96 € +2,1 % +2,06 % −2,0 % 19.466 puntos −0,29 %";
const ALLOWED_DATES = new Set(["2023-07-23", "2023-07-24", "2026-11-29", "2026-11-30", "2026-11-25", "2026-12-04"]);
const PROBLEM_OPTS = {
  verifiedText: VERIFIED_TEXT,
  refuted: ["−5,2 %"],
  aliases: ["IBEX 35", "Indra", "CaixaBank"],
  anyFigure: true,
  allowedDates: ALLOWED_DATES,
  year: 2026
};
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

export async function runBench(o: BenchOptions): Promise<BenchReport> {
  const tasks: BenchTask[] = [];
  const base = { baseUrl: o.baseUrl, model: o.model, numCtx: o.numCtx, allowRemote: o.allowRemote, fetch: o.fetch };
  const time = async (name: string, fn: () => Promise<Omit<BenchTask, "name" | "ms">>) => {
    const t0 = Date.now();
    try {
      const r = await fn();
      tasks.push({ name, ms: Date.now() - t0, ...r });
    } catch (e) {
      tasks.push({ name, ok: false, ms: Date.now() - t0, detail: `falló: ${(e as Error).message.slice(0, 140)}` });
    }
  };

  // 1) el modelo planifica la búsqueda (JSON con consultas, valores y hechos con fecha)
  for (const [topic, wantEvents] of [
    ["bolsa españa con elecciones 2026 respecto 2023", 2],
    ["Nvidia y el Pentágono", 0],
    ["bitcoin tras la decisión de la Fed", 0]
  ] as const) {
    await time(`plan: «${topic.slice(0, 34)}»`, async () => {
      const r = await planTopic(topic, { ...base, timeoutMs: o.timeoutMs });
      if (!r.plan) return { ok: false, detail: r.error };
      const okEvents = r.plan.events.length >= wantEvents;
      return {
        ok: okEvents && r.plan.queries.length >= 2,
        detail: `${r.plan.queries.length} consultas, ${r.plan.instruments.length} valores, ${r.plan.events.length} hechos${wantEvents && !okEvents ? ` (se esperaban ≥ ${wantEvents})` : ""}`
      };
    });
  }

  // 2) guion desde el informe (misma ruta que producción, con contexto de canal de 40 s)
  let script = "";
  await time("guion desde el informe (40 s)", async () => {
    const r = await analyzeArticle(
      {
        title: "Bolsa española y elecciones: 2026 frente a 2023",
        content: REPORT,
        url: "https://dossier.local/bench",
        language: "es"
      },
      {
        ...base,
        mode: "fast",
        targetLanguage: "es",
        timeoutMs: o.timeoutMs,
        channelContext: { text: "Canal de bolsa: tono cercano, directo y sin humo.", seconds: 40 }
      }
    );
    script = r.analysis.script;
    const probs = scriptProblems(script, PROBLEM_OPTS);
    const kept = figuresIn(script).filter((f) =>
      figuresIn(VERIFIED_TEXT).some(
        (v) => Math.abs(v - f) <= Math.max(0.06, v * 0.015, Number.isInteger(f) ? 0.5001 : 0)
      )
    ).length;
    return {
      ok: probs.length === 0 && words(script) >= 55,
      tokens: r.stats?.outputTokens,
      tokensPerSec: r.stats?.tokensPerSec,
      detail: `${words(script)} palabras, ${probs.length} frase(s) con cifras/fechas inventadas, ${kept} cifra(s) del informe usadas${probs[0] ? ` — p. ej. «${probs[0].sentence.slice(0, 70)}»` : ""}`
    };
  });

  // 3) revisión: el modelo recibe un guion con errores y la lista de lo que no cuadra
  const BAD =
    "El IBEX 35 subió un 1 % el 4 de diciembre, mientras CaixaBank cayó un 6 %. Indra cotiza a 65,96 € tras subir un 2,1 % el 30 de noviembre. Tras las elecciones de 2023 el IBEX 35 cayó un 0,3 % en la sesión. El 13 de octubre CaixaBank perdió un 0,84 %.";
  await time("revisión de un guion con errores", async () => {
    const issues = scriptProblems(BAD, PROBLEM_OPTS).map((p) => `${p.reason}: «${p.sentence}»`);
    const r = await fixScriptWithOllama(
      { title: "Bolsa y elecciones", content: REPORT, url: "https://dossier.local/bench", language: "es" },
      BAD,
      issues,
      {
        ...base,
        targetLanguage: "es",
        timeoutMs: o.timeoutMs,
        hint: "Usa SOLO las cifras y fechas del informe; si una frase señalada no se puede respaldar, quítala."
      }
    );
    const left = scriptProblems(r.script, PROBLEM_OPTS);
    const keeps = /65,96/.test(r.script) && /2,1/.test(r.script);
    return {
      ok: left.length === 0 && keeps,
      detail: `${issues.length} problema(s) señalados → ${left.length} sin corregir; conserva lo correcto: ${keeps ? "sí" : "no"}`
    };
  });

  const passed = tasks.filter((t) => t.ok).length;
  return { model: o.model, tasks, totalMs: tasks.reduce((a, t) => a + t.ms, 0), passed };
}

export function formatReport(r: BenchReport): string {
  const rows = r.tasks.map(
    (t) =>
      `${t.ok ? "✓" : "✗"} ${t.name.padEnd(44)} ${String(t.ms).padStart(7)} ms${t.tokensPerSec ? `  ${t.tokensPerSec} tok/s` : ""}  ${t.detail}`
  );
  return [
    `Modelo: ${r.model}`,
    ...rows,
    `Resultado: ${r.passed}/${r.tasks.length} tareas correctas · ${(r.totalMs / 1000).toFixed(1)} s en total`
  ].join("\n");
}
