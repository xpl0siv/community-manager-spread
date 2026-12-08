import type { Pal } from "./design.js";
import type { N, Tw } from "./native.js";

/**
 * Escenas del formato de bolsa («porquecae»): gancho con cifra gigante, gráfico de línea con marcas de hechos, balance, ranking y veredicto.
 * Todo son cifras ya calculadas y verificadas (ver @cms/dossier): aquí solo se dibujan. Función pura: dossier + paleta + duración → nodos.
 * La forma de entrada es estructural (no depende del paquete @cms/dossier).
 */
export interface DossierEventIn {
  date: string;
  label: string;
  dayMovePct: number;
  verified: boolean;
}
export interface DossierTickerIn {
  ticker: string;
  name: string;
  currency: string;
  proxy?: string;
  dates: string[];
  points: number[];
  last: number;
  events: DossierEventIn[];
  sincePct: number;
  fromPeakPct: number;
}
export interface DossierIn {
  kicker: string;
  headline: string;
  hook: { value: string; text: string; tone: "up" | "down" };
  tickers: DossierTickerIn[];
  balance: { kind: "ticker" | "news"; label: string; text: string; tone: "up" | "down" | "news"; source?: string }[];
  verdict: { text: string };
  /** Reacción del mercado en cada hecho con fecha (p. ej. elecciones 2023 y 2026). */
  comparison?: {
    title: string;
    ticker: string;
    name: string;
    rows: { label: string; date: string; sessionDate: string; dayPct: number; weekPct?: number; monthPct?: number }[];
  };
  ranking?: {
    title: string;
    period: string;
    up: { ticker: string; name: string; pct: number }[];
    down: { ticker: string; name: string; pct: number }[];
    all: { ticker: string; name: string; pct: number }[];
  };
}
export interface DossierSceneOpts {
  W: number;
  H: number;
  duration: number;
  pal: Pal;
  /** Nombre del canal para el aviso final («¿Por Qué Cae? · No es asesoramiento financiero»). Vacío = solo el aviso. */
  brand?: string;
  /** Texto del botón del cierre. */
  cta?: string;
  /** Frases de la narración con su momento (para las tarjetas de frase clave del director). Sin ellas, el director solo amplía gráficos. */
  phrases?: { start: number; end: number; text: string }[];
  /** Guion: si nombra un patrón de velas (colgado, martillo, estrella fugaz, doji) el director añade su escena de velas (hasta 2 conceptos). */
  script?: string;
  /** Duración máxima de una escena sin cambio visual (s). Por defecto 9,5. */
  maxScene?: number;
}

const r3 = (n: number) => +n.toFixed(3);
const R = Math.round;
const SERIES_COLORS = ["#5b9bff", "#b08cff", "#2dd4bf", "#f5c451"];

function tw(n: N, p: string, f: number | undefined, t: number, at: number, d: number, e = "none") {
  (n.tw ??= []).push({ p, f, t, at: r3(at), d: r3(d), e } as Tw);
}
/** Latido continuo: escala hasta `amp` y vuelve, cada `period` s, entre `from` y `to` (nada se queda quieto mucho rato). */
function pulse(n: N, from: number, to: number, amp = 1.3, period = 0.9) {
  for (let t = from; t + period <= to + 0.01; t += period) {
    tw(n, "s", 1, amp, t, period / 2, "power1.out");
    tw(n, "s", amp, 1, t + period / 2, period / 2, "power1.in");
  }
}
/** Entrada suave: aparece y sube. */
function enter(n: N, at: number, d = 0.45, dy = 28) {
  tw(n, "op", 0, 1, at, d, "power2.out");
  tw(n, "y", dy, 0, at, d, "power3.out");
}
const text = (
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
  // texto centrado: el bloque mide `tw` (por defecto 960 px) y cada línea se centra dentro; así no se recorta con interletraje ni cuando salta de línea
  st: {
    text: t,
    fs,
    fw,
    lh: 1.12,
    color,
    ha: "center",
    ...((o.ha ?? "center") === "center" ? { align: "center", tw: 960 } : {}),
    ...o
  }
});

const numFmt = (v: number, dec = 2) =>
  new Intl.NumberFormat("es-ES", { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v);
const cur = (c: string) => (c === "USD" ? "$" : c === "EUR" ? "€" : c);
const sgn = (n: number, d = 0) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${numFmt(Math.abs(n), d)}%`;
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dmy = (iso: string) => `${Number(iso.slice(8, 10))} ${MES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const mdate = (iso: string) => `${MES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}`;

/** Reparto del tiempo entre escenas: pesos relativos, mínimo 3 s por escena si cabe. */
export function allocate(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const min = Math.min(3, total / weights.length);
  let raw = weights.map((w) => Math.max(min, (w / sum) * total));
  const k = total / raw.reduce((a, b) => a + b, 0);
  raw = raw.map((x) => x * k);
  return raw.map(r3);
}

interface Scene {
  group: N;
  start: number;
  end: number;
}
const sceneGroup = (W: number, H: number, start: number, end: number): N => ({
  k: "group",
  x: 0,
  y: 0,
  w: W,
  h: H,
  vis: [r3(start), r3(end)],
  kids: []
});

function hook(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const up = d.hook.tone === "up";
  const col = up ? pal.good : pal.bad;
  // el titular largo baja hasta casi media pantalla: el kicker y la cifra se colocan por debajo/encima
  // del bloque del titular para que nada se superponga (antes la cifra gigante caía sobre el titular)
  const fsHead = d.headline.length > 22 ? 96 : 116;
  const cpl = Math.max(8, Math.floor((W - 140) / (fsHead * 0.56)));
  const lines = Math.max(1, Math.ceil(d.headline.length / cpl));
  const headH = lines * fsHead * 1.02;
  const headBottom = H * 0.29 + headH;
  const kicker = text(W / 2, H * 0.29 - headH - 30, d.kicker, 36, 800, pal.a, {
    ls: 0.14,
    tsh: { dx: 0, dy: 0, b: 24, c: `${pal.a}55` }
  });
  enter(kicker, a + 0.1);
  const head = text(W / 2, H * 0.29, d.headline, fsHead, 900, "#ffffff", {
    tw: W - 140,
    lh: 1.02,
    ls: -0.01,
    tsh: { dx: 0, dy: 4, b: 18, c: "rgba(0,0,0,.6)" }
  });
  enter(head, a + 0.25, 0.5);
  g.kids!.push(kicker, head);
  if (d.hook.value) {
    const valFs = d.hook.value.length > 6 ? 200 : 240;
    const valY = Math.max(H * 0.43, headBottom + valFs * 0.62 + 24);
    const val = text(W / 2, valY, d.hook.value, valFs, 900, col, {
      ls: -0.03,
      tsh: { dx: 0, dy: 0, b: 60, c: `${col}88` }
    });
    tw(val, "op", 0, 1, a + 0.6, 0.3);
    tw(val, "s", 0.6, 1, a + 0.6, 0.55, "back.out(2.2)");
    const sub = text(W / 2, Math.min(valY + valFs * 0.62 + 70, H - 520), d.hook.text, 44, 700, "#ffffff", {
      tw: W - 160
    });
    enter(sub, a + 1.0);
    pulse(val, a + 1.3, b - 0.3, 1.045, 1.1); // la cifra «respira» mientras se lee
    g.kids!.push(val, sub);
  }
  return { group: g, start: a, end: b };
}

/** Gráfico de línea de un valor, con marcas verticales en los hechos y el cambio desde el primero. */
function tickerScene(t: DossierTickerIn, idx: number, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const color = SERIES_COLORS[idx % SERIES_COLORS.length]!;
  const title = text(W / 2, H * 0.135, `${t.name} (${t.ticker})${t.proxy ? ` · ${t.proxy}` : ""}`, 46, 800, "#ffffff", {
    tw: W - 120
  });
  enter(title, a + 0.1);
  g.kids!.push(title);
  // área del gráfico
  const ax = 50,
    aw = W - 100,
    ay = H * 0.2,
    ah = H * 0.31;
  const VW = 1000,
    VH = R((VW * ah) / aw),
    pad = 30;
  const n = t.points.length;
  const lo = Math.min(...t.points),
    hi = Math.max(...t.points),
    span = hi - lo || 1;
  const X = (k: number) => R((k / (n - 1)) * VW);
  const Y = (v: number) => R(pad + (1 - (v - lo) / span) * (VH - 2 * pad));
  const svg = (inner: string, defs = "") =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${defs}${inner}</svg>`;
  const grid = [0, 1, 2, 3]
    .map((k) => {
      const yy = R(pad + (k * (VH - 2 * pad)) / 3);
      return `<line x1="0" y1="${yy}" x2="${VW}" y2="${yy}" stroke="#ffffff" stroke-opacity=".09" stroke-width="2" stroke-dasharray="8 10"/>`;
    })
    .join("");
  const frame: N = {
    k: "rect",
    x: ax - 20,
    y: ay - 20,
    w: aw + 40,
    h: ah + 40,
    st: { fill: "rgba(10,18,40,.55)", rad: 22 }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  const gridN: N = { k: "svg", x: ax, y: ay, w: aw, h: ah, st: { svg: svg(grid) } };
  const pts = t.points.map((v, k) => `${X(k)},${Y(v)}`).join(" ");
  const defs = `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
  const draw = 1.6; // s que tarda en dibujarse
  const clipG = (inner: string, d?: string): N => ({
    k: "group",
    x: ax,
    y: ay,
    w: aw,
    h: ah,
    st: { clip: true },
    kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg: svg(inner, d) } }]
  });
  const area = clipG(`<polygon points="${pts} ${VW},${VH} 0,${VH}" fill="url(#a)"/>`, defs);
  tw(area, "clipR", 100, 0, a + 0.4, draw, "power2.inOut");
  const line = clipG(
    `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
  );
  tw(line, "clipR", 100, 0, a + 0.4, draw, "power2.inOut");
  g.kids!.push(frame, gridN, area, line);
  // ejes: precio mínimo/máximo a la derecha y fechas extremas debajo
  const axis = (s: string, x: number, y: number, ha: "left" | "right" | "center") =>
    text(x, y, s, 24, 600, pal.dim, { ha });
  g.kids!.push(
    axis(`${numFmt(hi, hi >= 100 ? 0 : 2)} ${cur(t.currency)}`, ax + aw - 6, ay - 12, "right"),
    axis(`${numFmt(lo, lo >= 100 ? 0 : 2)} ${cur(t.currency)}`, ax + aw - 6, ay + ah - 30, "right")
  );
  g.kids!.push(
    axis(mdate(t.dates[0]!), ax, ay + ah + 32, "left"),
    axis(mdate(t.dates[n - 1]!), ax + aw, ay + ah + 32, "right")
  );
  // marcas de los hechos: línea vertical discontinua, punto y etiqueta (aparecen cuando la línea llega)
  t.events.forEach((e, k) => {
    const i = t.dates.indexOf(e.date);
    if (i < 0) return;
    const px = ax + (X(i) / VW) * aw,
      py = ay + (Y(t.points[i]!) / VH) * ah;
    const at = a + 0.4 + (i / (n - 1)) * draw;
    const col = e.dayMovePct >= 0 ? pal.good : pal.bad;
    const v: N = { k: "rect", x: px - 1.5, y: ay, w: 3, h: py - ay, st: { fill: "rgba(255,255,255,.28)" } };
    const dot: N = {
      k: "rect",
      x: px - 11,
      y: py - 11,
      w: 22,
      h: 22,
      st: { fill: col, bw: 4, bc: "#ffffff", radp: 50 }
    };
    const lab = text(Math.min(Math.max(px, ax + 150), ax + aw - 150), ay + 18 + (k % 3) * 40, e.label, 28, 800, col, {
      tsh: { dx: 0, dy: 2, b: 10, c: "rgba(0,0,0,.85)" }
    });
    for (const nn of [v, dot, lab]) tw(nn, "op", 0, 1, at, 0.3);
    tw(dot, "s", 0.3, 1, at, 0.4, "back.out(2.5)");
    pulse(dot, at + 0.5 + k * 0.15, b - 0.3, 1.45, 1.0);
    g.kids!.push(v, dot, lab);
  });
  // punto vivo en el último precio: la serie sigue «en directo» hasta el final de la escena
  {
    const lx = ax + aw,
      ly = ay + (Y(t.points[n - 1]!) / VH) * ah;
    const live: N = {
      k: "rect",
      x: lx - 13,
      y: ly - 13,
      w: 26,
      h: 26,
      st: { fill: color, bw: 4, bc: "#ffffff", radp: 50 }
    };
    tw(live, "op", 0, 1, a + 0.4 + draw, 0.3);
    pulse(live, a + 0.4 + draw + 0.3, b - 0.3, 1.6, 0.8);
    g.kids!.push(live);
  }
  // precio actual y cambio desde el primer hecho
  const up = t.sincePct >= 0,
    col = up ? pal.good : pal.bad;
  const price = text(
    W * 0.28,
    ay + ah + 100,
    `${numFmt(t.last, t.last >= 100 ? 0 : 2)} ${cur(t.currency)}`,
    76,
    900,
    "#ffffff",
    { tsh: { dx: 0, dy: 0, b: 30, c: `${color}66` } }
  );
  const pl = text(W * 0.28, ay + ah + 192, "precio actual", 26, 600, pal.dim);
  const chg = text(W * 0.72, ay + ah + 100, sgn(t.sincePct), 76, 900, col, {
    tsh: { dx: 0, dy: 0, b: 30, c: `${col}66` }
  });
  const cl = text(W * 0.72, ay + ah + 192, "desde el primer hecho", 26, 600, pal.dim);
  for (const nn of [price, pl, chg, cl]) enter(nn, a + 0.4 + draw * 0.6, 0.5, 20);
  g.kids!.push(price, pl, chg, cl);
  return { group: g, start: a, end: b };
}

/** Comparación base 100: todos los valores parten de 100 en la misma fecha y se ve quién va mejor. */
function compareScene(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const ts = d.tickers.slice(0, 4);
  const start = ts.map((t) => t.dates[0]!).reduce((x, y) => (x > y ? x : y));
  const end = ts.map((t) => t.dates[t.dates.length - 1]!).reduce((x, y) => (x < y ? x : y));
  const days = [...new Set(ts.flatMap((t) => t.dates))].filter((x) => x >= start && x <= end).sort();
  // valor de cada ticker en cada día común (se arrastra el último conocido) y base 100 en el primer día
  const lines = ts.map((t) => {
    let j = 0;
    const raw = days.map((day) => {
      while (j + 1 < t.dates.length && t.dates[j + 1]! <= day) j++;
      return t.points[j]!;
    });
    return raw.map((v) => (v / raw[0]!) * 100);
  });
  const title = text(W / 2, H * 0.12, "COMPARATIVA", 40, 800, pal.a, { ls: 0.14 });
  const sub = text(W / 2, H * 0.12 + 62, `Base 100 · desde ${mdate(start)}`, 30, 600, "#ffffff");
  enter(title, a + 0.1);
  enter(sub, a + 0.25);
  g.kids!.push(title, sub);
  const ax = 50,
    aw = W - 100,
    ay = H * 0.24,
    ah = H * 0.3;
  const VW = 1000,
    VH = R((VW * ah) / aw),
    pad = 30;
  const all = lines.flat();
  const lo = Math.min(...all, 100),
    hi = Math.max(...all, 100),
    span = hi - lo || 1;
  const X = (k: number) => R((k / Math.max(1, days.length - 1)) * VW);
  const Y = (v: number) => R(pad + (1 - (v - lo) / span) * (VH - 2 * pad));
  const svg = (inner: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${inner}</svg>`;
  const frame: N = {
    k: "rect",
    x: ax - 20,
    y: ay - 20,
    w: aw + 40,
    h: ah + 40,
    st: { fill: "rgba(10,18,40,.55)", rad: 22 }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  const base100 = `<line x1="0" y1="${Y(100)}" x2="${VW}" y2="${Y(100)}" stroke="#ffffff" stroke-opacity=".35" stroke-width="3" stroke-dasharray="10 10"/>`;
  g.kids!.push(frame, { k: "svg", x: ax, y: ay, w: aw, h: ah, st: { svg: svg(base100) } });
  const draw = 1.8;
  ts.forEach((t, k) => {
    const color = SERIES_COLORS[k % SERIES_COLORS.length]!;
    const pts = lines[k]!.map((v, i) => `${X(i)},${Y(v)}`).join(" ");
    const ln: N = {
      k: "group",
      x: ax,
      y: ay,
      w: aw,
      h: ah,
      st: { clip: true },
      kids: [
        {
          k: "svg",
          x: 0,
          y: 0,
          w: aw,
          h: ah,
          st: {
            svg: svg(
              `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
            )
          }
        }
      ]
    };
    tw(ln, "clipR", 100, 0, a + 0.4, draw, "power2.inOut");
    g.kids!.push(ln);
    // punto vivo al final de la línea
    const last = lines[k]![lines[k]!.length - 1]!;
    const dot: N = {
      k: "rect",
      x: ax + aw - 13,
      y: ay + (Y(last) / VH) * ah - 13,
      w: 26,
      h: 26,
      st: { fill: color, bw: 4, bc: "#ffffff", radp: 50 }
    };
    tw(dot, "op", 0, 1, a + 0.4 + draw, 0.3);
    pulse(dot, a + 0.4 + draw + 0.3, b - 0.3, 1.6, 0.8);
    g.kids!.push(dot);
  });
  // leyenda ordenada de mejor a peor, con el cambio de cada uno
  const order = ts.map((t, k) => ({ t, k, pct: lines[k]![lines[k]!.length - 1]! - 100 })).sort((x, y) => y.pct - x.pct);
  order.forEach(({ t, k, pct }, row) => {
    const color = SERIES_COLORS[k % SERIES_COLORS.length]!;
    const y = ay + ah + 90 + row * 92;
    const chip: N = { k: "rect", x: 90, y: y + 14, w: 26, h: 26, st: { fill: color, radp: 50 } };
    const name = text(140, y, t.name.length > 16 ? t.ticker : t.name, 46, 800, "#ffffff", { ha: "left", tw: 520 });
    const val = text(W - 90, y, sgn(pct, 1), 56, 900, pct >= 0 ? pal.good : pal.bad, { ha: "right", tw: 360 });
    for (const nn of [chip, name, val]) enter(nn, a + 0.5 + draw * 0.55 + row * 0.3, 0.45, 24);
    g.kids!.push(chip, name, val);
  });
  return { group: g, start: a, end: b };
}

/** Reacción del mercado en cada hecho con fecha: una tarjeta por hecho con la cifra de la sesión (grande) y a 5 y 21 sesiones. */
function eventsScene(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const cmp = d.comparison!;
  const g = sceneGroup(W, H, a, b);
  const k0 = text(W / 2, H * 0.12, "ASÍ REACCIONÓ", 38, 800, pal.a, { ls: 0.14 });
  const t0 = text(W / 2, H * 0.12 + 58, cmp.name.toUpperCase(), 78, 900, "#ffffff", { tw: W - 120 });
  enter(k0, a + 0.1);
  enter(t0, a + 0.25);
  g.kids!.push(k0, t0);
  const rows = cmp.rows.slice(0, 4);
  const top = H * 0.27;
  const rh = Math.min(330, (H * 0.58) / Math.max(1, rows.length));
  rows.forEach((r, k) => {
    const y = top + k * (rh + 22);
    const col = r.dayPct >= 0 ? pal.good : pal.bad;
    const card: N = { k: "group", x: 60, y, w: W - 120, h: rh, kids: [] };
    card.kids!.push({
      k: "rect",
      x: 0,
      y: 0,
      w: W - 120,
      h: rh,
      st: { fill: "rgba(10,18,40,.92)", rad: 22, sh: [{ dx: 0, dy: 12, b: 30, c: "rgba(0,0,0,.4)" }] }
    });
    card.kids!.push({ k: "rect", x: 0, y: 0, w: 12, h: rh, st: { fill: col } });
    card.kids!.push(text(48, 28, r.label, 40, 800, "#ffffff", { ha: "left", tw: W - 260 }));
    card.kids!.push(
      text(48, 28 + 52, `sesión del ${dmy(r.sessionDate)}`, 28, 600, pal.dim, { ha: "left", tw: W - 260 })
    );
    const big = text((W - 120) / 2, rh * 0.3, sgn(r.dayPct, 1), rh > 250 ? 128 : 100, 900, col, {
      tsh: { dx: 0, dy: 0, b: 40, c: `${col}77` }
    });
    card.kids!.push(big);
    const extra = [
      r.weekPct === undefined ? "" : `5 sesiones ${sgn(r.weekPct, 1)}`,
      r.monthPct === undefined ? "" : `21 sesiones ${sgn(r.monthPct, 1)}`
    ]
      .filter(Boolean)
      .join("  ·  ");
    if (extra) card.kids!.push(text((W - 120) / 2, rh - 62, extra, 30, 700, pal.dim, { tw: W - 200 }));
    enter(card, a + 0.4 + k * 0.5, 0.5);
    pulse(big, a + 1.2 + k * 0.5, b - 0.3, 1.04, 1.2);
    g.kids!.push(card);
  });
  return { group: g, start: a, end: b };
}

function balance(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const title = text(W / 2, H * 0.16, "EL BALANCE", 40, 800, pal.a, { ls: 0.14 });
  enter(title, a + 0.1);
  g.kids!.push(title);
  const rows = d.balance.slice(0, 4);
  const rh = Math.min(230, (H * 0.5) / Math.max(1, rows.length));
  rows.forEach((r, k) => {
    const y = H * 0.22 + k * (rh + 22);
    const col = r.tone === "up" ? pal.good : r.tone === "down" ? pal.bad : pal.a;
    const card: N = { k: "group", x: 60, y, w: W - 120, h: rh, kids: [] };
    card.kids!.push({
      k: "rect",
      x: 0,
      y: 0,
      w: W - 120,
      h: rh,
      st: { fill: "rgba(10,18,40,.92)", rad: 20, sh: [{ dx: 0, dy: 12, b: 30, c: "rgba(0,0,0,.4)" }] }
    });
    card.kids!.push({ k: "rect", x: 0, y: 0, w: 10, h: rh, st: { fill: col } });
    card.kids!.push(text(44, 26, r.label, 38, 800, col, { ha: "left", tw: W - 220 }));
    card.kids!.push(text(44, 82, r.text, 32, 600, "#ffffff", { ha: "left", tw: W - 220, lh: 1.2 }));
    if (r.source) {
      const lines = Math.max(1, Math.ceil(r.text.length / 40));
      card.kids!.push(
        text(44, 82 + lines * 40 + 8, `Fuente: ${r.source}`, 26, 600, pal.dim, { ha: "left", tw: W - 220 })
      );
    }
    enter(card, a + 0.35 + k * 0.45, 0.5);
    g.kids!.push(card);
  });
  return { group: g, start: a, end: b };
}

/** Ranking: barras de rentabilidad de todos los instrumentos (ordenados) y, aparte, los tres que más suben y los tres que más caen. */
function rankingBars(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const rk = d.ranking!;
  const g = sceneGroup(W, H, a, b);
  const title = text(W / 2, H * 0.12, rk.title, 46, 800, "#ffffff");
  enter(title, a + 0.1);
  g.kids!.push(title);
  const rows = rk.all.slice(0, 16);
  const top = H * 0.19,
    rh = Math.min(58, (H * 0.46) / Math.max(1, rows.length));
  const max = Math.max(...rows.map((r) => Math.abs(r.pct)), 1);
  const bx = 250,
    bw = W - bx - 210;
  rows.forEach((r, k) => {
    const y = top + k * rh;
    const col = r.pct >= 0 ? pal.good : pal.bad;
    const lab = text(50, y + 6, r.name.length > 14 ? r.ticker : r.name, 28, 700, "#ffffff", { ha: "left" });
    const bar: N = {
      k: "rect",
      x: bx,
      y: y + 8,
      w: Math.max(6, (Math.abs(r.pct) / max) * bw),
      h: rh * 0.5,
      ox: 0,
      oy: 0.5,
      st: { fill: col, rad: 8 }
    };
    tw(bar, "sx", 0, 1, a + 0.4 + k * 0.08, 0.7, "power3.out");
    const val = text(W - 50, y + 6, sgn(r.pct), 28, 800, col, { ha: "right" });
    tw(val, "op", 0, 1, a + 0.5 + k * 0.08, 0.3);
    g.kids!.push(lab, bar, val);
  });
  const note = text(W / 2, top + rows.length * rh + 6, `Variación del precio ${rk.period}`, 24, 600, pal.dim);
  g.kids!.push(note);
  return { group: g, start: a, end: b };
}

function rankingTop(d: DossierIn, o: DossierSceneOpts, a: number, b: number, kind: "up" | "down"): Scene {
  const { W, H, pal } = o;
  const rk = d.ranking!;
  const g = sceneGroup(W, H, a, b);
  const col = kind === "up" ? pal.good : pal.bad;
  const rows = (kind === "up" ? rk.up : rk.down).slice(0, 3);
  const title = text(W / 2, H * 0.17, kind === "up" ? "LOS QUE MÁS SUBEN" : "LOS QUE MÁS CAEN", 40, 800, pal.a, {
    ls: 0.14
  });
  enter(title, a + 0.1);
  g.kids!.push(title);
  rows.forEach((r, k) => {
    const y = H * 0.25 + k * 250;
    const v = text(W / 2, y, sgn(r.pct), 150, 900, col, { tsh: { dx: 0, dy: 0, b: 40, c: `${col}77` } });
    const n = text(W / 2, y + 160, r.name, 34, 700, pal.dim);
    for (const nn of [v, n]) enter(nn, a + 0.35 + k * 0.4, 0.5);
    g.kids!.push(v, n);
  });
  return { group: g, start: a, end: b };
}

function verdict(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const t = text(W / 2, H * 0.3, "EL VEREDICTO", 104, 900, "#ffffff", { ls: -0.01 });
  enter(t, a + 0.1, 0.5);
  const body = text(W / 2, H * 0.3 + 160, d.verdict.text, 48, 700, "#ffffff", { tw: W - 160, lh: 1.2 });
  enter(body, a + 0.4, 0.5);
  const btn: N = {
    k: "label",
    x: W / 2,
    y: H * 0.3 + 160 + 330,
    w: 0,
    st: {
      text: o.cta ?? "COMENTA",
      fs: 54,
      fw: 900,
      color: "#1a1204",
      py: 24,
      px: 78,
      rad: 52,
      fill: pal.a,
      ha: "center",
      sh: [{ dx: 0, dy: 14, b: 36, c: "rgba(0,0,0,.45)" }]
    }
  };
  tw(btn, "op", 0, 1, a + 0.8, 0.4);
  tw(btn, "s", 0.6, 1, a + 0.8, 0.5, "back.out(2.4)");
  const disc = text(
    W / 2,
    H * 0.3 + 160 + 480,
    `${o.brand ? `¿${o.brand}? · ` : ""}No es asesoramiento financiero`,
    28,
    600,
    pal.dim
  );
  enter(disc, a + 1.1, 0.4, 10);
  g.kids!.push(t, body, btn, disc);
  return { group: g, start: a, end: b };
}

/** Días en común entre las series (para decidir si la comparación tiene sentido). */
function commonDays(d: DossierIn): number {
  const ts = d.tickers.slice(0, 4);
  const start = ts.map((t) => t.dates[0]!).reduce((x, y) => (x > y ? x : y));
  const end = ts.map((t) => t.dates[t.dates.length - 1]!).reduce((x, y) => (x < y ? x : y));
  return new Set(ts.flatMap((t) => t.dates).filter((x) => x >= start && x <= end)).size;
}

export type CandleKind =
  | "hanging"
  | "hammer"
  | "shooting"
  | "doji"
  | "support"
  | "resistance"
  | "uptrend"
  | "downtrend"
  | "ma"
  | "breakout"
  | "gap"
  | "volatility"
  | "macd";
const PATTERNS: { kind: CandleKind; rx: RegExp }[] = [
  { kind: "hanging", rx: /(?<![a-z])(hombre\s+colgado|colgado)(?![a-z])/ },
  { kind: "hammer", rx: /(?<![a-z])martillo(?![a-z])/ },
  { kind: "shooting", rx: /(?<![a-z])estrella\s+fugaz(?![a-z])/ },
  { kind: "doji", rx: /(?<![a-z])doji(?![a-z])/ },
  { kind: "support", rx: /(?<![a-z])soportes?(?![a-z])/ },
  { kind: "resistance", rx: /(?<![a-z])resistencias?(?![a-z])/ },
  { kind: "uptrend", rx: /(?<![a-z])(tendencia|mercado)\s+alcista(?![a-z])/ },
  { kind: "downtrend", rx: /(?<![a-z])(tendencia|mercado)\s+bajista(?![a-z])/ },
  { kind: "ma", rx: /(?<![a-z])medias?\s+mov(?:il|iles)(?![a-z])/ },
  { kind: "breakout", rx: /(?<![a-z])(rotura|ruptura|breakout)(?![a-z])/ },
  { kind: "gap", rx: /(?<![a-z])gaps?(?![a-z])/ },
  { kind: "volatility", rx: /(?<![a-z])volatilidad(?![a-z])/ },
  { kind: "macd", rx: /(?<![a-z])macd(?![a-z])/ }
];
/** Conceptos de bolsa nombrados en el texto (patrones de velas, soporte/resistencia, tendencias, media móvil, rotura, gap, volatilidad), en orden de aparición, con el literal del texto (máx. `max`, distintos). */
export function detectCandleConcepts(text: string, max = 2): { kind: CandleKind; label: string }[] {
  const t = text.normalize("NFC");
  const flat = t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");
  if (flat.length !== t.length) return [];
  const hits: { kind: CandleKind; label: string; at: number }[] = [];
  for (const { kind, rx } of PATTERNS) {
    const m = rx.exec(flat);
    if (m) hits.push({ kind, label: t.slice(m.index, m.index + m[0].length), at: m.index });
  }
  return hits
    .sort((x, y) => x.at - y.at)
    .slice(0, max)
    .map(({ kind, label }) => ({ kind, label }));
}
/** El primer concepto nombrado (compatibilidad). */
export const detectCandlePattern = (text: string) => detectCandleConcepts(text, 1)[0];

export interface Candle {
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}
export interface ConceptShape {
  candles: Candle[];
  /** Vela clave a rodear con el anillo (-1 = ninguna). */
  at: number;
  /** Líneas horizontales de precio (soporte, resistencia, rotura). */
  hlines: number[];
  /** Recta de tendencia entre dos velas (índice, precio). */
  trend?: [number, number, number, number];
  /** Dibujar la media móvil simple de 6 velas. */
  ma?: boolean;
  /** Mostrar el panel del indicador MACD (12, 26, 9) bajo las velas. */
  macd?: boolean;
}
/** Media móvil exponencial (semilla: el primer valor). */
export function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  values.forEach((v, i) => out.push(i === 0 ? v : v * k + out[i - 1]! * (1 - k)));
  return out;
}
/** MACD estándar: línea = EMA(12) − EMA(26); señal = EMA(9) de la línea; histograma = línea − señal. */
export function macdSeries(closes: number[], fast = 12, slow = 26, sig = 9) {
  const f = ema(closes, fast),
    sl = ema(closes, slow);
  const line = f.map((v, i) => v - sl[i]!);
  const signal = ema(line, sig);
  return { line, signal, hist: line.map((v, i) => v - signal[i]!) };
}
/** Primer cruce alcista de la línea sobre la señal (tras la fase de calentamiento), o -1. */
export function bullishCross(line: number[], signal: number[], from = 15): number {
  for (let i = Math.max(1, from); i < line.length; i++)
    if (line[i - 1]! <= signal[i - 1]! && line[i]! > signal[i]!) return i;
  return -1;
}

/** Velas ILUSTRATIVAS (no son datos de mercado) que muestran la forma del concepto: tendencia previa, vela clave y confirmación, niveles, rectas o medias. */
export function patternCandles(kind: CandleKind, n = kind === "macd" ? 46 : 28, seed = 11): ConceptShape {
  let s = seed;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const mk = (open: number, close: number, wick = 1.5, v = 26 + rnd() * 22): Candle => ({
    o: +open.toFixed(2),
    c: +close.toFixed(2),
    h: +(Math.max(open, close) + rnd() * wick).toFixed(2),
    l: +(Math.min(open, close) - rnd() * wick).toFixed(2),
    v: +v.toFixed(1)
  });
  const out: Candle[] = [];
  const walk = (count: number, drift: number, noise = 3.2, start = 100) => {
    let price = start;
    for (let i = 0; i < count; i++) {
      const c = price + drift + (rnd() - 0.5) * noise;
      out.push(mk(price, c));
      price = c;
    }
    return price;
  };
  const last = () => out[out.length - 1]!.c;
  if (kind === "hanging" || kind === "hammer" || kind === "shooting" || kind === "doji") {
    const at = n - 6,
      up = kind !== "hammer";
    walk(at, up ? 1.1 : -1.1, 3.2, up ? 100 : 140);
    const open = last();
    const v = (26 + rnd() * 22) * 2.4;
    let c: Candle;
    if (kind === "doji") c = { o: open, c: +(open + (rnd() - 0.5) * 0.25).toFixed(2), h: open + 3.4, l: open - 3.4, v };
    else if (kind === "shooting") c = { o: open, c: open + 0.35, h: open + 5.55, l: open - 0.2, v };
    else c = { o: open, c: open + (kind === "hammer" ? 0.5 : 0.35), h: open + 0.7, l: open - 5.4, v };
    out.push({ ...c, o: +c.o.toFixed(2), c: +c.c.toFixed(2), h: +c.h.toFixed(2), l: +c.l.toFixed(2) });
    const dir = kind === "hammer" ? 1 : -1; // en máximos anticipan caída; el martillo en mínimos, subida
    for (let k = 1; k <= n - at - 1; k++) {
      const o = last();
      const cc = mk(
        o,
        o + dir * (k === 1 ? 2.6 : 1.5) + (rnd() - 0.5) * 2.2,
        1.4,
        (26 + rnd() * 22) * (k === 1 ? 1.6 : 1.1)
      );
      out.push(cc);
    }
    return { candles: out, at, hlines: [] };
  }
  if (kind === "uptrend" || kind === "downtrend") {
    const up = kind === "uptrend";
    walk(n, up ? 1.5 : -1.5, 3, up ? 100 : 145);
    // recta que une los mínimos (alcista) o los máximos (bajista) de la primera y la última zona
    const idx = (a: number, b: number, f: (k: Candle) => number, pick: (x: number, y: number) => number) => {
      let bi = a;
      for (let i = a; i < b; i++) if (pick(f(out[i]!), f(out[bi]!)) === f(out[i]!)) bi = i;
      return bi;
    };
    const f = up ? (k: Candle) => k.l : (k: Candle) => k.h;
    const pick = up ? Math.min : Math.max;
    const i0 = idx(0, 6, f, pick),
      i1 = idx(n - 8, n, f, pick);
    return { candles: out, at: -1, hlines: [], trend: [i0, f(out[i0]!), i1, f(out[i1]!)] };
  }
  if (kind === "support" || kind === "resistance") {
    let price = 106;
    for (let i = 0; i < n; i++) {
      const c = 106 + 7 * Math.sin(i * 0.85 + (kind === "support" ? 0 : 1.6)) + (rnd() - 0.5) * 2;
      out.push(mk(price, c, 1.1));
      price = c;
    }
    const lvl = kind === "support" ? Math.min(...out.map((k) => k.l)) + 0.6 : Math.max(...out.map((k) => k.h)) - 0.6;
    return { candles: out, at: -1, hlines: [+lvl.toFixed(2)] };
  }
  if (kind === "ma") {
    walk(n, 1.0, 5.2);
    return { candles: out, at: -1, hlines: [], ma: true };
  }
  if (kind === "breakout") {
    const at = n - 7;
    let price = 104;
    for (let i = 0; i < at; i++) {
      const c = 104 + 5 * Math.sin(i * 0.8) + (rnd() - 0.5) * 1.6;
      out.push(mk(price, Math.min(c, 109.2), 1.0));
      price = out[out.length - 1]!.c;
    }
    const res = Math.max(...out.map((k) => k.h)) + 0.4;
    out.push({ ...mk(price, res + 6.5, 0.6, (26 + rnd() * 22) * 3), o: +price.toFixed(2) });
    for (let k = 0; k < n - at - 1; k++) out.push(mk(last(), last() + 1.3 + (rnd() - 0.4) * 2, 1.2));
    return { candles: out, at, hlines: [+res.toFixed(2)] };
  }
  if (kind === "gap") {
    const at = n - 9;
    walk(at, 1.0, 3);
    const prev = out[at - 1]!;
    const o = prev.h + 5;
    out.push({ ...mk(o, o + 2.2, 0.6, (26 + rnd() * 22) * 2.2), o: +o.toFixed(2) });
    for (let k = 0; k < n - at - 1; k++) out.push(mk(last(), last() + 1.0 + (rnd() - 0.45) * 2.4, 1.2));
    return { candles: out, at, hlines: [] };
  }
  if (kind === "macd") {
    // bajada, giro y subida: el MACD cruza su señal hacia arriba poco después del giro
    walk(14, -1.4, 3, 130);
    walk(n - 14, 1.7, 3.2, last());
    return { candles: out, at: -1, hlines: [], macd: true };
  }
  // volatilidad: mitad agitada (rangos grandes) y mitad tranquila
  let price = 110;
  for (let i = 0; i < n; i++) {
    const wild = i < n / 2;
    const c = price + (rnd() - 0.5) * (wild ? 15 : 2.2);
    out.push(mk(price, c, wild ? 5 : 0.8, wild ? 40 + rnd() * 30 : 18 + rnd() * 10));
    price = c;
  }
  return { candles: out, at: -1, hlines: [] };
}

/** Escena de velas japonesas con volumen (estilo de gráfica de trading, con nuestros colores) para explicar un concepto; es una ilustración. */
function candleScene(o: DossierSceneOpts, a: number, b: number, pat: { kind: CandleKind; label: string }): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const title = text(W / 2, H * 0.13, pat.label.toUpperCase(), pat.label.length > 14 ? 60 : 76, 900, "#ffffff", {
    ls: 0.02,
    tw: W - 100
  });
  enter(title, a + 0.1, 0.5);
  const tag = text(W / 2, H * 0.13 + 100, "ILUSTRACIÓN", 28, 800, pal.dim, { ls: 0.18 });
  enter(tag, a + 0.35, 0.4, 10);
  g.kids!.push(title, tag);
  const shape = patternCandles(pat.kind);
  const { candles, at } = shape;
  const ax = 40,
    aw = W - 80,
    ay = H * 0.24,
    isMacd = pat.kind === "macd",
    ah = isMacd ? H * 0.27 : H * 0.34,
    vy = ay + ah + 24,
    vh = isMacd ? H * 0.17 : H * 0.07;
  const frame: N = {
    k: "rect",
    x: ax - 16,
    y: ay - 16,
    w: aw + 32,
    h: ah + vh + 80,
    st: { fill: "rgba(10,18,40,.55)", rad: 22 }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  const grid = [0, 1, 2, 3, 4]
    .map(
      (k) =>
        `<line x1="0" y1="${(k * ah) / 4}" x2="${aw}" y2="${(k * ah) / 4}" stroke="#ffffff" stroke-opacity=".09" stroke-width="2" stroke-dasharray="8 10"/>`
    )
    .join("");
  const gridN: N = {
    k: "svg",
    x: ax,
    y: ay,
    w: aw,
    h: ah,
    st: {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${aw} ${ah}" preserveAspectRatio="none">${grid}</svg>`
    }
  };
  tw(gridN, "op", 0, 1, a + 0.15, 0.4);
  g.kids!.push(frame, gridN);
  const lo = Math.min(...candles.map((c) => c.l), ...shape.hlines) - 1.5,
    hi = Math.max(...candles.map((c) => c.h), ...shape.hlines) + 1.5;
  const Y = (v: number) => ay + (1 - (v - lo) / (hi - lo)) * ah;
  const n = candles.length,
    pitch = aw / n,
    bw = pitch * 0.62,
    vmax = Math.max(...candles.map((c) => c.v));
  const M = isMacd ? macdSeries(candles.map((c) => c.c)) : undefined;
  const mAbs = M
    ? Math.max(...M.line.map(Math.abs), ...M.signal.map(Math.abs), ...M.hist.map(Math.abs)) * 1.15 || 1
    : 1;
  const MY = (v: number) => vy + vh / 2 - (v / mAbs) * (vh / 2);
  const X = (i: number) => ax + pitch * (i + 0.5);
  const reveal = Math.min(3.2, (b - a) * 0.4);
  candles.forEach((c, i) => {
    const up = c.c >= c.o,
      col = up ? pal.good : pal.bad,
      cx = X(i),
      t = a + 0.5 + (reveal * i) / n;
    const wick: N = {
      k: "rect",
      x: cx - 2,
      y: Y(c.h),
      w: 4,
      h: Math.max(2, Y(c.l) - Y(c.h)),
      oy: 0.5,
      st: { fill: col }
    };
    const top = Y(Math.max(c.o, c.c)),
      body: N = {
        k: "rect",
        x: cx - bw / 2,
        y: top,
        w: bw,
        h: Math.max(4, Y(Math.min(c.o, c.c)) - top),
        oy: 0.5,
        st: { fill: col, rad: 2 }
      };
    // volumen bajo las velas; con el MACD, en su lugar, el histograma (positivo = verde, negativo = rojo) desde la línea cero
    const hv = M?.hist[i] ?? 0;
    const vol: N = M
      ? {
          k: "rect",
          x: cx - bw / 2,
          y: Math.min(MY(0), MY(hv)),
          w: bw,
          h: Math.max(2, Math.abs(MY(hv) - MY(0))),
          oy: hv >= 0 ? 1 : 0,
          st: { fill: `${hv >= 0 ? pal.good : pal.bad}99` }
        }
      : {
          k: "rect",
          x: cx - bw / 2,
          y: vy + vh * (1 - c.v / vmax),
          w: bw,
          h: vh * (c.v / vmax),
          oy: 1,
          st: { fill: `${col}88` }
        };
    for (const nn of [wick, body, vol]) {
      tw(nn, "op", 0, 1, t, 0.25);
      tw(nn, "sy", 0.05, 1, t, 0.35, "power2.out");
    }
    g.kids!.push(wick, body, vol);
  });
  const tdone = a + 0.5 + reveal + 0.2;
  // niveles, recta de tendencia y media móvil: una sola capa SVG con las coordenadas de pantalla, que aparece cuando ya están las velas
  const parts: string[] = [];
  for (const p of shape.hlines)
    parts.push(
      `<line x1="0" y1="${Y(p) - ay}" x2="${aw}" y2="${Y(p) - ay}" stroke="${pal.a}" stroke-width="5" stroke-dasharray="18 12"/>`
    );
  if (shape.trend) {
    const [i0, p0, i1, p1] = shape.trend;
    const x0 = X(i0) - ax,
      y0 = Y(p0) - ay,
      x1 = X(i1) - ax,
      y1 = Y(p1) - ay,
      k = (y1 - y0) / (x1 - x0);
    parts.push(
      `<line x1="${r3(x0 - 30)}" y1="${r3(y0 - 30 * k)}" x2="${r3(x1 + 60)}" y2="${r3(y1 + 60 * k)}" stroke="${pal.a}" stroke-width="6" stroke-linecap="round"/>`
    );
  }
  if (shape.ma) {
    const pts = candles
      .map((_, i) => {
        if (i < 5) return undefined;
        const m = candles.slice(i - 5, i + 1).reduce((x, c) => x + c.c, 0) / 6;
        return `${r3(X(i) - ax)},${r3(Y(m) - ay)}`;
      })
      .filter(Boolean)
      .join(" ");
    parts.push(
      `<polyline points="${pts}" fill="none" stroke="${pal.a}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>`
    );
  }
  if (M) {
    const poly = (arr: number[], col: string) =>
      `<polyline points="${arr.map((v, i) => `${r3(X(i) - ax)},${r3(MY(v) - ay)}`).join(" ")}" fill="none" stroke="${col}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>`;
    parts.push(
      `<line x1="0" y1="${r3(MY(0) - ay)}" x2="${aw}" y2="${r3(MY(0) - ay)}" stroke="#ffffff" stroke-opacity=".25" stroke-width="2" stroke-dasharray="8 10"/>`,
      poly(M.signal, "#7dd3fc"),
      poly(M.line, pal.a)
    );
  }
  if (parts.length) {
    // la capa cubre las velas y, con el MACD, también su panel
    const oh = Math.round(vy + vh - ay + 8);
    const overlay: N = {
      k: "svg",
      x: ax,
      y: ay,
      w: aw,
      h: oh,
      st: {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${aw} ${oh}" preserveAspectRatio="none">${parts.join("")}</svg>`
      }
    };
    tw(overlay, "op", 0, 1, tdone, 0.6);
    g.kids!.push(overlay);
  }
  if (M) {
    // cruce alcista: línea vertical punteada por las velas y el panel, y anillo sobre el punto de cruce
    const ci = bullishCross(M.line, M.signal);
    if (ci >= 0) {
      const cx = X(ci),
        cy = MY((M.line[ci]! + M.signal[ci]!) / 2);
      const v: N = { k: "rect", x: cx - 2, y: ay, w: 4, h: vy + vh - ay, st: { fill: `${pal.a}66` } };
      tw(v, "op", 0, 1, tdone, 0.5);
      const ring: N = { k: "rect", x: cx - 62, y: cy - 62, w: 124, h: 124, st: { radp: 50, bw: 6, bc: pal.a } };
      tw(ring, "op", 0, 1, tdone, 0.3);
      tw(ring, "s", 1.7, 1, tdone, 0.5, "back.out(2)");
      pulse(ring, tdone + 0.6, b - 0.4, 1.12, 1.1);
      g.kids!.push(v, ring);
    }
  }
  // la vela clave: anillo que late sobre ella (en el gap, sobre el hueco entre las dos velas)
  if (at >= 0) {
    const pc = candles[at]!,
      prev = candles[at - 1]!;
    const gap = pat.kind === "gap";
    const px = gap ? (X(at) + X(at - 1)) / 2 : X(at),
      py = gap ? Y((prev.h + pc.l) / 2) : (Y(pc.h) + Y(pc.l)) / 2,
      pr = Math.max(70, gap ? 90 : (Y(pc.l) - Y(pc.h)) / 2 + 36);
    const ring: N = { k: "rect", x: px - pr, y: py - pr, w: 2 * pr, h: 2 * pr, st: { radp: 50, bw: 6, bc: pal.a } };
    tw(ring, "op", 0, 1, tdone, 0.3);
    tw(ring, "s", 1.7, 1, tdone, 0.5, "back.out(2)");
    pulse(ring, tdone + 0.6, b - 0.4, 1.12, 1.1);
    g.kids!.push(ring);
  }
  return { group: g, start: a, end: b };
}

/** Vista ampliada de una serie: las últimas sesiones (40 % de los puntos, mínimo 30), con sus cifras recalculadas sobre ese tramo. */
export function zoomTicker(t: DossierTickerIn): DossierTickerIn | undefined {
  const n = t.points.length;
  // con pocos puntos la ampliación quedaría suave y poco creíble: solo se amplía si el tramo conserva ≥ 30 puntos reales (aspecto de gráfica real, con sus picos)
  if (n < 45) return undefined;
  const k = Math.max(30, Math.ceil(n * 0.4));
  const points = t.points.slice(n - k),
    dates = t.dates.slice(n - k);
  const first = points[0]!,
    peak = Math.max(...points);
  return {
    ...t,
    points,
    dates,
    proxy: `últimas ${k} sesiones`,
    events: t.events.filter((e) => dates.includes(e.date)),
    sincePct: first ? +((t.last / first - 1) * 100).toFixed(2) : t.sincePct,
    fromPeakPct: peak ? +((t.last / peak - 1) * 100).toFixed(2) : t.fromPeakPct
  };
}

/** Tarjeta de frase clave: la narración literal de ese tramo en grande (el director la usa para romper escenas largas sin inventar contenido). */
function phraseScene(o: DossierSceneOpts, a: number, b: number, txt: string, idx: number, total: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const kick = text(W / 2, H * 0.2, total > 1 ? `EN CORTO · ${idx}/${total}` : "EN CORTO", 34, 800, pal.a, {
    ls: 0.16
  });
  enter(kick, a + 0.1, 0.4, 12);
  const bar: N = { k: "rect", x: W / 2 - 60, y: H * 0.2 + 70, w: 120, h: 6, ox: 0.5, st: { fill: pal.a, rad: 3 } };
  tw(bar, "sx", 0, 1, a + 0.2, 0.5, "power3.out");
  const fs = txt.length > 110 ? 50 : txt.length > 70 ? 58 : 68;
  const body = text(W / 2, H * 0.3, txt, fs, 800, "#ffffff", { tw: W - 150, lh: 1.18 });
  enter(body, a + 0.35, 0.55);
  g.kids!.push(kick, bar, body);
  return { group: g, start: a, end: b };
}

type Part = { name: string; weight: number; build: (a: number, b: number) => Scene };

/**
 * EL DIRECTOR DE BOLSA. El reparto por pesos deja escenas de 15-20 s con el mismo cuadro (los gráficos no cambian mientras la voz sigue):
 * ninguna escena aguanta más de `maxScene` s (9,5 por defecto). Si una parte pasa del tope, se parte así, sin inventar datos:
 *  - un gráfico de una serie → su vista ampliada a las últimas sesiones (datos reales recalculados) y, si aún sobra, frases clave;
 *  - cualquier otra parte → la parte (≤ 8,5 s) y, con el resto, tarjetas con la narración literal de ese tramo (el cierre las lleva ANTES
 *    del veredicto, que siempre es lo último).
 * Cada subescena tiene entre 3 y 9,5 s; el total no cambia.
 */
export function directDossier(parts: Part[], d: DossierIn, o: DossierSceneOpts): { parts: Part[]; spans: number[] } {
  const max = o.maxScene ?? 9.5;
  const base = allocate(
    parts.map((p) => p.weight),
    o.duration
  );
  const out: { part: Part; span: number }[] = [];
  // frases enteras del tramo (sin cortar a mitad), hasta ≈ 150 caracteres
  const phrasesIn = (a: number, b: number) => {
    let acc = "";
    for (const c of (o.phrases ?? []).filter((c) => c.start >= a - 0.2 && c.start < b - 0.5)) {
      const next = `${acc} ${c.text}`.replace(/\s+/g, " ").trim();
      if (acc && next.length > 150) break;
      acc = next;
    }
    return acc;
  };
  let t0 = 0;
  parts.forEach((p, k) => {
    const span = base[k]!;
    const a = t0;
    t0 += span;
    if (span <= max) return void out.push({ part: p, span });
    const isLast = p.name === "verdict";
    const tick = p.name.startsWith("ticker:") ? d.tickers.find((t) => `ticker:${t.ticker}` === p.name) : undefined;
    const zoom = tick ? zoomTicker(tick) : undefined;
    const pieces: { part: Part; span: number }[] = [];
    // la parte original ocupa su primer tramo (≤ 7 s); el verdict va al final y sus tarjetas, antes
    const own = Math.min(8.5, span / 2);
    const rest = span - own;
    const nf = Math.max(1, Math.ceil(rest / 9));
    const fill = rest / nf;
    const mk = (name: string, build: (a2: number, b2: number) => Scene): Part => ({ name, weight: 1, build });
    const fillers: { part: Part; span: number }[] = [];
    let cursor = isLast ? a : a + own;
    for (let f = 0; f < nf; f++) {
      const fa = cursor,
        fb = cursor + fill;
      cursor = fb;
      const txt = phrasesIn(fa, fb);
      if (f === 0 && zoom)
        fillers.push({ part: mk(`${p.name}:zoom`, (x, y) => tickerScene(zoom, 0, o, x, y)), span: fill });
      else if (txt) {
        const total = nf - (zoom ? 1 : 0),
          idx = f + 1 - (zoom ? 1 : 0);
        fillers.push({
          part: mk(`${p.name}:frase`, (x, y) => phraseScene(o, x, y, txt, idx, total)),
          span: fill
        });
      } else {
        fillers.length = 0; // sin narración ni vista ampliada que mostrar no se parte: repetir el mismo cuadro no ayudaría
        break;
      }
    }
    if (!fillers.length) return void out.push({ part: p, span });
    if (isLast) pieces.push(...fillers, { part: p, span: own });
    else pieces.push({ part: p, span: own }, ...fillers);
    out.push(...pieces);
  });
  return { parts: out.map((x) => x.part), spans: out.map((x) => r3(x.span)) };
}

/** Todas las escenas del dossier repartidas en `duration` segundos. */
export function dossierScenes(
  d: DossierIn,
  o: DossierSceneOpts
): { scenes: N[]; times: { name: string; start: number; end: number }[] } {
  const parts0: Part[] = [];
  const add = (name: string, weight: number, build: Part["build"]) => parts0.push({ name, weight, build });
  if (d.hook.value) add("hook", 1.1, (a, b) => hook(d, o, a, b));
  detectCandleConcepts(`${d.headline} ${o.script ?? ""}`).forEach((pat, k) =>
    add(k ? `candles:${pat.kind}` : "candles", 1.6, (a, b) => candleScene(o, a, b, pat))
  );
  if (d.ranking && d.ranking.all.length >= 3) {
    add("ranking", 1.8, (a, b) => rankingBars(d, o, a, b));
    if (d.ranking.up.length) add("up", 1.1, (a, b) => rankingTop(d, o, a, b, "up"));
    if (d.ranking.down.length) add("down", 1.1, (a, b) => rankingTop(d, o, a, b, "down"));
  }
  if (d.comparison && d.comparison.rows.length) add("events", 2.2, (a, b) => eventsScene(d, o, a, b));
  d.tickers.forEach((t, k) => add(`ticker:${t.ticker}`, 2, (a, b) => tickerScene(t, k, o, a, b)));
  if (d.tickers.length >= 2 && commonDays(d) >= 8) add("compare", 2, (a, b) => compareScene(d, o, a, b));
  if (d.balance.length) add("balance", 1.5, (a, b) => balance(d, o, a, b));
  add("verdict", 1.2, (a, b) => verdict(d, o, a, b));
  const { parts, spans } = directDossier(parts0, d, o);
  let t = 0;
  const scenes: N[] = [];
  const times: { name: string; start: number; end: number }[] = [];
  parts.forEach((p, k) => {
    const a = t,
      b = k === parts.length - 1 ? o.duration : t + spans[k]!;
    const s = p.build(a, b);
    // movimiento de cámara constante: zoom lento (entra / sale alternando) para que ningún plano esté quieto
    tw(s.group, "s", k % 2 === 0 ? 1 : 1.045, k % 2 === 0 ? 1.045 : 1, a, b - a);
    // salida suave al cambiar de escena
    tw(s.group, "op", undefined as unknown as number, 0, b - 0.25, 0.25);
    scenes.push(s.group);
    times.push({ name: p.name, start: r3(a), end: r3(b) });
    t = b;
  });
  return { scenes, times };
}
