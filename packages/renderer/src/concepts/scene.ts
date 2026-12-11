/** Escena de concepto (un solo SVG animado). */
import type { Pal } from "../design.js";
import type { N, Tw } from "../native.js";
import { bollinger, ema, macdSeries, rsiSeries, sma, stochSeries } from "./indicators.js";
import type { Candle } from "./indicators.js";
import { empty } from "./shapes.js";
import type { ConceptShape } from "./shapes.js";
import { W } from "./catalog.js";
import type { ConceptId } from "./catalog.js";
import { firstStepAt, revealSec, scheduleSteps } from "./steps.js";
import type { ConceptSteps } from "./steps.js";
import { patternCandles } from "./patterns.js";

// ───────────────────────── escena ─────────────────────────
const r3 = (n: number) => +n.toFixed(3);

const r1 = (n: number) => +n.toFixed(1);

function tw(n: N, p: string, f: number | undefined, t: number, at: number, d: number, e = "none") {
  (n.tw ??= []).push({ p, f, t, at: r3(at), d: r3(d), e } as Tw);
}

function pulse(n: N, from: number, to: number, amp = 1.3, period = 0.9) {
  for (let t = from; t + period <= to + 0.01; t += period) {
    tw(n, "s", 1, amp, t, period / 2, "power1.out");
    tw(n, "s", amp, 1, t + period / 2, period / 2, "power1.in");
  }
}

export const text = (
  x: number,
  y: number,
  t: string,
  fs: number,
  fw: number,
  color: string,
  o: Record<string, unknown> = {}
): N => ({
  k: "text",
  x,
  y,
  w: 0,
  st: { text: t, fs: Math.round(fs), fw, lh: 1.12, color, ha: "center", align: "center", tw: 960, ...o }
});

const svgDoc = (w: number, h: number, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r1(w)} ${r1(h)}" preserveAspectRatio="none">${inner}</svg>`;

export interface ConceptSceneOpts {
  /** Ancho y alto de la zona donde se dibuja (la zona ESCENA o el lienzo entero). */
  W: number;
  H: number;
  pal: Pal;
  /** Fondo oscuro tras el gráfico para que resalte (por defecto sí). */
  frame?: boolean;
}

/** Escena de velas (estilo de gráfica de trading, con nuestros colores) que explica un concepto. `a`..`b` son tiempos absolutos. */
/** Conceptos que se pueden enseñar con un EJEMPLO REAL (velas diarias de un valor): indicadores que se CALCULAN de los precios. Las figuras y
 * las velas sueltas no: un tramo real no tiene por qué mostrarlas, y fingirlo sería mentir. */
export const REAL_KINDS = new Set<string>([
  "ma",
  "ema",
  "ma_cross",
  "bollinger",
  "macd",
  "rsi",
  "stochastic",
  "volume"
]);

/** Velas reales de un valor para el «ejemplo real» de un tutorial (las pide el worker; ver @cms/market `fetchOhlc`). */
export interface RealCandles {
  ticker: string;
  name: string;
  source: string;
  /** Último día de la serie (AAAA-MM-DD). */
  asOf: string;
  candles: Candle[];
}

/**
 * La forma de un concepto con velas REALES (las últimas 40): mismas series que la ilustración (medias, bandas, MACD, RSI, estocástico,
 * volumen) calculadas sobre los precios de verdad. La señal se marca solo si de verdad aparece en el tramo (si no, no hay anillo).
 * `undefined` si el concepto no admite ejemplo real o faltan datos.
 */
export function realShape(kind: string, all: Candle[]): ConceptShape | undefined {
  if (!REAL_KINDS.has(kind) || all.length < 30) return undefined;
  // los indicadores se calculan con TODO el histórico (como cualquier plataforma de gráficos) y luego se recorta a las 40 últimas velas
  const N = Math.min(40, all.length),
    off = all.length - N;
  const cut = <T>(xs: T[]) => xs.slice(off);
  const cs = cut(all);
  const closesAll = all.map((c) => c.c);
  const s = empty(cs);
  s.real = true;
  switch (kind) {
    case "ma":
      s.series = [{ pts: cut(sma(closesAll, 6)), color: "a" }];
      s.ma = true;
      return s;
    case "ema":
      s.series = [
        { pts: cut(sma(closesAll, 10)), color: "c", dashed: true },
        { pts: cut(ema(closesAll, 10)), color: "a" }
      ];
      return s;
    case "ma_cross": {
      const fast = cut(sma(closesAll, 5)),
        slow = cut(sma(closesAll, 15));
      s.series = [
        { pts: slow, color: "c" },
        { pts: fast, color: "a" }
      ];
      // el último cruce (al alza o a la baja) del tramo
      for (let i = cs.length - 1; i > 0; i--) {
        const [f0, s0, f1, s1] = [fast[i - 1], slow[i - 1], fast[i], slow[i]];
        if ([f0, s0, f1, s1].every((x) => x !== undefined) && Math.sign(f0! - s0!) !== Math.sign(f1! - s1!)) {
          s.rings = [[i, i]];
          s.at = i;
          break;
        }
      }
      return s;
    }
    case "bollinger": {
      const b = bollinger(closesAll);
      s.series = [
        { pts: cut(b.upper), color: "a" },
        { pts: cut(b.mid), color: "dim", dashed: true },
        { pts: cut(b.lower), color: "a" }
      ];
      return s;
    }
    case "macd": {
      const m = macdSeries(closesAll);
      const pm = { line: cut(m.line), signal: cut(m.signal), hist: cut(m.hist) };
      s.panel = "macd";
      s.macd = true;
      s.pre = { macd: pm };
      for (let i = cs.length - 1; i > 0; i--)
        if (Math.sign(pm.line[i - 1]! - pm.signal[i - 1]!) !== Math.sign(pm.line[i]! - pm.signal[i]!)) {
          s.panelMark = i;
          break;
        }
      return s;
    }
    case "rsi": {
      const r = cut(rsiSeries(closesAll));
      s.panel = "rsi";
      s.pre = { rsi: r };
      s.panelMark = r.findIndex((v) => v !== undefined && (v > 70 || v < 30));
      return s;
    }
    case "stochastic": {
      const st = stochSeries(all);
      const k = cut(st.k),
        d = cut(st.d);
      s.panel = "stoch";
      s.pre = { stoch: { k, d } };
      s.panelMark = k.findIndex((v) => v !== undefined && (v > 80 || v < 20));
      return s;
    }
    case "volume": {
      const vmax = Math.max(...cs.map((c) => c.v));
      if (!(vmax > 0)) return undefined;
      const at = cs.findIndex((c) => c.v === vmax);
      s.panel = "volume";
      s.rings = [[at, at]];
      s.panelMark = at;
      s.at = at;
      return s;
    }
  }
  return undefined;
}

export function conceptScene(
  o: ConceptSceneOpts,
  a: number,
  b: number,
  pat: {
    kind: ConceptId;
    label: string;
    beats?: { lines: number; ring: number };
    real?: RealCandles;
    /** Guion visual con tiempos absolutos de la voz (manda sobre `beats`). */
    steps?: ConceptSteps;
  }
): N {
  const { W, H, pal } = o;
  const u = W / 1080;
  const g: N = { k: "group", x: 0, y: 0, w: W, h: H, vis: [r3(a), r3(b)], kids: [] };
  const realS = pat.real ? realShape(pat.kind, pat.real.candles) : undefined;
  const shape = realS ?? patternCandles(pat.kind);
  const { candles } = shape;
  const title = text(
    W / 2,
    H * 0.1,
    pat.label.toUpperCase(),
    (pat.label.length > 22 ? 48 : pat.label.length > 14 ? 60 : 76) * u,
    900,
    "#ffffff",
    { ls: 0.02, tw: W - 80 * u }
  );
  tw(title, "op", 0, 1, a + 0.1, 0.5, "power2.out");
  tw(title, "y", 28, 0, a + 0.1, 0.5, "power3.out");
  // ilustración (velas de ejemplo) o EJEMPLO REAL (velas diarias de un valor, con la fuente y la fecha)
  const tag = text(
    W / 2,
    H * 0.1 + 96 * u,
    realS ? `EJEMPLO REAL · ${pat.real!.name.toUpperCase()}`.slice(0, 40) : "ILUSTRACIÓN",
    28 * u,
    800,
    realS ? pal.a : pal.dim,
    { ls: 0.18 }
  );
  tw(tag, "op", 0, 1, a + 0.35, 0.4, "power2.out");
  g.kids!.push(title, tag);

  const hasPanel = shape.panel !== "volume";
  const bigVol = pat.kind === "volume"; // el volumen es el protagonista: su panel crece
  // la zona ESCENA de un vídeo de noticias es casi cuadrada (≈ 936×870): ahí el gráfico ocupa más alto; en el lienzo entero (9:16) hay más aire
  const squat = H < W * 1.3;
  const ax = 40 * u,
    aw = W - 80 * u,
    ay = H * (squat ? 0.25 : 0.22),
    ah = H * (hasPanel ? (squat ? 0.4 : 0.27) : bigVol ? (squat ? 0.4 : 0.28) : squat ? 0.52 : 0.34),
    gap = 24 * u,
    ph = H * (hasPanel ? (squat ? 0.19 : 0.17) : bigVol ? (squat ? 0.2 : 0.16) : squat ? 0.1 : 0.07),
    bodyH = ah + gap + ph;
  const frame: N = {
    k: "rect",
    x: ax - 16 * u,
    y: ay - 16 * u,
    w: aw + 32 * u,
    h: bodyH + 32 * u,
    st: { fill: `${pal.bg0}ec`, rad: 26 * u, bw: 2 * u, bc: `${pal.a}40` }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  if (o.frame ?? true) g.kids!.push(frame);
  if (realS) {
    const d = pat.real!.asOf.split("-");
    const cap = text(
      W / 2,
      ay + bodyH + 34 * u,
      `Datos: ${pat.real!.source} · ${pat.real!.ticker} · velas diarias hasta ${d[2]}/${d[1]}/${d[0]}`,
      24 * u,
      600,
      pal.dim,
      { tw: W - 80 * u }
    );
    tw(cap, "op", 0, 1, a + 0.5, 0.4, "power2.out");
    g.kids!.push(cap);
  }

  const n = candles.length,
    pitch = aw / n,
    bw = pitch * 0.62;
  const prices = [
    ...candles.flatMap((c) => [c.h, c.l]),
    ...shape.hlines,
    ...shape.segs.flatMap((s) => [s.p0, s.p1]),
    ...shape.zones.flatMap((z) => [z.p0, z.p1]),
    ...shape.series.flatMap((s) => s.pts.filter((p): p is number => p !== undefined))
  ];
  // margen: 1,5 en las velas de ejemplo (≈ 100 de precio); con precios reales, proporcional al rango
  const pad = shape.real ? (Math.max(...prices) - Math.min(...prices)) * 0.05 || 1 : 1.5;
  const lo = Math.min(...prices) - pad,
    hi = Math.max(...prices) + pad;
  const Y = (p: number) => (1 - (p - lo) / (hi - lo)) * ah; // dentro del cuerpo (0 = arriba)
  const X = (i: number) => pitch * (i + 0.5);
  const col = (c: Candle) => (c.c >= c.o ? pal.good : pal.bad);
  const sc = (k: "a" | "c" | "dim") => (k === "a" ? pal.a : k === "c" ? "#7dd3fc" : "rgba(255,255,255,.55)");

  // panel inferior: datos
  let panelBars = "",
    panelLines = "",
    panelRef = "",
    panelY: (v: number) => number = () => 0;
  const py0 = ah + gap;
  if (shape.panel === "volume") {
    const vmax = Math.max(1e-9, ...candles.map((c) => c.v)); // un índice real puede venir sin volumen (todo 0): barras vacías, nunca NaN
    panelY = (v) => py0 + ph * (1 - v / vmax);
    panelBars = candles
      .map(
        (c, i) =>
          `<rect x="${r1(X(i) - bw / 2)}" y="${r1(py0 + ph * (1 - c.v / vmax))}" width="${r1(bw)}" height="${r1(ph * (c.v / vmax))}" fill="${col(c)}88"/>`
      )
      .join("");
  } else if (shape.panel === "macd") {
    const m = shape.pre?.macd ?? macdSeries(candles.map((c) => c.c));
    const ab = Math.max(...m.line.map(Math.abs), ...m.signal.map(Math.abs), ...m.hist.map(Math.abs)) * 1.15 || 1;
    panelY = (v) => py0 + ph / 2 - (v / ab) * (ph / 2);
    panelBars = m.hist
      .map(
        (h, i) =>
          `<rect x="${r1(X(i) - bw / 2)}" y="${r1(Math.min(panelY(0), panelY(h)))}" width="${r1(bw)}" height="${r1(Math.max(2, Math.abs(panelY(h) - panelY(0))))}" fill="${h >= 0 ? pal.good : pal.bad}99"/>`
      )
      .join("");
    panelRef = `<line x1="0" y1="${r1(panelY(0))}" x2="${r1(aw)}" y2="${r1(panelY(0))}" stroke="#fff" stroke-opacity=".25" stroke-width="${r1(2 * u)}" stroke-dasharray="8 10"/>`;
    const poly = (arr: number[], c: string) =>
      `<polyline points="${arr.map((v, i) => `${r1(X(i))},${r1(panelY(v))}`).join(" ")}" fill="none" stroke="${c}" stroke-width="${r1(6 * u)}" stroke-linejoin="round" stroke-linecap="round"/>`;
    panelLines = poly(m.signal, "#7dd3fc") + poly(m.line, pal.a);
  } else {
    const isRsi = shape.panel === "rsi";
    panelY = (v) => py0 + ph * (1 - v / 100);
    const refs = isRsi ? [70, 30] : [80, 20];
    panelRef = refs
      .map(
        (v) =>
          `<line x1="0" y1="${r1(panelY(v))}" x2="${r1(aw)}" y2="${r1(panelY(v))}" stroke="#fff" stroke-opacity=".3" stroke-width="${r1(2 * u)}" stroke-dasharray="8 10"/>`
      )
      .join("");
    const pl = (arr: (number | undefined)[], c: string) => {
      const pts = arr
        .map((v, i) => (v === undefined ? "" : `${r1(X(i))},${r1(panelY(v))}`))
        .filter(Boolean)
        .join(" ");
      return `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${r1(6 * u)}" stroke-linejoin="round" stroke-linecap="round"/>`;
    };
    if (isRsi) panelLines = pl(shape.pre?.rsi ?? rsiSeries(candles.map((c) => c.c)), pal.a);
    else {
      const st = shape.pre?.stoch ?? stochSeries(candles);
      panelLines = pl(st.d, "#7dd3fc") + pl(st.k, pal.a);
    }
  }

  // cuerpo: rejilla, zonas, velas y barras (se revela con un barrido de izquierda a derecha: un solo nodo)
  const grid = [0, 1, 2, 3, 4]
    .map(
      (k) =>
        `<line x1="0" y1="${r1((k * ah) / 4)}" x2="${r1(aw)}" y2="${r1((k * ah) / 4)}" stroke="#fff" stroke-opacity=".17" stroke-width="${r1(2 * u)}" stroke-dasharray="8 10"/>`
    )
    .join("");
  const zones = shape.zones
    .map(
      (z) =>
        `<rect x="${r1(X(z.i0) - pitch / 2)}" y="${r1(Y(z.p1))}" width="${r1((z.i1 - z.i0 + 1) * pitch)}" height="${r1(Math.max(2, Y(z.p0) - Y(z.p1)))}" fill="${z.color === "a" ? pal.a : z.color === "good" ? pal.good : pal.bad}" fill-opacity=".18"/>`
    )
    .join("");
  const candleSvg = candles
    .map((c, i) => {
      const cl = col(c),
        top = Y(Math.max(c.o, c.c)),
        bot = Y(Math.min(c.o, c.c));
      return `<line x1="${r1(X(i))}" y1="${r1(Y(c.h))}" x2="${r1(X(i))}" y2="${r1(Y(c.l))}" stroke="${cl}" stroke-width="${r1(4 * u)}"/><rect x="${r1(X(i) - bw / 2)}" y="${r1(top)}" width="${r1(bw)}" height="${r1(Math.max(4 * u, bot - top))}" rx="${r1(2 * u)}" fill="${cl}"/>`;
    })
    .join("");
  const body: N = {
    k: "group",
    x: ax,
    y: ay,
    w: aw,
    h: bodyH,
    st: { clip: true },
    kids: [
      {
        k: "svg",
        x: 0,
        y: 0,
        w: aw,
        h: bodyH,
        st: { svg: svgDoc(aw, bodyH, grid + zones + panelRef + panelBars + candleSvg) }
      }
    ]
  };
  tw(body, "op", 0, 1, a + 0.2, 0.3);
  // tres tiempos que siguen el hilo de una clase: 1) las velas (qué es), 2) las líneas o el indicador (cómo se construye) y 3) el anillo sobre la señal (cómo se lee);
  // en una escena larga se reparten a lo largo de ella (así cambia algo mientras la voz explica) y en una corta entran pronto
  const dur = b - a;
  const reveal = revealSec(a, b, !!pat.steps);
  tw(body, "clipR", 100, 0, a + 0.45, reveal, "none");
  g.kids!.push(body);

  // capa de líneas (niveles, rectas, medias, bandas, panel): aparece cuando ya están las velas
  const parts: string[] = [];
  const dash = `stroke-dasharray="${r1(18 * u)} ${r1(12 * u)}"`;
  for (const p of shape.hlines)
    parts.push(
      `<line x1="0" y1="${r1(Y(p))}" x2="${r1(aw)}" y2="${r1(Y(p))}" stroke="${pal.a}" stroke-width="${r1(5 * u)}" ${dash}/>`
    );
  for (const s of shape.segs) {
    const x0 = X(s.i0),
      y0 = Y(s.p0),
      x1 = X(s.i1),
      y1 = Y(s.p1);
    parts.push(
      `<line x1="${r1(x0)}" y1="${r1(y0)}" x2="${r1(x1)}" y2="${r1(y1)}" stroke="${pal.a}" stroke-width="${r1(6 * u)}" stroke-linecap="round" ${s.dashed ? dash : ""}/>`
    );
  }
  for (const s of shape.series) {
    const pts = s.pts
      .map((p, i) => (p === undefined ? "" : `${r1(X(i))},${r1(Y(p))}`))
      .filter(Boolean)
      .join(" ");
    if (pts)
      parts.push(
        `<polyline points="${pts}" fill="none" stroke="${sc(s.color)}" stroke-width="${r1(6 * u)}" stroke-linejoin="round" stroke-linecap="round" ${s.dashed ? dash : ""}/>`
      );
  }
  parts.push(panelLines);
  const overlay: N = { k: "svg", x: ax, y: ay, w: aw, h: bodyH, st: { svg: svgDoc(aw, bodyH, parts.join("")) } };
  // tiempos humanos: tras ver las velas hacen falta ≈ 2,5 s para entender qué es antes de que aparezca el siguiente elemento, y otros ≈ 2,5 s hasta la señal;
  // con el texto de la narración (beats) los elementos entran un poco ANTES de que la voz los nombre (0,4 s)
  const lead = 0.4;
  const minLines = firstStepAt(a, b, !!pat.steps);
  let tdone = pat.beats
    ? Math.max(minLines, a + pat.beats.lines * dur - lead)
    : dur > 9
      ? a + Math.min(dur * 0.28, 6)
      : a + 0.45 + reveal * 0.85; // líneas, niveles, medias e indicador
  let tring = pat.beats
    ? Math.max(tdone + 2.5, a + pat.beats.ring * dur - lead)
    : dur > 9
      ? a + Math.min(dur * 0.5, 10)
      : tdone + 0.2; // señal que se rodea
  // guion visual con los tiempos REALES de la voz: cada elemento entra con su frase (0,4 s antes), nunca antes de que se vean las velas y con
  // ≥ 1,5 s entre uno y otro (lo que una persona necesita para mirarlo); lo que caería al final de la escena se adelanta para que se vea
  const st = pat.steps;
  const tAt = st ? scheduleSteps(st, a, b) : {};
  if (st) {
    if (tAt.lines !== undefined) tdone = tAt.lines;
    else if (!shape.ma && !shape.segs.length && !shape.hlines.length && !shape.series.length) tdone = minLines;
    if (tAt.ring !== undefined) tring = tAt.ring;
    else tring = Math.max(tring, tdone + 1.5);
  }
  tw(overlay, "op", 0, 1, tdone, 0.6);
  g.kids!.push(overlay);

  // marca vertical y anillo en el panel (cruce o extremo del indicador)
  if (shape.panelMark >= 0) {
    const cx = ax + X(shape.panelMark);
    const val =
      shape.panel === "volume"
        ? candles[shape.panelMark]!.v
        : shape.panel === "macd"
          ? (() => {
              const m = shape.pre?.macd ?? macdSeries(candles.map((c) => c.c));
              return (m.line[shape.panelMark]! + m.signal[shape.panelMark]!) / 2;
            })()
          : shape.panel === "rsi"
            ? (shape.pre?.rsi ?? rsiSeries(candles.map((c) => c.c)))[shape.panelMark]!
            : ((shape.pre?.stoch ?? stochSeries(candles)).k[shape.panelMark] ?? 50);
    const cy = ay + panelY(val);
    const v: N = { k: "rect", x: cx - 2 * u, y: ay, w: 4 * u, h: bodyH, st: { fill: `${pal.a}66` } };
    tw(v, "op", 0, 1, tring, 0.5);
    const ring: N = {
      k: "rect",
      x: cx - 62 * u,
      y: cy - 62 * u,
      w: 124 * u,
      h: 124 * u,
      st: { radp: 50, bw: 6 * u, bc: pal.a }
    };
    tw(ring, "op", 0, 1, tring, 0.3);
    tw(ring, "s", 1.7, 1, tring, 0.5, "back.out(2)");
    pulse(ring, tring + 0.6, b - 0.4, 1.12, 1.1);
    g.kids!.push(v, ring);
  }
  // anillos sobre las velas clave
  shape.rings.forEach(([i0, i1], k) => {
    const sel = candles.slice(i0, i1 + 1);
    const top = Math.min(...sel.map((c) => Y(c.h))),
      bot = Math.max(...sel.map((c) => Y(c.l)));
    const cx = ax + (X(i0) + X(i1)) / 2,
      cy = ay + (top + bot) / 2;
    const rad = Math.max(60 * u, Math.max(bot - top, (i1 - i0) * pitch + pitch) / 2 + 34 * u);
    const ring: N = {
      k: "rect",
      x: cx - rad,
      y: cy - rad,
      w: 2 * rad,
      h: 2 * rad,
      st: { radp: 50, bw: 6 * u, bc: pal.a }
    };
    const t = tring + k * 0.25;
    tw(ring, "op", 0, 1, t, 0.3);
    tw(ring, "s", 1.7, 1, t, 0.5, "back.out(2)");
    pulse(ring, t + 0.6, b - 0.4, 1.12, 1.1);
    g.kids!.push(ring);
  });
  // escalera de máximos y mínimos crecientes (o decrecientes): se traza de izquierda a derecha mientras la voz los define
  if (tAt.swings !== undefined && shape.swings && shape.swings.length > 2) {
    const pts = shape.swings.map((p) => `${r1(X(p.i))},${r1(Y(p.p))}`).join(" ");
    const dots = shape.swings
      .map(
        (p, k) =>
          `<circle cx="${r1(X(p.i))}" cy="${r1(Y(p.p))}" r="${r1(9 * u)}" fill="${k % 2 ? pal.good : "#ffffff"}"/>`
      )
      .join("");
    const zz: N = {
      k: "svg",
      x: ax,
      y: ay,
      w: aw,
      h: bodyH,
      st: {
        svg: svgDoc(
          aw,
          bodyH,
          `<polyline points="${pts}" fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-width="${r1(4 * u)}" stroke-linejoin="round" stroke-dasharray="${r1(10 * u)} ${r1(8 * u)}"/>${dots}`
        )
      }
    };
    tw(zz, "op", 0, 1, tAt.swings, 0.3);
    tw(zz, "clipR", 100, 0, tAt.swings, 1.6, "power1.inOut");
    // cuando entra la recta, la escalera se atenúa (deja de ser lo importante)
    if (tAt.lines !== undefined && tAt.lines > tAt.swings) tw(zz, "op", 1, 0.35, tAt.lines, 0.6);
    g.kids!.push(zz);
  }
  // puntos de contacto con la recta («al menos tres mínimos»): aparecen uno a uno cuando la voz habla de los toques
  if (tAt.touches !== undefined && shape.touches?.length) {
    shape.touches.forEach((p, k) => {
      const r = 15 * u;
      const dot: N = {
        k: "rect",
        x: ax + X(p.i) - r,
        y: ay + Y(p.p) - r,
        w: 2 * r,
        h: 2 * r,
        st: { fill: "#ffffff", radp: 50, bw: 5 * u, bc: pal.a, sh: [{ dx: 0, dy: 0, b: 16, c: pal.a }] }
      };
      const t = tAt.touches! + k * 0.3;
      tw(dot, "op", 0, 1, t, 0.25);
      tw(dot, "s", 2, 1, t, 0.4, "back.out(2)");
      if (tAt.touchesAgain !== undefined) {
        // la voz vuelve a los toques: se cuentan otra vez, uno a uno
        tw(dot, "s", 1, 1.7, tAt.touchesAgain + k * 0.35, 0.2, "power2.out");
        tw(dot, "s", 1.7, 1, tAt.touchesAgain + k * 0.35 + 0.2, 0.35, "power2.in");
      }
      g.kids!.push(dot);
    });
  }
  const key = shape.rings[0]?.[1] ?? -1;
  // vela de confirmación (la siguiente a la vela clave)
  if (tAt.confirm !== undefined && key >= 0 && key + 1 < n) {
    const c = candles[key + 1]!;
    const top = Y(c.h),
      bot = Y(c.l);
    const rad = Math.max(48 * u, (bot - top) / 2 + 28 * u);
    const cx = ax + X(key + 1),
      cy = ay + (top + bot) / 2;
    const ring: N = {
      k: "rect",
      x: cx - rad,
      y: cy - rad,
      w: 2 * rad,
      h: 2 * rad,
      st: { radp: 50, bw: 6 * u, bc: col(c) }
    };
    tw(ring, "op", 0, 1, tAt.confirm, 0.3);
    tw(ring, "s", 1.7, 1, tAt.confirm, 0.5, "back.out(2)");
    g.kids!.push(ring);
  }
  // nivel que la voz nombra en un patrón de velas («coincide con una resistencia»): en el máximo (o mínimo) de la vela clave, con su palabra literal
  if (tAt.level !== undefined && st?.level && key >= 0) {
    const kc = candles[key]!;
    const py = ay + Y(st.level.side === "high" ? kc.h : kc.l);
    const ln: N = {
      k: "svg",
      x: ax,
      y: py - 4 * u,
      w: aw,
      h: 8 * u,
      st: {
        svg: svgDoc(
          aw,
          8 * u,
          `<line x1="0" y1="${r1(4 * u)}" x2="${r1(aw)}" y2="${r1(4 * u)}" stroke="${pal.a}" stroke-width="${r1(5 * u)}" ${dash}/>`
        )
      }
    };
    tw(ln, "op", 0, 1, tAt.level, 0.4);
    tw(ln, "clipR", 100, 0, tAt.level, 0.6, "power2.out");
    // la palabra va por fuera del nivel, salvo que no quepa entre el nivel y el borde del gráfico
    const above = st.level.side === "high" ? py - ay > 70 * u : ay + ah - py < 70 * u;
    const lab = text(ax + 18 * u, py + (above ? -46 : 14) * u, st.level.word, 30 * u, 800, pal.a, {
      ha: "left",
      align: "left"
    });
    tw(lab, "op", 0, 1, tAt.level + 0.2, 0.4);
    g.kids!.push(ln, lab);
  }
  return g;
}
