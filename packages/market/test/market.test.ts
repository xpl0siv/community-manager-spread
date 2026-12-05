import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  detectInstrument,
  fetchChart,
  inferRangeDays,
  INSTRUMENTS,
  resolveMarketChart,
  summarize
} from "../src/index.js";

const days = (n: number) =>
  Array.from({ length: n }, (_, k) => new Date(Date.UTC(2026, 10, 1 + k)).toISOString().slice(0, 10));
const kline = (n: number) =>
  Array.from({ length: n }, (_, k) => [Date.UTC(2026, 10, 1 + k), "0", "0", "0", String(100 + k), "0"]);
const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });

describe("detección del instrumento", () => {
  it("elige el más mencionado (título ×3) y no confunde palabras comunes", () => {
    expect(
      detectInstrument(
        "Nvidia se dispara en bolsa tras sus resultados",
        "Nvidia superó previsiones. Apple, en cambio, cae."
      )?.id
    ).toBe("NVDA");
    expect(detectInstrument("El Bitcoin cae un 5 %", "")?.id).toBe("BTC");
    expect(detectInstrument("El oro marca un nuevo máximo", "")?.id).toBe("GLD");
    expect(detectInstrument("El equipo marcó la meta final", "Una meta importante para el club")).toBeUndefined(); // «meta» no es Meta Platforms
    expect(detectInstrument("Resultados trimestrales", "Apple lo mencionó una vez")).toBeUndefined(); // una sola mención en el cuerpo no basta
    expect(detectInstrument("Subida del petróleo", "")?.proxy).toBe("ETF USO"); // se rotula como ETF
  });
  it("todos los alias del catálogo son únicos entre instrumentos", () => {
    const all = INSTRUMENTS.flatMap((i) => i.aliases);
    expect(new Set(all).size).toBe(all.length);
  });
  it("infiere el periodo del texto", () => {
    expect(inferRangeDays("evolución anual del precio")).toBe(250);
    expect(inferRangeDays("esta semana")).toBe(10);
    expect(inferRangeDays("sin periodo")).toBe(30);
  });
});

describe("series reales (proveedores simulados)", () => {
  it("Binance: resume la serie con variación, máximo y mínimo", async () => {
    const c = await fetchChart(
      INSTRUMENTS.find((i) => i.id === "BTC")!,
      30,
      {
        fetch: (async (u: string) => {
          expect(u).toMatch(/data-api\.binance\.vision.*symbol=BTCUSDT.*interval=1d/);
          return json(kline(31));
        }) as unknown as typeof fetch
      }
    );
    expect(c).toMatchObject({
      ticker: "BTC",
      source: "Binance",
      first: 100,
      last: 130,
      changePct: 30,
      high: 130,
      low: 100,
      rangeDays: 30
    });
    expect(c.points).toHaveLength(31);
  });
  it("Twelve Data: ordena de antiguo a reciente y exige clave", async () => {
    const values = days(20)
      .map((d, k) => ({ datetime: d, close: String(50 + k) }))
      .reverse();
    const nv = INSTRUMENTS.find((i) => i.id === "NVDA")!;
    await expect(
      fetchChart(nv, 30, { fetch: (async () => json({ status: "ok", values })) as unknown as typeof fetch })
    ).rejects.toThrow(/TWELVEDATA_API_KEY/);
    const c = await fetchChart(nv, 30, {
      twelveDataKey: "k",
      fetch: (async () => json({ status: "ok", values })) as unknown as typeof fetch
    });
    expect(c.dates[0]! < c.dates.at(-1)!).toBe(true);
    expect(c).toMatchObject({ first: 50, last: 69, source: "Twelve Data" });
  });
  it("rechaza datos no fiables: pocos puntos, valores no positivos o fechas desordenadas", () => {
    const i = INSTRUMENTS[0]!;
    expect(summarize(i, { dates: days(5), closes: [1, 2, 3, 4, 5] }, "x", 30)).toBeUndefined();
    expect(summarize(i, { dates: days(10), closes: [1, 2, 3, 0, 5, 6, 7, 8, 9, 10] }, "x", 30)).toBeUndefined();
    expect(summarize(i, { dates: [...days(9), "2026-10-01"], closes: Array(10).fill(5) }, "x", 30)).toBeUndefined();
  });
  it("limita a 90 puntos en periodos largos", () => {
    const c = summarize(
      INSTRUMENTS[0]!,
      {
        dates: days(300).map((_, k) => new Date(Date.UTC(2025, 0, 1 + k)).toISOString().slice(0, 10)),
        closes: Array.from({ length: 300 }, (_, k) => 10 + k)
      },
      "x",
      250
    )!;
    expect(c.points.length).toBeLessThanOrEqual(90);
    expect(c.last).toBe(309);
  });
  it("caché en disco: la segunda petición no llama a la red; un fallo del proveedor no rompe el vídeo", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "mkt-"));
    let calls = 0;
    const f = (async () => {
      calls++;
      return json(kline(31));
    }) as unknown as typeof fetch;
    const o = { fetch: f, cacheDir: dir };
    expect((await resolveMarketChart("Bitcoin sube", "", o))?.last).toBe(130);
    expect((await resolveMarketChart("Bitcoin sube", "", o))?.last).toBe(130);
    expect(calls).toBe(1);
    const msgs: string[] = [];
    expect(
      await resolveMarketChart("Ethereum cae", "", {
        fetch: (async () => new Response("x", { status: 500 })) as unknown as typeof fetch,
        log: (m) => msgs.push(m)
      })
    ).toBeUndefined();
    expect(msgs[0]).toMatch(/ETH.*HTTP 500/);
    expect(await resolveMarketChart("Sin instrumento conocido", "")).toBeUndefined();
  });
});

describe("marca de la moneda o activo", () => {
  it("cada instrumento lleva icono o glifo, y la serie la conserva", async () => {
    for (const i of INSTRUMENTS) expect(Boolean(i.mark.icon || i.mark.glyph), i.id).toBe(true);
    const btc = await fetchChart(
      INSTRUMENTS.find((i) => i.id === "BTC")!,
      30,
      {
        fetch: (async () => json(kline(31))) as unknown as typeof fetch
      }
    );
    expect(btc.mark).toEqual({ icon: "currency-btc" });
    expect(INSTRUMENTS.find((i) => i.id === "ETH")!.mark).toEqual({ glyph: "ETH" });
    expect(INSTRUMENTS.find((i) => i.id === "EURUSD")!.mark.icon).toBe("currency-eur");
  });
});

describe("Bolsa española (Yahoo Finance, sin clave)", () => {
  const yahooJson = (closes: (number | null)[]) =>
    json({
      chart: {
        result: [
          {
            timestamp: closes.map((_, k) => Math.floor(Date.UTC(2026, 10, 1 + k) / 1000)),
            indicators: { quote: [{ close: closes }] }
          }
        ],
        error: null
      }
    });
  it("el IBEX 35 y sus valores se detectan en un texto en español", () => {
    const text =
      "El Ibex 35 cerró la primera sesión con una leve subida. Endesa e Iberdrola ganan por las nucleares; BBVA y CaixaBank mejoran. El Ibex 35 superó los 19.600 puntos.";
    expect(detectInstrument("Elecciones 2026: impacto en la Bolsa española", text)?.id).toBe("IBEX");
    expect(detectInstrument("Iberdrola sube en bolsa", "")?.id).toBe("IBE");
    expect(INSTRUMENTS.find((i) => i.id === "IBEX")).toMatchObject({
      provider: "yahoo",
      symbol: "^IBEX",
      currency: "EUR"
    });
  });
  it("fetchChart usa Yahoo: descarta los cierres nulos, ordena y rotula la fuente", async () => {
    let url = "";
    const closes = [100, 101, null, 103, 102, 104, 105, 106, 107, 108, 109, 110];
    const c = await fetchChart(
      INSTRUMENTS.find((i) => i.id === "IBEX")!,
      30,
      {
        fetch: (async (u: string) => {
          url = String(u);
          return yahooJson(closes);
        }) as unknown as typeof fetch
      }
    );
    expect(url).toContain("/v8/finance/chart/%5EIBEX?range=3mo&interval=1d");
    expect(c.source).toBe("Yahoo Finance");
    expect(c.points).toHaveLength(11);
    expect(c.last).toBe(110);
    expect(c.currency).toBe("EUR");
  });
  it("si Yahoo limita o devuelve algo inesperado, falla con un motivo claro (el vídeo sale sin gráfico)", async () => {
    const ibex = INSTRUMENTS.find((i) => i.id === "IBEX")!;
    await expect(
      fetchChart(ibex, 30, { fetch: (async () => new Response("", { status: 429 })) as unknown as typeof fetch })
    ).rejects.toThrow(/HTTP 429/);
    await expect(
      fetchChart(ibex, 30, {
        fetch: (async () =>
          json({ chart: { result: null, error: { description: "No data found" } } })) as unknown as typeof fetch
      })
    ).rejects.toThrow(/No data found/);
    const r = await resolveMarketChart("El Ibex 35 sube", "El Ibex 35 cierra al alza", {
      fetch: (async () => new Response("", { status: 429 })) as unknown as typeof fetch
    });
    expect(r).toBeUndefined();
  });
});
