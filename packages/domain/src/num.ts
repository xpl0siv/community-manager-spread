/** Utilidades numéricas compartidas. */

/** Redondeo a 3 decimales con toFixed (el de los planes de vídeo: no confundir con Math.round(x * 1000) / 1000). */
export const round3 = (n: number) => +n.toFixed(3);
