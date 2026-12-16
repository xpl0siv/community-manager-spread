import { describe, expect, it } from "vitest";
import { depositMention } from "../src/native/domain/deposit.js";
import { buildNativePlan } from "../src/index.js";
import type { N } from "../src/native/domain/plan.js";

const all = (n: N, out: N[] = []): N[] => {
  out.push(n);
  for (const k of n.kids ?? []) all(k, out);
  return out;
};
const SENT =
  "Con 10.000 euros en un depósito a 12 meses al 3,34 % TAE ganarías unos 330 euros brutos, 82,50 euros cada trimestre.";

describe("depósito a plazo descrito en el guion → recreación mes a mes", () => {
  it("lee capital, tipo, plazo, cobros e interés, y solo si cuadran", () => {
    expect(depositMention(SENT)).toEqual({
      capital: 10000,
      rate: 3.34,
      rateLabel: "TAE",
      months: 12,
      payments: 4,
      interest: 330,
      per: 82.5,
      currency: "€"
    });
    // el interés no sale del capital y el tipo: no hay escena (nunca se enseña una cuenta que no cuadra)
    expect(depositMention("Con 10.000 euros en un depósito a 12 meses al 3,34 % ganarías 500 euros.")).toBeUndefined();
    // sin capital o sin plazo tampoco
    expect(depositMention("El depósito paga un 3,34 % TAE.")).toBeUndefined();
    // al vencimiento: un solo cobro y sin importe por cobro
    expect(
      depositMention("Un depósito de 5.000 euros a 12 meses al 3,20 % da 160 euros al vencimiento.")
    ).toMatchObject({
      payments: 1,
      interest: 160
    });
  });

  it("en un vídeo con gráfico, la frase del depósito lleva su escena: meses, monedas a la caja y el contador hasta el total", () => {
    const script = `El euríbor sube y el euríbor arrastra a los depósitos. ${SENT} Y el BCE decide esta semana.`;
    const words = script.split(" ");
    const cues = words.map((text, k) => ({ text, start: k * 0.4, end: k * 0.4 + 0.3 }));
    const points = Array.from({ length: 24 }, (_, k) => 2 + k * 0.05);
    const { plan, result } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "Los depósitos suben",
      script,
      audioPath: "/tmp/a.mp3",
      audioDurationSec: words.length * 0.4 + 0.5,
      category: "economy",
      cues,
      sting: false,
      viral: { hook: false },
      market: {
        ticker: "EURIBOR 12M",
        name: "Euríbor 12 meses",
        currency: "%",
        source: "BCE",
        points,
        dates: points.map(
          (_, k) => `20${25 + Math.floor((k + 11) / 12)}-${String(((k + 11) % 12) + 1).padStart(2, "0")}-28`
        ),
        first: points[0]!,
        last: points.at(-1)!,
        changePct: 57,
        high: points.at(-1)!,
        low: points[0]!,
        asOf: "2026-11-30"
      }
    });
    expect((result as unknown as { sceneLayouts: string[] }).sceneLayouts).toContain("deposit");
    const texts = all(plan.root).map((n) => n.st?.text);
    expect(texts).toContain("DEPÓSITO A 12 MESES");
    expect(texts).toContain("10.000 € al 3,34 % TAE");
    expect(texts.filter((t) => t === "+82,50 €")).toHaveLength(4); // un cobro por trimestre
    for (let m = 1; m <= 12; m++) expect(texts).toContain(String(m));
    // el contador llega al total dicho
    const steps = all(plan.root)
      .filter((n) => n.k === "counter")
      .flatMap((n) => (n.tw ?? []).filter((t) => t.p === "val").map((t) => t.t));
    expect(steps).toEqual(expect.arrayContaining([82.5, 165, 247.5, 330])); // sube a saltos, un cobro cada vez
  });

  it("con escenas del plan, cifras y gráfico, el depósito entra en SU frase (no aplasta el plan) y el director no lo convierte en comparativa", () => {
    const script = `Los depósitos suben. Por el euríbor. El euríbor a 12 meses pasó del 2,27 % al 3,31 %. Renault Bank paga un 3,34 % TAE. Le siguen Finantia, con un 3,30 %, y EBN, con un 3,20 %. Ojo: Finantia exige 50.000 euros. ${SENT} Cuéntalo en los comentarios.`;
    const words = script.split(" ");
    const cues = words.map((text, k) => ({ text, start: k * 0.4, end: k * 0.4 + 0.3 }));
    const points = Array.from({ length: 24 }, (_, k) => 2.08 + k * 0.05);
    const { result } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "Los depósitos suben",
      script,
      audioPath: "/tmp/a.mp3",
      audioDurationSec: words.length * 0.4 + 0.5,
      category: "economy",
      cues,
      sting: false,
      scenes: [
        { anchor: "Los depósitos suben.", layout: "duo", icons: ["bank", "coins"] },
        { anchor: "Ojo: Finantia exige", layout: "hero", icons: ["warning"] }
      ],
      dataPoints: [
        { value: 3.34, unit: "%", label: "Renault Bank" },
        { value: 3.3, unit: "%", label: "Finantia" }
      ],
      market: {
        ticker: "EURIBOR",
        name: "Euríbor",
        currency: "%",
        source: "BCE",
        points,
        dates: points.map((_, k) => `2025-01-${String(k + 1).padStart(2, "0")}`),
        first: points[0]!,
        last: points.at(-1)!,
        changePct: 59,
        high: points.at(-1)!,
        low: points[0]!,
        asOf: "2026-11-30"
      }
    } as never);
    const r = result as unknown as {
      sceneLayouts: string[];
      timeline?: { layout: string; start: number; end: number }[];
    };
    expect(r.sceneLayouts).toContain("deposit");
    // ni una comparativa «50.000 € frente a 10.000 €» (cifras de cosas distintas)
    expect(r.sceneLayouts.filter((l) => l === "compare").length).toBeLessThanOrEqual(1);
  });
});
