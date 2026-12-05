import { describe, expect, it } from "vitest";
import { DossierData } from "@cms/contracts";
import { INSTRUMENTS, type SeriesFull } from "@cms/market";
import { buildDossier } from "../src/index.js";

/** Series sintéticas con un salto el 14-jul; el texto lleva frases larguísimas y fuentes largas: el dossier TIENE que seguir cumpliendo el contrato. */
function series(id: string): SeriesFull {
  const ins = INSTRUMENTS.find((x) => x.id === id)!;
  const dates: string[] = [];
  const closes: number[] = [];
  for (let t = Date.parse("2026-01-05"); t <= Date.parse("2026-12-04"); t += 86400000) {
    const d = new Date(t);
    if ([0, 6].includes(d.getUTCDay())) continue;
    const iso = d.toISOString().slice(0, 10);
    dates.push(iso);
    closes.push(iso === "2026-07-14" ? 45.3 : iso > "2026-07-14" ? 46 : 30);
  }
  return {
    id,
    ticker: ins.ticker,
    name: ins.name,
    kind: ins.kind,
    currency: ins.currency,
    mark: ins.mark,
    symbol: ins.symbol,
    provider: ins.provider,
    source: "Yahoo Finance",
    dates,
    closes,
    asOf: dates[dates.length - 1]!
  };
}
const long = (n: number) => "palabra ".repeat(n);

describe("el dossier siempre cumple el contrato", () => {
  for (const id of ["IBEX", "EURUSD", "BTC", "NVDA", "IDR"]) {
    it(`${id}: frases de 1.500 caracteres, fuente y URL enormes`, () => {
      const i = INSTRUMENTS.find((x) => x.id === id)!;
      const alias = i.aliases[0]!;
      const hit = {
        title: `${alias} se dispara ${long(30)}`,
        url: `https://e.example/${"a".repeat(480)}`,
        source: "F".repeat(300),
        published: "Tue, 14 Jul 2026 21:00:00 GMT",
        text: `El 14 de julio, ${alias} se disparó un 51 % en bolsa ${long(200)}. ${alias} cotiza a 46 $ ${long(150)}. ${alias} acumula un alza del 22% desde el 14 de julio ${long(120)}.`
      };
      const d = buildDossier({
        topic: "t".repeat(300),
        hits: [hit, { ...hit, url: "https://e.example/b" }],
        series: new Map([[id, series(id)]]),
        now: new Date("2026-12-05T10:00:00Z"),
        attempted: new Set([id])
      });
      const r = DossierData.safeParse({ ...d, topic: d.topic.slice(0, 200) });
      expect(r.success, r.success ? "" : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true);
    });
  }
});

import { clampDossier } from "../src/index.js";
describe("clampDossier", () => {
  it("40 avisos de 500 caracteres y un veredicto enorme siguen cumpliendo el contrato", () => {
    const i = INSTRUMENTS.find((x) => x.id === "IBEX")!;
    const base = buildDossier({
      topic: "t",
      hits: [],
      series: new Map([["IBEX", series("IBEX")]]),
      now: new Date("2026-12-05T10:00:00Z"),
      attempted: new Set(["IBEX"])
    });
    void i;
    const d = clampDossier({
      ...base,
      warnings: Array.from({ length: 40 }, () => "w".repeat(500)),
      verdict: { text: "v".repeat(900) }
    });
    expect(DossierData.safeParse(d).success).toBe(true);
    expect(d.warnings).toHaveLength(20);
  });
});
