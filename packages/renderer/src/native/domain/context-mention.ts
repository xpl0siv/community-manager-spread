/**
 * Menciones del guion que tienen escena propia en los tramos de contexto:
 *  - FUENTE citada («según The Rio Times», «de acuerdo con el Banco de España»): una publicación modelada con su nombre LITERAL
 *    (periódico si el nombre es de prensa; si no, un informe);
 *  - MONEDA («un dólar más fuerte», «el euro», «el bolívar»): su símbolo en una moneda y billetes cayendo.
 */
import type { DepositScene } from "./deposit.js";
export interface SourceMention {
  name: string;
  kind: "press" | "report";
}

const PRESS =
  /\b(times|diario|journal|news|post|reuters|bloomberg|efe|europa press|financiero|expansi[oó]n|economista|pa[ií]s|mundo|vanguardia|peri[oó]dico|gaceta|naci[oó]n|clar[ií]n|cinco d[ií]as|herald|tribune|telegraph|guardian|prensa|revista|magazine|semanario|agencia|cnbc|bbc|forbes|economist|insider|business|confidencial|digital)\b/i;
// tras «según» / «de acuerdo con»: artículo opcional y una secuencia de palabras con mayúscula (admite «de», «del», «&», «The»)
const SOURCE = new RegExp(
  "(?:[Ss]eg[uú]n|[Dd]e acuerdo con)\\s+" +
    // «el análisis de», «un informe del», «datos de»…: lo que se cita es de quien viene después
    "(?:(?:(?:el|la|los|las|un|una)\\s+)?(?:an[aá]lisis|informe|estudio|datos|encuesta|nota|cifras)\\s+(?:de|del)\\s+)?" +
    "(?:(?:el|la|los|las)\\s+)?" +
    "((?:(?:[A-ZÁÉÍÓÚÑ][\\p{L}\\d&.'-]*|de|del|of)\\s+)*[A-ZÁÉÍÓÚÑ][\\p{L}\\d&.'-]*)",
  "u"
);

/** Fuente citada en el texto con su nombre literal; undefined si no cita ninguna con nombre propio. */
export function sourceMention(text: string): SourceMention | undefined {
  const m = SOURCE.exec(text);
  const name = m?.[1]?.replace(/[.,;:]+$/, "").trim();
  if (!name || name.length < 2 || name.length > 40) return undefined;
  return { name, kind: PRESS.test(name) ? "press" : "report" };
}

const CURRENCIES: [RegExp, string][] = [
  [/\bd[oó]lar(?:es)?\b/i, "$"],
  [/\beuros?\b/i, "€"],
  [/\blibras?\b/i, "£"],
  [/\byen(?:es)?\b/i, "¥"],
  [/\bbol[ií]var(?:es)?\b/i, "Bs"],
  [/\breal(?:es)? brasile[ñn]os?\b/i, "R$"],
  [/\bpesos?\b/i, "$"]
];

/** Símbolo de la primera moneda nombrada en el texto; undefined si no nombra ninguna. */
export function currencyMention(text: string): string | undefined {
  let best: { at: number; symbol: string } | undefined;
  for (const [rx, symbol] of CURRENCIES) {
    const at = text.search(rx);
    if (at >= 0 && (!best || at < best.at)) best = { at, symbol };
  }
  return best?.symbol;
}

/** Porcentaje dicho en el texto («en el 5,092 por ciento», «un 3 %»): valor, decimales y texto literal; undefined si no hay. */
export function percentMention(text: string): { value: number; dec: number; raw: string } | undefined {
  const m = /(?<![\d.,])(\d{1,3}(?:,\d+)?)\s*(?:%|por\s*ciento)/i.exec(text);
  if (!m) return undefined;
  const raw = m[1]!;
  return { value: Number(raw.replace(",", ".")), dec: raw.includes(",") ? raw.split(",")[1]!.length : 0, raw };
}

/** ¿El texto habla de riesgo (riesgo país, peligro, incertidumbre, volatilidad…)? */
export const riskMention = (text: string): boolean =>
  /\b(riesgos?|peligros?|amenazas?|incertidumbre|volatilidad|turbulencias?)\b/i.test(
    text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  );

/** ¿El texto pide comentar? («déjame un comentario», «te leo en comentarios», «cuéntamelo abajo», «comenta»). */
export const commentMention = (text: string): boolean =>
  /\b(comentarios?|comenta|comentame|comentalo|opina|cuentamelo|cuentanoslo)\b/i.test(
    text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  );

/** ¿El texto habla de los mercados (países, economías) emergentes? */
export const emergingMention = (text: string): boolean =>
  /\b(mercados?|paises|economias?|divisas?|bolsas?)\s+emergentes?\b|\bemergentes\b/i.test(
    text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  );

/** Datos de las escenas de contexto en una escena planificada: «date» (ISO), «source», «money» (símbolo) y «percent». */
export interface ContextScene {
  date?: string;
  source?: SourceMention;
  money?: string;
  percent?: { value: number; dec: number };
  /** Depósito a plazo que describe el guion (ver deposit.ts). */
  deposit?: DepositScene;
}
