/** Panel inferior del gráfico (volumen, MACD, RSI, estocástico): barras, líneas, referencias y valor donde se marca la señal. */
import { macdSeries, rsiSeries, stochSeries } from "../indicators.js";
import type { PanelKind } from "../shapes.js";
import type { Chart } from "./chart.js";
import { dashedLine, r1 } from "./svg.js";

/** SVG del panel (`bars` y `ref` van con las velas; `lines` en la capa de líneas) y la escala vertical de su valor. */
export interface Panel {
  bars: string;
  lines: string;
  ref: string;
  y: (v: number) => number;
}

/** Cómo se dibuja un panel y qué valor tiene en la vela marcada (para colocar el anillo). */
interface PanelKindDef {
  draw: (c: Chart) => Panel;
  valueAt: (c: Chart, i: number) => number;
}

/** MACD con las series ya calculadas (ejemplo real) o calculadas de las velas dibujadas. */
const macdOf = (c: Chart) => c.shape.pre?.macd ?? macdSeries(c.candles.map((x) => x.c));
const rsiOf = (c: Chart) => c.shape.pre?.rsi ?? rsiSeries(c.candles.map((x) => x.c));
const stochOf = (c: Chart) => c.shape.pre?.stoch ?? stochSeries(c.candles);

/** Polilínea de un panel con huecos (`undefined` = aún sin dato). */
const panelLine = (c: Chart, y: (v: number) => number, arr: (number | undefined)[], color: string) => {
  const pts = arr
    .map((v, i) => (v === undefined ? "" : `${r1(c.X(i))},${r1(y(v))}`))
    .filter(Boolean)
    .join(" ");
  return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${r1(6 * c.u)}" stroke-linejoin="round" stroke-linecap="round"/>`;
};

const VOLUME: PanelKindDef = {
  draw(c) {
    const vmax = Math.max(1e-9, ...c.candles.map((x) => x.v)); // un índice real puede venir sin volumen (todo 0): barras vacías, nunca NaN
    const y = (v: number) => c.py0 + c.ph * (1 - v / vmax);
    const bars = c.candles
      .map(
        (x, i) =>
          `<rect x="${r1(c.X(i) - c.bw / 2)}" y="${r1(c.py0 + c.ph * (1 - x.v / vmax))}" width="${r1(c.bw)}" height="${r1(c.ph * (x.v / vmax))}" fill="${c.col(x)}88"/>`
      )
      .join("");
    return { bars, lines: "", ref: "", y };
  },
  valueAt: (c, i) => c.candles[i]!.v
};

const MACD: PanelKindDef = {
  draw(c) {
    const m = macdOf(c);
    const ab = Math.max(...m.line.map(Math.abs), ...m.signal.map(Math.abs), ...m.hist.map(Math.abs)) * 1.15 || 1;
    const y = (v: number) => c.py0 + c.ph / 2 - (v / ab) * (c.ph / 2);
    const bars = m.hist
      .map(
        (h, i) =>
          `<rect x="${r1(c.X(i) - c.bw / 2)}" y="${r1(Math.min(y(0), y(h)))}" width="${r1(c.bw)}" height="${r1(Math.max(2, Math.abs(y(h) - y(0))))}" fill="${h >= 0 ? c.pal.good : c.pal.bad}99"/>`
      )
      .join("");
    const ref = dashedLine(y(0), c.aw, "#fff", ".25", 2 * c.u, "8 10");
    const poly = (arr: number[], color: string) =>
      `<polyline points="${arr.map((v, i) => `${r1(c.X(i))},${r1(y(v))}`).join(" ")}" fill="none" stroke="${color}" stroke-width="${r1(6 * c.u)}" stroke-linejoin="round" stroke-linecap="round"/>`;
    return { bars, lines: poly(m.signal, "#7dd3fc") + poly(m.line, c.pal.a), ref, y };
  },
  valueAt: (c, i) => {
    const m = macdOf(c);
    return (m.line[i]! + m.signal[i]!) / 2;
  }
};

/** Panel de 0 a 100 con dos líneas de referencia (sobrecompra y sobreventa). */
const bounded = (refs: [number, number]) => (c: Chart) => {
  const y = (v: number) => c.py0 + c.ph * (1 - v / 100);
  const ref = refs.map((v) => dashedLine(y(v), c.aw, "#fff", ".3", 2 * c.u, "8 10")).join("");
  return { y, ref };
};

const RSI: PanelKindDef = {
  draw(c) {
    const { y, ref } = bounded([70, 30])(c);
    return { bars: "", lines: panelLine(c, y, rsiOf(c), c.pal.a), ref, y };
  },
  valueAt: (c, i) => rsiOf(c)[i]!
};

const STOCH: PanelKindDef = {
  draw(c) {
    const { y, ref } = bounded([80, 20])(c);
    const st = stochOf(c);
    return { bars: "", lines: panelLine(c, y, st.d, "#7dd3fc") + panelLine(c, y, st.k, c.pal.a), ref, y };
  },
  valueAt: (c, i) => stochOf(c).k[i] ?? 50
};

/** Un panel por tipo: dibujo y valor de la vela marcada. */
const PANELS: Record<PanelKind, PanelKindDef> = { volume: VOLUME, macd: MACD, rsi: RSI, stoch: STOCH };

/** Dibuja el panel inferior que pide la forma. */
export const drawPanel = (c: Chart): Panel => PANELS[c.shape.panel].draw(c);

/** Valor del panel en la vela marcada (la `y` se resuelve con la escala del propio panel). */
export const panelValueAt = (c: Chart, i: number): number => PANELS[c.shape.panel].valueAt(c, i);
