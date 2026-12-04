import { decode, decodeEntities, get } from "./article.js";
import { isSafeFeedUrl, type CatalogFeed } from "./feeds.js";
import { createHash } from "node:crypto";
import type { FetchDeps } from "./index.js";
import { blocks, firstBlock } from "./scan.js";

/**
 * Atlas Feed (https://atlasfeed.saynete.com, Saynète): directorio de feeds RSS por tema y región, publicado como XML.
 * NO declara licencia de reutilización: sus datos no se incluyen en el repositorio. Este módulo los descarga bajo demanda, a la
 * carpeta de datos del usuario, para uso personal (3 peticiones, con pausa). Si lo usas de forma intensiva, pide permiso al mantenedor.
 */
export const ATLAS_HOST = "atlasfeed.saynete.com";
export const ATLAS_FILES = [1, 2, 3].map((n) => `https://${ATLAS_HOST}/atlas_des_flux_rss_ang_english_moteur_${n}.xml`);

export interface AtlasRecord {
  nom?: string;
  adr?: string;
  sit?: string;
  cat?: string;
  cas?: string;
  pay?: string;
  con?: string;
  reg?: string;
  tag?: string;
}

export function parseAtlasXml(xml: string): AtlasRecord[] {
  const out: AtlasRecord[] = [];
  for (const m of blocks(xml, "flux")) {
    const g = (t: string) => {
      const v = firstBlock(m.inner, t)
        ?.inner.replace(/^\s*<!\[CDATA\[/, "")
        .replace(/\]\]>\s*$/, "");
      return v ? decodeEntities(v).trim() || undefined : undefined;
    };
    out.push({
      nom: g("nom"),
      adr: g("adr"),
      sit: g("sit"),
      cat: g("cat"),
      cas: g("cas"),
      pay: g("pay"),
      con: g("con"),
      reg: g("reg"),
      tag: g("tag")
    });
  }
  return out;
}

const CATEGORY: Record<string, string> = {
  general: "general",
  technologie: "technology",
  culture: "culture",
  politique: "politics",
  economie: "economy",
  sport: "sports",
  foot: "sports",
  cite: "local",
  environnement: "science",
  musique: "culture",
  emploi: "economy"
};
const SUBCAT_CATEGORY: Record<string, string> = {
  science: "science",
  informatique: "technology",
  militaire: "world",
  societe: "society"
};
/** Subcategorías poco aptas para noticias (cómic, ajedrez, arte…): se catalogan pero quedan ocultas por defecto. */
const NOT_NEWSY = new Set(["bd", "chess", "art", "humour", "jeu", "jeux", "retro", "demo", "musique", "musiquee"]);
// países en francés (Atlas) → inglés (como nuestro catálogo) y código ISO / idioma
const COUNTRY: Record<string, { en: string; iso: string; lang?: string }> = {
  Espagne: { en: "Spain", iso: "ES", lang: "es" },
  Mexique: { en: "Mexico", iso: "MX", lang: "es" },
  Argentine: { en: "Argentina", iso: "AR", lang: "es" },
  Chili: { en: "Chile", iso: "CL", lang: "es" },
  Colombie: { en: "Colombia", iso: "CO", lang: "es" },
  Pérou: { en: "Peru", iso: "PE", lang: "es" },
  Venezuela: { en: "Venezuela", iso: "VE", lang: "es" },
  "États-Unis": { en: "United States", iso: "US", lang: "en" },
  "United States": { en: "United States", iso: "US", lang: "en" },
  "United Kingdom": { en: "United Kingdom", iso: "GB", lang: "en" },
  France: { en: "France", iso: "FR", lang: "fr" },
  Allemagne: { en: "Germany", iso: "DE", lang: "de" },
  Italie: { en: "Italy", iso: "IT", lang: "it" },
  Irlande: { en: "Ireland", iso: "IE", lang: "en" },
  Canada: { en: "Canada", iso: "CA", lang: "en" },
  Australie: { en: "Australia", iso: "AU", lang: "en" },
  Inde: { en: "India", iso: "IN", lang: "en" },
  Chine: { en: "China", iso: "CN", lang: "zh" },
  Japon: { en: "Japan", iso: "JP", lang: "ja" },
  Russie: { en: "Russia", iso: "RU", lang: "ru" },
  Ukraine: { en: "Ukraine", iso: "UA", lang: "uk" },
  Iran: { en: "Iran", iso: "IR", lang: "fa" },
  Israël: { en: "Israel", iso: "IL" },
  Palestine: { en: "Palestine", iso: "PS" },
  Pakistan: { en: "Pakistan", iso: "PK", lang: "en" },
  "Corée du Sud": { en: "South Korea", iso: "KR", lang: "ko" },
  Algérie: { en: "Algeria", iso: "DZ" },
  Arménie: { en: "Armenia", iso: "AM" },
  Afghanistan: { en: "Afghanistan", iso: "AF" }
};

/** Convierte los registros de Atlas al formato del catálogo (kind=country si traen país, si no tema por categoría). */
export function atlasToCatalog(records: AtlasRecord[]): {
  feeds: CatalogFeed[];
  groupKinds: Record<string, "country" | "topic">;
} {
  const feeds: CatalogFeed[] = [];
  const groupKinds: Record<string, "country" | "topic"> = {};
  const seen = new Set<string>();
  for (const r of records) {
    if (!r.adr || !r.nom || !isSafeFeedUrl(r.adr)) continue; // datos de un tercero: nada que apunte a la red interna
    let key: string;
    try {
      const u = new URL(r.adr);
      key = `${u.host.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}${u.search}`;
    } catch {
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    const c = r.pay ? COUNTRY[r.pay] : undefined;
    const countryName = r.pay ? (c?.en ?? r.pay) : undefined;
    const cat = r.cas && SUBCAT_CATEGORY[r.cas] ? SUBCAT_CATEGORY[r.cas]! : (CATEGORY[r.cat ?? "general"] ?? "other");
    const topic = (r.cas && r.cas !== "generaliste" ? r.cas : (r.cat ?? "general")).replace(/^./, (x) =>
      x.toUpperCase()
    );
    const group = countryName ?? `Atlas: ${topic}`;
    groupKinds[group] = countryName ? "country" : "topic";
    feeds.push({
      id: createHash("sha1").update(key).digest("hex").slice(0, 10),
      title: r.nom.slice(0, 160),
      url: r.adr,
      kind: countryName ? "country" : "topic",
      groups: [group],
      category: cat,
      lang: c?.lang,
      country: c?.iso,
      newsy: !(r.cas && NOT_NEWSY.has(r.cas)) && !(r.cat && NOT_NEWSY.has(r.cat)),
      source: "atlas",
      tags: [r.cas, r.con, r.reg, r.tag].filter((x): x is string => !!x).slice(0, 6)
    });
  }
  return { feeds, groupKinds };
}

/** Descarga los archivos de Atlas (secuencial, con pausa de cortesía) y devuelve el catálogo convertido. */
export async function importAtlas(
  o: FetchDeps & { pauseMs?: number; onFile?: (url: string, n: number) => void } = {}
): Promise<{
  feeds: CatalogFeed[];
  groupKinds: Record<string, "country" | "topic">;
  files: number;
  fetchedAt: string;
}> {
  const records: AtlasRecord[] = [];
  let files = 0;
  for (const url of ATLAS_FILES) {
    const r = await get(url, {
      ...o,
      accept: "application/xml,text/xml",
      maxBytes: 8 * 1024 * 1024,
      timeoutMs: o.timeoutMs ?? 60_000
    });
    const recs = parseAtlasXml(decode(r.body, r.type));
    o.onFile?.(url, recs.length);
    if (recs.length) {
      records.push(...recs);
      files++;
    }
    if (o.pauseMs !== 0) await new Promise((res) => setTimeout(res, o.pauseMs ?? 2000));
  }
  return { ...atlasToCatalog(records), files, fetchedAt: new Date().toISOString() };
}
