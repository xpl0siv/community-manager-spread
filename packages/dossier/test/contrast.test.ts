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
    expect(none).toEqual({ block: "", checks: [], own: [], aliases: [] });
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

import { omitUnverified, pruneScript, verifiedTextOf } from "../src/index.js";

describe("lo que no se puede contrastar se omite del guion y se sigue", () => {
  const checks = buildChecks(
    [
      { i: INSTRUMENTS.find((x) => x.id === "IBEX")!, s: ibex },
      { i: INSTRUMENTS.find((x) => x.id === "IDR")!, s: indra }
    ],
    [hit]
  );
  const own = [ownData(ibex)];
  const o = {
    verifiedText: verifiedTextOf(checks, own),
    refuted: checks.filter((c) => c.verdict === "wrong").map((c) => c.said),
    aliases: ["ibex 35", "indra"]
  };
  const script =
    "Tras las elecciones, el IBEX 35 cayó un 3,62 % en la sesión. Indra cotiza a 65,96 € y mantiene el impulso. La falta de visibilidad política preocupa a los analistas. El IBEX 35 rozará los 25.000 puntos en diciembre.";
  it("quita la cifra desmentida y la que no consta, y conserva lo confirmado y lo que no lleva cifra de mercado", () => {
    const r = pruneScript(script, o);
    expect(r.script).toContain("Indra cotiza a 65,96 €");
    expect(r.script).toContain("falta de visibilidad política");
    expect(r.script).not.toContain("3,62");
    expect(r.script).not.toContain("25.000");
    expect(r.omitted).toHaveLength(2);
  });
  it("si quedaran menos de 2 frases no toca nada y pide revisión", () => {
    const a = {
      script: "El IBEX 35 cayó un 3,62 %. El IBEX 35 llegará a 25.000 puntos.",
      notes: [],
      reviewReasons: [] as string[]
    };
    expect(omitUnverified(a, o)).toEqual([]);
    expect(a.script).toContain("3,62");
    expect(a.reviewReasons[0]).toMatch(/demasiado corto/);
  });
  it("omitUnverified deja nota de lo omitido y suelta el ancla de las escenas que apuntaban a ello", () => {
    const a = {
      script,
      notes: [] as string[],
      scenes: [{ anchor: "cayó un 3,62" }, { anchor: "Indra cotiza" }] as { anchor?: string | null }[]
    };
    expect(omitUnverified(a, o)).toHaveLength(2);
    expect(a.notes[0]).toMatch(/^Omitido del guion por no poder contrastarse/);
    expect(a.scenes[0]!.anchor).toBeUndefined();
    expect(a.scenes[1]!.anchor).toBe("Indra cotiza");
  });
  it("sin cifras de mercado en el guion no cambia nada", () => {
    const r = pruneScript("El pleno aprobó un carril bici. Las obras empiezan en septiembre.", o);
    expect(r.omitted).toEqual([]);
  });
});

describe("la poda tolera el redondeo del guion", () => {
  const o = {
    verifiedText: "+10,6 % desde el cierre; cierre 19.466,3 puntos; 41,00 $",
    refuted: ["−3,6 %"],
    aliases: ["ibex 35", "nvidia"]
  };
  it("«11 %» por 10,6 %, «19.466 puntos» por 19.466,3 y «41 dólares» por 41,00 se mantienen", () => {
    const sc =
      "NVIDIA sube un 11 % desde entonces. El IBEX 35 cierra en 19.466 puntos. NVIDIA cotiza a 41 dólares. Hay cautela.";
    const r = pruneScript(sc, o);
    expect(r.omitted).toEqual([]);
  });
  it("pero «3,62 %» sigue siendo la cifra desmentida y «0,4 %» no se confunde con 0,04 %", () => {
    expect(
      pruneScript(
        "El IBEX 35 cayó un 3,62 % tras los comicios. Hay cautela entre los inversores por la política. El resto de valores sigue de cerca la situación.",
        o
      ).omitted
    ).toHaveLength(1);
    const o2 = { ...o, verifiedText: "+0,04 %" };
    expect(
      pruneScript(
        "El IBEX 35 sube un 0,4 % en la semana. Hay cautela entre los inversores por la política. El resto de valores sigue de cerca la situación.",
        o2
      ).omitted
    ).toHaveLength(1);
  });
});

import { dossierReady } from "../src/index.js";
describe("dossierReady", () => {
  const t = [{}] as never;
  it("con valor y gancho, o con valor y contraste (la noticia mentía), hay vídeo; sin valor o sin nada, no", () => {
    expect(dossierReady({ tickers: t, hook: { value: "+5 %", text: "", tone: "up" }, checks: [] })).toBe(true);
    expect(dossierReady({ tickers: t, hook: { value: "", text: "", tone: "up" }, checks: [{}] as never })).toBe(true);
    expect(dossierReady({ tickers: t, hook: { value: "", text: "", tone: "up" }, checks: [] })).toBe(false);
    expect(dossierReady({ tickers: [], hook: { value: "+5 %", text: "", tone: "up" }, checks: [{}] as never })).toBe(
      false
    );
  });
});

describe("el contraste nunca bloquea", () => {
  it("si la red no responde, contrastArticle devuelve vacío al llegar al límite de tiempo", async () => {
    const t0 = Date.now();
    const r = await contrastArticle(
      { title: hit.title, content: hit.text, url: hit.url },
      { series: () => new Promise(() => undefined) },
      60
    );
    expect(r.block).toBe("");
    expect(Date.now() - t0).toBeLessThan(1500);
  });
});

import { singleSourceFigures } from "../src/index.js";
describe("cifras que solo da una fuente", () => {
  it("con varias fuentes marca la cifra % que aparece en una sola; con una sola fuente no dice nada", () => {
    const h = [
      { source: "Cinco Días", url: "https://a.example/1", text: "El IBEX cayó un 3,62 % y Indra sube un 5 %." },
      { source: "Expansión", url: "https://b.example/2", text: "Indra se revaloriza un 5 % en la sesión." }
    ];
    const r = singleSourceFigures(h);
    expect(r.map((x) => x.value)).toEqual(["3,62 %"]);
    expect(r[0]).toMatchObject({ source: "Cinco Días", sources: 2 });
    expect(singleSourceFigures([h[0]!])).toEqual([]);
  });
});
