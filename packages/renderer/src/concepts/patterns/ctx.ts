/** Contexto común de los constructores de patrones de velas. */
import { closesToCandles, mirrorShape } from "../shapes.js";
import type { ConceptShape } from "../shapes.js";
import type { Candle } from "../indicators.js";

/**
 * Lo que necesita cualquier patrón: el concepto pedido, el nº de velas, el generador determinista (compartido: el ORDEN en que cada
 * patrón consume `rnd` fija las velas, así que no se reordena) y los dos ayudantes de camino aleatorio.
 */
export interface PatternCtx {
  kind: string;
  n: number;
  seed: number;
  rnd: () => number;
  /** Camino aleatorio de `count` cierres con deriva `drift`, convertido en velas. */
  walk: (count: number, drift: number, noise?: number, start?: number, wick?: number) => Candle[];
  /** Vuelve a pedir la forma de OTRO concepto con el mismo n y semilla (para los patrones que son reflejo o variante de otro). */
  again: (kind: string) => ConceptShape;
}

/** Constructor de un patrón: recibe el contexto y devuelve la forma. Se registra por id de concepto en `patterns.ts`. */
export type PatternBuilder = (c: PatternCtx) => ConceptShape;

/** Cierre de la última vela. */
export const last = (cs: Candle[]) => cs[cs.length - 1]!.c;

/** Crea el camino aleatorio ligado a `rnd` (cada patrón lo usa con el mismo generador que el resto). */
export function makeWalk(rnd: () => number): PatternCtx["walk"] {
  return (count, drift, noise = 3.2, start = 100, wick = 1.6) => {
    const closes: number[] = [];
    let p = start;
    for (let i = 0; i < count; i++) {
      p += drift + (rnd() - 0.5) * noise;
      closes.push(p);
    }
    return closesToCandles(closes, rnd, wick, start);
  };
}

/** El reflejo de otro patrón (envolvente bajista, estrella de la tarde…): se pide el original y se invierte. */
export const mirrorOf =
  (other: string): PatternBuilder =>
  (c) =>
    mirrorShape(c.again(other));
