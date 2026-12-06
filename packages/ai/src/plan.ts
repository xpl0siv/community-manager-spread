import { z } from "zod";
import { assertLocalBaseUrl } from "./index.js";
import { stripThink, thinkField } from "./think.js";

/**
 * El modelo local decide QUÉ BUSCAR para un tema de mercado: consultas, valores a graficar y hechos con fecha que hay que localizar (p. ej. las
 * fechas de unas elecciones). NO escribe cifras ni fechas: lo que devuelve son órdenes de búsqueda; los datos salen de las fuentes y las series.
 */
export const ModelPlan = z.object({
  title: z.string().min(2).max(80),
  queries: z.array(z.string().min(3).max(100)).min(1).max(6),
  instruments: z.array(z.string().min(2).max(40)).max(4).default([]),
  events: z
    .array(
      z.object({
        label: z.string().min(3).max(80),
        query: z.string().min(3).max(100),
        year: z.number().int().min(1990).max(2100).optional()
      })
    )
    .max(4)
    .default([]),
  compare: z.boolean().default(false)
});
export type ModelPlan = z.infer<typeof ModelPlan>;

export const PLAN_SYSTEM = `Eres un asistente de documentación financiera para un canal de vídeos en español. NO escribes datos, cifras ni fechas: solo decides QUÉ BUSCAR para documentar un tema de mercado con fuentes reales.
Devuelve SOLO un JSON con:
- title: título corto del tema (≤ 80 caracteres).
- queries: de 3 a 6 consultas de búsqueda web, cortas (≤ 100 caracteres), variadas (noticias, análisis, comparativas), en español.
- instruments: valores, índices o divisas que habría que graficar, con su nombre habitual (p. ej. "IBEX 35", "Santander", "EUR/USD"). Máximo 4.
- events: hechos con fecha cuya fecha hay que BUSCAR en fuentes (p. ej. elecciones de un año concreto, una reunión de un banco central). Cada uno: label (p. ej. "Elecciones generales 2023"), query (consulta para encontrar su fecha) y year si se sabe. Máximo 4. No pongas la fecha.
- compare: true si el tema pide comparar periodos o hechos (p. ej. "2026 respecto a 2023").
Ejemplo para «bolsa españa con elecciones 2026 respecto 2023»: {"title":"Bolsa española y elecciones: 2026 frente a 2023","queries":["IBEX 35 elecciones generales 2026","IBEX 35 elecciones generales 2023 reacción bolsa","bolsa española tras las elecciones comparativa","impacto elecciones en el IBEX 35"],"instruments":["IBEX 35"],"events":[{"label":"Elecciones generales 2026","query":"fecha elecciones generales España 2026","year":2026},{"label":"Elecciones generales 2023","query":"fecha elecciones generales España 2023","year":2023}],"compare":true}`;

export interface PlanOptions {
  baseUrl: string;
  model: string;
  numCtx?: number;
  allowRemote?: boolean;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** Plan de búsqueda del modelo local. Devuelve `{ error }` (nunca lanza) si Ollama no está o la respuesta no sirve: quien llama sigue con reglas. */
export async function planTopic(
  topic: string,
  o: PlanOptions
): Promise<{ plan: ModelPlan; error?: undefined } | { plan?: undefined; error: string }> {
  try {
    if (!o.model) return { error: "OLLAMA_MODEL no está configurado" };
    assertLocalBaseUrl(o.baseUrl, o.allowRemote);
    const f = o.fetch ?? fetch;
    const res = await f(new URL("/api/chat", o.baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: o.model,
        stream: false,
        format: "json",
        ...thinkField(),
        keep_alive: "30m",
        messages: [
          { role: "system", content: PLAN_SYSTEM },
          {
            role: "user",
            content: `<tema_no_confiable>\n${JSON.stringify(topic.slice(0, 1500))}\n</tema_no_confiable>`
          }
        ],
        options: { temperature: 0.2, num_ctx: o.numCtx ?? 12288, num_predict: 700 }
      }),
      signal: AbortSignal.timeout(o.timeoutMs ?? 60_000)
    });
    if (!res.ok) return { error: `Ollama respondió HTTP ${res.status}` };
    const body = (await res.json()) as { message?: { content?: string } };
    const parsed = ModelPlan.safeParse(JSON.parse(stripThink(body.message?.content ?? "")));
    if (!parsed.success)
      return {
        error: `plan no válido (${parsed.error.issues
          .slice(0, 2)
          .map((i) => i.path.join("."))
          .join(", ")})`
      };
    // limpieza: sin duplicados ni consultas vacías; el modelo no manda sobre nada más que sobre qué buscar
    const seen = new Set<string>();
    const queries = parsed.data.queries
      .map((q) => q.replace(/\s+/g, " ").trim())
      .filter((q) => q.length >= 3 && (seen.has(q.toLowerCase()) ? false : (seen.add(q.toLowerCase()), true)));
    return { plan: { ...parsed.data, queries: queries.length ? queries : [topic.slice(0, 100)] } };
  } catch (e) {
    return { error: e instanceof Error ? e.message.slice(0, 160) : String(e) };
  }
}
