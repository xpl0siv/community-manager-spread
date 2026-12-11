/** Índice y búsqueda de iconos para el editor. */
import { readFileSync } from "node:fs";
import { EMOJI_ICONS, PRO_ICONS, iconAsset, strip } from "@cms/icons";

// ---- iconos ----
interface IconEntry {
  key: string;
  style: "pro" | "emoji";
  category: string;
  names: string[];
}

let iconIndex: IconEntry[] | undefined;

const icons = (): IconEntry[] => {
  if (iconIndex) return iconIndex;
  const seen = new Set<string>();
  const out: IconEntry[] = [];
  for (const i of PRO_ICONS) {
    seen.add(i.key);
    out.push({ key: i.key, style: "pro", category: i.category, names: [i.key, ...i.es, ...i.en].map(strip) });
  }
  for (const i of EMOJI_ICONS)
    if (!seen.has(i.key))
      out.push({
        key: `emoji:${i.key}`,
        style: "emoji",
        category: i.category,
        names: [i.key, ...i.es, ...i.en].map(strip)
      });
  return (iconIndex = out);
};

/** SVG completo de un icono del catálogo (solo claves del catálogo; nunca derivado de texto externo). */
export function iconSvg(key: string): string | undefined {
  try {
    const a = iconAsset(key);
    return a.style === "pro"
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a.viewBox}" fill="currentColor">${a.body}</svg>`
      : readFileSync(a.file, "utf8");
  } catch {
    return undefined;
  }
}

export function searchIcons(
  q: string,
  category?: string,
  limit = 48
): { key: string; style: string; category: string; svg: string }[] {
  const n = strip(q.trim());
  const scored = icons()
    .filter((i) => !category || i.category === category)
    .map((i) => {
      const s = !n
        ? 1
        : i.names.some((x) => x === n)
          ? 4
          : i.names.some((x) => x.startsWith(n))
            ? 3
            : i.names.some((x) => x.includes(n))
              ? 2
              : 0;
      return { i, s };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit);
  return scored.flatMap(({ i }) => {
    const svg = iconSvg(i.key);
    return svg ? [{ key: i.key, style: i.style, category: i.category, svg }] : [];
  });
}
