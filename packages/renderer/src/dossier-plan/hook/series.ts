/** Gráfico de área de la serie real bajo la cifra del gancho. */
import type { Pal } from "../../design.js";
import type { N } from "../../native.js";
import type { DossierTickerIn, Span } from "../types.js";
import { R, pulse, tw } from "../kit.js";

/**
 * La serie REAL en el hueco de abajo, dibujándose como gráfico de área (línea en el color secundario y punto vivo en el precio de hoy):
 * el gancho ya «es» bolsa y enseña la subida sin tapar la cifra. Sin serie suficiente o sin hueco (< 200 px), nada.
 */
export function hookSeries(
  t0: DossierTickerIn | undefined,
  pal: Pal,
  W: number,
  { top: cTop, bot: cBot }: { top: number; bot: number },
  { a, b }: Span
): N[] {
  if (!t0 || t0.points.length < 3 || cBot - cTop < 200) return [];
  const cw0 = W - 120;
  // el viewBox con la MISMA proporción que la caja (el motor respeta la proporción y, si no, la serie no llega al borde)
  const VW = 1000,
    VH = R((VW * (cBot - cTop)) / cw0),
    lo = Math.min(...t0.points),
    hi = Math.max(...t0.points),
    n = t0.points.length;
  const P = t0.points.map((p, k) => [(k / (n - 1)) * VW, 16 + (1 - (p - lo) / (hi - lo || 1)) * (VH - 32)] as const);
  const pts = P.map(([x, y]) => `${R(x)},${R(y)}`).join(" ");
  const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal.b}" stop-opacity=".38"/><stop offset="1" stop-color="${pal.b}" stop-opacity="0"/></linearGradient></defs>`;
  const svgOf = (inner: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${defs}${inner}</svg>`;
  const cw = W - 120,
    chh = cBot - cTop;
  const layer = (inner: string): N => ({
    k: "group",
    x: 60,
    y: cTop,
    w: cw,
    h: chh,
    st: { clip: true },
    kids: [{ k: "svg", x: 0, y: 0, w: cw, h: chh, st: { svg: svgOf(inner) } }]
  });
  const area = layer(`<polygon points="${pts} ${VW},${VH} 0,${VH}" fill="url(#g)"/>`);
  const line = layer(
    `<polyline points="${pts}" fill="none" stroke="${pal.b}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>`
  );
  for (const l of [area, line]) {
    tw(l, "op", 0, 1, a + 0.1, 0.25);
    tw(l, "clipR", 100, 0, a + 0.1, 1.15, "power2.inOut"); // se dibuja a la vez que cuenta la cifra
  }
  const [lx, ly] = P[n - 1]!;
  const dot: N = {
    k: "rect",
    x: 60 + (lx / VW) * cw - 12,
    y: cTop + (ly / VH) * chh - 12,
    w: 24,
    h: 24,
    st: { fill: pal.b, bw: 4, bc: "#ffffff", radp: 50 }
  };
  tw(dot, "op", 0, 1, a + 1.25, 0.2);
  pulse(dot, a + 1.5, b - 0.3, 1.5, 0.8);
  return [area, line, dot];
}
