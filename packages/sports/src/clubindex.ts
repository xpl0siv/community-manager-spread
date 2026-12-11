import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { BASKET_CLUBS, CLUBS, type Sport } from "./catalog.js";
import { retrying } from "./http.js";

/**
 * Índice LOCAL de clubes (id, liga, URL del escudo y color), generado una vez con `buildClubIndex` y guardado junto a los escudos
 * descargados. Los datos de un club casi no cambian: con el índice, un marcador se resuelve sin buscar los equipos en la API (menos llamadas
 * y menos 429), y los escudos ya están en disco. Los escudos NO se incluyen en el repositorio (marcas de los clubes; el repositorio es público):
 * se descargan en el equipo de quien lo usa.
 */
export interface ClubEntry {
  name: string;
  idTeam: string;
  idLeague?: string;
  strBadge?: string;
  strColour1?: string;
  region: string;
}
export type ClubIndex = Map<string, ClubEntry>;

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
export const clubKey = strip;

const flat = (s: string) =>
  strip(s)
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/**
 * Elige el equipo de fútbol de una búsqueda: primero el de nombre IDÉNTICO y solo si no hay, el que lo contiene. Nunca el primero que
 * salga ni uno de otro país o categoría («Athletic Club» → «Athletic Club-MG» brasileño; «Alavés» → «Alavés Gloriosas» femenino).
 */
export function pickTeam<T extends { strTeam: string; strSport?: string }>(
  teams: T[],
  name: string,
  sport: Sport = "Soccer"
): T | undefined {
  const soccer = teams.filter((x) => x.strSport === sport),
    n = flat(name);
  const bad = /(women|femen|gloriosas|\bu ?\d{2}\b|\bb$|\bii$|\bsub ?\d{2}\b)/;
  return (
    soccer.find((x) => flat(x.strTeam) === n) ??
    soccer.find((x) => (flat(x.strTeam).includes(n) || n.includes(flat(x.strTeam))) && !bad.test(flat(x.strTeam)))
  );
}

/** Región por liga de TheSportsDB (las 5 grandes; el resto cae en «europa»). */
const REGIONS: Record<string, string> = {
  "4335": "es",
  "4328": "en",
  "4332": "it",
  "4331": "de",
  "4334": "fr",
  "4344": "pt",
  "4337": "nl"
};
export const regionOf = (idLeague?: string) => (idLeague && REGIONS[idLeague]) || "europa";

const file = (dir: string) => path.join(dir, "clubs.json");

/** Lee el índice (vacío si no existe o está dañado). Valida cada entrada: ids numéricos y escudo https. */
export async function loadClubIndex(dir: string | undefined): Promise<ClubIndex> {
  const out: ClubIndex = new Map();
  if (!dir) return out;
  try {
    const raw = JSON.parse(await readFile(file(dir), "utf8")) as Record<string, ClubEntry>;
    for (const [k, v] of Object.entries(raw)) {
      if (!v || !/^\d{1,9}$/.test(String(v.idTeam))) continue;
      out.set(k, {
        name: String(v.name),
        idTeam: String(v.idTeam),
        idLeague: v.idLeague && /^\d{1,9}$/.test(v.idLeague) ? v.idLeague : undefined,
        strBadge: v.strBadge && v.strBadge.startsWith("https://") ? v.strBadge : undefined,
        strColour1: v.strColour1 && /^#[0-9a-fA-F]{6}$/.test(v.strColour1) ? v.strColour1 : undefined,
        region: typeof v.region === "string" ? v.region : "europa"
      });
    }
  } catch {
    /* sin índice */
  }
  return out;
}

export interface BuildOptions {
  fetch?: typeof fetch;
  apiKey?: string;
  /** Pausa entre clubes (ms): la clave gratuita limita las ráfagas. */
  pauseMs?: number;
  retryMs?: number;
  log?: (m: string) => void;
  /** Solo estos clubes (por nombre del catálogo); por defecto todos. */
  only?: string[];
}

/** Consulta cada club del catálogo y guarda el índice. Los clubes ya presentes se conservan; los que fallan se omiten con aviso. */
export async function buildClubIndex(
  dir: string,
  o: BuildOptions = {}
): Promise<{ total: number; added: number; missing: string[] }> {
  const f = retrying(o.fetch ?? fetch, o.retryMs),
    key = encodeURIComponent(o.apiKey || "123");
  const idx = await loadClubIndex(dir);
  const missing: string[] = [];
  let added = 0;
  for (const c of [...CLUBS, ...BASKET_CLUBS]) {
    if (o.only && !o.only.includes(c.name)) continue;
    if (idx.has(strip(c.name))) continue;
    try {
      const res = await f(
        `https://www.thesportsdb.com/api/v1/json/${key}/searchteams.php?t=${encodeURIComponent(c.name)}`,
        {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(15_000)
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const teams =
        ((await res.json()) as { teams?: (ClubEntry & { strTeam: string; strSport?: string })[] | null }).teams ?? [];
      const t = pickTeam(teams, c.name, c.sport ?? "Soccer");
      if (!t) {
        missing.push(c.name);
        continue;
      }
      idx.set(strip(c.name), {
        name: c.name,
        idTeam: String(t.idTeam),
        idLeague: t.idLeague,
        strBadge: t.strBadge,
        strColour1: t.strColour1,
        region: regionOf(t.idLeague)
      });
      added++;
    } catch (e) {
      o.log?.(`índice de clubes: ${c.name} omitido (${(e as Error).message})`);
      missing.push(c.name);
    }
    await new Promise((r) => setTimeout(r, o.pauseMs ?? 2200));
  }
  await mkdir(dir, { recursive: true });
  const tmp = file(dir) + ".tmp";
  await writeFile(tmp, JSON.stringify(Object.fromEntries(idx)));
  await rename(tmp, file(dir));
  return { total: idx.size, added, missing };
}
