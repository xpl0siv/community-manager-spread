import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodeEntities } from "./article.js";
import { normUrl, reloadCatalog, type CatalogFeed } from "./feeds.js";

/** Un feed de una lista importada (sin comprobar todavía). */
export interface ImportEntry {
  url: string;
  title?: string;
  /** Carpeta del OPML donde estaba (p. ej. «Tecnología»). */
  folder?: string;
}
export interface ParsedFeedList {
  kind: "opml" | "list";
  entries: ImportEntry[];
  /** Había más entradas que el máximo y se descartaron las sobrantes. */
  truncated: boolean;
}

const ATTR = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const attrs = (raw: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(ATTR)) out[m[1]!.toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? "").trim();
  return out;
};
const clean = (u: string) =>
  u
    .trim()
    .replace(/^feed:\/\//i, "https://")
    .replace(/[),.;]+$/, "");

/**
 * Lee una lista de feeds: un OPML (el formato estándar de los lectores RSS; la etiqueta es `<outline xmlUrl="…">`, a veces
 * escrito «olm» por error) o texto con una URL por línea. NO hace ninguna petición ni interpreta entidades externas: solo extrae texto.
 */
export function parseFeedList(text: string, max = 300): ParsedFeedList {
  const entries: ImportEntry[] = [];
  const isOpml = /<opml[\s>]/i.test(text);
  if (isOpml) {
    const stack: (string | undefined)[] = [];
    for (const m of text.matchAll(/<(\/?)outline\b([^>]*?)(\/?)>/gi)) {
      const closing = m[1] === "/";
      const selfClosing = m[3] === "/";
      if (closing) {
        stack.pop();
        continue;
      }
      const a = attrs(m[2] ?? "");
      const url = a.xmlurl ?? a.url;
      if (url)
        entries.push({
          url: clean(url),
          title: a.title || a.text || undefined,
          folder: [...stack].reverse().find(Boolean)
        });
      else if (!selfClosing) stack.push(a.text || a.title || undefined);
      else continue;
      if (url && !selfClosing) stack.push(undefined); // un feed con hijos: su cierre no debe sacar la carpeta
    }
  } else {
    for (const m of text.matchAll(/(?:https?|feed):\/\/[^\s<>"'`]+/gi)) entries.push({ url: clean(m[0]) });
  }
  const truncated = entries.length > max;
  return { kind: isOpml ? "opml" : "list", entries: entries.slice(0, max), truncated };
}

/** Identificador estable de un feed importado (hash de su URL normalizada). */
export const importId = (url: string): string =>
  createHash("sha1")
    .update(`import:${normUrl(url)}`)
    .digest("hex")
    .slice(0, 10);

const FOLDER_CATEGORY: [RegExp, string][] = [
  [/econom|financ|bols|negocio|business|market/, "economy"],
  [/tecnolog|tech|software|program|ia\b|ai\b/, "technology"],
  [/deport|sport|fut(bol|bal)|liga/, "sports"],
  [/cienc|science|espacio|space/, "science"],
  [/cultur|art|cine|music|libro|book|film/, "culture"],
  [/polit/, "politics"],
  [/mundo|world|internacional|global/, "world"],
  [/local|ciudad|region|city/, "local"],
  [/sociedad|society|salud|health/, "society"]
];
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Categoría del proyecto según la carpeta del OPML (o «general» si no se reconoce). */
export function folderCategory(folder?: string): string {
  const f = fold(folder ?? "");
  return FOLDER_CATEGORY.find(([re]) => re.test(f))?.[1] ?? "general";
}

export function toCatalogFeed(e: ImportEntry): CatalogFeed {
  let host = "";
  try {
    host = new URL(e.url).hostname.replace(/^www\./, "");
  } catch {
    /* url inválida: no se llega aquí si pasó isSafeFeedUrl */
  }
  const groups = ["Importados", ...(e.folder ? [e.folder.slice(0, 60)] : [])];
  return {
    id: importId(e.url),
    title: (e.title || host || e.url).slice(0, 120),
    url: e.url,
    kind: "topic",
    groups,
    category: folderCategory(e.folder),
    newsy: true,
    source: "importado",
    tags: []
  };
}

/** Guarda (fusionando con lo anterior) los feeds importados en tu carpeta de catálogos y recarga el catálogo. */
export function saveImported(feeds: CatalogFeed[], dir: string): string {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "importados.local.json");
  let prev: { feeds: CatalogFeed[] } = { feeds: [] };
  if (existsSync(file)) {
    try {
      prev = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      /* archivo dañado: se empieza de nuevo */
    }
  }
  const byId = new Map(prev.feeds.map((f) => [f.id, f]));
  for (const f of feeds) byId.set(f.id, f);
  writeFileSync(
    file,
    JSON.stringify({
      license: "importado por el usuario (sus propias listas)",
      fetchedAt: new Date().toISOString(),
      groupKinds: { Importados: "topic" },
      feeds: [...byId.values()]
    })
  );
  reloadCatalog();
  return file;
}
