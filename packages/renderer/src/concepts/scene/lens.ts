/** Lupa (vídeo horizontal): amplía la zona a la que se refiere el concepto, al lado del gráfico y unida a él por una línea. */
import type { N } from "../../native.js";
import { tw } from "../../tween.js";
import type { Chart } from "./chart.js";
import { bodySvg, overlaySvg } from "./layers.js";
import { popIn, ringGeom } from "./marks.js";
import type { Panel } from "./panel.js";
import { r1, svgDoc } from "./svg.js";

/** Lupa y línea de unión con el anillo; sin lupa (zona no plana o sin vela clave) no devuelve nada. */
export function lensNodes(c: Chart, panel: Panel, tring: number): N[] {
  const { shape, pal, u, W, H } = c;
  if (!c.lens) return [];
  // zona a ampliar: todas las velas clave juntas
  const i0 = Math.min(...shape.rings.map((r) => r[0])),
    i1 = Math.max(...shape.rings.map((r) => r[1]));
  const g = ringGeom(c, [i0, i1]);
  const fx = (c.X(i0) + c.X(i1)) / 2,
    fy = (g.top + g.bot) / 2;
  const rw = (i1 - i0 + 3) * c.pitch,
    rh = g.bot - g.top + 2 * c.pitch;
  // la lupa ocupa el hueco a la derecha del gráfico
  // el gráfico se encoge `k` y se corre `dx` (respecto al centro de la escena): su mitad izquierda; la lupa, la derecha
  const at = (x: number, y: number) => ({ x: W / 2 + c.k * (x - W / 2) + c.dx, y: H / 2 + c.k * (y - H / 2) });
  const ring = at(g.cx, g.cy);
  const free = W / 2;
  const R = Math.min(H * 0.32, free * 0.4);
  const lcx = W * 0.75,
    lcy = at(0, c.ay + c.bodyH / 2).y;
  const s = Math.min(6, Math.max(1.8, (1.5 * R) / Math.max(rw, rh)));
  const box = 2 * R * 1.4;
  const inner = bodySvg(c, panel) + overlaySvg(c, panel.lines);
  const svg =
    `<defs><clipPath id="lz"><circle cx="${r1(R)}" cy="${r1(R)}" r="${r1(R - 3 * u)}"/></clipPath></defs>` +
    `<circle cx="${r1(R)}" cy="${r1(R)}" r="${r1(R)}" fill="${pal.bg0}"/>` +
    `<g clip-path="url(#lz)"><g transform="translate(${r1(R - s * fx)} ${r1(R - s * fy)}) scale(${r1(s)})">${inner}</g></g>` +
    `<circle cx="${r1(R)}" cy="${r1(R)}" r="${r1(R)}" fill="none" stroke="${pal.a}" stroke-width="${r1(8 * u)}"/>` +
    `<line x1="${r1(R * 1.71)}" y1="${r1(R * 1.71)}" x2="${r1(R * 2.12)}" y2="${r1(R * 2.12)}" stroke="${pal.a}" stroke-width="${r1(22 * u)}" stroke-linecap="round"/>`;
  const lens: N = { k: "svg", x: lcx - R, y: lcy - R, w: box, h: box, st: { svg: svgDoc(box, box, svg) } };
  popIn(lens, tring + 0.5); // entra cuando el gráfico ya se ha apartado
  // línea desde el borde del anillo hasta el borde de la lupa
  const dx = lcx - ring.x,
    dy = lcy - ring.y,
    len = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / len, dy / len];
  const link: N = {
    k: "svg",
    x: 0,
    y: 0,
    w: W,
    h: H,
    st: {
      svg: svgDoc(
        W,
        H,
        `<line x1="${r1(ring.x + ux * g.rad * c.k)}" y1="${r1(ring.y + uy * g.rad * c.k)}" x2="${r1(lcx - ux * R)}" y2="${r1(lcy - uy * R)}" stroke="${pal.a}" stroke-opacity=".7" stroke-width="${r1(4 * u)}" stroke-dasharray="${r1(14 * u)} ${r1(10 * u)}"/>`
      )
    }
  };
  tw(link, "op", 0, 1, tring + 0.6, 0.4);
  return [link, lens];
}
