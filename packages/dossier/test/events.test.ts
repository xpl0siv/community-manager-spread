import { describe, expect, it } from "vitest";
import { DossierData } from "@cms/contracts";
import { INSTRUMENTS, type SeriesFull } from "@cms/market";
import {
  analyzeTopic,
  buildComparison,
  clampDossier,
  dossierReady,
  reactionAt,
  resolveEventDates,
  type TopicDeps
} from "../src/index.js";

/** IBEX sintético desde 2023: el lunes tras las elecciones del 23-jul-2023 sube +0,6 % y el lunes tras las de 2026 cae −3,6 %. */
function ibex(): SeriesFull {
  const ins = INSTRUMENTS.find((x) => x.id === "IBEX")!;
  const dates: string[] = [];
  const closes: number[] = [];
  for (let t = Date.parse("2023-01-02"); t <= Date.parse("2026-12-04"); t += 86400000) {
    const d = new Date(t);
    if ([0, 6].includes(d.getUTCDay())) continue;
    const iso = d.toISOString().slice(0, 10);
    const prev = closes[closes.length - 1] ?? 10000;
    dates.push(iso);
    closes.push(iso === "2023-07-24" ? prev * 1.006 : iso === "2026-11-30" ? prev * 0.964 : prev * 1.0001);
  }
  return {
    id: "IBEX",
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
    asOf: dates.at(-1)!
  };
}
const wikiHit = (title: string, text: string) => ({
  title,
  url: `https://es.wikipedia.org/wiki/${encodeURIComponent(title)}`,
  source: "Wikipedia",
  content: text
});

describe("fecha de un hecho: sale de las fuentes (por consenso), no del modelo", () => {
  const wiki = async (q: string) =>
    q.includes("2023")
      ? [
          wikiHit(
            "Elecciones generales de España de 2023",
            "Las elecciones generales de España de 2023 se celebraron el 23 de julio de 2023 para elegir las Cortes Generales. Fueron convocadas tras el adelanto electoral."
          )
        ]
      : q.includes("2026")
        ? [
            wikiHit(
              "Elecciones generales de España de 2026",
              "Las elecciones generales de España de 2026 se celebraron el 29 de noviembre de 2026 y dieron un resultado fragmentado."
            )
          ]
        : [];
  const search = async (q: string) =>
    q.includes("2023")
      ? [
          {
            title: "Elecciones 23J",
            url: "https://elpais.example/23j",
            source: "El País",
            summary: "Las elecciones generales del 23 de julio de 2023 dejaron un Parlamento fragmentado."
          }
        ]
      : [];
  it("localiza las dos fechas; con dos fuentes la confianza es alta, con solo Wikipedia es media y avisa", async () => {
    const r = await resolveEventDates(
      [
        { label: "Elecciones generales 2023", query: "fecha elecciones generales España 2023", year: 2023 },
        { label: "Elecciones generales 2026", query: "fecha elecciones generales España 2026", year: 2026 }
      ],
      { search, wiki }
    );
    expect(r[0]).toMatchObject({ date: "2023-07-23", confidence: "alta" });
    expect(r[1]).toMatchObject({ date: "2026-11-29", confidence: "media" });
    expect(r[1]!.note).toMatch(/una fuente/);
  });
  it("no atribuye una fecha de otro año y, sin fuentes, dice que no la encontró", async () => {
    const r = await resolveEventDates([{ label: "Elecciones generales 2023", query: "x 2023", year: 2023 }], {
      search: async () => [
        {
          title: "t",
          url: "https://a.example/x",
          source: "A",
          summary: "Las elecciones generales se celebraron el 10 de noviembre de 2019 en España."
        }
      ]
    });
    expect(r[0]).toMatchObject({ confidence: "ninguna" });
  });
  it("una fuente que falla no impide usar las demás", async () => {
    const r = await resolveEventDates([{ label: "Elecciones generales 2023", query: "x 2023", year: 2023 }], {
      wiki: async () => {
        throw new Error("HTTP 429");
      },
      search
    });
    expect(r[0]!.date).toBe("2023-07-23");
  });
});

describe("reacción del mercado y comparativa", () => {
  const s = ibex();
  it("el domingo electoral reacciona la sesión del lunes siguiente, con 5 y 21 sesiones", () => {
    const r = reactionAt(s, "2023-07-23")!;
    expect(r.sessionDate).toBe("2023-07-24");
    expect(r.dayPct).toBeCloseTo(0.6, 1);
    expect(r.weekPct).toBeDefined();
    expect(reactionAt(s, "2026-11-29")!.dayPct).toBeCloseTo(-3.6, 1);
    expect(reactionAt(s, "2026-12-04")!.monthPct).toBeUndefined(); // faltan sesiones
  });
  it("buildComparison ordena por fecha, avisa de lo que falta y calcula la frase resumen", () => {
    const { comparison, warnings } = buildComparison(
      s,
      [
        {
          label: "Elecciones generales 2026",
          date: "2026-11-29",
          confidence: "media",
          source: "Wikipedia",
          url: "https://es.wikipedia.org/x",
          excerpt: "e",
          note: "Solo una fuente respalda esta fecha"
        },
        {
          label: "Elecciones generales 2023",
          date: "2023-07-23",
          confidence: "alta",
          source: "El País",
          url: "https://e/x",
          excerpt: "e"
        },
        { label: "Elecciones de 1996", confidence: "ninguna", note: "No se encontró su fecha en las fuentes" },
        { label: "Hecho antiguo", date: "2019-01-01", confidence: "alta" }
      ],
      "Bolsa y elecciones"
    );
    expect(comparison!.rows.map((r) => r.label)).toEqual(["Elecciones generales 2023", "Elecciones generales 2026"]);
    expect(comparison!.summary).toMatch(/IBEX 35 — Elecciones generales 2023: \+0,6 %.*2026: −3,6 %/);
    expect(warnings.join(" ")).toMatch(/No se encontró su fecha/);
    expect(warnings.join(" ")).toMatch(/no cubre esa fecha/);
  });
});

describe("tema → informe con modelo local: de «elecciones 2026 respecto a 2023» a un dossier con comparativa", () => {
  const s = ibex();
  const deps: TopicDeps = {
    search: async (q) => [
      {
        title: `Noticias ${q}`,
        url: "https://e.example/n",
        source: "Diario",
        published: "Mon, 30 Nov 2026 20:00:00 GMT",
        content: "El IBEX 35 cayó un 3,6% en la primera sesión tras las elecciones."
      }
    ],
    searchQuery: async () => [],
    read: async (h) => h.content ?? "",
    series: async (i) => (i.id === "IBEX" ? s : Promise.reject(new Error("no"))),
    wiki: async (q) =>
      q.includes("2023")
        ? [
            wikiHit(
              "Elecciones 2023",
              "Las elecciones generales de España se celebraron el 23 de julio de 2023 en todo el país."
            )
          ]
        : [
            wikiHit(
              "Elecciones 2026",
              "Las elecciones generales de España se celebraron el 29 de noviembre de 2026 en todo el país."
            )
          ],
    now: () => new Date("2026-12-05T10:00:00Z")
  };
  const modelPlan = {
    title: "Bolsa española y elecciones: 2026 frente a 2023",
    instruments: ["IBEX 35"],
    compare: true,
    events: [
      { label: "Elecciones generales 2023", query: "fecha elecciones generales España 2023", year: 2023 },
      { label: "Elecciones generales 2026", query: "fecha elecciones generales España 2026", year: 2026 }
    ]
  };
  it("el dossier lleva la comparativa con las fechas de las fuentes y las cifras de la serie, y cumple el contrato", async () => {
    const d = await analyzeTopic(modelPlan.title, deps, { modelPlan });
    expect(d.comparison!.rows.map((r) => [r.label, r.date, r.sessionDate])).toEqual([
      ["Elecciones generales 2023", "2023-07-23", "2023-07-24"],
      ["Elecciones generales 2026", "2026-11-29", "2026-11-30"]
    ]);
    expect(d.comparison!.rows[1]!.dayPct).toBeCloseTo(-3.6, 1);
    expect(dossierReady(d)).toBe(true);
    const r = DossierData.safeParse(clampDossier(d));
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true);
  });
  it("sin plan del modelo el dossier sale como siempre, sin comparativa", async () => {
    const d = await analyzeTopic("IBEX 35 tras las elecciones", deps);
    expect(d.comparison).toBeUndefined();
  });
});
