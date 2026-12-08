import { describe, expect, it } from "vitest";
import { reviewScript, type ReviewAnalysis } from "../src/script-review.js";

const source = {
  url: "https://e.example/n",
  title: "El paro juvenil baja un 11,9 %",
  content:
    "El paro juvenil cayó un 11,9 % en el último año según el INE. Los expertos piden mejorar la calidad del empleo en España."
};
const GOOD =
  "El paro juvenil cayó un 11,9 % en el último año. Según el INE, es el mejor dato en mucho tiempo. Los expertos piden mejorar la calidad del empleo en España.";
const BAD =
  "Mejora el empleo joven en España este año. Según el INE el paro juvenil cayó un 11,9 % en el último año. Los expertos piden mejorar la calidad del empleo en España.";

describe("revisión del guion: el gancho cumple la promesa del titular", () => {
  it("un gancho que no dice la cifra del titular vuelve al modelo con el aviso y se acepta la reescritura", async () => {
    const seen: string[][] = [];
    const a: ReviewAnalysis = { script: BAD, title: "El paro juvenil baja un 11,9 %" };
    const r = await reviewScript(a, {
      source,
      rewrite: async (_s, warnings) => {
        seen.push(warnings);
        return GOOD;
      }
    });
    expect(seen[0]!.some((w) => w.startsWith("Gancho: el titular promete la cifra 11.9"))).toBe(true);
    expect(r.rewritten).toBe(true);
    expect(a.script).toBe(GOOD);
    expect(r.rounds).toBe(1); // a la segunda ronda ya no hay avisos
  });
  it("si el gancho ya cumple, no se llama al modelo", async () => {
    let calls = 0;
    const a: ReviewAnalysis = { script: GOOD, title: "El paro juvenil baja un 11,9 %" };
    const r = await reviewScript(a, {
      source,
      rewrite: async () => {
        calls++;
        return GOOD;
      }
    });
    expect(calls).toBe(0);
    expect(r.rewritten).toBe(false);
  });
  it("sin titular no se comprueba el gancho y sin modelo nunca bloquea (el guion se queda como está)", async () => {
    const a: ReviewAnalysis = { script: BAD };
    const r = await reviewScript(a, { source });
    expect(a.script).toBe(BAD);
    expect(r.rewritten).toBe(false);
    const b: ReviewAnalysis = { script: BAD, title: "El paro juvenil baja un 11,9 %" };
    await reviewScript(b, { source }); // sin `rewrite`
    expect(b.script).toBe(BAD);
  });
});
