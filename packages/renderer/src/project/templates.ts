/** Plantillas, categorías, etiquetas y medidas. */
import { createRequire } from "node:module";

export const require = createRequire(import.meta.url);

export const TEMPLATE_VERSION = "0.4.0";

export const TEMPLATE_VARIANTS = {
  "news-vertical": { width: 1080, height: 1920 },
  "news-horizontal": { width: 1920, height: 1080 }
} as const;

export type TemplateId = keyof typeof TEMPLATE_VARIANTS;

export type Cat =
  | "economy"
  | "politics"
  | "society"
  | "local"
  | "sports"
  | "technology"
  | "world"
  | "culture"
  | "science"
  | "other";

export const CATS = new Set<string>([
  "economy",
  "politics",
  "society",
  "local",
  "sports",
  "technology",
  "world",
  "culture",
  "science",
  "other"
]);

export const LABELS: Record<string, Record<string, string>> = {
  es: {
    economy: "ECONOMÍA",
    politics: "POLÍTICA",
    society: "SOCIEDAD",
    local: "LOCAL",
    sports: "DEPORTES",
    technology: "TECNOLOGÍA",
    world: "MUNDO",
    culture: "CULTURA",
    science: "CIENCIA",
    other: "NOTICIAS",
    breaking: "ÚLTIMA HORA",
    source: "Fuente",
    illustrative: "Imagen ilustrativa",
    data: "DATOS"
  },
  ca: {
    economy: "ECONOMIA",
    politics: "POLÍTICA",
    society: "SOCIETAT",
    local: "LOCAL",
    sports: "ESPORTS",
    technology: "TECNOLOGIA",
    world: "MÓN",
    culture: "CULTURA",
    science: "CIÈNCIA",
    other: "NOTÍCIES",
    breaking: "ÚLTIMA HORA",
    source: "Font",
    illustrative: "Imatge il·lustrativa",
    data: "DADES"
  },
  en: {
    economy: "ECONOMY",
    politics: "POLITICS",
    society: "SOCIETY",
    local: "LOCAL",
    sports: "SPORTS",
    technology: "TECH",
    world: "WORLD",
    culture: "CULTURE",
    science: "SCIENCE",
    other: "NEWS",
    breaking: "BREAKING",
    source: "Source",
    illustrative: "Illustrative image",
    data: "DATA"
  }
};

export interface Layout_ {
  stage: { top: number; left: number; width: number; height: number };
  squeeze: { scale: number; origin: string };
  pad: number;
  badge: number;
  title: number;
  titleTop: number;
  caption: number;
  capBottom: number;
  capWidth: number;
  chart: { top: number; height: number; left: number; width: number };
  footer: number;
  footerBottom: number;
  chip: number;
}

export const LAYOUT: Record<TemplateId, Layout_> = {
  "news-vertical": {
    // la escena acaba en y = 1340 y los subtítulos empiezan en ≈ 1348: nunca se pisan (el gráfico de datos se coloca aparte, ver chartNode)
    stage: { top: 470, left: 72, width: 936, height: 870 },
    squeeze: { scale: 0.46, origin: "50% 0%" },
    pad: 72,
    badge: 38,
    title: 72,
    titleTop: 190,
    caption: 54,
    // zona segura: las redes (TikTok, Reels, Shorts) tapan la parte inferior con el título/descripción fijos; los subtítulos acaban a 1480 px de 1920
    capBottom: 440,
    capWidth: 936,
    chart: { top: 900, height: 430, left: 72, width: 936 },
    footer: 26,
    footerBottom: 70,
    chip: 30
  },
  "news-horizontal": {
    stage: { top: 310, left: 96, width: 1728, height: 480 },
    squeeze: { scale: 0.46, origin: "100% 50%" },
    pad: 96,
    badge: 30,
    title: 60,
    titleTop: 178,
    caption: 46,
    capBottom: 150,
    capWidth: 1728,
    chart: { top: 330, height: 420, left: 96, width: 880 },
    footer: 24,
    footerBottom: 48,
    chip: 26
  }
};
