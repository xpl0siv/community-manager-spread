import { describe, expect, it } from "vitest";
import { INSTRUMENTS, type SeriesFull } from "@cms/market";
import {
  buildDossier,
  buildRanking,
  companyCandidates,
  dateInSentence,
  dossierFacts,
  eventsFor,
  mentionsOf,
  pickSession,
  publishedDate,
  rankInstruments,
  signedPct,
  splitSentences,
  statedPct,
  type DossierHit
} from "../src/index.js";

/** Serie de días laborables sintética: sube +51 % el 14-jul-2026 y +20 % el 21-jul, y luego baja hasta 41. */
function series(
  id: string,
  mk: (d: string, i: number, prev: number) => number,
  from = "2026-01-05",
  to = "2026-12-04"
): SeriesFull {
  const ins = INSTRUMENTS.find((x) => x.id === id)!;
  const dates: string[] = [];
  const closes: number[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86400000) {
    const d = new Date(t);
    if ([0, 6].includes(d.getUTCDay())) continue;
    const iso = d.toISOString().slice(0, 10);
    closes.push(mk(iso, closes.length, closes[closes.length - 1] ?? 30));
    dates.push(iso);
  }
  return {
    id,
    ticker: ins.ticker,
    name: ins.name,
    kind: ins.kind,
    currency: ins.currency,
    mark: ins.mark,
    source: "Twelve Data",
    dates,
    closes,
    asOf: dates[dates.length - 1]!
  };
}
const mp = series("NVDA", (d, _i, prev) =>
  d === "2026-07-14"
    ? 45.3
    : d === "2026-07-21"
      ? 54.4
      : d > "2026-07-21"
        ? Math.max(41, prev * 0.995)
        : d > "2026-07-14"
          ? prev
          : 30
);

const hits: DossierHit[] = [
  {
    title: "NVIDIA se dispara tras el acuerdo con el Pentágono",
    url: "https://www.ejemplo.es/a",
    source: "Ejemplo",
    published: "Tue, 14 Jul 2026 21:00:00 GMT",
    text: "El 14 de julio, NVIDIA se disparó un 51 % en bolsa tras anunciarse el acuerdo con el Pentágono. Los analistas hablan de un hito. El mercado reaccionó con euforia."
  },
  {
    title: "Apple y NVIDIA cierran un pacto",
    url: "https://www.ejemplo.es/b",
    source: "Otro diario",
    published: "Tue, 21 Jul 2026 10:00:00 GMT",
    text: "Una semana después NVIDIA sube un 20 % tras el acuerdo con Apple, según la prensa. NVIDIA cotiza al alza."
  }
];

describe("texto", () => {
  it("fechas: ISO, dd/mm/aaaa, «14 de julio», con año de respaldo; las imposibles se descartan", () => {
    expect(dateInSentence("Ocurrió el 2026-07-14 por la tarde", 2026)).toBe("2026-07-14");
    expect(dateInSentence("Fue el 14/07/2026.", 2026)).toBe("2026-07-14");
    expect(dateInSentence("El 14 de julio de 2025 hubo caídas", 2026)).toBe("2025-07-14");
    expect(dateInSentence("El 3 de diciembre cerró alto", 2026)).toBe("2026-12-03");
    expect(dateInSentence("El 31 de febrero no existe", 2026)).toBeUndefined();
    expect(publishedDate("Tue, 14 Jul 2026 21:00:00 GMT")).toBe("2026-07-14");
    expect(publishedDate("no es fecha")).toBeUndefined();
  });
  it("cifras con signo por el verbo o el símbolo; sin signo conocido no se inventa", () => {
    expect(statedPct("NVIDIA se disparó un 51 % en bolsa", 0)).toBe(51);
    expect(statedPct("Bitcoin cae un 12,5 % esta semana", 0)).toBe(-12.5);
    expect(statedPct("Tesla −7 % en la sesión", 0)).toBe(-7);
    expect(statedPct("Tesla gana un 2 % pero pierde un 9 % en el mes", 0)).toBe(2);
    expect(statedPct("El valor representa un 30 % del índice", 0)).toBeUndefined();
    expect(statedPct("Sin cifras aquí", 0)).toBeUndefined();
  });
  it("las frases se parten sin romper decimales", () => {
    expect(splitSentences("El valor sube un 3,5 % hoy en bolsa. Los analistas lo celebran sin reservas.")).toHaveLength(
      2
    );
  });
});

describe("hechos verificados con la serie real", () => {
  it("la sesión elegida es la que encaja con la cifra de la noticia (aunque la noticia salga al día siguiente)", () => {
    const p = pickSession(mp, "2026-07-15", 51)!;
    expect(mp.dates[p.index]).toBe("2026-07-14");
    expect(p.move).toBeCloseTo(51, 0);
    expect(pickSession(mp, "2027-01-01")).toBeUndefined(); // más allá de la serie
  });
  it("coincide: verificado y con la cifra de la SERIE; no coincide: aviso con las dos cifras", () => {
    const ins = INSTRUMENTS.find((x) => x.id === "NVDA")!;
    const ev = eventsFor(mp, mentionsOf(ins, hits));
    const e1 = ev.find((e) => e.date === "2026-07-14")!;
    expect(e1.verified).toBe(true);
    expect(e1.dayMovePct).toBeCloseTo(51, 0);
    expect(e1.label).toBe("14 jul +51 %");
    expect(e1.excerpt).toContain("se disparó un 51 %");
    expect(hits[0]!.text).toContain(e1.excerpt); // el extracto es literal de la fuente
    const bad = eventsFor(mp, [
      {
        instrumentId: "NVDA",
        date: "2026-07-14",
        excerpt: "NVIDIA sube un 90 % en bolsa hoy",
        statedPct: 90,
        source: "x",
        url: "https://x"
      }
    ]);
    expect(bad[0]!.verified).toBe(false);
    expect(bad[0]!.note).toMatch(/dice \+90,0 % y la serie da \+51,0 %/);
  });
  it("sin cifra en la noticia solo cuentan los movimientos relevantes (≥ 4 %)", () => {
    const calm = series("NVDA", (_d, i) => 30 + (i % 2) * 0.1);
    expect(
      eventsFor(calm, [
        {
          instrumentId: "NVDA",
          date: "2026-07-14",
          excerpt: "NVIDIA estuvo en el foco de la sesión",
          source: "x",
          url: "https://x"
        }
      ])
    ).toEqual([]);
  });
});

describe("dossier", () => {
  const ins = rankInstruments(hits);
  it("detecta el instrumento más nombrado del catálogo cerrado", () => {
    expect(ins[0]!.i.id).toBe("NVDA");
  });
  const d = buildDossier({
    topic: "Nvidia y el Pentágono",
    hits,
    series: new Map([["NVDA", mp]]),
    now: new Date("2026-12-05T10:00:00Z")
  });
  it("gancho, kicker y cifras salen de la serie y la fecha de hoy", () => {
    expect(d.kicker).toBe("REPASO · 2026");
    expect(d.headline).toBe("NVIDIA Y EL PENTÁGONO");
    expect(d.hook).toEqual({ value: "+51 %", text: "en un solo día. ¿Y ahora?", tone: "up" });
    expect(d.tickers).toHaveLength(1);
    const t = d.tickers[0]!;
    expect(t.events.map((e) => e.date)).toEqual(["2026-07-14", "2026-07-21"]);
    expect(t.last).toBe(mp.closes[mp.closes.length - 1]);
    expect(t.sincePct).toBeCloseTo(((41 - 30) / 30) * 100, 0); // frente al cierre previo al primer hecho
    expect(t.fromPeakPct).toBeLessThan(-20); // y lo lejos que está de su máximo
    expect(t.dates).toContain("2026-07-14"); // la sesión del hecho no se pierde al reducir la serie
    expect(t.points.length).toBeLessThanOrEqual(130);
  });
  it("balance y veredicto se construyen solo con las cifras calculadas; la noticia más reciente lleva su fuente", () => {
    expect(d.balance[0]).toMatchObject({ kind: "ticker", tone: "up" });
    expect(d.balance[0]!.label).toMatch(/^NVDA: \+3\d %$/);
    expect(d.balance[d.balance.length - 1]).toMatchObject({
      kind: "news",
      label: "Julio de 2026",
      source: "Otro diario"
    });
    expect(d.verdict.text).toMatch(/NVIDIA mantiene \+3\d % desde el primer hecho\./);
    expect(d.sources).toHaveLength(2);
  });
  it("los datos para el guion llevan las cifras y la fuente; sin serie o sin hechos hay avisos y el dossier sale igual", () => {
    const f = dossierFacts(d);
    expect(f).toContain("Según Ejemplo:");
    expect(f).toContain("+51 %");
    const sin = buildDossier({ topic: "t", hits, series: new Map(), now: new Date("2026-12-05T10:00:00Z") });
    expect(sin.tickers).toEqual([]);
    expect(sin.warnings.join(" ")).toMatch(/Sin serie de precios para NVDA/);
    expect(sin.hook.value).toBe("");
    // instrumentos citados pero nunca pedidos: no se avisa de «sin serie» (no fallaron, no se descargaron)
    const noPedido = buildDossier({
      topic: "t",
      hits,
      series: new Map(),
      now: new Date("2026-12-05T10:00:00Z"),
      attempted: new Set()
    });
    expect(noPedido.warnings.join(" ")).not.toMatch(/Sin serie de precios/);
  });
  it("ranking: los que más suben y los que más caen desde el 31/12", () => {
    const sA = series("NVDA", (d, i) => 10 + i * 0.1, "2025-12-29", "2026-12-04");
    const sB = series("AAPL", (d, i) => 100 - i * 0.2, "2025-12-29", "2026-12-04");
    const r = buildRanking([sA, sB], new Date("2026-12-05T00:00:00Z"));
    expect(r.title).toBe("Rentabilidad en 2026");
    expect(r.up[0]!.ticker).toBe("NVDA");
    expect(r.down[0]!.ticker).toBe("AAPL");
    expect(r.up[0]!.pct).toBeGreaterThan(0);
  });
  it("signedPct usa el signo tipográfico y la coma decimal", () => {
    expect(signedPct(51.2)).toBe("+51 %");
    expect(signedPct(-68.04, 1)).toBe("−68,0 %");
    expect(signedPct(0.01)).toBe("0 %");
  });
});

import { analyzeTopic, refreshDossier, pool } from "../src/index.js";

describe("tema → dossier", () => {
  const deps = (over: Partial<Parameters<typeof analyzeTopic>[1]> = {}) => ({
    search: async () =>
      hits.map((h) => ({
        title: h.title,
        url: h.url,
        source: h.source,
        published: h.published,
        summary: h.text.slice(0, 40)
      })),
    read: async (h: { url: string }) => hits.find((x) => x.url === h.url)!.text,
    series: async (i: { id: string }) => {
      if (i.id !== "NVDA") throw new Error("sin datos de prueba");
      return mp;
    },
    now: () => new Date("2026-12-05T10:00:00Z"),
    ...over
  });
  it("busca, lee, detecta instrumentos, descarga series y verifica los hechos", async () => {
    const d = await analyzeTopic("Nvidia y el Pentágono", deps());
    expect(d.tickers.map((t) => t.ticker)).toEqual(["NVDA"]);
    expect(d.hook.value).toBe("+51 %");
    expect(d.sources).toHaveLength(2);
  });
  it("los fallos de red son avisos, no errores: sin búsqueda, sin lectura (resumen) o sin serie", async () => {
    const nosearch = await analyzeTopic(
      "x",
      deps({
        search: async () => {
          throw new Error("sin red");
        }
      })
    );
    expect(nosearch.warnings.join(" ")).toMatch(/No se pudieron buscar noticias: sin red/);
    expect(nosearch.tickers).toEqual([]);
    const noread = await analyzeTopic(
      "x",
      deps({
        read: async () => {
          throw new Error("403");
        }
      })
    );
    expect(noread.warnings.join(" ")).not.toMatch(/Error/);
    const noseries = await analyzeTopic(
      "x",
      deps({
        series: async () => {
          throw new Error("límite de la API");
        }
      })
    );
    expect(noseries.warnings.join(" ")).toMatch(/Sin serie de NVDA: límite de la API/);
  });
  it("pool respeta la concurrencia máxima", async () => {
    let live = 0,
      max = 0;
    await pool([1, 2, 3, 4, 5, 6], 2, async () => {
      live++;
      max = Math.max(max, live);
      await new Promise((r) => setTimeout(r, 5));
      live--;
    });
    expect(max).toBe(2);
  });
  it("el día del render los precios y el veredicto se recalculan con la serie nueva; los hechos y las noticias se conservan", async () => {
    const d = await analyzeTopic("Nvidia y el Pentágono", deps());
    const later = series(
      "NVDA",
      (dd, _i, prev) =>
        dd === "2026-07-14"
          ? 45.3
          : dd === "2026-07-21"
            ? 54.4
            : dd > "2026-07-21"
              ? 27
              : dd > "2026-07-14"
                ? prev
                : 30,
      "2026-01-05",
      "2026-12-20"
    );
    const r = refreshDossier(d, new Map([["NVDA", later]]), new Date("2026-12-21T10:00:00Z"));
    expect(r.tickers[0]!.last).toBe(27);
    expect(r.tickers[0]!.sincePct).toBeLessThan(0);
    expect(r.tickers[0]!.events.map((e) => e.date)).toEqual(d.tickers[0]!.events.map((e) => e.date));
    expect(r.balance.at(-1)!.kind).toBe("news");
    expect(r.verdict.text).toMatch(/cotiza −/);
    expect(r.hook).toEqual(d.hook); // el movimiento histórico no cambia
    const same = refreshDossier(d, new Map(), new Date("2026-12-21T10:00:00Z"));
    expect(same.tickers).toEqual(d.tickers); // sin serie nueva, se deja como estaba
  });
  it("candidatos de empresa: nombres propios con contexto bursátil, repetidos, que no están en el catálogo", () => {
    const hs: DossierHit[] = [
      {
        title: "Fluidra se dispara en bolsa",
        url: "https://e.example/1",
        text: "Las acciones de Fluidra subieron un 8 % tras resultados. Fluidra cotiza a 20 euros. El Gobierno aprobó una ley. Lunes fue festivo."
      }
    ];
    const c = companyCandidates(hs, (k) => k === "nvidia");
    expect(c).toContain("Fluidra");
    expect(c).not.toContain("Gobierno");
    expect(c).not.toContain("Lunes");
  });
  it("tema → dossier con una empresa FUERA del catálogo hallada por búsqueda, graficada en orden de mención", async () => {
    const fdr = {
      id: "FDR.MC",
      ticker: "FDR",
      name: "Fluidra",
      kind: "stock" as const,
      provider: "yahoo" as const,
      symbol: "FDR.MC",
      currency: "EUR",
      aliases: ["fluidra"],
      mark: { glyph: "FDR" }
    };
    const fs = series("NVDA", (d, _i, prev) => (d === "2026-07-14" ? prev * 1.08 : d > "2026-07-14" ? prev : 20));
    const fluidra: SeriesFull = {
      ...fs,
      id: "FDR.MC",
      ticker: "FDR",
      name: "Fluidra",
      currency: "EUR",
      source: "Yahoo Finance",
      symbol: "FDR.MC",
      provider: "yahoo"
    };
    const nv = mp;
    const d = await analyzeTopic(
      "Fluidra y NVIDIA",
      {
        search: async () => [
          {
            title: "Fluidra se dispara; NVIDIA también",
            url: "https://e.example/f",
            published: "Tue, 14 Jul 2026 21:00:00 GMT",
            content:
              "El 14 de julio, Fluidra subió un 8 % en bolsa tras resultados. Las acciones de Fluidra cotizan al alza. El 14 de julio, NVIDIA se disparó un 51 % en bolsa. NVIDIA cotiza al alza."
          }
        ],
        read: async (h) => h.content ?? "",
        lookup: async (n) => (n === "Fluidra" ? fdr : undefined),
        series: async (i) => (i.id === "FDR.MC" ? fluidra : i.id === "NVDA" ? nv : Promise.reject(new Error("no"))),
        now: () => new Date("2026-12-05T10:00:00Z")
      },
      {}
    );
    const ids = d.tickers.map((t) => t.id);
    expect(ids).toEqual(["FDR.MC", "NVDA"]); // Fluidra se nombra antes
    expect(d.tickers[0]).toMatchObject({ symbol: "FDR.MC", provider: "yahoo" });
  });
});
