/** Escenas de cotización, velas y zoom. */
import type { N } from "../native.js";
import { conceptScene } from "../concepts.js";
import type { DossierSceneOpts, DossierTickerIn, Scene } from "./types.js";
import { sceneGroup, spanLabel } from "./layout.js";
import { SERIES_COLORS, enter, text } from "./kit.js";
import { eventNodes, initialPlaced, spokenNodes } from "./ticker/events.js";
import { tickerGeo } from "./ticker/geometry.js";
import { axisNodes, lineNodes } from "./ticker/line.js";
import { liveDot, priceNodes } from "./ticker/summary.js";

/** Título de la escena: nombre, ticker y proxy si los hay. */
function titleNode(t: DossierTickerIn, W: number, H: number, a: number): N {
  const title = text(
    W / 2,
    H * 0.135,
    `${t.name}${t.ticker && t.ticker !== t.name ? ` (${t.ticker})` : ""}${t.proxy ? ` · ${t.proxy}` : ""}`,
    46,
    800,
    "#ffffff",
    { tw: W - 120 }
  );
  enter(title, a + 0.1);
  return title;
}

/** Gráfico de línea de un valor, con marcas verticales en los hechos y el cambio desde el primero. */
export function tickerScene(t: DossierTickerIn, idx: number, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  // con la paleta Pantone, el primer valor va en su color secundario (Aqua Splash): la misma serie que se dibujó en la portada
  const color = idx === 0 && pal.name === "pantone" ? pal.b : SERIES_COLORS[idx % SERIES_COLORS.length]!;
  const geo = tickerGeo(t, W, H);
  const placed = initialPlaced(geo); // etiquetas ya colocadas (las de los hechos y las de las fechas nombradas no se pisan)
  g.kids!.push(
    titleNode(t, W, H, a),
    ...lineNodes(geo, color, a),
    ...axisNodes(geo, pal),
    ...eventNodes(geo, pal, placed, a, b),
    ...spokenNodes(geo, o, placed, a, b),
    liveDot(geo, color, a, b),
    ...priceNodes(geo, pal, color, W, a)
  );
  return { group: g, start: a, end: b };
}
export const candleScene = (
  o: DossierSceneOpts,
  a: number,
  b: number,
  pat: { kind: string; label: string }
): Scene => ({
  group: conceptScene({ W: o.W, H: o.H, pal: o.pal }, a, b, pat),
  start: a,
  end: b
});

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
    proxy: spanLabel(dates, k),
    events: t.events.filter((e) => dates.includes(e.date)),
    sincePct: first ? +((t.last / first - 1) * 100).toFixed(2) : t.sincePct,
    fromPeakPct: peak ? +((t.last / peak - 1) * 100).toFixed(2) : t.fromPeakPct
  };
}
