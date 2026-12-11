/** Fechas dichas en la voz. */
import type { DossierTickerIn } from "./types.js";

export const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export const dmy = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${MES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

export const mdate = (iso: string) => `${MES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}`;

const MESES = [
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

const DATE_RE = new RegExp(
  `\\b(?:(\\d{1,2})\\s+de\\s+(${MESES.join("|")})\\s+(?:de\\s+|del\\s+)?((?:19|20)\\d{2})|(${MESES.join("|")})\\s+(?:de\\s+)?((?:19|20)\\d{2})|(?:a\\s+|al\\s+)?(final(?:es)?|cierre|principios?|comienzos?)\\s+de\\s+((?:19|20)\\d{2})|((?:19|20)\\d{2}))\\b`,
  "gi"
);

/**
 * Fechas que la VOZ nombra y que están en la serie del gráfico («noviembre de 2008», «a final de 2015», «2020»), con el punto de la serie y el
 * instante aproximado en que se dicen. El valor de cada marca sale de la serie, nunca del texto.
 */
export function spokenDates(
  t: Pick<DossierTickerIn, "dates" | "points">,
  phrases: { start: number; end: number; text: string }[]
): { i: number; at: number }[] {
  const out: { i: number; at: number }[] = [];
  const last = (pre: string) => {
    let k = -1;
    t.dates.forEach((d, j) => d.startsWith(pre) && (k = j));
    return k;
  };
  for (const ph of phrases) {
    const txt = ph.text;
    for (const m of txt.matchAll(DATE_RE)) {
      let i = -1;
      const mm = (name: string) => String(MESES.indexOf(name.toLowerCase()) + 1).padStart(2, "0");
      if (m[1] && m[2] && m[3]) {
        // día concreto: la primera sesión de ese día en adelante, dentro del mismo mes (con series mensuales, el punto de ese mes)
        const day = `${m[3]}-${mm(m[2])}-${m[1].padStart(2, "0")}`;
        const k = t.dates.findIndex((d) => d >= day);
        i = k >= 0 && t.dates[k]!.slice(0, 7) === day.slice(0, 7) ? k : last(day.slice(0, 7));
      } else if (m[4] && m[5]) i = last(`${m[5]}-${mm(m[4])}`);
      else if (m[6] && m[7])
        i = /^(principio|comienzo)/i.test(m[6]) ? t.dates.findIndex((d) => d.startsWith(m[7]!)) : last(m[7]);
      else if (m[8]) i = last(m[8]);
      if (i < 0 || out.some((x) => x.i === i)) continue;
      const frac = (m.index ?? 0) / Math.max(1, txt.length);
      out.push({ i, at: +(ph.start + frac * (ph.end - ph.start)).toFixed(3) });
    }
  }
  return out;
}
