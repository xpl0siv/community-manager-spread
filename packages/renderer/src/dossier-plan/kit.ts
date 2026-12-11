/** Utilidades de dibujo y formato del dossier. */
import type { N, Tw } from "../native.js";

export const r3 = (n: number) => +n.toFixed(3);

export const R = Math.round;

export const SERIES_COLORS = ["#5b9bff", "#b08cff", "#2dd4bf", "#f5c451"];

export function tw(n: N, p: string, f: number | undefined, t: number, at: number, d: number, e = "none") {
  (n.tw ??= []).push({ p, f, t, at: r3(at), d: r3(d), e } as Tw);
}

/** Latido continuo: escala hasta `amp` y vuelve, cada `period` s, entre `from` y `to` (nada se queda quieto mucho rato). */
export function pulse(n: N, from: number, to: number, amp = 1.3, period = 0.9) {
  for (let t = from; t + period <= to + 0.01; t += period) {
    tw(n, "s", 1, amp, t, period / 2, "power1.out");
    tw(n, "s", amp, 1, t + period / 2, period / 2, "power1.in");
  }
}

/** Entrada suave: aparece y sube. */
export function enter(n: N, at: number, d = 0.45, dy = 28) {
  tw(n, "op", 0, 1, at, d, "power2.out");
  tw(n, "y", dy, 0, at, d, "power3.out");
}

export const text = (
  x: number,
  y: number,
  t: string,
  fs: number,
  fw: number,
  color: string,
  o: Record<string, unknown> = {}
): N => ({
  k: "text",
  x,
  y,
  w: 0,
  // texto centrado: el bloque mide `tw` (por defecto 960 px) y cada línea se centra dentro; así no se recorta con interletraje ni cuando salta de línea
  st: {
    text: t,
    fs,
    fw,
    lh: 1.12,
    color,
    ha: "center",
    ...((o.ha ?? "center") === "center" ? { align: "center", tw: 960 } : {}),
    ...o
  }
});

// separador de miles también con 4 cifras («1.185 €», como el titular y la narración; es-ES por defecto escribe «1185»)
export const numFmt = (v: number, dec = 2) =>
  new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
    useGrouping: "always"
  } as Intl.NumberFormatOptions).format(v);

export const cur = (c: string) => (c === "USD" ? "$" : c === "EUR" ? "€" : c);

export const sgn = (n: number, d = 0) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${numFmt(Math.abs(n), d)}%`;
