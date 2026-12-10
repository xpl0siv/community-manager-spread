import { describe, expect, it } from "vitest";
import { lookupInstrument, matchQuote, normName } from "../src/index.js";

const q = (symbol: string, shortname: string, longname?: string, quoteType = "EQUITY") => ({
  symbol,
  shortname,
  longname,
  quoteType
});

describe("búsqueda estricta de instrumentos fuera del catálogo", () => {
  it("normaliza nombres sin formas societarias ni tildes", () => {
    expect(normName("Acciona, S.A.")).toBe("acciona");
    expect(normName("Fluidra SA")).toBe("fluidra");
  });
  it("solo acepta una acción cuyo nombre EMPIEZA por lo citado (palabra completa)", () => {
    expect(matchQuote("Indra", [q("IDR.MC", "INDRA", "Indra Sistemas, S.A.")])?.symbol).toBe("IDR.MC");
    expect(
      matchQuote("Bolsa", [q("BME.MC", "BOLSAS Y MERC.ESPANOLES", "Bolsas y Mercados Españoles")])
    ).toBeUndefined();
    expect(matchQuote("Ind", [q("IDR.MC", "INDRA", "Indra Sistemas")])).toBeUndefined(); // demasiado corto
    expect(
      matchQuote("Acciona", [q("ANA.MC", "ACCIONA", "Acciona, S.A."), q("ANE.MC", "ACCIONA ENERGIA")])?.symbol
    ).toBe("ANA.MC");
  });
  it("descarta lo que no es una acción o tiene un símbolo raro y prefiere Madrid", () => {
    expect(matchQuote("Acciona", [q("ANA.MC", "ACCIONA", undefined, "ETF")])).toBeUndefined();
    expect(matchQuote("Acciona", [q("a b", "ACCIONA")])).toBeUndefined();
    expect(matchQuote("Fluidra", [q("FLUD", "FLUIDRA"), q("FDR.MC", "FLUIDRA SA")])?.symbol).toBe("FDR.MC");
  });
  it("lookupInstrument construye el instrumento Yahoo y devuelve undefined ante error o sin coincidencia", async () => {
    const ok = (async () =>
      new Response(JSON.stringify({ quotes: [q("FDR.MC", "FLUIDRA SA")] }), {
        status: 200
      })) as unknown as typeof fetch;
    const i = await lookupInstrument("Fluidra", { fetch: ok });
    expect(i).toMatchObject({ id: "FDR.MC", ticker: "FDR", provider: "yahoo", symbol: "FDR.MC", kind: "stock" });
    const bad = (async () => new Response("", { status: 429 })) as unknown as typeof fetch;
    expect(await lookupInstrument("Fluidra", { fetch: bad })).toBeUndefined();
  });
});

import { companyMentions, resolveMarketChart } from "../src/index.js";

describe("empresas cotizadas citadas en la noticia", () => {
  it("extrae el protagonista de un movimiento en bolsa y solo si el texto habla de bolsa", () => {
    expect(companyMentions("Fluidra cae un 8 % en bolsa", "")).toEqual(["Fluidra"]);
    expect(
      companyMentions("Noticia", "Los inversores castigan las acciones de Indra Sistemas tras las cuentas.")
    ).toEqual(["Indra Sistemas"]);
    expect(companyMentions("María sube las escaleras", "Una persona cae al suelo")).toEqual([]); // sin bolsa
  });
  it("resolveMarketChart busca la empresa en Yahoo y grafica su serie real; sin coincidencia, nada", async () => {
    const t0 = Date.UTC(2026, 0, 5);
    const closes = [
      10, 11, 12.4, 11.8, 10.9, 9.7, 9.1, 9.4, 9.0, 8.8, 9.2, 8.9, 8.6, 8.7, 8.5, 8.4, 8.6, 8.3, 8.1, 8.2
    ];
    const calls: string[] = [];
    const f = (async (url: string) => {
      calls.push(String(url));
      if (String(url).includes("/v1/finance/search"))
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
    const c = await resolveMarketChart("Fluidra cae en bolsa", "Las acciones de Fluidra se hunden tras resultados.", {
      fetch: f
    });
    expect(c?.ticker).toBe("FDR");
    expect(c?.high).toBe(12.4);
    expect(c?.low).toBe(8.1);
    expect(c!.changePct).toBeLessThan(0);
    const none = (async () => new Response(JSON.stringify({ quotes: [] }), { status: 200 })) as unknown as typeof fetch;
    expect(await resolveMarketChart("Fluidra cae en bolsa", "acciones de Fluidra", { fetch: none })).toBeUndefined();
    expect(calls.some((u) => u.includes("search"))).toBe(true);
  });
});
