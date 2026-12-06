import { describe, expect, it } from "vitest";
import { INSTRUMENTS, type SeriesFull } from "@cms/market";
import { buildChecks, eventsFor, mentionsOf, resolveEventDates, type DossierHit } from "../src/index.js";

/** Casos reales del primer uso: frases de noticias que mezclaban otros años, cifras sin movimiento, objetivos y tolerancias demasiado laxas. */
function mk(id: string, fix: Record<string, number>, base: number): SeriesFull {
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
    asOf: dates.at(-1)!
  };
}
const hit = (text: string, published = "Tue, 24 Nov 2026 20:00:00 GMT"): DossierHit => ({
  title: "t",
  url: "https://e.example/a",
  source: "Revista Capital",
  published,
  text
});
const i = (id: string) => INSTRUMENTS.find((x) => x.id === id)!;

describe("hechos de mercado: no confundir historia, opiniones ni objetivos con el hecho de hoy", () => {
  const ibex = mk(
    "IBEX",
    { "2026-11-23": 19200, "2026-11-24": 19016, "2026-11-25": 18636, "2026-12-04": 19466.3 },
    19000
  );
  it("una frase sobre elecciones de OTROS años no se fecha con el día de la noticia", () => {
    const h = hit(
      "El Ibex 35 perdió un 0,29% tras las elecciones de julio de 2023 y un 0,06% después de las de noviembre de 2019."
    );
    expect(mentionsOf(i("IBEX"), [h])).toEqual([]);
    expect(buildChecks([{ i: i("IBEX"), s: ibex }], [h]).filter((c) => c.kind !== "price")).toEqual([]);
  });
  it("sin cifra, una mención solo es hecho si la frase habla de un movimiento (no «podría pasar factura»)", () => {
    const slr = mk("SLR", { "2026-11-25": 13, "2026-11-26": 14 }, 13); // +7,7 % ese día
    const calm = hit("Un menor respaldo a las renovables podría pasar factura a compañías como Solaria o a Enagás.");
    expect(eventsFor(slr, mentionsOf(i("SLR"), [calm]))).toEqual([]);
    const move = hit("Solaria se dispara en bolsa tras la noticia.", "Thu, 26 Nov 2026 20:00:00 GMT");
    expect(eventsFor(slr, mentionsOf(i("SLR"), [move])).map((e) => e.verified)).toEqual([true]);
  });
  it("tolerancia estricta: −1,0 % frente a −1,97 % real, o +4 % frente a +5 %, ya no se «confirman»", () => {
    const tef = mk("TEF", { "2026-11-27": 3.45, "2026-11-30": 3.38 }, 3.45);
    const c = buildChecks([{ i: i("TEF"), s: tef }], [hit("Telefónica cae un 1% el 30 de noviembre en bolsa.")]);
    expect(c.find((x) => x.kind === "day")?.verdict).toBe("wrong");
    const idr = mk("IDR", { "2026-11-25": 54, "2026-11-26": 56.7 }, 54);
    const c2 = buildChecks([{ i: i("IDR"), s: idr }], [hit("Indra sube un 4% el 26 de noviembre en bolsa.")]);
    expect(c2.find((x) => x.kind === "day")?.verdict).toBe("wrong");
    const ok = buildChecks([{ i: i("IDR"), s: idr }], [hit("Indra sube un 5% el 26 de noviembre en bolsa.")]);
    expect(ok.find((x) => x.kind === "day")?.verdict).toBe("ok");
  });
  it("un objetivo («podría llegar a 20.000 puntos») no se «corrige» como si fuera el precio", () => {
    const c = buildChecks(
      [{ i: i("IBEX"), s: ibex }],
      [hit("El Ibex 35 podría llegar a 20.000 puntos a final de año.")]
    );
    expect(c.filter((x) => x.kind === "price")).toEqual([]);
    const price = buildChecks([{ i: i("IBEX"), s: ibex }], [hit("El Ibex 35 cotiza a 20.000 puntos.")]);
    expect(price.find((x) => x.kind === "price")?.verdict).toBe("wrong");
  });
});

describe("fecha de un hecho: el año tiene que estar en la frase", () => {
  it("«el 29 de noviembre» sin año no se atribuye a las elecciones de 2023", async () => {
    const r = await resolveEventDates([{ label: "Elecciones generales 2023", query: "q", year: 2023 }], {
      search: async () => [
        {
          title: "t",
          url: "https://a.example/1",
          source: "A",
          content: "Las elecciones generales se celebraron el 29 de noviembre y dejaron un Parlamento fragmentado."
        },
        {
          title: "t",
          url: "https://b.example/2",
          source: "B",
          content: "Las elecciones generales de 2023 se celebraron el 23 de julio de 2023 en toda España."
        }
      ]
    });
    expect(r[0]).toMatchObject({ date: "2023-07-23" });
    expect(r[0]!.note ?? "").not.toMatch(/discrepantes/);
  });
});

import { pruneScript, scriptProblems, verifiedDatesOfDossier, verifiedTextOfDossier } from "../src/index.js";
describe("el guion de la primera prueba real, revisado", () => {
  const dossier = {
    asOf: "2026-12-04",
    hook: { value: "+2 %" },
    own: ["IBEX 35 (IBEX 35, Yahoo Finance): cierre 19.466 puntos (4 dic); +0,0 % en la sesión; +0,4 % en 5 sesiones."],
    checks: [
      {
        kind: "day",
        ticker: "IBEX 35",
        name: "IBEX 35",
        excerpt: "x",
        source: "s",
        url: "u",
        said: "−5,2 %",
        real: "−2,00 % el 25 nov (cierre 18.636 puntos)",
        verdict: "wrong" as const,
        date: "2026-11-25"
      }
    ],
    tickers: [
      {
        asOf: "2026-12-04",
        last: 65.96,
        sincePct: 22,
        fromPeakPct: 0,
        events: [{ date: "2026-11-30", dayMovePct: 2.06 }]
      }
    ],
    comparison: {
      rows: [
        { date: "2026-11-29", sessionDate: "2026-11-30", dayPct: 0.04, weekPct: 0.41 },
        { date: "2023-07-23", sessionDate: "2023-07-24", dayPct: -0.29, weekPct: 1.19, monthPct: -3.23 }
      ]
    },
    sources: [{ published: "2026-11-30" }]
  };
  const o = {
    verifiedText: verifiedTextOfDossier(dossier as never),
    refuted: ["−5,2 %"],
    aliases: ["IBEX 35", "Indra", "Solaria", "CaixaBank"],
    anyFigure: true,
    allowedDates: verifiedDatesOfDossier(dossier as never),
    year: 2026
  };
  const script =
    "El IBEX 35 subió un 1% el 4 de diciembre, mientras que CaixaBank cayó un 6%. Según datos reales, el IBEX 35 registró una caída del 0,3% el día de las elecciones de 2023. El 13 de octubre, CaixaBank registró una caída del 0,84%, no del 4% como se informó. Indra subió un 2,06% el 30 de noviembre. Tras las elecciones de 2026 el IBEX 35 apenas se movió: 0,04% en la sesión y 0,4% en cinco sesiones.";
  it("detecta lo inventado (1 %, 6 %, fecha de octubre, 4 %), y respeta lo que sí está en el informe (0,29, 0,04, 2,06, 0,4)", () => {
    const p = scriptProblems(script, o);
    const bad = p.map((x) => x.sentence);
    expect(bad.some((s) => s.startsWith("El IBEX 35 subió un 1%"))).toBe(true);
    expect(bad.some((s) => s.startsWith("El 13 de octubre"))).toBe(true);
    expect(bad.some((s) => s.startsWith("Indra subió un 2,06%"))).toBe(false);
    expect(bad.some((s) => s.startsWith("Tras las elecciones de 2026"))).toBe(false);
    expect(bad.some((s) => s.startsWith("Según datos reales"))).toBe(false); // −0,29 % de 2023 sí está en la comparativa
  });
  it("la poda final deja un guion con solo lo contrastado", () => {
    const r = pruneScript(script, o);
    expect(r.script).toContain("Indra subió un 2,06%");
    expect(r.script).toContain("Tras las elecciones de 2026");
    expect(r.script).not.toContain("CaixaBank");
    expect(r.omitted.length).toBe(2);
  });
});

describe("fechas del guion sin año", () => {
  it("«el 24 de julio» (de unas elecciones de 2023) vale si ese día figura en los datos; «el 13 de octubre» no; con año explícito se exige el año", () => {
    const o = {
      verifiedText: "−0,3 %",
      refuted: [],
      aliases: ["IBEX 35"],
      allowedDates: new Set(["2023-07-24", "2026-11-30"]),
      year: 2026
    };
    const ok = scriptProblems("Tras las elecciones de 2023, el IBEX 35 cayó un 0,3 % en la sesión del 24 de julio.", o);
    expect(ok).toEqual([]);
    const bad = scriptProblems("El IBEX 35 cayó un 0,3 % el 13 de octubre en plena sesión de la tarde.", o);
    expect(bad[0]?.reason).toMatch(/fecha 2026-10-13/);
    const wrongYear = scriptProblems("El IBEX 35 cayó un 0,3 % el 24 de julio de 2025 en plena sesión de la tarde.", o);
    expect(wrongYear.length).toBe(1);
  });
});
