import { describe, expect, it } from "vitest";
import {
  allocate,
  bullishCross,
  detectCandlePattern,
  dossierScenes,
  ema,
  macdSeries,
  patternCandles,
  hookLines,
  spanLabel,
  splitHookValue,
  spokenDates,
  type DossierIn
} from "../src/dossier-plan.js";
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
      expect.arrayContaining(["14 jul +51 %", "+37%", "NVIDIA (NVDA)", "EL BALANCE", "EL VEREDICTO"])
    );
    // la cifra del gancho es un contador: «+0 %» → «+51 %»
    const ctr = nodes.find((n) => n.k === "counter")!;
    expect(ctr.st).toMatchObject({ pre: "+", suf: " %" });
    expect(ctr.tw!.find((t) => t.p === "val")).toMatchObject({ f: 51, t: 51 }); // la cifra final ya está en el primer fotograma
    const chg = nodes.find((n) => n.k === "text" && n.st?.text === "+37%")!;
    expect(chg.st?.color).toBe(PALETTES.gold.good);
    const veredicto = nodes.find((n) => n.k === "label" && n.st?.text === "COMENTA");
    expect(veredicto?.st?.fill).toBe(PALETTES.gold.a);
    expect(texts.some((t) => /Por Qué Cae\? · No es asesoramiento financiero/.test(t))).toBe(true);
  });
});

describe("varios valores: comparativa base 100 y movimiento continuo", () => {
  const dates = Array.from({ length: 10 }, (_, k) => `2026-07-${String(10 + k).padStart(2, "0")}`);
  const nv = { ...d.tickers[0]!, dates, points: [30, 31, 33, 45, 46, 44, 43, 42, 41, 41], events: [] };
  const two: DossierIn = {
    ...d,
    ranking: undefined,
    tickers: [
      { ...nv, events: [{ date: "2026-07-13", label: "13 jul +51 %", dayMovePct: 51, verified: true }] },
      {
        ...nv,
        ticker: "FDR",
        name: "Fluidra",
        currency: "EUR",
        points: [20, 20, 21, 21, 22, 22, 23, 24, 24, 25],
        last: 25,
        sincePct: 25,
        events: [{ date: "2026-07-13", label: "13 jul +5 %", dayMovePct: 5, verified: true }]
      }
    ]
  };
  it("con 2+ valores hay una escena de comparación tras los gráficos, con la leyenda ordenada de mejor a peor", () => {
    const { times, scenes } = dossierScenes(two, opts);
    expect(times.map((t) => t.name)).toEqual(["hook", "ticker:NVDA", "ticker:FDR", "compare", "balance", "verdict"]);
    const cmp = flat(scenes[3]!)
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    expect(cmp).toEqual(expect.arrayContaining(["COMPARATIVA", "NVIDIA", "Fluidra"]));
    expect(cmp.some((t) => /^\+25,0%$/.test(t))).toBe(true); // Fluidra 20 → 25
    expect(cmp.some((t) => /^\+36,7%$/.test(t))).toBe(true); // NVIDIA 30 → 41
    expect(cmp.indexOf("NVIDIA")).toBeLessThan(cmp.indexOf("Fluidra")); // leyenda de mejor a peor
  });
  it("el gráfico de un valor sigue mientras la voz lo nombra (con la frase que acaba su oración) y cede al nombrar otro", () => {
    const phrases = [
      { start: 8, end: 12, text: "NVIDIA se disparó en julio" },
      { start: 12, end: 20, text: "y hoy NVIDIA cotiza" },
      { start: 20, end: 24, text: "a 41 dólares." },
      { start: 24, end: 28, text: "Fluidra, en cambio, sube." },
      { start: 28, end: 33, text: "NVIDIA no vuelve a salir aquí." }
    ];
    const { times } = dossierScenes(two, { ...opts, phrases });
    const fdr = times.find((t) => t.name.startsWith("ticker:FDR"))!;
    expect(fdr.start).toBeCloseTo(24.4, 1);
    expect(times.filter((t) => t.name.startsWith("ticker:NVDA")).every((t) => t.end <= 24.5)).toBe(true);
  });
  it("con basis «start» el gráfico muestra el cambio de todo el periodo aunque haya caído desde su máximo", () => {
    const one = {
      ...d,
      tickers: [{ ...d.tickers[0]!, points: [40, 46, 46, 41], sincePct: 2.5, basis: "start" as const }]
    };
    const { times, scenes } = dossierScenes(one, opts);
    const texts = flat(scenes[times.findIndex((t) => t.name === "ticker:NVDA")]!)
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    expect(texts).toContain("desde el primer hecho");
    expect(texts).not.toContain("desde el máximo");
  });
  it("el gráfico cede al nombrar el otro valor aunque solo se cite una parte de su nombre («IPC» de «IPC (México)»)", () => {
    const mk = (ticker: string, name: string) => ({ ...two.tickers[0]!, ticker, name });
    const dd = { ...two, tickers: [mk("Ibovespa (Brasil)", "Ibovespa (Brasil)"), mk("IPC (México)", "IPC (México)")] };
    const phrases = [
      { start: 8, end: 16, text: "El Ibovespa marcó su récord en octubre." },
      { start: 16, end: 24, text: "Su índice IPC marcó su récord en diciembre." }
    ];
    const { times } = dossierScenes(dd, { ...opts, phrases });
    const ipc = times.find((t) => t.name.startsWith("ticker:IPC"))!;
    expect(ipc.start).toBeLessThan(18);
  });
  it("comparativa con 4 valores: la leyenda acaba antes de la zona de subtítulos (≤ 0,66·H)", () => {
    const four = {
      ...two,
      tickers: [0, 1, 2, 3].map((k) => ({ ...two.tickers[1]!, ticker: `T${k}`, name: `Valor ${k}` }))
    };
    const { times, scenes } = dossierScenes(four, opts);
    const k = times.findIndex((t) => t.name === "compare");
    const texts = flat(scenes[k]!).filter((n) => n.k === "text");
    expect(Math.max(...texts.map((n) => (n.y ?? 0) + Number(n.st?.fs)))).toBeLessThanOrEqual(1920 * 0.66);
  });
  it("gráfico: si cae ≥ 5 % desde su máximo y pesa más que el cambio total lo dice («desde el máximo») y no repite el símbolo si es igual al nombre", () => {
    const one = { ...d, tickers: [{ ...d.tickers[0]!, ticker: "NVIDIA", points: [40, 45, 46, 41], sincePct: 2.5 }] };
    const { times, scenes } = dossierScenes(one, opts);
    const texts = flat(scenes[times.findIndex((t) => t.name === "ticker:NVIDIA")]!)
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    expect(texts).toContain("desde el máximo");
    expect(texts).toContain("−11%"); // 46 → 41
    expect(texts.some((t) => t.startsWith("NVIDIA (NVIDIA)"))).toBe(false);
  });
  it("con un solo valor no hay comparación", () => {
    expect(dossierScenes(d, opts).times.some((t) => t.name === "compare")).toBe(false);
  });
  it("ninguna escena queda quieta: zoom lento en todas, y latidos en la cifra, los marcadores y el punto vivo", () => {
    const { scenes } = dossierScenes(two, opts);
    for (const sc of scenes) expect(sc.tw?.some((t) => t.p === "s" && t.d! > 1)).toBe(true);
    const pulses = scenes.flatMap(flat).filter((n) => (n.tw ?? []).filter((t) => t.p === "s").length >= 4);
    expect(pulses.length).toBeGreaterThanOrEqual(3);
  });
});

describe("escena de hechos con fecha (comparativa de reacción)", () => {
  const cmp: DossierIn = {
    ...d,
    ranking: undefined,
    comparison: {
      title: "Bolsa y elecciones",
      ticker: "IBEX 35",
      name: "IBEX 35",
      rows: [
        {
          label: "Elecciones generales 2023",
          date: "2023-07-23",
          sessionDate: "2023-07-24",
          dayPct: 0.6,
          weekPct: 1.2,
          monthPct: 2.5
        },
        {
          label: "Elecciones generales 2026",
          date: "2026-11-29",
          sessionDate: "2026-11-30",
          dayPct: -3.6,
          weekPct: -2.1
        }
      ]
    }
  };
  it("va tras el gancho y antes de los gráficos, con una tarjeta por hecho y las cifras de la serie", () => {
    const { times, scenes } = dossierScenes(cmp, opts);
    expect(times.map((t) => t.name).slice(0, 3)).toEqual(["hook", "events", "ticker:NVDA"]);
    const texts = flat(scenes[1]!)
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    expect(texts).toEqual(
      expect.arrayContaining([
        "ASÍ REACCIONÓ",
        "Elecciones generales 2023",
        "+0,6%",
        "−3,6%",
        "5 sesiones +1,2%  ·  21 sesiones +2,5%"
      ])
    );
    const neg = flat(scenes[1]!).find((n) => n.k === "text" && n.st?.text === "−3,6%")!;
    expect(neg.st?.color).toBe(PALETTES.gold.bad);
  });
  it("solo con la comparativa (sin valores) también hay vídeo: gancho, hechos y veredicto", () => {
    const only = { ...cmp, tickers: [], balance: [] };
    expect(dossierScenes(only, opts).times.map((t) => t.name)).toEqual(["hook", "events", "verdict"]);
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
  it("usa la paleta Pantone de bolsa, subtítulos, la barra de progreso dorada, el pie de datos y el aviso de voz sintética", () => {
    const { plan, result } = buildNativePlan({
      ...base,
      dataLine: "Datos: Twelve Data · No es asesoramiento financiero"
    });
    expect(result.palette).toBe("pantone");
    expect(result.sceneLayouts[0]).toBe("hook");
    const nodes = flat(plan.root);
    expect(nodes.some((n) => n.k === "words")).toBe(true);
    const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
    expect(texts).toContain("Datos: Twelve Data · No es asesoramiento financiero");
    expect(texts).toContain("Voz sintética generada por IA");
    const kids = plan.root.kids!;
    expect(kids[kids.length - 1]).toMatchObject({ k: "rect", h: 12 });
    expect(kids[kids.length - 1]!.st?.fill).toBe(PALETTES.pantone.a);
    // los subtítulos quedan por encima de la zona que tapan las redes (bottom ≈ 1480 de 1920)
    const cap = nodes.find((n) => n.k === "words")!;
    expect(cap.y).toBe(1920 - 440);
  });
  it("portada (gancho): bloque sin solapes, cifra final desde el primer fotograma, centrada y sin subtítulo encima mientras dura", () => {
    const dd = {
      ...d,
      headline: "ASML: DE 8,69 € A 1.185 €",
      hook: { value: "×136", text: "desde marzo de 2003. ¿Cómo?", tone: "up" as const }
    };
    const { plan } = buildNativePlan({ ...base, dossier: dd });
    const hookScene = plan.root.kids![1]!;
    const nodes = flat(hookScene);
    const texts = nodes
      .filter((n) => n.k === "text")
      .map((n) => ({ t: String(n.st?.text), y: n.y ?? 0, fs: Number(n.st?.fs) }));
    // titular en dos filas de palabras sin dejar la «A» colgando ni separar el €; la cifra de llegada en el marcador
    const rows = nodes.filter((n) => n.k === "hrow" && n.kids?.some((k) => k.st?.text === "ASML:" || k.k === "label"));
    expect(rows.map((r) => r.kids!.map((k) => String(k.st?.text)).join(" "))).toEqual(["ASML: DE 8,69 €", "A 1.185 €"]);
    const marker = nodes.find((n) => n.k === "label")!;
    expect(marker.st).toMatchObject({ text: "1.185 €", fill: PALETTES.pantone.a, color: PALETTES.pantone.bg0 });
    // palabras con sombra dura (sin desenfoque) y entrada escalonada
    const words = rows[0]!.kids!;
    expect(words.every((w) => (w.st!.tsh as { b: number }).b === 0)).toBe(true);
    expect(words[1]!.tw![0]!.at).toBeGreaterThan(words[0]!.tw![0]!.at);
    const ctr = nodes.find((n) => n.k === "counter")!;
    expect(ctr.st).toMatchObject({ pre: "×", grow: "center", ha: "center" });
    expect(ctr.tw!.find((t) => t.p === "val")).toMatchObject({ f: 136, t: 136 }); // primer fotograma completo: ×136 desde el instante 0
    // primer fotograma completo: ningún texto, caja de la cifra ni gráfico del gancho nace invisible (la miniatura y el
    // primer vistazo ven el mensaje entero); la animación solo da golpes de escala encima
    const hiddenAtStart = nodes.filter(
      (n) =>
        ["text", "label", "svg", "hrow", "group"].includes(n.k) &&
        (n.tw ?? []).some((t) => t.p === "op" && (t.f ?? 1) < 1 && t.at < 1)
    );
    expect(hiddenAtStart.map((n) => `${n.k}:${String(n.st?.text ?? "")}`)).toEqual([]);
    // de arriba abajo, cada bloque empieza después de acabar el anterior: kicker → titular → cifra → frase
    const kick = texts.find((t) => t.t.startsWith("REPASO"))!;
    const fsH = Number(words[0]!.st?.fs);
    const l1 = { y: rows[0]!.y ?? 0, fs: fsH },
      l2 = { y: rows[1]!.y ?? 0, fs: fsH };
    const box = nodes.find((n) => n.k === "group" && n.kids?.[0]?.k === "counter")!;
    const sub = nodes.filter((n) => n.k === "hrow").at(-1)!;
    expect(kick.y + kick.fs).toBeLessThan(l1.y);
    expect(l1.y + l1.fs).toBeLessThanOrEqual(l2.y + 1);
    expect(l2.y + l2.fs).toBeLessThan(box.y!);
    expect(box.y! + box.h!).toBeLessThan(sub.y!);
    expect(sub.y! + 60).toBeLessThan(1920 * 0.74);
    // ningún subtítulo visible durante el gancho
    const hookEnd = hookScene.vis![1];
    const caps = flat(plan.root).filter((n) => n.k === "words");
    expect(caps.length).toBeGreaterThan(0);
    expect(caps.every((c) => c.vis![0] >= hookEnd - 0.15)).toBe(true);
  });
  it("paleta «Pantone bolsa»: colores del año (Classic Blue, Emerald, Viva Magenta, Illuminating, Aqua Splash)", () => {
    expect(PALETTES.pantone).toMatchObject({ a: "#F5DF4D", b: "#85CED1", good: "#009B77", bad: "#BB2649" });
  });
  it("intro de impacto: cinta con cifras de la serie, serie real debajo, destello breve y barrido tras el golpe", () => {
    const { plan } = buildNativePlan({ ...base, dossier: d });
    const hookScene = plan.root.kids![1]!;
    const nodes = flat(hookScene);
    const tape = nodes.find((n) => n.k === "text" && String(n.st?.text).includes("DESDE EL MÁXIMO"))!;
    // solo datos del dossier: último precio, cambio desde el primer punto, máximo y caída desde el máximo
    expect(String(tape.st?.text)).toContain("NVDA 41,00 $");
    expect(String(tape.st?.text)).toContain("MÁX. 46,00 $");
    expect(tape.tw!.find((t) => t.p === "x")!.t).toBeLessThan(0); // desfila hacia la izquierda
    const flash = nodes.find((n) => n.k === "rect" && n.st?.fill === "#ffffff" && n.w === 1080 && n.h === 1920)!;
    const ops = flash.tw!.filter((t) => t.p === "op");
    expect(Math.max(...ops.map((t) => t.t))).toBeLessThanOrEqual(0.2); // golpe, no velo
    expect(ops.reduce((x, t) => x + t.d, 0)).toBeLessThan(0.3);
    expect(hookScene.tw!.filter((t) => t.p === "x").length).toBeGreaterThanOrEqual(4); // sacudida de cámara
  });
  it("logotipo: en la primera tarjeta tras el gancho, entre su texto y los subtítulos, con crédito, entrando y saliendo dentro de ella", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 30"><path d="M0 0h10v10H0z" fill="#ffffff"/></svg>';
    const dd = { ...d, logo: { svg, aspect: 3.6, source: "nvidia.com" } };
    const phrases = Array.from({ length: 20 }, (_, k) => ({
      start: k * 3,
      end: k * 3 + 3,
      text: `Frase ${k} de la voz.`
    }));
    const { scenes, times } = dossierScenes(
      dd as never,
      { W: 1080, H: 1920, duration: 60, pal: PALETTES.pantone, phrases } as never
    );
    const k = times.findIndex((t) => t.name.endsWith(":frase"));
    expect(k).toBeGreaterThan(0);
    const card = scenes[k]!;
    const logo = card.kids!.find((n) => n.k === "svg" && n.st?.svg === svg)!;
    expect(logo).toBeDefined();
    expect(card.kids!.some((n) => n.k === "text" && n.st?.text === "Logotipo: nvidia.com")).toBe(true);
    expect(logo.y! + logo.h!).toBeLessThan(1920 * 0.66);
    const ops = logo.tw!.filter((t) => t.p === "op");
    expect(ops[0]!.at).toBeGreaterThan(times[k]!.start);
    expect(ops.at(-1)!.at + ops.at(-1)!.d).toBeLessThanOrEqual(times[k]!.end);
    // solo una vez en todo el vídeo
    expect(scenes.flatMap(flat).filter((n) => n.k === "svg" && n.st?.svg === svg)).toHaveLength(1);
  });
  it("hookLines y splitHookValue", () => {
    expect(hookLines("ASML: DE 8,69 € A 1.185 €", 16)).toEqual(["ASML: DE 8,69 €", "A 1.185 €"]);
    expect(hookLines("IBERDROLA", 16)).toEqual(["IBERDROLA"]);
    for (const l of hookLines("EL IBEX SUBE UN 12 % EN UN AÑO RARO", 14)) expect(l).not.toMatch(/(^%|\d$)/); // «12 %» nunca se separa
    expect(splitHookValue("×136")).toEqual({ pre: "×", num: 136, dec: 0, suf: "" });
    expect(splitHookValue("−8,5 %")).toEqual({ pre: "−", num: 8.5, dec: 1, suf: " %" });
    expect(splitHookValue("1.234 €")).toMatchObject({ num: 1234, suf: " €" });
    expect(splitHookValue("¡Ojo!").num).toBeUndefined();
  });
  it("una sola introducción: con gancho no hay portada (el gancho abre el vídeo); sin gancho, portada y la primera escena debajo", () => {
    const first = (dd: DossierIn) => buildNativePlan({ ...base, dossier: dd }).plan.root.kids![1]!;
    expect(first(d).vis![0]).toBe(0);
    expect(first({ ...d, hook: { value: "", text: "", tone: "up" } }).vis![0]).toBeCloseTo(2.4, 1);
  });
  it("el balance acaba por encima de los subtítulos", () => {
    const four = {
      ...d,
      balance: [0, 1, 2, 3].map((k) => ({ kind: "ticker" as const, label: `F${k}`, text: "x", tone: "up" as const }))
    };
    const { times, scenes } = dossierScenes(four, { W: 1080, H: 1920, duration: 30, pal: PALETTES.gold } as never);
    const bal = scenes[times.findIndex((t) => t.name === "balance")]!;
    const cards = (bal.kids ?? []).filter((n) => n.k === "group");
    expect(cards).toHaveLength(4);
    for (const c of cards) expect((c.y ?? 0) + (c.h ?? 0)).toBeLessThanOrEqual(1920 * 0.66 + 1);
  });
  it("sin dossier el formato de siempre; en horizontal no se usa el dossier", () => {
    expect(buildNativePlan({ ...base, dossier: undefined }).result.palette).not.toBe("pantone");
    expect(buildNativePlan({ ...base, template: "news-horizontal" }).result.backdrop).not.toBe("dossier");
  });
});

describe("director de bolsa: ninguna escena se queda quieta", () => {
  const ticker = (n: number) => ({
    ticker: "IBEX",
    name: "IBEX 35",
    currency: "EUR",
    dates: Array.from(
      { length: n },
      (_, k) => `2026-0${1 + Math.floor(k / 28)}-${String((k % 28) + 1).padStart(2, "0")}`
    ),
    points: Array.from({ length: n }, (_, k) => 19000 + k * 10),
    last: 19000 + (n - 1) * 10,
    events: [],
    sincePct: 5,
    fromPeakPct: -1
  });
  const d = {
    kicker: "REPASO",
    headline: "Qué son los puntos",
    hook: { value: "+1%", text: "en un solo día", tone: "up" as const },
    tickers: [ticker(60)],
    balance: [{ kind: "ticker" as const, label: "IBEX", text: "sube", tone: "up" as const }],
    verdict: { text: "IBEX 35 mantiene +1%" }
  };
  const phrases = Array.from({ length: 30 }, (_, k) => ({
    start: k * 3,
    end: k * 3 + 3,
    text: `Frase número ${k} de la narración.`
  }));
  it("con 93 s y 4 partes, ninguna escena pasa de 9,5 s, el total no cambia y el veredicto es lo último", () => {
    const { times } = dossierScenes(
      d as never,
      { W: 1080, H: 1920, duration: 93, pal: PALETTES.gold, phrases } as never
    );
    const longest = Math.max(...times.map((t) => t.end - t.start));
    expect(longest).toBeLessThanOrEqual(9.6);
    expect(times[0]!.start).toBe(0);
    expect(times.at(-1)!.end).toBe(93);
    expect(times.at(-1)!.name).toBe("verdict");
    expect(times.length).toBeGreaterThanOrEqual(10);
    times.slice(1).forEach((t, k) => expect(t.start).toBeCloseTo(times[k]!.end, 2)); // sin huecos ni solapes
    expect(times.some((t) => t.name.endsWith(":zoom"))).toBe(true); // vista ampliada del gráfico real
    expect(times.some((t) => t.name.endsWith(":frase"))).toBe(true);
  });
  it("las frases clave son la narración literal del tramo, nunca texto nuevo", () => {
    const { scenes } = dossierScenes(
      d as never,
      { W: 1080, H: 1920, duration: 93, pal: PALETTES.gold, phrases } as never
    );
    const texts = scenes.flatMap((s) => (s.kids ?? []).filter((n) => n.k === "text").map((n) => String(n.st?.text)));
    const quoted = texts.filter((t) => t.startsWith("Frase número"));
    expect(quoted.length).toBeGreaterThan(0);
    for (const q of quoted) expect(phrases.some((p) => q.includes(p.text.slice(0, 15)))).toBe(true);
  });
  it("la tarjeta muestra lo que SE ESTÁ DICIENDO (también la frase que empezó justo antes), no la siguiente", () => {
    // frases largas que empiezan un poco antes de cada tramo: con el criterio antiguo («empieza dentro») salía la frase siguiente
    const long = Array.from({ length: 12 }, (_, k) => ({
      start: k * 8 - 0.6,
      end: k * 8 + 7.4,
      text: `Bloque ${k} de la voz.`
    }));
    const { scenes, times } = dossierScenes(
      d as never,
      { W: 1080, H: 1920, duration: 93, pal: PALETTES.gold, phrases: long } as never
    );
    const cards = times.map((t, k) => ({
      t,
      txt: (scenes[k]!.kids ?? [])
        .filter((n) => n.k === "text")
        .map((n) => String(n.st?.text))
        .join(" ")
    }));
    const withText = cards.filter((c) => c.t.name.endsWith(":frase"));
    expect(withText.length).toBeGreaterThan(0);
    for (const c of withText) {
      // el bloque que suena al empezar la tarjeta (≥ 1 s dentro) aparece en ella
      const speaking = long.find((p) => p.start <= c.t.start + 0.5 && p.end > c.t.start + 1)!;
      expect(c.txt).toContain(speaking.text);
    }
  });
  it("la vista ampliada no sustituye al gráfico si la voz nombra un año anterior a su primer punto", () => {
    const yearly = (y0: number, n: number) =>
      Array.from({ length: n }, (_, k) => `${y0 + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}-01`);
    const dd = {
      ...d,
      tickers: [{ ...ticker(60), dates: yearly(2003, 60), points: Array.from({ length: 60 }, (_, k) => 10 + k) }]
    };
    const talk = (txt: string) => Array.from({ length: 30 }, (_, k) => ({ start: k * 3, end: k * 3 + 3, text: txt }));
    const nameOf = (ph: { start: number; end: number; text: string }[]) =>
      dossierScenes(
        dd as never,
        { W: 1080, H: 1920, duration: 93, pal: PALETTES.gold, phrases: ph } as never
      ).times.map((t) => t.name);
    expect(nameOf(talk("Así subió en los últimos meses."))).toContain("ticker:IBEX:zoom");
    expect(nameOf(talk("En 2003 valía diez veces menos."))).not.toContain("ticker:IBEX:zoom"); // el zoom empieza en 2005
  });
  it("la vista ampliada rotula meses, semanas o sesiones según las fechas", () => {
    expect(spanLabel(["2020-01-01", "2020-02-01", "2020-03-01"], 3)).toBe("últimos 3 meses");
    expect(spanLabel(["2020-01-01", "2020-01-08", "2020-01-15"], 3)).toBe("últimas 3 semanas");
    expect(spanLabel(["2020-01-01", "2020-01-02", "2020-01-03"], 3)).toBe("últimas 3 sesiones");
  });
  it("fechas que dice la voz → punto de la serie: mes y año, «a final de», «principios de» y año suelto; las de fuera no", () => {
    const t = {
      dates: ["2008-10-01", "2008-11-01", "2015-01-01", "2015-12-01", "2020-12-01", "2026-06-01"],
      points: [1, 2, 3, 4, 5, 6]
    };
    const got = spokenDates(t, [
      {
        start: 10,
        end: 20,
        text: "En noviembre de 2008 cayó; a principios de 2015 subió y a final de 2015 más. En 2020 siguió."
      },
      { start: 30, end: 32, text: "En 1999 no cotizaba y en junio de 2026 tocó máximo." }
    ]);
    expect(got.map((g) => t.dates[g.i])).toEqual([
      "2008-11-01",
      "2015-01-01",
      "2015-12-01",
      "2020-12-01",
      "2026-06-01"
    ]);
    expect(got[0]!.at).toBeGreaterThanOrEqual(10);
    expect(got.at(-1)!.at).toBeGreaterThan(30); // momento aproximado dentro de su frase
  });
  it("un día concreto («el 5 de junio de 2025») marca ESA sesión, no el final del mes", () => {
    const t = {
      dates: ["2025-06-02", "2025-06-04", "2025-06-05", "2025-06-30", "2025-07-01"],
      points: [1, 2, 3, 4, 5]
    };
    const got = spokenDates(t, [
      { start: 0, end: 4, text: "El 5 de junio de 2025 cayó y el 3 de junio de 2025 no hubo sesión." }
    ]);
    expect(got.map((g) => t.dates[g.i])).toEqual(["2025-06-05", "2025-06-04"]); // sin sesión ese día: la siguiente del mismo mes
  });
  it("el gráfico se queda (con una marca por fecha dicha) mientras la voz habla de sus años, en vez de tarjetas de texto", () => {
    const months = Array.from(
      { length: 120 },
      (_, k) => `${2016 + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}-01`
    );
    const dd = {
      ...d,
      tickers: [{ ...ticker(60), dates: months, points: months.map((_, k) => 100 + k * 3), events: [] }]
    };
    const ph = [
      { start: 0, end: 6, text: "Arranque sin fechas." },
      { start: 6, end: 14, text: "Hablemos de lo que pasó." },
      { start: 14, end: 22, text: "A final de 2018 valía poco." },
      { start: 22, end: 30, text: "En marzo de 2021 subió y a final de 2023 más." },
      { start: 30, end: 38, text: "En junio de 2025 tocó su máximo." },
      { start: 38, end: 46, text: "Conclusión sin fechas." },
      { start: 46, end: 52, text: "Cierre." }
    ];
    const { times, scenes } = dossierScenes(
      dd as never,
      { W: 1080, H: 1920, duration: 52, pal: PALETTES.gold, phrases: ph } as never
    );
    const chart = times.filter((t) => t.name.startsWith("ticker:IBEX") && !t.name.endsWith(":zoom"));
    // el gráfico (completo o su continuación) cubre la última fecha narrada (junio de 2025, 30-38 s)
    expect(chart.some((t) => t.start <= 31 && t.end >= 37.5)).toBe(true);
    expect(times.filter((t) => t.name.endsWith(":frase")).every((t) => t.end <= 14 || t.start >= 37.5)).toBe(true);
    // marcas con el valor de la serie (nunca el del texto) para cada fecha dicha
    const labels = scenes
      .flatMap((s) => flat(s))
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    for (const l of ["dic 2018", "mar 2021", "dic 2023", "jun 2025"])
      expect(labels.some((x) => x.startsWith(l))).toBe(true);
    const v = 100 + months.indexOf("2025-06-01") * 3;
    expect(labels).toContain(`jun 2025 · ${v} €`);
    expect(times.at(-1)!.end).toBe(52);
  });
  it("una escena que ya cabe no se toca", () => {
    const { times } = dossierScenes(
      d as never,
      { W: 1080, H: 1920, duration: 24, pal: PALETTES.gold, phrases } as never
    );
    expect(times.map((t) => t.name)).toEqual(["hook", "ticker:IBEX", "balance", "verdict"]);
  });
});

describe("velas japonesas para explicar patrones", () => {
  it("detecta el patrón nombrado y devuelve el literal del texto", () => {
    expect(detectCandlePattern("Qué es el Hombre Colgado en bolsa")).toEqual({
      kind: "hanging",
      label: "Hombre Colgado"
    });
    expect(detectCandlePattern("la vela colgado avisa")?.label).toBe("colgado");
    expect(detectCandlePattern("un martillo en mínimos")?.kind).toBe("hammer");
    expect(detectCandlePattern("estrella fugaz")?.kind).toBe("shooting");
    expect(detectCandlePattern("el mercado sube")).toBeUndefined();
  });
  it("el colgado: tendencia alcista previa, cuerpo pequeño arriba, sombra inferior ≥ 2× el cuerpo y confirmación bajista", () => {
    const { candles, at } = patternCandles("hanging");
    const c = candles[at]!;
    const body = Math.abs(c.c - c.o);
    expect(candles[at - 1]!.c).toBeGreaterThan(candles[0]!.o + 10);
    expect(Math.min(c.o, c.c) - c.l).toBeGreaterThanOrEqual(2 * body);
    expect(c.h - Math.max(c.o, c.c)).toBeLessThanOrEqual(body + 0.5);
    expect(candles[at + 1]!.c).toBeLessThan(candles[at + 1]!.o);
    expect(candles.every((k) => k.h >= Math.max(k.o, k.c) && k.l <= Math.min(k.o, k.c))).toBe(true);
    expect(c.v).toBeGreaterThan(candles[at - 1]!.v); // volumen alto en la vela clave
  });
  it("el martillo viene de una bajada y la escena entra en el dossier solo si el guion nombra el patrón", () => {
    const { candles, at } = patternCandles("hammer");
    expect(candles[at - 1]!.c).toBeLessThan(candles[0]!.o - 10);
    const d = {
      kicker: "R",
      headline: "Cómo funciona",
      hook: { value: "+1%", text: "x", tone: "up" as const },
      tickers: [],
      balance: [],
      verdict: { text: "v" }
    };
    const withPat = dossierScenes(
      d as never,
      { W: 1080, H: 1920, duration: 30, pal: PALETTES.gold, script: "El hombre colgado avisa" } as never
    );
    const without = dossierScenes(
      d as never,
      { W: 1080, H: 1920, duration: 30, pal: PALETTES.gold, script: "Nada de velas" } as never
    );
    expect(withPat.times.some((x) => x.name === "candles")).toBe(true);
    expect(without.times.some((x) => x.name === "candles")).toBe(false);
  });
});

describe("conceptos de bolsa representativos y MACD", () => {
  it("cada concepto nombrado se detecta con su literal; el texto sin conceptos no", () => {
    for (const [txt, kind] of [
      ["el soporte aguanta", "support"],
      ["rompe la resistencia", "resistance"],
      ["una tendencia alcista clara", "uptrend"],
      ["mercado bajista", "downtrend"],
      ["la media móvil de 50", "ma"],
      ["una rotura con volumen", "breakout"],
      ["abre con un gap", "gap"],
      ["mucha volatilidad", "volatility"],
      ["el indicador MACD cruza", "macd"]
    ] as const)
      expect(detectCandlePattern(txt)?.kind, txt).toBe(kind);
    expect(detectCandlePattern("el IBEX sube")).toBeUndefined();
  });
  it("niveles y rectas: el soporte toca un mínimo, la resistencia un máximo y la tendencia sube/baja", () => {
    const s = patternCandles("support");
    expect(s.hlines[0]!).toBeLessThanOrEqual(Math.min(...s.candles.map((c) => c.l)) + 1);
    const r = patternCandles("resistance");
    expect(r.hlines[0]!).toBeGreaterThanOrEqual(Math.max(...r.candles.map((c) => c.h)) - 1);
    const u = patternCandles("uptrend").trend!;
    expect(u[3]).toBeGreaterThan(u[1]);
    const d = patternCandles("downtrend").trend!;
    expect(d[3]).toBeLessThan(d[1]);
    const b = patternCandles("breakout");
    expect(b.candles[b.at]!.c).toBeGreaterThan(b.hlines[0]!);
    const g = patternCandles("gap");
    expect(g.candles[g.at]!.l).toBeGreaterThan(g.candles[g.at - 1]!.h); // hueco real entre velas
  });
  it("MACD: EMA bien calculada, histograma = línea − señal y cruce alcista tras el giro", () => {
    expect(ema([10, 10, 10], 3)).toEqual([10, 10, 10]);
    const e = ema([1, 2], 3);
    expect(e[1]).toBeCloseTo(1.5, 6); // k = 0,5
    const { candles, macd } = patternCandles("macd");
    expect(macd).toBe(true);
    const m = macdSeries(candles.map((c) => c.c));
    m.hist.forEach((h, i) => expect(h).toBeCloseTo(m.line[i]! - m.signal[i]!, 9));
    const ci = bullishCross(m.line, m.signal);
    expect(ci).toBeGreaterThan(14); // después del giro de tendencia (vela 14)
    expect(m.line[ci]!).toBeGreaterThan(m.signal[ci]!);
    expect(m.line[ci - 1]!).toBeLessThanOrEqual(m.signal[ci - 1]!);
  });
});
