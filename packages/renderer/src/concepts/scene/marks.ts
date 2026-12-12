/** Marcas que entran con la voz: señal del panel, anillos, escalera de máximos/mínimos, toques, vela de confirmación y nivel. */
import type { N } from "../../native.js";
import { pulse, tw } from "../../tween.js";
import type { ConceptSteps } from "../steps.js";
import type { Chart } from "./chart.js";
import { dashOf } from "./layers.js";
import { panelValueAt } from "./panel.js";
import type { Panel } from "./panel.js";
import { r1, svgDoc, text } from "./svg.js";
import type { SceneTiming } from "./timing.js";

/** Anillo redondo de `rad` px centrado en (`cx`, `cy`), con borde `color`. */
const ringNode = (cx: number, cy: number, rad: number, u: number, color: string): N => ({
  k: "rect",
  x: cx - rad,
  y: cy - rad,
  w: 2 * rad,
  h: 2 * rad,
  st: { radp: 50, bw: 6 * u, bc: color }
});

/** Entrada con rebote del anillo en el instante `t`. */
export const popIn = (ring: N, t: number) => {
  tw(ring, "op", 0, 1, t, 0.3);
  tw(ring, "s", 1.7, 1, t, 0.5, "back.out(2)");
};

/** Marca vertical y anillo en el panel (cruce o extremo del indicador). Sin marca, nada. */
export function panelMarkNodes(c: Chart, panel: Panel, tring: number, b: number): N[] {
  const { shape, u, pal } = c;
  if (shape.panelMark < 0) return [];
  const cx = c.ax + c.X(shape.panelMark);
  const cy = c.ay + panel.y(panelValueAt(c, shape.panelMark));
  const v: N = { k: "rect", x: cx - 2 * u, y: c.ay, w: 4 * u, h: c.bodyH, st: { fill: `${pal.a}66` } };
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
  return [v, ring];
}

/** Posición y radio del anillo de una vela clave (`top`/`bot` en coordenadas del gráfico). */
export function ringGeom(c: Chart, [i0, i1]: [number, number]) {
  const sel = c.candles.slice(i0, i1 + 1);
  const top = Math.min(...sel.map((x) => c.Y(x.h))),
    bot = Math.max(...sel.map((x) => c.Y(x.l)));
  return {
    cx: c.ax + (c.X(i0) + c.X(i1)) / 2,
    cy: c.ay + (top + bot) / 2,
    rad: Math.max(60 * c.u, Math.max(bot - top, (i1 - i0) * c.pitch + c.pitch) / 2 + 34 * c.u),
    top,
    bot
  };
}

/** Anillos sobre las velas clave. */
export function candleRings(c: Chart, tring: number, b: number): N[] {
  return c.shape.rings.map((r, k) => {
    const { cx, cy, rad } = ringGeom(c, r);
    const ring = ringNode(cx, cy, rad, c.u, c.pal.a);
    const t = tring + k * 0.25;
    popIn(ring, t);
    pulse(ring, t + 0.6, b - 0.4, 1.12, 1.1);
    return ring;
  });
}

/** Escalera de máximos y mínimos crecientes (o decrecientes): se traza de izquierda a derecha mientras la voz los define. */
export function swingNodes(c: Chart, { tAt }: SceneTiming): N[] {
  const { shape, u, pal } = c;
  if (tAt.swings === undefined || !shape.swings || shape.swings.length <= 2) return [];
  const pts = shape.swings.map((p) => `${r1(c.X(p.i))},${r1(c.Y(p.p))}`).join(" ");
  const dots = shape.swings
    .map(
      (p, k) =>
        `<circle cx="${r1(c.X(p.i))}" cy="${r1(c.Y(p.p))}" r="${r1(9 * u)}" fill="${k % 2 ? pal.good : "#ffffff"}"/>`
    )
    .join("");
  const zz: N = {
    k: "svg",
    x: c.ax,
    y: c.ay,
    w: c.aw,
    h: c.bodyH,
    st: {
      svg: svgDoc(
        c.aw,
        c.bodyH,
        `<polyline points="${pts}" fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-width="${r1(4 * u)}" stroke-linejoin="round" stroke-dasharray="${r1(10 * u)} ${r1(8 * u)}"/>${dots}`
      )
    }
  };
  tw(zz, "op", 0, 1, tAt.swings, 0.3);
  tw(zz, "clipR", 100, 0, tAt.swings, 1.6, "power1.inOut");
  // cuando entra la recta, la escalera se atenúa (deja de ser lo importante)
  if (tAt.lines !== undefined && tAt.lines > tAt.swings) tw(zz, "op", 1, 0.35, tAt.lines, 0.6);
  return [zz];
}

/** Puntos de contacto con la recta («al menos tres mínimos»): aparecen uno a uno cuando la voz habla de los toques. */
export function touchNodes(c: Chart, { tAt }: SceneTiming): N[] {
  if (tAt.touches === undefined || !c.shape.touches?.length) return [];
  const { u, pal } = c;
  return c.shape.touches.map((p, k) => {
    const r = 15 * u;
    const dot: N = {
      k: "rect",
      x: c.ax + c.X(p.i) - r,
      y: c.ay + c.Y(p.p) - r,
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
    return dot;
  });
}

/** Vela de confirmación (la siguiente a la vela clave). */
export function confirmNodes(c: Chart, { tAt }: SceneTiming): N[] {
  const key = c.shape.rings[0]?.[1] ?? -1;
  if (tAt.confirm === undefined || key < 0 || key + 1 >= c.count) return [];
  const x = c.candles[key + 1]!;
  const top = c.Y(x.h),
    bot = c.Y(x.l);
  const rad = Math.max(48 * c.u, (bot - top) / 2 + 28 * c.u);
  const ring = ringNode(c.ax + c.X(key + 1), c.ay + (top + bot) / 2, rad, c.u, c.col(x));
  popIn(ring, tAt.confirm);
  return [ring];
}

/** Nivel que la voz nombra en un patrón de velas («coincide con una resistencia»): en el máximo (o mínimo) de la vela clave, con su palabra literal. */
export function levelNodes(c: Chart, { tAt }: SceneTiming, st: ConceptSteps | undefined): N[] {
  const key = c.shape.rings[0]?.[1] ?? -1;
  if (tAt.level === undefined || !st?.level || key < 0) return [];
  const { u, pal, ax, ay, aw } = c;
  const kc = c.candles[key]!;
  const py = ay + c.Y(st.level.side === "high" ? kc.h : kc.l);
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
        `<line x1="0" y1="${r1(4 * u)}" x2="${r1(aw)}" y2="${r1(4 * u)}" stroke="${pal.a}" stroke-width="${r1(5 * u)}" ${dashOf(u)}/>`
      )
    }
  };
  tw(ln, "op", 0, 1, tAt.level, 0.4);
  tw(ln, "clipR", 100, 0, tAt.level, 0.6, "power2.out");
  // la palabra va por fuera del nivel, salvo que no quepa entre el nivel y el borde del gráfico
  const above = st.level.side === "high" ? py - ay > 70 * u : ay + c.ah - py < 70 * u;
  const lab = text(ax + 18 * u, py + (above ? -46 : 14) * u, st.level.word, 30 * u, 800, pal.a, {
    ha: "left",
    align: "left"
  });
  tw(lab, "op", 0, 1, tAt.level + 0.2, 0.4);
  return [ln, lab];
}
