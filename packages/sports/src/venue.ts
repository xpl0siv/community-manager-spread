import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { isBasketball } from "./index.js";
import { retrying } from "./http.js";

/**
 * Escenas de recinto: trazado REAL de un circuito de F1 (GeoJSON de bacinger/f1-circuits, derivado de OpenStreetMap; se descarga a la caché local,
 * NO se versiona porque su licencia no está verificada) o esquema de una pista/campo (fútbol, baloncesto, tenis) dibujado por nuestro código con
 * las medidas reglamentarias. Nada lo escribe un modelo: el texto mostrado sale de lo que dice la noticia y de medidas fijas.
 */
export interface VenueScene {
  kind: "circuit" | "football" | "basketball" | "tennis";
  title: string;
  subtitle?: string;
  source: string;
  /** Circuito: puntos del trazado en un cuadro de 0..1000 (proyección plana sin deformar). */
  track?: [number, number][];
  /** Anchura / altura del trazado. */
  aspect?: number;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const URL_GEOJSON = "https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson";

/** Nombres con que la prensa española llama a cada circuito (id del GeoJSON → alias sin tildes). */
export const CIRCUIT_ALIASES: Record<string, string[]> = {
  "au-1953": ["albert park", "melbourne", "australia"],
  "bh-2002": ["sakhir", "bahrein", "bahrain"],
  "cn-2004": ["shanghai", "china"],
  "es-1991": ["montmelo", "barcelona-catalunya", "circuit de barcelona-catalunya"],
  "es-2026": ["madring", "gran premio de madrid"],
  "mc-1929": ["monaco", "montecarlo", "monte carlo"],
  "ca-1978": ["montreal", "gilles villeneuve", "canada"],
  "at-1969": ["red bull ring", "spielberg", "austria"],
  "gb-1948": ["silverstone", "gran bretana", "reino unido"],
  "hu-1986": ["hungaroring", "hungria", "budapest"],
  "be-1925": ["spa-francorchamps", "spa francorchamps", "belgica"],
  "it-1922": ["monza", "gran premio de italia"],
  "sg-2008": ["marina bay", "singapur"],
  "jp-1962": ["suzuka", "japon"],
  "us-2012": ["circuito de las americas", "circuit of the americas", "austin"],
  "mx-1962": ["hermanos rodriguez", "ciudad de mexico", "gran premio de mexico"],
  "br-1940": ["interlagos", "sao paulo", "gran premio de brasil"],
  "ae-2009": ["yas marina", "abu dabi", "abu dhabi"],
  "it-1953": ["imola", "enzo e dino ferrari"],
  "de-1927": ["nurburgring"],
  "pt-2008": ["portimao", "algarve"],
  "nl-1948": ["zandvoort", "paises bajos"],
  "sa-2021": ["yeda", "jeddah", "arabia saudi", "arabia saudita"],
  "us-2022": ["miami"],
  "qa-2004": ["lusail", "losail", "catar", "qatar"],
  "az-2016": ["baku", "azerbaiyan"],
  "us-2023": ["las vegas"]
};
const F1 = /(?<![a-z0-9])(formula 1|formula uno|f1|gran premio|escuderia|piloto|pilotos)(?![a-z0-9])/;
const TENNIS = /(?<![a-z0-9])(tenis|atp|wta|tenista|grand slam|roland garros|wimbledon)(?![a-z0-9])/;
const SOCCER =
  /(?<![a-z0-9])(futbol|gol|goles|portero|delantero|penalti|fuera de juego|balon|laliga|champions|futbolista|estadio)(?![a-z0-9])/;
const VENUE_WORD =
  /(?<![a-z0-9])(campo|estadio|cancha|pista|terreno de juego|alineacion|tactica|once inicial|pizarra|medidas|dimensiones|reglamento|circuito|trazado)(?![a-z0-9])/;

interface Feature {
  properties?: { id?: string; Name?: string; Location?: string };
  geometry?: { type?: string; coordinates?: unknown };
}

/** Descarga (o lee de la caché local de 30 días) el GeoJSON de circuitos. Solo ese host y ese fichero. */
export async function loadCircuits(f: typeof fetch, cacheDir: string | undefined, now: Date): Promise<Feature[]> {
  const file = cacheDir ? path.join(cacheDir, "f1-circuits.geojson") : undefined;
  if (file) {
    try {
      if (now.getTime() - (await stat(file)).mtimeMs < 30 * 86_400_000)
        return (JSON.parse(await readFile(file, "utf8")) as { features?: Feature[] }).features ?? [];
    } catch {
      /* sin caché */
    }
  }
  const r = await f(URL_GEOJSON, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const text = await r.text();
  if (text.length > 2_000_000) throw new Error("GeoJSON demasiado grande");
  const j = JSON.parse(text) as { features?: Feature[] };
  if (file)
    await mkdir(path.dirname(file), { recursive: true })
      .then(() => writeFile(file, text))
      .catch(() => undefined);
  return j.features ?? [];
}

/** Proyección plana (longitud corregida por la latitud) normalizada a un cuadro de 0..1000 sin deformar; ≤ 240 puntos. */
export function projectTrack(coords: unknown): { track: [number, number][]; aspect: number } | undefined {
  if (!Array.isArray(coords) || coords.length < 20) return undefined;
  const pts: [number, number][] = [];
  for (const c of coords) {
    if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number") return undefined;
    if (!(Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90)) return undefined;
    pts.push([c[0], c[1]]);
  }
  const lat0 = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xy = pts.map((p) => [p[0] * k, -p[1]] as [number, number]);
  const xs = xy.map((p) => p[0]),
    ys = xy.map((p) => p[1]);
  const x0 = Math.min(...xs),
    y0 = Math.min(...ys),
    w = Math.max(...xs) - x0,
    h = Math.max(...ys) - y0;
  if (!(w > 0 && h > 0)) return undefined;
  const s = 1000 / Math.max(w, h);
  const step = Math.max(1, Math.ceil(xy.length / 240));
  const track = xy
    .filter((_, i) => i % step === 0 || i === xy.length - 1)
    .map((p) => [Math.round((p[0] - x0) * s), Math.round((p[1] - y0) * s)] as [number, number]);
  return { track, aspect: w / h };
}

/** El fragmento del texto original (con sus tildes) que coincide con el alias. */
function literal(text: string, alias: string): string | undefined {
  const words = text.split(/\s+/);
  const a = strip(alias).split(/\s+/);
  for (let i = 0; i + a.length <= words.length; i++)
    if (a.every((w, j) => strip(words[i + j]!).replace(/[^a-z0-9-]/g, "") === w))
      return words
        .slice(i, i + a.length)
        .join(" ")
        .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return undefined;
}

export interface VenueOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function resolveVenue(title: string, body: string, o: VenueOptions = {}): Promise<VenueScene | undefined> {
  const text = `${title} ${title} ${body}`;
  const t = strip(text);
  const now = (o.now ?? (() => new Date()))();
  // 1) circuito de F1: se nombra el circuito o el gran premio y la noticia es de F1
  if (F1.test(t)) {
    const hit = Object.entries(CIRCUIT_ALIASES)
      .flatMap(([id, as]) => as.map((a) => ({ id, a })))
      .filter(({ a }) => new RegExp(`(?<![a-z0-9])${esc(strip(a))}(?![a-z0-9])`).test(t))
      .sort((x, y) => y.a.length - x.a.length)[0];
    if (hit) {
      try {
        const feats = await loadCircuits(retrying(o.fetch ?? fetch), o.cacheDir, now);
        const ft = feats.find((x) => x.properties?.id === hit.id);
        const pr = ft?.geometry?.type === "LineString" ? projectTrack(ft.geometry.coordinates) : undefined;
        if (ft && pr)
          return {
            kind: "circuit",
            title: cap(literal(text, hit.a) ?? hit.a),
            subtitle: ft.properties?.Name,
            source: "OpenStreetMap vía bacinger/f1-circuits",
            ...pr
          };
      } catch (e) {
        o.log?.(`circuito omitido: ${(e as Error).message}`);
      }
    }
    return undefined;
  }
  // 2) pista o campo: solo si la noticia habla del recinto/táctica y el deporte está claro
  if (!VENUE_WORD.test(t)) return undefined;
  if (isBasketball(text))
    return {
      kind: "basketball",
      title: "Pista de baloncesto",
      subtitle: "28 × 15 m · medidas FIBA",
      source: "Reglamento FIBA (esquema)"
    };
  if (TENNIS.test(t))
    return {
      kind: "tennis",
      title: "Pista de tenis",
      subtitle: "23,77 × 10,97 m · dobles",
      source: "Reglamento ITF (esquema)"
    };
  if (SOCCER.test(t))
    return {
      kind: "football",
      title: "Campo de fútbol",
      subtitle: "105 × 68 m · medidas habituales",
      source: "Reglas de juego IFAB (esquema)"
    };
  return undefined;
}
