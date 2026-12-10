import { describe, expect, it } from "vitest";
import { crossCheckLast, relDiff, resolveMarketChart, twelveSymbol } from "../src/index.js";

const q = (symbol: string, shortname: string) => ({ symbol, shortname, quoteType: "EQUITY" });
const closes = [10, 11, 12.4, 11.8, 10.9, 9.7, 9.1, 9.4, 9.0, 8.8, 9.2, 8.9, 8.6, 8.7, 8.5, 8.4, 8.6, 8.3, 8.1, 8.2];
const t0 = Date.UTC(2026, 0, 5);
const dates = closes.map((_, k) => new Date(t0 + k * 86_400_000).toISOString().slice(0, 10));
const last = dates.at(-1)!;
const mk = (twelve: () => Response) =>
  (async (url: string) => {
    const u = String(url);
    if (u.includes("twelvedata")) return twelve();
    if (u.includes("/v1/finance/search"))
      return new Response(JSON.stringify({ quotes: [q("FDR.MC", "FLUIDRA SA")] }), { status: 200 });
    return new Response(
      JSON.stringify({
        chart: {
          result: [
            {
              meta: { currency: "EUR" },
              timestamp: closes.map((_, k) => Math.floor((t0 + k * 86_400_000) / 1000)),
              indicators: { quote: [{ close: closes }] }
            }
          ]
        }
      }),
      { status: 200 }
    );
  }) as unknown as typeof fetch;
const td = (close: number, date = last) =>
  new Response(JSON.stringify({ values: [{ datetime: date, close: String(close) }] }), { status: 200 });
const run = (f: typeof fetch, key = "k") =>
  resolveMarketChart("Fluidra cae en bolsa", "Las acciones de Fluidra se hunden.", { fetch: f, twelveDataKey: key });

describe("contraste con una segunda fuente", () => {
  it("diferencia relativa y símbolos de Twelve Data", () => {
    expect(relDiff(100, 101)).toBeCloseTo(0.0099, 3);
    expect(relDiff(0, 1)).toBe(Infinity);
    expect(twelveSymbol("TEF.MC")).toEqual({ symbol: "TEF", exchange: "BME" });
    expect(twelveSymbol("AAPL")).toEqual({ symbol: "AAPL" });
    expect(twelveSymbol("TEF.L")).toBeUndefined();
  });
  it("coinciden → gráfico marcado «ok»; difieren > 1,5 % → sin gráfico", async () => {
    expect((await run(mk(() => td(8.25))))?.crossCheck).toBe("ok");
    expect(await run(mk(() => td(9.5)))).toBeUndefined();
  });
  it("segunda fuente caída, sin esa fecha, sin clave o sin cobertura → se mantiene «sin contrastar»", async () => {
    expect((await run(mk(() => new Response("", { status: 429 }))))?.crossCheck).toBe("unavailable");
    expect((await run(mk(() => td(8.2, "2020-01-01"))))?.crossCheck).toBe("unavailable");
    expect(
      (
        await run(
          mk(() => td(8.2)),
          ""
        )
      )?.crossCheck
    ).toBe("unavailable");
    const plan = () => new Response(JSON.stringify({ status: "error", message: "requires Pro plan" }), { status: 200 });
    expect((await run(mk(plan)))?.crossCheck).toBe("unavailable");
  });
  it("crossCheckLast sin símbolo válido no llama a nadie", async () => {
    const r = await crossCheckLast({ symbol: "X.L" }, { date: last, close: 1 }, { key: "k" });
    expect(r.status).toBe("unavailable");
  });
});
