import { describe, expect, it } from "vitest";
import { INSTRUMENTS, type SeriesFull } from "@cms/market";
import { buildChecks, contrastArticle, contrastBlock, ownData, priceIn } from "../src/index.js";

/** Días laborables de nov-dic 2026 con los cierres dados por fecha (el resto arrastra el anterior con una microvariación). */
function mk(id: string, base: number, fix: Record<string, number>): SeriesFull {
  const ins = INSTRUMENTS.find((x) => x.id === id)!;
  const dates: string[] = [];
  const closes: number[] = [];
  for (let t = Date.parse("2026-10-01"); t <= Date.parse("2026-12-04"); t += 86400000) {
    const d = new Date(t);
    if ([0, 6].includes(d.getUTCDay())) continue;
    const iso = d.toISOString().slice(0, 10);
    dates.push(iso);
    closes.push(fix[iso] ?? (closes[closes.length - 1] ?? base) * 1.0001);
  }
  return {
    id,
    ticker: ins.ticker,
    name: ins.name,
    kind: ins.kind,
    currency: ins.currency,
    mark: ins.mark,
    source: "Yahoo Finance",
    dates,
    closes,
    asOf: dates[dates.length - 1]!
  };
}
const ibex = mk("IBEX", 19000, { "2026-11-27": 19386.3, "2026-11-30": 19394.1, "2026-12-04": 19466.3 });
const indra = mk("IDR", 49, { "2026-11-27": 51.54, "2026-12-04": 65.96 });
const hit = {
  title: "El IBEX 35 tras las elecciones",
  url: "https://e.example/ibex",
  source: "Cinco Días",
  published: "Mon, 30 Nov 2026 20:00:00 GMT",
  text: "El IBEX 35 cayó un 3,62% en la sesión posterior a los comicios por la falta de visibilidad. Indra cotiza a 65,96 € con un alza del 22% desde el anuncio de los resultados electorales. El IBEX 35 cotiza a 19.466 puntos."
};

describe("contraste de las cifras de una noticia con series reales", () => {
  const i = (id: string) => INSTRUMENTS.find((x) => x.id === id)!;
  const checks = buildChecks(
    [
      { i: i("IBEX"), s: ibex },
      { i: i("IDR"), s: indra }
    ],
    [hit]
  );
  it("lee precios y niveles con unidad (€, $, puntos) en formato español", () => {
    expect(priceIn("cotiza a 65,96 € hoy")).toBe(65.96);
    expect(priceIn("se queda en 19.466 puntos")).toBe(19466);
    expect(priceIn("sube un 5 %")).toBeUndefined();
  });
  it("un −3,62 % que la serie desmiente se marca como error con el dato real", () => {
    const c = checks.find((x) => x.ticker === "IBEX 35" && x.kind === "day")!;
    expect(c.verdict).toBe("wrong");
    expect(c.said).toBe("−3,6 %");
    expect(c.real).toMatch(/0,0\d? % el 1 dic|0,0\d? % el 30 nov/);
    expect(c.real).toContain("puntos");
  });
  it("el precio que cuadra con el último cierre se confirma", () => {
    expect(checks.find((x) => x.kind === "price" && x.ticker === "IDR")?.verdict).toBe("ok");
    expect(checks.find((x) => x.kind === "price" && x.ticker === "IBEX 35")?.verdict).toBe("ok");
  });
  it("«alza del 22 % desde…» se compara con la variación real desde esa fecha (más alta: se corrige)", () => {
    const c = checks.find((x) => x.kind === "since" && x.ticker === "IDR")!;
    expect(c.verdict).toBe("wrong");
    expect(c.real).toMatch(/\+2\d,\d %/);
  });
  it("el bloque lista correcciones primero, lo confirmado y datos propios, e indica que manda sobre la noticia", () => {
    const b = contrastBlock(checks, [ownData(ibex)]);
    expect(b).toMatch(/^CONTRASTE DE DATOS/);
    expect(b.indexOf("CORRECCIÓN")).toBeLessThan(b.indexOf("CONFIRMADO"));
    expect(b).toContain("DATO PROPIO IBEX 35");
    expect(b).toContain("no repitas la falsa");
  });
  it("contrastArticle: sin instrumentos o con la serie caída devuelve vacío y no lanza", async () => {
    const none = await contrastArticle(
      { title: "Receta de tortilla", content: "Patatas y huevos. ".repeat(10), url: "https://e.example/r" },
      { series: async () => Promise.reject(new Error("no")) }
    );
    expect(none).toEqual({ block: "", checks: [] });
    const down = await contrastArticle(
      { title: hit.title, content: hit.text, url: hit.url },
      { series: async () => Promise.reject(new Error("sin red")) }
    );
    expect(down.block).toBe("");
  });
  it("contrastArticle con series: añade el bloque con correcciones", async () => {
    const r = await contrastArticle(
      { title: hit.title, content: hit.text, url: hit.url, published: hit.published, source: "Cinco Días" },
      { series: async (x) => (x.id === "IBEX" ? ibex : x.id === "IDR" ? indra : Promise.reject(new Error("no"))) }
    );
    expect(r.block).toContain("CONTRASTE DE DATOS");
    expect(r.checks.some((c) => c.verdict === "ok")).toBe(true);
  });
});
