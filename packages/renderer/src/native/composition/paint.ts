/** Pintura: colores, degradados, círculos e iconos SVG. */
import type { N } from "../domain/plan.js";
import { iconAsset } from "@cms/icons";
import { readFileSync } from "node:fs";

export const SQ2 = Math.SQRT2;

export const alpha = (hex: string, a: string) => `${hex}${a}`;

 // "#rrggbb" + "66" → #rrggbb66

export const css = (c: string, a: number) => {
  // "#rrggbb" → rgba
  const h = c.replace("#", "");
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};

export const grad = (a: number, ...s: [number, string][]) => ({ lin: { a, s } });

export const radial = (...s: [number, string][]) => ({ rad: { s: s.map(([p, c]) => [p / SQ2, c]) } });

 // elipse «farthest-corner» de CSS

/** Círculo con degradado radial CSS (`circle at cx cy, color, transparent stop%`): radio ya resuelto. */
export const circ = (cx: number, cy: number, r: number, color: string, op = 1): N => ({
  k: "radial",
  x: cx - r,
  y: cy - r,
  w: 2 * r,
  h: 2 * r,
  st: {
    fill: {
      rad: {
        s: [
          [0, color],
          [1, "rgba(0,0,0,0)"]
        ]
      }
    },
    op
  }
});

/** SVG del icono del catálogo `key` (para las portadas y otros emisores). */
export function iconSvg(key: string): string {
  const a = iconAsset(key);
  return a.style === "pro"
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a.viewBox}">${a.body}</svg>`
    : readFileSync(a.file, "utf8");
}

/** Mezcla dos colores «#rrggbb» (t = 0 → a, t = 1 → b). */
export function mixHex(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${[0, 1, 2]
    .map((k) =>
      Math.round(x[k]! + (y[k]! - x[k]!) * t)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;
}
