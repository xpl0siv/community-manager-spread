/** Cabecera de la escena de concepto: título, etiqueta (ilustración o ejemplo real), marco y pie de datos. */
import type { N } from "../../native.js";
import { tw } from "../../tween.js";
import { isWide } from "./chart.js";
import type { Chart } from "./chart.js";
import type { RealCandles } from "./real.js";
import { text } from "./svg.js";

/** Título del concepto y etiqueta «ILUSTRACIÓN» o «EJEMPLO REAL · VALOR» (con `real` solo si de verdad se muestran velas reales). */
export function titleNodes(c: Chart, label: string, a: number, real: RealCandles | undefined): N[] {
  const { W, H, pal } = c;
  const wide = isWide(W, H);
  // en una franja plana (vídeo horizontal) las fuentes se escalan por el alto, no por el ancho
  const tu = wide ? Math.min(c.u, H / 700) : c.u;
  const title = text(
    W / 2,
    wide ? H * 0.06 : H * 0.1,
    label.toUpperCase(),
    (label.length > 22 ? 48 : label.length > 14 ? 60 : 76) * tu,
    900,
    "#ffffff",
    { ls: 0.02, tw: W - 80 * c.u }
  );
  tw(title, "op", 0, 1, a + 0.1, 0.5, "power2.out");
  tw(title, "y", 28, 0, a + 0.1, 0.5, "power3.out");
  // ilustración (velas de ejemplo) o EJEMPLO REAL (velas diarias de un valor, con la fuente y la fecha)
  const tag = text(
    wide ? W - 150 * tu : W / 2,
    wide ? H * 0.06 : H * 0.1 + 96 * tu,
    real ? `EJEMPLO REAL · ${real.name.toUpperCase()}`.slice(0, 40) : "ILUSTRACIÓN",
    28 * tu,
    800,
    real ? pal.a : pal.dim,
    { ls: 0.18 }
  );
  tw(tag, "op", 0, 1, a + 0.35, 0.4, "power2.out");
  return [title, tag];
}

/** Fondo oscuro tras el gráfico para que resalte. */
export function frameNode(c: Chart, a: number): N {
  const { u, pal } = c;
  const frame: N = {
    k: "rect",
    x: c.ax - 16 * u,
    y: c.ay - 16 * u,
    w: c.aw + 32 * u,
    h: c.bodyH + 32 * u,
    st: { fill: `${pal.bg0}ec`, rad: 26 * u, bw: 2 * u, bc: `${pal.a}40` }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  return frame;
}

/** Pie con la fuente, el valor y la fecha del ejemplo real. */
export function sourceCaption(c: Chart, real: RealCandles, a: number): N {
  const d = real.asOf.split("-");
  const cap = text(
    c.W / 2,
    c.ay + c.bodyH + 34 * c.u,
    `Datos: ${real.source} · ${real.ticker} · velas diarias hasta ${d[2]}/${d[1]}/${d[0]}`,
    24 * c.u,
    600,
    c.pal.dim,
    { tw: c.W - 80 * c.u }
  );
  tw(cap, "op", 0, 1, a + 0.5, 0.4, "power2.out");
  return cap;
}
