import { describe, expect, it } from "vitest";
import { formatReport, runBench } from "../src/model-bench.js";

const GOOD_SCRIPT =
  "¿Cómo reacciona la bolsa española a unas elecciones? Tras las de 2023, el IBEX 35 cayó un 0,3 % en la sesión del 24 de julio. En 2026 apenas se movió: un 0,0 % el 30 de noviembre y un 0,4 % en cinco sesiones. Indra cotiza a 65,96 € tras subir un 2,1 % el 30 de noviembre. La falta de visibilidad política pesa en el selectivo. Y tú, ¿qué esperas del mercado?";
const BAD_SCRIPT =
  "El IBEX 35 subió un 1 % el 4 de diciembre, mientras CaixaBank cayó un 6 %. Estos movimientos reflejan la reacción de la bolsa española a las elecciones generales de 2026, con un nivel de incertidumbre que nadie esperaba en los mercados. El 13 de octubre CaixaBank perdió un 0,84 % y el índice acumula una recuperación notable durante las últimas semanas del año.";

/** Un «modelo» simulado: responde según la tarea (plan / guion / revisión) y se comporta bien o mal. */
const fakeModel = (behaviour: "good" | "bad") =>
  (async (_u: unknown, init: RequestInit) => {
    const b = JSON.parse(String(init.body)) as { messages: { content: string }[] };
    const sys = b.messages[0]!.content;
    let content: string;
    if (/documentación financiera/.test(sys))
      content = JSON.stringify({
        title: "Bolsa y elecciones",
        queries: ["ibex 35 elecciones", "bolsa elecciones comparativa"],
        instruments: ["IBEX 35"],
        events: /elecciones 2026/.test(b.messages[1]!.content)
          ? [
              { label: "Elecciones 2023", query: "fecha elecciones 2023", year: 2023 },
              { label: "Elecciones 2026", query: "fecha elecciones 2026", year: 2026 }
            ]
          : [],
        compare: false
      });
    else if (/editor de guiones/.test(sys)) content = behaviour === "good" ? GOOD_SCRIPT : BAD_SCRIPT;
    else content = behaviour === "good" ? GOOD_SCRIPT : BAD_SCRIPT;
    return new Response(JSON.stringify({ message: { content }, eval_count: 200, eval_duration: 4e9 }));
  }) as unknown as typeof fetch;

describe("banco de pruebas de modelos (tareas reales, comprobaciones deterministas)", () => {
  const o = { baseUrl: "http://127.0.0.1:11434", model: "modelo-x" };
  it("un modelo que respeta el informe pasa todas las tareas", async () => {
    const r = await runBench({ ...o, fetch: fakeModel("good") });
    expect(r.tasks.map((t) => t.ok)).toEqual([true, true, true, true, true]);
    expect(r.passed).toBe(5);
    const g = r.tasks.find((t) => t.name.startsWith("guion"))!;
    expect(g.detail).toMatch(/0 frase\(s\) con cifras\/fechas inventadas/);
    expect(g.tokensPerSec).toBe(50);
  });
  it("uno que inventa cifras y fechas (1 %, CaixaBank 6 %, 13 de octubre) suspende guion y revisión, y lo dice", async () => {
    const r = await runBench({ ...o, fetch: fakeModel("bad") });
    const g = r.tasks.find((t) => t.name.startsWith("guion"))!;
    expect(g.ok).toBe(false);
    expect(g.detail).toMatch(/[1-9]\d* frase\(s\) con cifras\/fechas inventadas/);
    expect(r.tasks.find((t) => t.name.startsWith("revisión"))!.ok).toBe(false);
    expect(formatReport(r)).toMatch(/✗ guion desde el informe/);
  });
  it("si el modelo no responde, cada tarea falla con su motivo y el banco no lanza", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const r = await runBench({ ...o, fetch: down });
    expect(r.passed).toBe(0);
    expect(r.tasks.every((t) => t.detail.length > 0)).toBe(true);
  });
});
