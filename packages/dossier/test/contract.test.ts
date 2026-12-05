import { describe, expect, it } from "vitest";
import { DossierData } from "@cms/contracts";
import { INSTRUMENTS } from "@cms/market";

/** El dossier que sale del análisis tiene que pasar el contrato con CUALQUIER instrumento del catálogo (símbolos como ^IBEX o EUR/USD). */
describe("contrato del dossier con todos los instrumentos del catálogo", () => {
  const base = (i: (typeof INSTRUMENTS)[number]) => ({
    topic: "t",
    kicker: "REPASO · 2026",
    headline: "T",
    hook: { value: "+5 %", text: "en un solo día. ¿Y ahora?", tone: "up" as const },
    tickers: [
      {
        id: i.id,
        ticker: i.ticker,
        name: i.name,
        currency: i.currency,
        kind: i.kind,
        symbol: i.symbol,
        provider: i.provider,
        source: "Yahoo Finance",
        dates: ["2026-01-02", "2026-01-05"],
        points: [10, 11],
        last: 11,
        asOf: "2026-01-05",
        events: [],
        sincePct: 10,
        fromPeakPct: 0
      }
    ],
    checks: [
      {
        kind: "day" as const,
        ticker: i.ticker,
        name: i.name,
        excerpt: "x".repeat(300),
        source: "Cinco Días",
        url: "https://e.example/a",
        said: "−3,6 %",
        real: "+0,04 % el 30 nov (cierre 19.394 puntos)",
        verdict: "wrong" as const
      }
    ],
    own: ["IBEX 35 (IBEX 35, Yahoo Finance): cierre 19.466 puntos (4 dic); +0,4 % en la sesión."],
    balance: [],
    verdict: { text: "v" },
    sources: [],
    asOf: "2026-01-05",
    warnings: []
  });
  it("todos los símbolos del catálogo pasan", () => {
    for (const i of INSTRUMENTS) {
      const r = DossierData.safeParse(base(i));
      expect(r.success, `${i.id} (${i.symbol}): ${r.success ? "" : JSON.stringify(r.error.issues[0])}`).toBe(true);
    }
  });
});
