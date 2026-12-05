import { normName } from "@cms/market";
import type { DossierHit } from "./types.js";
import { splitSentences } from "./text.js";

/**
 * Nombres de empresa que cita el texto y que NO están en el catálogo: secuencias de mayúsculas iniciales que aparecen en una frase con
 * contexto bursátil. Son solo candidatos: la búsqueda en Yahoo (estricta) decide si existe una acción con ese nombre exacto.
 */
const CUE =
  /(acciones?|cotiza|cotizaci|bolsa|bursatil|bursatiles|titulos|capitalizaci|valor(es)?|sesion|dividendo|%|por ciento|euros?|dolares)/;
const STOP = new Set(
  [
    "ibex",
    "gobierno",
    "espana",
    "bolsa",
    "mercado",
    "mercados",
    "europa",
    "estados unidos",
    "eeuu",
    "banco central europeo",
    "bce",
    "reserva federal",
    "fed",
    "union europea",
    "madrid",
    "lunes",
    "martes",
    "miercoles",
    "jueves",
    "viernes",
    "sabado",
    "domingo",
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
    "diciembre",
    "segun",
    "ademas",
    "tambien",
    "ayer",
    "hoy",
    "las",
    "los",
    "una",
    "uno",
    "con",
    "para",
    "pero",
    "este",
    "esta",
    "cinco dias",
    "expansion",
    "reuters",
    "bloomberg",
    "efe",
    "europa press",
    "el pais",
    "el mundo",
    "cnmv",
    "pp",
    "psoe",
    "vox",
    "sumar"
  ].map(normName)
);

export function companyCandidates(hits: DossierHit[], known: (name: string) => boolean, max = 4): string[] {
  const count = new Map<string, { shown: string; n: number }>();
  const re = /\p{Lu}[\p{L}&.\-]{2,}(?:\s+\p{Lu}[\p{L}&.\-]{2,}){0,2}/gu;
  for (const h of hits) {
    for (const [w, text] of [[3, h.title], ...splitSentences(h.text).map((s) => [1, s] as const)] as [
      number,
      string
    ][]) {
      if (!CUE.test(normName(text).replace(/%/g, " % ")) && !/%/.test(text)) continue;
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        // sin la primera palabra de la frase si es una mayúscula de inicio (no un nombre propio)
        let shown = m[0]!.replace(/[.\-]+$/, "");
        const key = normName(shown);
        if (key.length < 4 || STOP.has(key) || known(key)) continue;
        const cur = count.get(key) ?? { shown, n: 0 };
        cur.n += w;
        count.set(key, cur);
      }
    }
  }
  return [...count.values()]
    .filter((c) => c.n >= 2)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((c) => c.shown);
}
