/**
 * Genera packages/media-search/data/feeds.json a partir de un clon de https://github.com/plenaryapp/awesome-rss-feeds (CC0 1.0).
 * Uso:  node --import tsx tools/build-feed-catalog.ts <ruta-al-clon>
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodeEntities } from "../packages/media-search/src/article.ts";

type Kind = "country" | "topic";
interface Entry {
  id: string;
  title: string;
  url: string;
  description?: string;
  kind: Kind;
  groups: string[];
  category: string;
  lang?: string;
  country?: string;
  newsy: boolean;
}

const COUNTRIES: Record<string, { iso: string; lang: string }> = {
  Australia: { iso: "AU", lang: "en" },
  Bangladesh: { iso: "BD", lang: "bn" },
  Brazil: { iso: "BR", lang: "pt" },
  Canada: { iso: "CA", lang: "en" },
  France: { iso: "FR", lang: "fr" },
  Germany: { iso: "DE", lang: "de" },
  "Hong Kong SAR China": { iso: "HK", lang: "zh" },
  India: { iso: "IN", lang: "en" },
  Indonesia: { iso: "ID", lang: "id" },
  Iran: { iso: "IR", lang: "fa" },
  Ireland: { iso: "IE", lang: "en" },
  Italy: { iso: "IT", lang: "it" },
  Japan: { iso: "JP", lang: "ja" },
  Mexico: { iso: "MX", lang: "es" },
  "Myanmar (Burma)": { iso: "MM", lang: "my" },
  Nigeria: { iso: "NG", lang: "en" },
  Pakistan: { iso: "PK", lang: "en" },
  Philippines: { iso: "PH", lang: "en" },
  Poland: { iso: "PL", lang: "pl" },
  Russia: { iso: "RU", lang: "ru" },
  "South Africa": { iso: "ZA", lang: "en" },
  Spain: { iso: "ES", lang: "es" },
  Ukraine: { iso: "UA", lang: "uk" },
  "United Kingdom": { iso: "GB", lang: "en" },
  "United States": { iso: "US", lang: "en" }
};
const TOPIC_CATEGORY: Record<string, string> = {
  "Business & Economy": "economy",
  "Personal finance": "economy",
  Startups: "economy",
  Cryptocurrency: "economy",
  Android: "technology",
  "Android Development": "technology",
  Apple: "technology",
  "Cyber security": "technology",
  Programming: "technology",
  Tech: "technology",
  "UI - UX": "technology",
  "Web Development": "technology",
  "iOS Development": "technology",
  Cricket: "sports",
  Football: "sports",
  Sports: "sports",
  Tennis: "sports",
  Chess: "sports",
  Science: "science",
  Space: "science",
  Nature: "science",
  Environment: "science",
  "Animal & Wildlife": "science",
  Books: "culture",
  Movies: "culture",
  Music: "culture",
  Television: "culture",
  Photography: "culture",
  Architecture: "culture",
  "Interior design": "culture",
  Fashion: "culture",
  Beauty: "culture",
  Food: "culture",
  Travel: "culture",
  History: "culture",
  DIY: "culture",
  Gaming: "culture",
  Funny: "culture",
  Memes: "culture",
  News: "world",
  Cars: "other"
};
/** Temas poco adecuados para vídeos de noticias: se catalogan pero no se muestran por defecto. */
const NOT_NEWSY = new Set([
  "Funny",
  "Memes",
  "Beauty",
  "Fashion",
  "DIY",
  "Food",
  "Interior design",
  "Photography",
  "Gaming"
]);

const attrs = (tag: string) =>
  Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1]!, decodeEntities(m[2]!)]));
const norm = (u: string) => {
  try {
    const x = new URL(u.trim());
    x.hash = "";
    return `${x.protocol}//${x.host.toLowerCase()}${x.pathname.replace(/\/$/, "")}${x.search}`;
  } catch {
    return u.trim();
  }
};

function* feedsOf(file: string): Generator<{ group: string; title: string; url: string; description?: string }> {
  const xml = readFileSync(file, "utf8");
  const stack: string[] = [];
  for (const m of xml.matchAll(/<outline\b([^>]*?)(\/?)>|<\/outline>/g)) {
    if (m[0] === "</outline>") {
      stack.pop();
      continue;
    }
    const a = attrs(m[1] ?? "");
    const selfClosing = m[2] === "/";
    if (a.xmlUrl)
      yield {
        group: stack.at(-1) ?? "",
        title: (a.title || a.text || a.xmlUrl).trim(),
        url: a.xmlUrl.trim(),
        description: a.description?.trim()
      };
    else if (!selfClosing) stack.push((a.title || a.text || "").trim());
  }
}

const root = process.argv[2];
if (!root) {
  console.error("Uso: node --import tsx tools/build-feed-catalog.ts <ruta-al-clon-de-awesome-rss-feeds>");
  process.exit(1);
}
const byUrl = new Map<string, Entry>();
const groupKinds: Record<string, Kind> = {};
for (const [dir, kind] of [
  ["countries/with_category", "country"],
  ["recommended/with_category", "topic"]
] as const) {
  for (const f of readdirSync(path.join(root, dir))
    .filter((x) => x.endsWith(".opml"))
    .sort()) {
    const name = f.replace(/\.opml$/, "");
    groupKinds[name] = kind;
    const c = kind === "country" ? COUNTRIES[name] : undefined;
    if (kind === "country" && !c) throw new Error(`País sin ficha: ${name}`);
    if (kind === "topic" && !(name in TOPIC_CATEGORY)) throw new Error(`Tema sin categoría: ${name}`);
    for (const e of feedsOf(path.join(root, dir, f))) {
      if (!/^https?:\/\//i.test(e.url)) continue;
      const key = norm(e.url);
      const prev = byUrl.get(key);
      if (prev) {
        if (!prev.groups.includes(name)) prev.groups.push(name);
        if (kind === "country" && prev.kind === "topic") {
          prev.kind = "country";
          prev.country = c?.iso;
          prev.lang = c?.lang;
        }
        continue;
      }
      byUrl.set(key, {
        id: createHash("sha1").update(key).digest("hex").slice(0, 10),
        title: e.title.slice(0, 160),
        url: e.url,
        description: e.description && e.description !== e.title ? e.description.slice(0, 220) : undefined,
        kind,
        groups: [name],
        category: kind === "country" ? "general" : TOPIC_CATEGORY[name]!,
        lang: c?.lang,
        country: c?.iso,
        newsy: kind === "country" || !NOT_NEWSY.has(name)
      });
    }
  }
}
const entries = [...byUrl.values()].sort(
  (a, b) => a.kind.localeCompare(b.kind) || a.groups[0]!.localeCompare(b.groups[0]!) || a.title.localeCompare(b.title)
);
const out = {
  source: "https://github.com/plenaryapp/awesome-rss-feeds",
  license: "CC0-1.0",
  generatedBy: "tools/build-feed-catalog.ts",
  count: entries.length,
  groupKinds,
  feeds: entries
};
writeFileSync(path.resolve("packages/media-search/data/feeds.json"), JSON.stringify(out, null, 1) + "\n");
console.log(
  `${entries.length} feeds (${entries.filter((e) => e.kind === "country").length} de países, ${entries.filter((e) => e.kind === "topic").length} de temas, ${entries.filter((e) => !e.newsy).length} no aptos para noticias)`
);
