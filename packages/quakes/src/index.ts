import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
export { LAND_PATH } from "./land.js";
export { pickMapPlace, pickMapScene, placesMentioned, type GeoPlace, type PlaceHit } from "./places.js";
export {
  geocodeMapPlace,
  geocodePlace,
  placeCandidates,
  placeFromRow,
  resetGeocodeClock,
  NOMINATIM_URL,
  OSM_ATTRIBUTION,
  type GeocodeOptions
} from "./geocode.js";

/** Un terremoto real (USGS) con los sismos recientes de su entorno para el mapa. Nunca lo escribe un modelo. */
export interface QuakeData {
  mag: number;
  place: string;
  lat: number;
  lon: number;
  depthKm: number;
  time: string;
  source: string;
  others: { lat: number; lon: number; mag: number }[];
}
export interface QuakeOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const KEYWORDS = /(?<![a-z0-9])(terremoto|sismo|seismo|temblor|earthquake|movimiento sismico)s?(?![a-z0-9])/;

/** Lugares frecuentes (es → texto de USGS en inglés). Se exige que el lugar de la noticia aparezca en el de USGS. */
export const PLACES: Record<string, string[]> = {
  japon: ["japan"],
  mexico: ["mexico"],
  chile: ["chile"],
  peru: ["peru"],
  ecuador: ["ecuador"],
  colombia: ["colombia"],
  argentina: ["argentina"],
  bolivia: ["bolivia"],
  venezuela: ["venezuela"],
  indonesia: ["indonesia"],
  filipinas: ["philippines"],
  china: ["china"],
  taiwan: ["taiwan"],
  india: ["india"],
  nepal: ["nepal"],
  pakistan: ["pakistan"],
  afganistan: ["afghanistan"],
  iran: ["iran"],
  turquia: ["turkey", "turkiye"],
  grecia: ["greece"],
  italia: ["italy"],
  rumania: ["romania"],
  marruecos: ["morocco"],
  argelia: ["algeria"],
  espana: ["spain"],
  portugal: ["portugal"],
  "nueva zelanda": ["new zealand"],
  "papua nueva guinea": ["papua new guinea"],
  vanuatu: ["vanuatu"],
  fiyi: ["fiji"],
  tonga: ["tonga"],
  alaska: ["alaska"],
  california: ["california"],
  "estados unidos": ["california", "alaska", "nevada", "oklahoma", "hawaii"],
  guatemala: ["guatemala"],
  "el salvador": ["el salvador"],
  nicaragua: ["nicaragua"],
  honduras: ["honduras"],
  "costa rica": ["costa rica"],
  panama: ["panama"],
  haiti: ["haiti"],
  cuba: ["cuba"],
  rusia: ["russia"],
  kamchatka: ["kamchatka", "russia"],
  islandia: ["iceland"],
  albania: ["albania"],
  croacia: ["croatia"],
  siria: ["syria"],
  irak: ["iraq"],
  tayikistan: ["tajikistan"],
  myanmar: ["myanmar"],
  tonga_: ["tonga"]
};

/** Magnitud que da el texto («magnitud 6,1», «de 6,1 grados», «6.1 en la escala de Richter»); undefined si no hay. */
export function magnitudeIn(text: string): number | undefined {
  const t = strip(text);
  const m =
    /magnitud(?:es)?\s*(?:de\s*)?(\d{1,2}(?:[.,]\d)?)/.exec(t) ??
    /(\d{1,2}(?:[.,]\d))\s*(?:grados\s*)?(?:en la escala|richter|de magnitud)/.exec(t) ??
    /(?:de\s)(\d{1,2}(?:[.,]\d))\s*grados/.exec(t);
  const v = m ? Number(m[1]!.replace(",", ".")) : NaN;
  return Number.isFinite(v) && v >= 1 && v <= 10 ? v : undefined;
}
export function placesIn(text: string): string[] {
  const t = strip(text),
    out: string[] = [];
  for (const [k, v] of Object.entries(PLACES))
    if (new RegExp(`(?<![a-z])${k.replace(/_$/, "")}(?![a-z])`).test(t)) out.push(...v);
  return [...new Set(out)];
}

/** ¿Noticia de terremoto? Hace falta la palabra clave y (un lugar conocido o una magnitud). */
export function detectQuake(title: string, body: string): { mag?: number; places: string[] } | undefined {
  const all = `${title} ${body}`;
  if (!KEYWORDS.test(strip(all))) return undefined;
  const mag = magnitudeIn(all),
    places = placesIn(`${title} ${title} ${body}`);
  return mag === undefined && !places.length ? undefined : { mag, places };
}

interface Feat {
  properties: { mag: number | null; place: string | null; time: number; type?: string };
  geometry: { coordinates: [number, number, number] };
}
async function getJson(f: typeof fetch, url: string): Promise<{ features?: Feat[] }> {
  const res = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<{ features?: Feat[] }>;
}

/** Traduce «45 km SW of Adak, Alaska» → «a 45 km al SO de Adak, Alaska». */
export function placeEs(p: string): string {
  const m = /^(\d+) km ([NSEW]{1,3}) of (.+)$/.exec(p);
  return m ? `a ${m[1]} km al ${m[2]!.replace(/W/g, "O")} de ${m[3]}` : p;
}
/** Hora del sismo en ISO 8601 (UTC); el motor de render la escribe en el idioma del vídeo. */
export const fmtTime = (ms: number) => new Date(ms).toISOString().slice(0, 16) + "Z";

/** Elige el sismo real: magnitud del texto ±0,3 (si la hay) y lugar compatible; si no hay magnitud, el mayor de las últimas 48 h en ese lugar. */
export function pickQuake(
  feats: Feat[],
  hint: { mag?: number; places: string[] },
  now: Date = new Date()
): Feat | undefined {
  // sin magnitud en el texto solo valen sismos de las últimas 48 h: así no se muestra uno antiguo que no es el de la noticia
  const ok = feats.filter(
    (f) =>
      f.properties.type === "earthquake" &&
      typeof f.properties.mag === "number" &&
      f.properties.place &&
      (hint.mag !== undefined || now.getTime() - f.properties.time <= 48 * 3_600_000)
  );
  const inPlace = hint.places.length
    ? ok.filter((f) => hint.places.some((p) => strip(f.properties.place!).includes(p)))
    : ok;
  const byMag =
    hint.mag === undefined ? inPlace : inPlace.filter((f) => Math.abs(f.properties.mag! - hint.mag!) <= 0.3);
  return [...byMag].sort((a, b) =>
    hint.mag === undefined
      ? b.properties.mag! - a.properties.mag!
      : Math.abs(a.properties.mag! - hint.mag!) - Math.abs(b.properties.mag! - hint.mag!)
  )[0];
}

/** Noticia → sismo real de los últimos 5 días (USGS) + sismos recientes cercanos. Lanza si la API falla; undefined si no hay uno compatible. */
export async function resolveQuake(
  title: string,
  body: string,
  o: QuakeOptions = {}
): Promise<{ data: QuakeData; contrast?: { ok: boolean; said: number } } | undefined> {
  const hint = detectQuake(title, body);
  if (!hint) return undefined;
  const f = o.fetch ?? fetch,
    now = (o.now ?? (() => new Date()))();
  const key = `${hint.mag ?? "x"}-${hint.places.join("_").replace(/\W+/g, "")}-${now.toISOString().slice(0, 13)}`;
  const cacheFile = o.cacheDir ? path.join(o.cacheDir, `${key.slice(0, 120)}.json`) : undefined;
  try {
    if (cacheFile) {
      try {
        const st = await stat(cacheFile);
        if (now.getTime() - st.mtimeMs < 20 * 60_000) {
          const c = JSON.parse(await readFile(cacheFile, "utf8"));
          return c ?? undefined;
        }
      } catch {
        /* sin caché */
      }
    }
    const start = new Date(now.getTime() - 5 * 86_400_000).toISOString().slice(0, 10);
    const minmag = Math.max(2.5, (hint.mag ?? 5) - 0.6);
    const j = await getJson(
      f,
      `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${start}&minmagnitude=${minmag}&orderby=magnitude&limit=200`
    );
    const main = pickQuake(j.features ?? [], hint, now);
    if (!main) {
      o.log?.("terremoto omitido: ningún sismo real reciente coincide con la noticia");
      if (cacheFile) {
        await mkdir(path.dirname(cacheFile), { recursive: true })
          .then(() => writeFile(cacheFile, "null"))
          .catch(() => undefined);
      }
      return undefined;
    }
    const [lon, lat, depth] = main.geometry.coordinates;
    const near = await getJson(
      f,
      `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10)}&minmagnitude=2.5&latitude=${lat}&longitude=${lon}&maxradiuskm=1200&orderby=magnitude&limit=40`
    ).catch(() => ({ features: [] as Feat[] }));
    const others = (near.features ?? [])
      .filter((x) => x !== main && typeof x.properties.mag === "number")
      .slice(0, 30)
      .map((x) => ({ lon: x.geometry.coordinates[0], lat: x.geometry.coordinates[1], mag: x.properties.mag! }));
    const data: QuakeData = {
      mag: main.properties.mag!,
      place: main.properties.place!,
      lat,
      lon,
      depthKm: Math.round(depth),
      time: fmtTime(main.properties.time),
      source: "USGS",
      others
    };
    const res = {
      data,
      contrast: hint.mag === undefined ? undefined : { ok: Math.abs(hint.mag - data.mag) <= 0.3, said: hint.mag }
    };
    if (cacheFile) {
      await mkdir(path.dirname(cacheFile), { recursive: true })
        .then(() => writeFile(cacheFile, JSON.stringify(res)))
        .catch(() => undefined);
    }
    return res;
  } catch (e) {
    o.log?.(`terremoto omitido: ${(e as Error).message}`);
    return undefined;
  }
}
