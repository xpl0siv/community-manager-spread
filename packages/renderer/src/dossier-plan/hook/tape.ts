/** Cinta de cotizaciones del gancho (estilo terminal). */
import type { N } from "../../native.js";
import type { Pal } from "../../design.js";
import type { DossierTickerIn, Span } from "../types.js";
import { cur, numFmt, sgn, text, tw } from "../kit.js";
import { MES } from "../dates.js";

/** Cinta de cotizaciones arriba: SOLO cifras de la serie del dossier, desfilando de derecha a izquierda durante todo el gancho. */
export function tapeBand(t0: DossierTickerIn, pal: Pal, W: number, H: number, { a, b }: Span): N {
  const peak = Math.max(...t0.points);
  const pd = t0.dates[t0.points.indexOf(peak)]!;
  const items = [
    `${t0.ticker} ${numFmt(t0.last, t0.last >= 100 ? 0 : 2)} ${cur(t0.currency)}`,
    `${sgn(t0.sincePct)} DESDE ${MES[Number(t0.dates[0]!.slice(5, 7)) - 1]!.toUpperCase()} ${t0.dates[0]!.slice(0, 4)}`,
    `MÁX. ${numFmt(peak, peak >= 100 ? 0 : 2)} ${cur(t0.currency)} (${MES[Number(pd.slice(5, 7)) - 1]!.toUpperCase()} ${pd.slice(0, 4)})`,
    `${sgn(t0.fromPeakPct)} DESDE EL MÁXIMO`
  ];
  const line = `${items.join("   •   ")}   •   `;
  const fsT = 30,
    bandH = 64,
    bandY = H * 0.09; // por debajo de las pestañas de TikTok/Reels
  const approxW = line.length * fsT * 0.62;
  const tape = text(0, (bandH - fsT * 1.12) / 2, line + line + line, fsT, 800, pal.a, { ha: "left", ls: 0.06 });
  tw(tape, "x", 0, -approxW, a, Math.max(1, b - a), "none"); // desfile continuo durante todo el gancho
  const band: N = {
    k: "group",
    x: 0,
    y: bandY,
    w: W,
    h: bandH,
    st: { clip: true },
    kids: [{ k: "rect", x: 0, y: 0, w: W, h: bandH, st: { fill: "rgba(0,0,0,.55)" } }, tape]
  };
  tw(band, "op", 0, 1, a, 0.2);
  return band;
}
