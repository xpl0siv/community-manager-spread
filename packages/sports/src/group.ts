import { BASKET_LEAGUES, clubsOf, type Club, type Sport } from "./catalog.js";
import { loadClubIndex, pickTeam } from "./clubindex.js";
import { retrying } from "./http.js";
import { isBasketball, isOtherSport, leagueName } from "./index.js";
import { LEAGUES } from "./table.js";

/**
 * Grupo de equipos: cuando la noticia habla de TRES o más clubes del catálogo (los de Champions, los cuatro primeros, los que descienden…),
 * se muestran los escudos de todos ellos, en el orden en que aparecen en el texto. Los nombres los pone el catálogo, no un modelo.
 */
export interface GroupTeam {
  name: string;
  badge?: string;
  badgePath?: string;
}
export interface GroupData {
  title: string;
  sport: Sport;
  teams: GroupTeam[];
  source: string;
}
export interface GroupOptions {
  fetch?: typeof fetch;
  apiKey?: string;
  indexDir?: string;
  log?: (m: string) => void;
  retryMs?: number;
}
const strip = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Clubes del catálogo nombrados en el texto (título y cuerpo), por orden de primera aparición; sin repetir. */
export function groupClubs(text: string, sport: Sport): Club[] {
  const t = strip(text);
  const hits: { c: Club; at: number }[] = [];
  for (const c of clubsOf(sport)) {
    const m = new RegExp(`(?<![a-z0-9])(?:${c.aliases.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`).exec(t);
    if (m) hits.push({ c, at: m.index });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.c);
}

/** Noticia → grupo de equipos con escudo. ≥ 3 clubes (máx. 8). Lanza si la API falla en todos. */
export async function resolveGroup(title: string, body: string, o: GroupOptions = {}): Promise<GroupData | undefined> {
  const text = `${title} ${body}`;
  const sport: Sport = isBasketball(text) ? "Basketball" : "Soccer";
  if (sport === "Soccer" && isOtherSport(text)) return undefined;
  const clubs = groupClubs(text, sport);
  if (clubs.length < 3) return undefined;
  const picked = clubs.slice(0, 8);
  const f = retrying(o.fetch ?? fetch, o.retryMs),
    key = encodeURIComponent(o.apiKey || "123");
  const index = await loadClubIndex(o.indexDir);
  const teams: GroupTeam[] = [];
  for (const c of picked) {
    let badge = index.get(strip(c.name))?.strBadge;
    if (!badge) {
      try {
        const res = await f(
          `https://www.thesportsdb.com/api/v1/json/${key}/searchteams.php?t=${encodeURIComponent(c.name)}`,
          {
            headers: { accept: "application/json" },
            signal: AbortSignal.timeout(15_000)
          }
        );
        if (res.ok) {
          const j = (await res.json()) as {
            teams?: { strTeam: string; strSport?: string; strBadge?: string }[] | null;
          };
          const b = pickTeam(j.teams ?? [], c.name, sport)?.strBadge;
          badge = b && b.startsWith("https://") ? b : undefined;
        }
      } catch (e) {
        o.log?.(`grupo: escudo de ${c.name} omitido (${(e as Error).message})`);
      }
    }
    teams.push({ name: c.name, badge });
  }
  const t = strip(text);
  const lg = (sport === "Basketball" ? BASKET_LEAGUES : LEAGUES).find((l) =>
    l.aliases.some((a) => new RegExp(`(?<![a-z0-9])${esc(strip(a))}(?![a-z0-9])`).test(t))
  );
  return {
    title: lg ? leagueName(lg.name) : sport === "Basketball" ? "Baloncesto" : "Fútbol",
    sport,
    teams,
    source: "TheSportsDB"
  };
}
