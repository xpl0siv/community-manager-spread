/** Plantilla, tamaño, idioma, etiquetas y categoría del vídeo. */
import { LABELS, LAYOUT, TEMPLATE_VARIANTS } from "../../../project.js";
import type { BuildProjectInput } from "../../../project.js";

export function resolveContext(i: BuildProjectInput, c: Record<string, never>) {
  const { width, height } = TEMPLATE_VARIANTS[i.template];
  const P = LAYOUT[i.template];
  const lang = (i.language ?? "es").slice(0, 2).toLowerCase();
  const L = LABELS[lang] ?? LABELS.es!;
  const cats = [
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
  ];
  const cat = (i.category && cats.includes(i.category) ? i.category : "other") as keyof typeof L;
  return { width, height, P, lang, L, cat };
}
