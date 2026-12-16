/** Medidas de la escena «deposit» (columna rótulo · caja · contador · meses · capital) y el formato de sus cifras. */
import { SEP } from "../../../domain/format.js";
import type { SceneCtx } from "../context.js";
import type { DepositScene } from "../../../domain/deposit.js";

export interface Geo {
  /** Rótulo de arriba (y). */
  hy: number;
  /** Centro de la caja fuerte y su lado. */
  sx: number;
  sy: number;
  side: number;
  /** Contador: arriba y cuerpo. */
  ny: number;
  nfs: number;
  /** Fila de meses: arriba, alto de la celda y ancho de cada celda. */
  ty: number;
  cell: number;
  cw: number;
  left: number;
  /** Línea del capital y el tipo (y). */
  ly: number;
  /** Instante (s, relativo a la escena) en que se llena cada mes. */
  monthAt: (m: number) => number;
}

/**
 * Columna medida de arriba abajo (rótulo · caja · contador · meses · capital), centrada en la zona de escena: nada se pisa
 * aunque la zona sea baja (en vertical, la escena ocupa solo la franja de arriba).
 */
export function geometry(x: SceneCtx, dep: DepositScene): Geo {
  const { W, H, S, c } = x;
  const cols = Math.min(dep.months, 12);
  const left = W * 0.06,
    cw = (W * 0.88) / cols;
  const hfs = c.fs(0.05),
    nfs = c.fs(0.1),
    lfs = c.fs(0.06),
    cell = Math.min(cw * 0.86, S * 0.075),
    gap = Math.max(10, H * 0.025);
  // la caja se queda con lo que sobra (entre un 22 % y un 34 % del lado corto)
  // sobre cada celda de cobro sube una moneda (radio 0,55 celda, centrada 2,4 radios arriba) con su importe encima
  const tagFs = Math.max(Math.round(cell * 0.5), c.fs(0.04)),
    lift = cell * 0.55 * 3.4 + tagFs * 1.4;
  const fixed = hfs * 1.3 + nfs * 1.1 + lift + cell + lfs * 1.3 + gap * 3;
  const side = Math.max(S * 0.16, Math.min(S * 0.3, H * 0.9 - fixed));
  const total = fixed + side;
  let y = Math.max(H * 0.02, (H - total) / 2);
  const hy = y;
  y += hfs * 1.3;
  // el capital y el tipo van bajo el rótulo (son su subtítulo): la columna acaba en los meses, lejos de los subtítulos
  const ly = y;
  y += lfs * 1.3 + gap;
  const sy = y + side / 2;
  y += side + gap;
  const ny = y;
  y += nfs * 1.1 + gap + lift; // hueco para la moneda y su importe sobre la celda
  const ty = y;
  // los meses se llenan en el tiempo de la escena (deja ~1,2 s al final para ver el total)
  const span = Math.max(2.4, Math.min(6, c.d / (x.mood.speed || 1) - 2));
  return { hy, sx: W / 2, sy, side, ny, nfs, ty, cell, cw, left, ly, monthAt: (m) => 0.8 + (span * m) / dep.months };
}

export const fmt = (lang: string, v: number, dec: number) => {
  const [d, gsep] = SEP[lang] ?? SEP.es!;
  const [i, f] = v.toFixed(dec).split(".");
  return `${i!.replace(/\B(?=(\d{3})+(?!\d))/g, gsep)}${f ? d + f : ""}`;
};
