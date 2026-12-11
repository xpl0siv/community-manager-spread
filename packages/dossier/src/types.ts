import type { Instrument } from "@cms/market";
import type { Check } from "./contrast.js";
import type { Comparison } from "./events.js";

/** Noticia de entrada (ya leída): titular, fuente, fecha de publicación y texto. */
export interface DossierHit {
  title: string;
  url: string;
  source?: string;
  /** Fecha de publicación (ISO o RFC 822), si el feed la da. */
  published?: string;
  text: string;
}

/** Un hecho con fecha sobre un instrumento. Todo lo numérico sale de la SERIE real, no del texto. */
export interface DossierEvent {
  /** Sesión en la que se produjo el movimiento (YYYY-MM-DD). */
  date: string;
  /** Frase literal de la noticia en la que se apoya. */
  excerpt: string;
  source: string;
  url: string;
  /** Lo que dice la noticia (con signo), si lo dice. */
  statedPct?: number;
  /** Movimiento real de ese día (cierre/cierre anterior, %). */
  dayMovePct: number;
  /** Etiqueta corta para el gráfico (p. ej. «14 jul +51 %»). */
  label: string;
  /** La noticia y la serie coinciden (o la noticia no da cifra y el movimiento es relevante). */
  verified: boolean;
  /** Motivo si no coincide. */
  note?: string;
}

export interface DossierTicker {
  id: string;
  ticker: string;
  name: string;
  currency: string;
  kind: Instrument["kind"];
  proxy?: string;
  /** Para volver a pedir la serie el día del render cuando el valor no está en el catálogo. */
  symbol?: string;
  provider?: Instrument["provider"];
  source: string;
  /** Serie para dibujar (reducida), siempre con las fechas de los hechos. */
  dates: string[];
  points: number[];
  last: number;
  asOf: string;
  events: DossierEvent[];
  /** Precio actual frente al cierre previo al primer hecho (%). */
  sincePct: number;
  /** Precio actual frente al máximo posterior al primer hecho (%; ≤ 0). */
  fromPeakPct: number;
}

export interface BalanceRow {
  kind: "ticker" | "news";
  /** «MP: +37 %» o «Julio de 2026». */
  label: string;
  text: string;
  tone: "up" | "down" | "news";
  /** Fuente citada (solo noticias). */
  source?: string;
}

export interface RankingRow {
  ticker: string;
  name: string;
  pct: number;
}

export interface Dossier {
  /** Logotipo de la empresa (SVG saneado, de su web oficial; ver fetchSiteLogo). Opcional. */
  logo?: { svg: string; aspect: number; source: string };
  topic: string;
  kicker: string;
  headline: string;
  hook: { value: string; text: string; tone: "up" | "down" };
  tickers: DossierTicker[];
  balance: BalanceRow[];
  verdict: { text: string };
  /** Opcional: ranking de rentabilidad de un conjunto de instrumentos (suben / caen). */
  ranking?: { title: string; period: string; up: RankingRow[]; down: RankingRow[]; all: RankingRow[] };
  sources: { title: string; url: string; source: string; published: string }[];
  asOf: string;
  /** Cómo reaccionó el mercado en cada hecho con fecha (p. ej. elecciones 2026 frente a 2023), con la fecha sacada de las fuentes y las cifras de la serie. */
  comparison?: Comparison;
  /** Contraste de lo que dicen las noticias con las series reales (confirmado / corregido). */
  checks: Check[];
  /** Datos propios (último cierre y variaciones) con los que se reescribe. */
  own: string[];
  /** Avisos para quien revisa: hechos que no coinciden, instrumentos sin serie… */
  warnings: string[];
}
