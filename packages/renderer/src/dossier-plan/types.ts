/** Entrada del dossier y tipos de escena. */
import type { Pal } from "../design.js";
import type { N } from "../native.js";

/**
 * Escenas del formato de bolsa («porquecae»): gancho con cifra gigante, gráfico de línea con marcas de hechos, balance, ranking y veredicto.
 * Todo son cifras ya calculadas y verificadas (ver @cms/dossier): aquí solo se dibujan. Función pura: dossier + paleta + duración → nodos.
 * La forma de entrada es estructural (no depende del paquete @cms/dossier).
 */
export interface DossierEventIn {
  date: string;
  label: string;
  dayMovePct: number;
  verified: boolean;
}

export interface DossierTickerIn {
  ticker: string;
  name: string;
  currency: string;
  proxy?: string;
  dates: string[];
  points: number[];
  last: number;
  events: DossierEventIn[];
  sincePct: number;
  fromPeakPct: number;
  /** Con "start" el cambio mostrado es siempre el de todo el periodo (series sin «máximo» con sentido, p. ej. el valor de una moneda). */
  basis?: "start";
}

export interface DossierIn {
  /** Logotipo de la empresa (SVG ya saneado: solo trazos; ver fetchSiteLogo) con la proporción y el sitio de donde sale (crédito). */
  logo?: { svg: string; aspect: number; source: string };
  kicker: string;
  headline: string;
  hook: { value: string; text: string; tone: "up" | "down" };
  tickers: DossierTickerIn[];
  balance: { kind: "ticker" | "news"; label: string; text: string; tone: "up" | "down" | "news"; source?: string }[];
  verdict: { text: string };
  /** Reacción del mercado en cada hecho con fecha (p. ej. elecciones 2023 y 2026). */
  comparison?: {
    title: string;
    ticker: string;
    name: string;
    rows: { label: string; date: string; sessionDate: string; dayPct: number; weekPct?: number; monthPct?: number }[];
  };
  ranking?: {
    title: string;
    period: string;
    up: { ticker: string; name: string; pct: number }[];
    down: { ticker: string; name: string; pct: number }[];
    all: { ticker: string; name: string; pct: number }[];
  };
}

export interface DossierSceneOpts {
  W: number;
  H: number;
  duration: number;
  pal: Pal;
  /** Nombre del canal para el aviso final («¿Por Qué Cae? · No es asesoramiento financiero»). Vacío = solo el aviso. */
  brand?: string;
  /** Texto del botón del cierre. */
  cta?: string;
  /** Frases de la narración con su momento (para las tarjetas de frase clave del director). Sin ellas, el director solo amplía gráficos. */
  phrases?: { start: number; end: number; text: string }[];
  /** Conceptos elegidos a mano (ids del registro); si hay, mandan sobre la detección en el guion. */
  concepts?: string[];
  /** Guion: si nombra un patrón de velas (colgado, martillo, estrella fugaz, doji) el director añade su escena de velas (hasta 2 conceptos). */
  script?: string;
  /** Duración máxima de una escena sin cambio visual (s). Por defecto 9,5. */
  maxScene?: number;
}

export interface Scene {
  group: N;
  start: number;
  end: number;
}

export type Part = { name: string; weight: number; build: (a: number, b: number) => Scene };

/** Tramo temporal de una escena o de un bloque: entra en `a` y termina en `b` (segundos). */
export interface Span {
  a: number;
  b: number;
}
