import type { SeriesFull } from "@cms/market";

/** Movimientos reales a partir de una serie diaria (cierres ordenados por fecha). */
export const pct = (from: number, to: number) => ((to - from) / from) * 100;

/** Índice de la primera sesión con fecha ≥ `date` (o -1 si la serie termina antes). */
export function indexOnOrAfter(dates: string[], date: string): number {
  for (let i = 0; i < dates.length; i++) if (dates[i]! >= date) return i;
  return -1;
}

/** Variación de la sesión `i` respecto a la anterior (%). */
export const dayMove = (s: { closes: number[] }, i: number): number | undefined =>
  i >= 1 && i < s.closes.length ? pct(s.closes[i - 1]!, s.closes[i]!) : undefined;

/**
 * Sesión de un hecho. La noticia sale a veces un día después del movimiento y los fines de semana no hay sesión: se miran la sesión de la fecha
 * y las dos anteriores/siguiente y se elige la que mejor encaja con la cifra que dice la noticia (o, sin cifra, la de mayor movimiento).
 */
export function pickSession(s: SeriesFull, date: string, stated?: number): { index: number; move: number } | undefined {
  const base = indexOnOrAfter(s.dates, date);
  if (base < 0) return undefined;
  const cands = [base - 2, base - 1, base, base + 1].filter((i) => i >= 1 && i < s.closes.length);
  let best: { index: number; move: number; score: number } | undefined;
  for (const i of cands) {
    const move = dayMove(s, i)!;
    const score = stated === undefined ? -Math.abs(move) : Math.abs(move - stated);
    if (!best || score < best.score) best = { index: i, move, score };
  }
  return best && { index: best.index, move: best.move };
}

/** Variación del precio actual frente al cierre anterior a la sesión `i` (%) y frente al máximo posterior (%, ≤ 0). */
export function sinceSession(s: SeriesFull, i: number): { sincePct: number; fromPeakPct: number } {
  const base = s.closes[Math.max(0, i - 1)]!;
  const last = s.closes[s.closes.length - 1]!;
  const peak = Math.max(...s.closes.slice(i));
  return { sincePct: pct(base, last), fromPeakPct: Math.min(0, pct(peak, last)) };
}

const fmt = (n: number, d = 0) => n.toFixed(d).replace(".", ",");
/** «+51 %» / «−68 %» con signo tipográfico y coma decimal. */
export function signedPct(n: number, d = 0): string {
  const v = Math.abs(n) < 0.05 ? 0 : n;
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), d)} %`;
}
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** «14 jul» */
export const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MES[Number(iso.slice(5, 7)) - 1]}`;
const MES_LARGO = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre"
];
/** «Julio de 2026» */
export const monthYear = (iso: string) => {
  const m = MES_LARGO[Number(iso.slice(5, 7)) - 1]!;
  return `${m[0]!.toUpperCase()}${m.slice(1)} de ${iso.slice(0, 4)}`;
};
export { fmt as fmtNum };

/**
 * Dos cifras de variación coinciden si difieren menos que esto (puntos porcentuales): el 20 % de la cifra o 0,5 como mínimo. Antes era 3 puntos
 * (daba por «confirmado» un −1,0 % frente a un −1,97 % real).
 */
export const tolerance = (stated: number) => Math.max(0.5, Math.abs(stated) * 0.2);
