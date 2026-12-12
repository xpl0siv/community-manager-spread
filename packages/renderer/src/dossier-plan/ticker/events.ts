/** Marcas de los hechos y de las fechas que la voz va nombrando. */
import type { Pal } from "../../design.js";
import type { N } from "../../native.js";
import { cur, numFmt, pulse, text, tw } from "../kit.js";
import { MES, spokenDates } from "../dates.js";
import type { DossierSceneOpts, Span } from "../types.js";
import type { TickerGeo } from "./geometry.js";
import { DRAW, hiLabelY } from "./line.js";

/** Hueco que ocupa una etiqueta ya colocada (para que las siguientes no la pisen). */
export interface Placed {
  x0: number;
  x1: number;
  y: number;
}

/** Estado compartido de las etiquetas: la del máximo del eje (arriba a la derecha) también es un obstáculo. */
export function initialPlaced(geo: TickerGeo): Placed[] {
  return [{ x0: geo.ax + geo.aw - 190, x1: geo.ax + geo.aw, y: hiLabelY(geo) }];
}

/**
 * Fila de la etiqueta de un hecho: la primera que no pisa otra etiqueta ni un punto y queda por encima de la serie en su ancho; si ninguna
 * queda libre de la serie, la primera sin choques.
 */
function eventRow(
  geo: TickerGeo,
  placed: Placed[],
  dots: { x: number; y: number }[],
  cx: number,
  label: string
): { x: number; y: number } {
  const { ax, ay, aw, n } = geo;
  const half = (label.length * 28 * 0.56) / 2 + 8;
  const x = Math.min(Math.max(cx, ax + half), ax + aw - half);
  const lineTop = (x0: number, x1: number) => {
    let m = Infinity;
    for (let j = 0; j < n; j++) {
      const xj = geo.px(j);
      if (xj >= x0 && xj <= x1) m = Math.min(m, geo.py(j));
    }
    return m;
  };
  const free = (y: number) =>
    !placed.some((q) => q.x0 < x + half && q.x1 > x - half && Math.abs(q.y - y) < 40) &&
    !dots.some((d) => d.x > x - half - 14 && d.x < x + half + 14 && d.y > y - 14 && d.y < y + 44);
  const rows = Array.from({ length: 6 }, (_, r) => ay + 18 + r * 42);
  const y =
    rows.find((ry) => free(ry) && ry + 40 < lineTop(x - half, x + half)) ?? rows.find(free) ?? rows[placed.length % 3]!;
  placed.push({ x0: x - half, x1: x + half, y });
  return { x, y };
}

/** Marcas de los hechos: línea vertical discontinua, punto y etiqueta (aparecen cuando la línea llega). */
export function eventNodes(geo: TickerGeo, pal: Pal, placed: Placed[], a: number, b: number): N[] {
  const { t, n, ay } = geo;
  const dots = t.events
    .map((e) => t.dates.indexOf(e.date))
    .filter((i) => i >= 0)
    .map((i) => ({ x: geo.px(i), y: geo.py(i) }));
  const out: N[] = [];
  t.events.forEach((e, k) => {
    const i = t.dates.indexOf(e.date);
    if (i < 0) return;
    const px = geo.px(i),
      py = geo.py(i);
    const at = a + 0.4 + (i / (n - 1)) * DRAW;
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
    const pos = eventRow(geo, placed, dots, px, e.label);
    const lab = text(pos.x, pos.y, e.label, 28, 800, col, {
      tsh: { dx: 0, dy: 2, b: 10, c: "rgba(0,0,0,.85)" }
    });
    for (const nn of [v, dot, lab]) tw(nn, "op", 0, 1, at, 0.3);
    tw(dot, "s", 0.3, 1, at, 0.4, "back.out(2.5)");
    pulse(dot, at + 0.5 + k * 0.15, b - 0.3, 1.45, 1.0);
    out.push(v, dot, lab);
  });
  return out;
}

/** Golpe de énfasis sobre un hecho ya marcado cuando la voz lo nombra. */
function emphasisRing(px: number, py: number, pal: Pal, at: number): N {
  const ring: N = {
    k: "rect",
    x: px - 20,
    y: py - 20,
    w: 40,
    h: 40,
    st: { fill: "rgba(0,0,0,0)", bw: 4, bc: pal.a, radp: 50 }
  };
  tw(ring, "op", 0, 1, at, 0.2);
  tw(ring, "s", 0.4, 1.6, at, 0.6, "power2.out");
  tw(ring, "op", 1, 0, at + 0.6, 0.4);
  return ring;
}

/** Guía, punto y etiqueta con el valor de la serie en una fecha que la voz nombra (sin pisar a las etiquetas anteriores). */
function spokenMark(geo: TickerGeo, pal: Pal, placed: { x: number; y: number }[], i: number, { a: at, b }: Span): N[] {
  const { t, ax, ay, aw, ah } = geo;
  const px = geo.px(i),
    py = geo.py(i);
  const guide: N = { k: "rect", x: px - 1.5, y: py, w: 3, h: ay + ah - py, st: { fill: "rgba(255,255,255,.22)" } };
  const dot: N = {
    k: "rect",
    x: px - 10,
    y: py - 10,
    w: 20,
    h: 20,
    st: { fill: pal.a, bw: 4, bc: "#ffffff", radp: 50 }
  };
  // etiqueta encima del punto (debajo si no cabe), sin pisar a las anteriores
  const lx = Math.min(Math.max(px, ax + 130), ax + aw - 130);
  let ly = py - 58 < ay + 6 ? py + 26 : py - 58;
  while (placed.some((q) => Math.abs(q.x - lx) < 230 && Math.abs(q.y - ly) < 40)) ly += ly > py ? 40 : -40;
  placed.push({ x: lx, y: ly });
  const lab = text(
    lx,
    ly,
    `${MES[Number(t.dates[i]!.slice(5, 7)) - 1]} ${t.dates[i]!.slice(0, 4)} · ${numFmt(t.points[i]!, t.points[i]! >= 100 ? 0 : 2)} ${cur(t.currency)}`,
    28,
    800,
    pal.a,
    { tsh: { dx: 0, dy: 2, b: 10, c: "rgba(0,0,0,.9)" } }
  );
  for (const nn of [guide, dot, lab]) tw(nn, "op", 0, 1, at, 0.25);
  tw(dot, "s", 0.2, 1, at, 0.45, "back.out(3)");
  tw(lab, "y", 16, 0, at, 0.35, "power2.out"); // desplazamiento relativo (sube 16 px hasta su sitio)
  pulse(dot, at + 0.5, Math.min(b - 0.3, at + 3.5), 1.4, 0.9);
  return [guide, dot, lab];
}

/** Fechas que la voz va nombrando: su punto, una guía y la etiqueta con el valor de la serie aparecen JUSTO cuando se dicen. */
export function spokenNodes(geo: TickerGeo, o: DossierSceneOpts, evPlaced: Placed[], a: number, b: number): N[] {
  const { t, n } = geo;
  const evIdx = new Set(t.events.map((e) => t.dates.indexOf(e.date)));
  const said = spokenDates(
    t,
    (o.phrases ?? []).filter((p) => p.start < b - 0.3 && p.end > a)
  ).filter((x) => x.at < b - 0.4);
  const placed: { x: number; y: number }[] = evPlaced.map((q) => ({ x: (q.x0 + q.x1) / 2, y: q.y }));
  return said.slice(0, 8).flatMap(({ i, at: when }) => {
    const at = Math.max(when, a + 0.4 + (i / (n - 1)) * DRAW + 0.1); // nunca antes de que la línea llegue a ese punto
    // ya marcado como hecho: solo un golpe de énfasis cuando se nombra
    return evIdx.has(i)
      ? [emphasisRing(geo.px(i), geo.py(i), o.pal, at)]
      : spokenMark(geo, o.pal, placed, i, { a: at, b });
  });
}
