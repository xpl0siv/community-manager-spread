/** Formato de cifras, separadores por idioma, horas de terremoto e iniciales. */


export const numOf = (s?: string) => {
  const m = s?.match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : undefined;
};

export const decOf = (v: number) => Math.min(2, (String(v).split(".")[1] ?? "").length);

export const SEP: Record<string, [string, string]> = { es: [",", "."], ca: [",", "."], en: [".", ","] };

/** «2026-12-03T10:59Z» → «3 dic 2026, 10:59 UTC» en el idioma del vídeo. */
export const fmtQuakeTime = (iso: string, lang: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : `${new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(d)} UTC`;
};

/** Frase de gancho: la primera frase del guion (≤ 14 palabras; si es más larga, sus 12 primeras). */
/** Inserta la escena de gráfico con datos reales: sustituye una ilustración genérica de subida/bajada o se añade tras la primera escena. */
/** Escenas de datos reales (una por vídeo) y cómo se informa de ellas en el resultado del render. */
/** Iniciales de un club para el respaldo sin escudo: «Real Madrid» → RM, «Sevilla» → SEV. */
export const initials = (name: string) => {
  const w = name.split(/\s+/).filter(Boolean);
  return (
    w.length > 1
      ? w
          .map((x) => x[0])
          .join("")
          .slice(0, 3)
      : name.slice(0, 3)
  ).toUpperCase();
};
