/** Tipos de las escenas planificadas (los comparten los dos motores). */
import type { ChartSync } from "../native/domain/chart-reveal.js";
import type { ContextScene } from "../native/domain/context-mention.js";
import type { ScoreData } from "./score.js";
export type { ScoreData };
import type { Mood, Pal, TransitionName } from "../design.js";
import type { ArtResult } from "../art.js";
import type { CodeScene } from "../code.js";
import type { ConceptSteps, RealCandles } from "../concepts.js";
import type { FlowScene } from "../techflow.js";

export type Layout =
  | "hero"
  | "travel"
  | "duo"
  | "crowd"
  | "rise"
  | "fall"
  | "place"
  | "stat"
  | "compare"
  | "steps"
  | "quote"
  | "headline"
  | "orbit"
  | "alert"
  | "chart"
  | "score"
  | "indic"
  | "quake"
  // internas del contexto: fecha dicha (calendario), fuente citada (publicación) y moneda nombrada (dinero)
  | "date"
  | "source"
  | "money"
  | "percent"
  | "risk"
  | "comment"
  | "emerging"
  | "map"
  | "concept"
  | "local"
  | "person"
  | "rank"
  | "table"
  | "round"
  | "moves"
  | "crests"
  | "venue"
  | "recap"
  | "preview"
  | "fact"
  | "code"
  | "flow"
  | "deposit"
  // arte dibujado por el LLM (solo HyperFrames; se sanea en ./art.ts)
  | "art"
  // internas del director de escenas (cierre del vídeo): la IA no puede pedirlas
  | "summary"
  | "cta"
  | "databars"
  | "change";

export interface PlannedItem {
  label: string;
  icon?: string;
  value?: string;
  unit?: string;
}

/** Serie de precios REAL (de @cms/market) para la escena «chart». Solo la dibuja el motor nativo. */
export interface ChartSeries {
  ticker: string;
  name: string;
  currency: string;
  proxy?: string;
  /** Marca junto al ticker: icono del catálogo de iconos o glifo corto. */
  mark?: { icon?: string; glyph?: string };
  /** Pie de la escena; si falta se usa «Datos: fuente · moneda · cierre fecha». */
  caption?: string;
  /** Decimales y sufijo del valor (p. ej. 1 decimal y «M» para millones). */
  decimals?: number;
  unitLabel?: string;
  /** Texto del chip de variación (p. ej. «▲ +0,88 pp» para un tipo de interés); si falta, el cambio porcentual. */
  changeLabel?: string;
  /** Serie en la que subir es malo para el protagonista (p. ej. pesos por dólar: si sube, el peso cae): se pinta en rojo al subir. */
  inverse?: boolean;
  /** Contraste del último cierre con una segunda fuente (solo informativo; no se dibuja). */
  crossCheck?: "ok" | "unavailable";
  source: string;
  points: number[];
  dates: string[];
  first: number;
  last: number;
  changePct: number;
  high: number;
  low: number;
  asOf: string;
}

/** Comparación REAL de un indicador económico/social (de @cms/indicators). Solo la dibuja el motor nativo. */
export interface IndicatorScene {
  label: string;
  unit: string;
  country: string;
  period: string;
  source: string;
  note?: string;
  rows: { label: string; value: number; main: boolean }[];
}

/** Terremoto REAL (de @cms/quakes) con el contorno del mundo (`landPath`, en grados: x = lon + 180, y = 90 − lat). Solo motor nativo. */
export interface QuakeScene {
  mag: number;
  place: string;
  lat: number;
  lon: number;
  depthKm: number;
  time: string;
  source: string;
  others: { lat: number; lon: number; mag: number }[];
  landPath: string;
}

/** Mapa de localización de un lugar que la noticia nombra (ciudad, región o país). `label` es el literal del texto. Solo motor nativo. */
export interface MapScene {
  label: string;
  lat: number;
  lon: number;
  /** Anchura de la ventana en grados de longitud. */
  span: number;
  kind: "city" | "region" | "country";
  /** Otros lugares nombrados en el mismo texto (con su rótulo literal): se enmarcan todos y cada uno lleva su chincheta. */
  pins?: { label: string; lat: number; lon: number }[];
  source: string;
  landPath: string;
}

/** Tiempo o calidad del aire REAL de una ciudad (de @cms/local). Solo motor nativo. */
export interface LocalScene {
  kind: "weather" | "air";
  place: string;
  region?: string;
  time: string;
  source: string;
  weather?: {
    temp: number;
    wind: number;
    label: string;
    icon: string;
    days: { date: string; max: number; min: number; rain: number; label: string; icon: string }[];
  };
  air?: { aqi: number; pm25?: number; pm10?: number; level: { key: string; label: string } };
}

/** Portada REAL de Hacker News (de @cms/tech) con la historia de la noticia resaltada. Solo motor nativo. */
export interface RankScene {
  asOf: string;
  source: string;
  rows: { rank: number; title: string; points: number; comments: number; main: boolean }[];
}

/** Clasificación REAL de una liga (de @cms/sports) con el club de la noticia resaltado. Solo motor nativo. */
export interface TableScene {
  league: string;
  season: string;
  asOf: string;
  source: string;
  /** Cabeceras si no son PJ / DG / PTS (baloncesto: PJ / D / V). */
  heads?: [string, string, string];
  rows: {
    pos: number;
    team: string;
    played: number;
    gd: number;
    pts: number;
    /** Texto de la columna central en lugar de la diferencia con signo (baloncesto: derrotas). */
    mid?: string;
    badgePath?: string;
    main: boolean;
  }[];
}

/** Jornada REAL de una liga (de @cms/sports): resultados con escudos o, si está por jugar, los emparejamientos. Solo motor nativo. */
export interface RoundScene {
  league: string;
  season: string;
  round: number;
  kind: "results" | "fixtures";
  source: string;
  matches: {
    home: string;
    away: string;
    homeScore?: number;
    awayScore?: number;
    date: string;
    homeBadgePath?: string;
    awayBadgePath?: string;
    main: boolean;
  }[];
}

/** Resumen de partidos de la jornada con la cronología real (goles, penaltis, rojas) o los máximos anotadores. Solo motor nativo. */
export interface RecapScene {
  league: string;
  source: string;
  matches: {
    home: string;
    away: string;
    homeScore: number;
    awayScore: number;
    homeBadgePath?: string;
    awayBadgePath?: string;
    events: { minute: string; kind: "goal" | "pen" | "own" | "red"; team: "home" | "away"; who: string }[];
    leaders?: string;
    main: boolean;
  }[];
}

/** Estimación PROPIA de probabilidades de los próximos partidos (no son cuotas; el método se muestra en pantalla). Solo motor nativo. */
export interface PreviewScene {
  league: string;
  method: string;
  source: string;
  matches: {
    home: string;
    away: string;
    date: string;
    homeBadgePath?: string;
    awayBadgePath?: string;
    pHome: number;
    pDraw?: number;
    pAway: number;
    xgHome?: number;
    xgAway?: number;
    main: boolean;
  }[];
}

/** Ascensos y descensos REALES de una liga (de @cms/sports): quién sube y quién baja con sus escudos. Solo motor nativo. */
export interface MovesScene {
  league: string;
  season: string;
  prevSeason: string;
  stay: number;
  source: string;
  promoted: { name: string; badgePath?: string }[];
  relegated: { name: string; badgePath?: string }[];
}

/** Escudos de los equipos de los que habla la noticia (≥ 3), con su nombre. Solo motor nativo. */
export interface CrestsScene {
  title: string;
  source: string;
  teams: { name: string; badgePath?: string }[];
}

/** Trazado real de un circuito de F1 o esquema de una pista/campo con medidas reglamentarias. Solo motor nativo. */
export interface VenueScene {
  kind: "circuit" | "football" | "basketball" | "tennis";
  title: string;
  subtitle?: string;
  source: string;
  track?: [number, number][];
  aspect?: number;
}

/** Tarjeta «dato contrastado» con el resumen literal de Wikipedia (de @cms/facts). Solo motor nativo. */
export interface FactScene {
  title: string;
  description?: string;
  summary: string;
  /** Dirección de la página (se muestra sin «https://»). */
  url: string;
  source: string;
}

/** Ficha de una persona pública (cargo y partido) con datos REALES de Wikidata. Sin foto. Solo motor nativo. */
export interface PersonScene {
  qid: string;
  name: string;
  description?: string;
  office?: { label: string; sinceYear?: number; current: boolean };
  party?: string;
  /** Rótulos de la tarjeta principal cuando no es un cargo (p. ej. «ÚLTIMO ÁLBUM» / «Año»); por defecto CARGO ACTUAL / ÚLTIMO CARGO / Desde. */
  kicker?: string;
  sinceLabel?: string;
  /** Icono del catálogo para la placa (por defecto un perfil de persona). */
  icon?: string;
  source: string;
}

export interface PlannedScene extends ContextScene {
  layout: Layout;
  /** Gráfico al ritmo de la voz (ver native/domain/chart-sync.ts). */
  sync?: ChartSync;
  /** Arte SVG ya saneado (layout «art», solo HyperFrames). */
  art?: ArtResult;
  chart?: ChartSeries;
  score?: ScoreData;

  indicator?: IndicatorScene;
  quake?: QuakeScene;
  /** Concepto de bolsa ilustrado (id del registro y rótulo literal del texto). Solo motor nativo. */
  concept?: {
    kind: string;
    label: string;
    beats?: { lines: number; ring: number };
    /** Velas reales del «ejemplo real» del tutorial (solo se usan en los conceptos que se calculan de los precios). */
    real?: RealCandles;
    /** Guion visual: instante (s) de cada elemento según la voz. */
    steps?: ConceptSteps;
  };
  map?: MapScene;
  local?: LocalScene;
  person?: PersonScene;
  rank?: RankScene;
  table?: TableScene;
  round?: RoundScene;
  moves?: MovesScene;
  crests?: CrestsScene;
  venue?: VenueScene;
  recap?: RecapScene;
  /** Clip de vídeo genérico: sustituye al icono de una escena de solo icono durante toda la escena. */
  clip?: { path: string; width: number; height: number };
  /** Clips anclados a un concepto: cada uno se superpone solo en su tramo `win` (segundos absolutos, la frase que lo dice); sin solaparse. */
  overlays?: { path: string; width: number; height: number; win: [number, number] }[];
  preview?: PreviewScene;
  fact?: FactScene;
  /** Ventana de editor con un ejemplo del catálogo cerrado de ./code.ts (solo motor nativo). */
  code?: CodeScene;
  /** Esquema animado de un concepto de tecnología (petición cliente → servidor → base de datos, CI/CD…), del catálogo cerrado de ./techflow.ts. */
  flow?: FlowScene;
  icons: string[];
  keyword?: string;
  text?: string;
  by?: string;
  value?: number;
  unit?: string;
  label?: string;
  /** Equivalente absoluto entendible de la cifra (p. ej. «≈ 27 M de personas»). */
  context?: string;
  /** Valor de partida de un cambio «de X a Y» (el final es `value`). */
  from?: number;
  /** Segundo, dentro de la escena, en que arranca la animación del segundo valor. */
  delay?: number;
  items?: PlannedItem[];
  /** Cambios de la voz dentro de una escena larga: frase corta literal que aparece cuando la voz llega a ella (evita escenas quietas). */
  beats?: { t: number; text: string }[];
  start: number;
  end: number;
}

export interface SceneBuildInput {
  scenes: PlannedScene[];
  stage: { w: number; h: number };
  pal: Pal;
  mood: Mood;
  transition: TransitionName;
  lang: string;
}

export interface SceneBuild {
  html: string;
  anim: string;
  icons: string[];
}
