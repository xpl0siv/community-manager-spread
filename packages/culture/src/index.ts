import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { USER_AGENT } from "@cms/media-search";
import { candidateNames } from "@cms/politics";

/**
 * Ficha de un artista (tipo, país, desde cuándo, último álbum y géneros) con datos REALES de MusicBrainz (sin clave, 1 petición/s).
 * El nombre se reconoce en el texto y SOLO se acepta si MusicBrainz lo confirma sin ambigüedad. Nada lo escribe un modelo.
 */
export interface ArtistCard {
  mbid: string;
  name: string;
  /** «Persona» o «Grupo», según MusicBrainz. */
  kind?: string;
  country?: string;
  beginYear?: number;
  tags: string[];
  lastAlbum?: { title: string; year?: number };
  source: string;
}
export interface CultureOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  /** Pausa entre peticiones (MusicBrainz pide como máximo 1 por segundo). Inyectable para los tests. */
  wait?: (ms: number) => Promise<void>;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const API = "https://musicbrainz.org/ws/2";
const COUNTRIES = new Intl.DisplayNames(["es"], { type: "region" });

/** Nombres que pueden ser un artista: los de dos o más palabras con mayúscula y las palabras sueltas del titular (no la primera). Máx. 3. */
export function artistCandidates(title: string, body: string, max = 3): string[] {
  const out = candidateNames(title, body, max);
  const words = [...title.matchAll(/[A-ZÁÉÍÓÚÑÜ][a-záéíóúñü'’-]{3,}/gu)].filter((m) => m.index! > 0).map((m) => m[0]);
  for (const w of words) if (!out.some((x) => strip(x).includes(strip(w)))) out.push(w);
  return out.slice(0, max);
}

async function getJson(f: typeof fetch, url: string): Promise<any> {
  const res = await f(url, {
    headers: { accept: "application/json", "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(15_000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const yearOf = (d?: string) => {
  const y = Number(/^(\d{4})/.exec(d ?? "")?.[1]);
  return Number.isFinite(y) && y > 0 ? y : undefined;
};

/** Busca el nombre en MusicBrainz. Solo devuelve un artista si hay UNA coincidencia exacta y segura. */
export async function findArtist(
  name: string,
  f: typeof fetch,
  wait: (ms: number) => Promise<void>
): Promise<ArtistCard | undefined> {
  const q = encodeURIComponent(`artist:"${name.replace(/["\\]/g, " ")}"`);
  const found = await getJson(f, `${API}/artist/?query=${q}&fmt=json&limit=5`);
  const exact = ((found?.artists ?? []) as any[]).filter(
    (a) => typeof a?.name === "string" && strip(a.name) === strip(name) && Number(a.score) >= 95
  );
  if (exact.length !== 1) return undefined; // ninguno o ambiguo: mejor sin ficha que una ficha de otro artista
  const a = exact[0];
  const tags = ((a.tags ?? []) as { name: string; count: number }[])
    .filter((t) => t.count > 0)
    .sort((x, y) => y.count - x.count)
    .slice(0, 3)
    .map((t) => String(t.name));
  await wait(1100);
  let lastAlbum: ArtistCard["lastAlbum"];
  const rg = await getJson(f, `${API}/release-group?artist=${encodeURIComponent(a.id)}&type=album&fmt=json&limit=100`);
  const albums = ((rg?.["release-groups"] ?? []) as any[])
    .filter((r) => (r["secondary-types"] ?? []).length === 0 && yearOf(r["first-release-date"]))
    .sort((x, y) => String(y["first-release-date"]).localeCompare(String(x["first-release-date"])));
  if (albums[0]) lastAlbum = { title: String(albums[0].title), year: yearOf(albums[0]["first-release-date"]) };
  let country: string | undefined;
  try {
    country = a.country ? COUNTRIES.of(String(a.country)) : undefined;
  } catch {
    country = undefined;
  }
  return {
    mbid: String(a.id),
    name: String(a.name),
    kind: a.type === "Person" ? "Artista" : a.type === "Group" ? "Grupo" : undefined,
    country,
    beginYear: yearOf(a["life-span"]?.begin),
    tags,
    lastAlbum,
    source: "MusicBrainz"
  };
}

/** Noticia → artista confirmado por MusicBrainz. Se prueban hasta 3 nombres; si algo falla, undefined (con aviso). */
export async function resolveArtist(
  title: string,
  body: string,
  o: CultureOptions = {}
): Promise<ArtistCard | undefined> {
  const f = o.fetch ?? fetch;
  const now = (o.now ?? (() => new Date()))();
  const wait = o.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let first = true;
  for (const name of artistCandidates(title, body)) {
    const cacheFile = o.cacheDir
      ? path.join(
          o.cacheDir,
          `${strip(name)
            .replace(/[^a-z0-9]+/g, "-")
            .slice(0, 60)}-${now.toISOString().slice(0, 10)}.json`
        )
      : undefined;
    try {
      let card: ArtistCard | null | undefined;
      if (cacheFile) {
        try {
          const st = await stat(cacheFile);
          if (now.getTime() - st.mtimeMs < 24 * 3_600_000)
            card = JSON.parse(await readFile(cacheFile, "utf8")) as ArtistCard | null;
        } catch {
          /* sin caché */
        }
      }
      if (card === undefined) {
        if (!first) await wait(1100);
        first = false;
        card = (await findArtist(name, f, wait)) ?? null;
        if (cacheFile) {
          await mkdir(path.dirname(cacheFile), { recursive: true })
            .then(() => writeFile(cacheFile, JSON.stringify(card)))
            .catch(() => undefined);
        }
      }
      if (card) return card;
    } catch (e) {
      o.log?.(`ficha de artista omitida (${name}): ${(e as Error).message}`);
      return undefined;
    }
  }
  return undefined;
}
