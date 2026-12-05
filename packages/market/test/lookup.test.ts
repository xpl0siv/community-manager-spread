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
