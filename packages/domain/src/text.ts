/** Utilidades de texto compartidas por todos los paquetes (antes había hasta 27 copias de cada una). */

/** Minúsculas y sin tildes ni diacríticos: para comparar y buscar sin depender de acentos. */
export const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Escapa un texto para usarlo literalmente dentro de una expresión regular. */
export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Número de palabras (separadas por espacios). */
export const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Espacios repetidos a uno y sin bordes. */
export const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Como `squash`, en minúsculas. */
export const squashLower = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
