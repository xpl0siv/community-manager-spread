import { describe, expect, it } from "vitest";
import { allocate, dossierScenes, type DossierIn } from "../src/dossier-plan.js";
import { PALETTES } from "../src/design.js";
import { buildNativePlan, type N } from "../src/native.js";

const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];
const d: DossierIn = {
  kicker: "REPASO · 2026",
  headline: "NVIDIA Y EL PENTÁGONO",
  hook: { value: "+51 %", text: "en un solo día. ¿Y ahora?", tone: "up" },
  tickers: [
    {
      ticker: "NVDA",
      name: "NVIDIA",
      currency: "USD",
      dates: ["2026-07-01", "2026-07-14", "2026-07-15", "2026-12-04"],
      points: [30, 45, 46, 41],
      last: 41,
      events: [{ date: "2026-07-14", label: "14 jul +51 %", dayMovePct: 51, verified: true }],
      sincePct: 37,
      fromPeakPct: -11
    }
  ],
  balance: [
    { kind: "ticker", label: "NVDA: +37 %", text: "sobre el cierre previo", tone: "up" },
    { kind: "news", label: "Julio de 2026", text: "«Titular»", tone: "news", source: "Diario" }
  ],
  verdict: { text: "NVIDIA mantiene +37 % desde el primer hecho." },
  ranking: {
    title: "Rentabilidad en 2026",
    period: "desde el 31/12/2025",
    up: [{ ticker: "AMD", name: "AMD", pct: 129 }],
    down: [{ ticker: "BTC", name: "Bitcoin", pct: -41 }],
    all: [
      { ticker: "AMD", name: "AMD", pct: 129 },
      { ticker: "AAPL", name: "Apple", pct: 28 },
      { ticker: "BTC", name: "Bitcoin", pct: -41 }
    ]
  }
};
const opts = { W: 1080, H: 1920, duration: 45, pal: PALETTES.gold, brand: "Por Qué Cae" };

describe("escenas del formato de bolsa", () => {
  it("reparte la duración: cada escena ≥ 3 s, sin huecos y sumando el total", () => {
    const a = allocate([1.1, 2, 1.5, 1.2], 45);
    expect(a.reduce((x, y) => x + y, 0)).toBeCloseTo(45, 1);
    expect(Math.min(...a)).toBeGreaterThanOrEqual(3);
    const { times } = dossierScenes(d, opts);
    expect(times[0]!.start).toBe(0);
    expect(times[times.length - 1]!.end).toBe(45);
    for (let k = 1; k < times.length; k++) expect(times[k]!.start).toBeCloseTo(times[k - 1]!.end, 2);
  });
  it("orden: gancho, ranking (barras, suben, caen), un gráfico por valor, balance y veredicto", () => {
    expect(dossierScenes(d, opts).times.map((t) => t.name)).toEqual([
      "hook",
      "ranking",
      "up",
      "down",
      "ticker:NVDA",
      "balance",
      "verdict"
    ]);
    const sin = dossierScenes({ ...d, ranking: undefined, hook: { value: "", text: "", tone: "up" } }, opts).times.map(
      (t) => t.name
    );
    expect(sin).toEqual(["ticker:NVDA", "balance", "verdict"]);
  });
  it("el gráfico lleva la marca del hecho con su etiqueta y el cambio desde el primer hecho con el color de la paleta", () => {
    const nodes = dossierScenes(d, opts).scenes.flatMap(flat);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toEqual(
      expect.arrayContaining(["14 jul +51 %", "+37%", "NVIDIA (NVDA)", "EL BALANCE", "EL VEREDICTO", "+51 %"])
    );
    const chg = nodes.find((n) => n.k === "text" && n.st?.text === "+37%")!;
    expect(chg.st?.color).toBe(PALETTES.gold.good);
    const veredicto = nodes.find((n) => n.k === "label" && n.st?.text === "COMENTA");
    expect(veredicto?.st?.fill).toBe(PALETTES.gold.a);
    expect(texts.some((t) => /Por Qué Cae\? · No es asesoramiento financiero/.test(t))).toBe(true);
  });
});

describe("plan completo del formato de bolsa", () => {
  const base = {
    template: "news-vertical" as const,
    projectDir: "/tmp/x",
    title: "NVIDIA Y EL PENTÁGONO",
    script:
      "NVIDIA se disparó un cincuenta y uno por ciento en un solo día. Hoy cotiza a cuarenta y un dólares. Esto no es un consejo de inversión.",
    audioPath: "/tmp/a.mp3",
    audioDurationSec: 30,
    dossier: d
  };
  it("usa la paleta dorada, subtítulos, la barra de progreso dorada, el pie de datos y el aviso de voz sintética", () => {
    const { plan, result } = buildNativePlan({
      ...base,
      dataLine: "Datos: Twelve Data · No es asesoramiento financiero"
    });
    expect(result.palette).toBe("gold");
    expect(result.sceneLayouts[0]).toBe("hook");
    const nodes = flat(plan.root);
    expect(nodes.some((n) => n.k === "words")).toBe(true);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toContain("Datos: Twelve Data · No es asesoramiento financiero");
    expect(texts).toContain("Voz sintética generada por IA");
    const kids = plan.root.kids!;
    expect(kids[kids.length - 1]).toMatchObject({ k: "rect", h: 12 });
    expect(kids[kids.length - 1]!.st?.fill).toBe(PALETTES.gold.a);
    // los subtítulos quedan por encima de la zona que tapan las redes (bottom ≈ 1480 de 1920)
    const cap = nodes.find((n) => n.k === "words")!;
    expect(cap.y).toBe(1920 - 440);
  });
  it("sin dossier el formato de siempre; en horizontal no se usa el dossier", () => {
    expect(buildNativePlan({ ...base, dossier: undefined }).result.palette).not.toBe("gold");
    expect(buildNativePlan({ ...base, template: "news-horizontal" }).result.backdrop).not.toBe("dossier");
  });
});
