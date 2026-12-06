import { describe, expect, it } from "vitest";
import { planTopic, stripThink, thinkField } from "../src/index.js";

describe("modelos con razonamiento (thinking)", () => {
  it("OLLAMA_THINK: off → think:false, on → think:true, auto/vacío → no se envía nada", () => {
    expect(thinkField({ OLLAMA_THINK: "off" })).toEqual({ think: false });
    expect(thinkField({ OLLAMA_THINK: "FALSE" })).toEqual({ think: false });
    expect(thinkField({ OLLAMA_THINK: "on" })).toEqual({ think: true });
    expect(thinkField({ OLLAMA_THINK: "auto" })).toEqual({});
    expect(thinkField({})).toEqual({});
  });
  it("quita el razonamiento embebido: bloque completo, </think> suelto o <think> sin cerrar", () => {
    expect(stripThink("<think>pienso…\nmás</think>\nEl guion final.")).toBe("El guion final.");
    expect(stripThink("razonamiento sin etiqueta de apertura</think>Respuesta")).toBe("Respuesta");
    expect(stripThink("Texto normal sin etiquetas.")).toBe("Texto normal sin etiquetas.");
    expect(stripThink("<think>se cortó sin cerrar")).toBe("");
    expect(stripThink('<think>a</think>{"title":"x"}')).toBe('{"title":"x"}');
  });
  it("el plan de búsqueda sobrevive a un modelo que antepone su razonamiento y respeta OLLAMA_THINK", async () => {
    const plan = {
      title: "Bolsa y elecciones",
      queries: ["ibex 35 elecciones"],
      instruments: ["IBEX 35"],
      events: [],
      compare: false
    };
    let body: { think?: boolean } = {};
    const f = (async (_u: unknown, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({ message: { content: `<think>veamos qué buscar…</think>${JSON.stringify(plan)}` } })
      );
    }) as unknown as typeof fetch;
    process.env.OLLAMA_THINK = "off";
    try {
      const r = await planTopic("bolsa y elecciones", { baseUrl: "http://127.0.0.1:11434", model: "m", fetch: f });
      expect(r.plan?.title).toBe("Bolsa y elecciones");
      expect(body.think).toBe(false);
    } finally {
      delete process.env.OLLAMA_THINK;
    }
  });
});
