/**
 * Lugares FUERA del catálogo (`places.ts`) localizados con OpenStreetMap (Nominatim). Es opcional (`MAP_GEOCODE`, apagado por defecto)
 * porque sale a un servicio ajeno. Se respeta su política de uso (https://operations.osmfoundation.org/policies/nominatim/):
 *  - como mucho 1 petición por segundo (aquí, ≥ 1,1 s entre peticiones de este proceso) y 2 lugares por vídeo;
 *  - un User-Agent que identifica la aplicación (genérico: nunca datos de la persona que la usa);
 *  - caché en disco de cada nombre, también de los que no se encuentran (un lugar no se mueve: no caduca);
 *  - atribución «© OpenStreetMap contributors» en la escena (licencia ODbL).
 * El rótulo del mapa sigue siendo el LITERAL del texto; de Nominatim solo se toman coordenadas, tipo y extensión.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { GeoPlace, PlaceHit } from "./places.js";

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors";
export const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const UA =
  "community-manager-spread/0.1 (self-hosted news video tool; +https://github.com/xpl0siv/community-manager-spread)";

export interface GeocodeOptions {
  /** Carpeta de caché (un JSON por nombre). Sin ella no se llama a la red: la política exige cachear. */
  cacheDir: string;
  /** Base de la API (por defecto Nominatim público; puede ser una instancia propia). */
  baseUrl?: string;
  /** Idioma preferido de los nombres devueltos (solo para el registro). */
  lang?: string;
  fetch?: typeof fetch;
  /** Reloj y espera inyectables (pruebas). */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (m: string) => void;
}

const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// palabras con mayúscula que NO son lugares aunque vayan tras «en/de» (instituciones, cargos, meses, días, empresas genéricas…)
const NOT_PLACE = new Set(
  (
    "gobierno congreso senado ministerio banco bolsa ibex junta ayuntamiento tribunal supremo constitucional policia guardia " +
    "comision union europea parlamento consejo presidente presidenta ministro ministra rey reina papa iglesia universidad hospital " +
    "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre lunes martes miercoles jueves viernes " +
    "sabado domingo navidad semana santa estado estados partido popular socialista vox sumar podemos eurostat ine oms onu otan fmi " +
    "bce fed hacienda seguridad social sanidad educacion empleo trabajo economia internet google apple amazon microsoft meta"
  ).split(" ")
);
const CONNECT = new Set(["de", "del", "la", "las", "los", "el", "y"]);

/**
 * Candidatos a lugar fuera del catálogo: nombres propios (1-4 palabras con mayúscula, con «de/del/la» entre medias) justo después de
 * «en», «desde», «hacia» o «de» (solo en el cuerpo de la frase, no al inicio). El titular pesa más. Literales del texto, máx. `max`.
 */
export function placeCandidates(title: string, body: string, known: PlaceHit[] = [], max = 2): string[] {
  const out: { label: string; score: number; first: number }[] = [];
  const knownSet = new Set(known.map((k) => strip(k.label)));
  const scan = (text: string, weight: number, offset: number) => {
    const rx =
      /(?:^|[\s(«"“])(en|desde|hacia|de)\s+([A-ZÁÉÍÓÚÑÜ][\p{L}'’-]+(?:\s+(?:(?:de|del|la|las|los|el|y)\s+){0,2}[A-ZÁÉÍÓÚÑÜ][\p{L}'’-]+){0,3})/gu;
    for (let m = rx.exec(text); m; m = rx.exec(text)) {
      const words = m[2]!.split(/\s+/);
      while (words.length && CONNECT.has(words[words.length - 1]!.toLowerCase())) words.pop();
      if (!words.length) continue;
      if (words.some((w) => NOT_PLACE.has(strip(w)))) continue;
      const label = words.join(" ").replace(/[’']s$/, "");
      if (label.length < 3 || label.length > 50 || knownSet.has(strip(label))) continue;
      const prev = out.find((o) => strip(o.label) === strip(label));
      if (prev) prev.score += weight;
      else out.push({ label, score: weight, first: offset + m.index });
    }
  };
  scan(title, 2, 0);
  scan(body, 1, title.length + 1);
  return out
    .sort((a, b) => b.score - a.score || a.first - b.first)
    .slice(0, max)
    .map((o) => o.label);
}

interface NomRow {
  lat?: string;
  lon?: string;
  name?: string;
  category?: string;
  type?: string;
  addresstype?: string;
  importance?: number;
  boundingbox?: [string, string, string, string];
}

/** Tipo y anchura de ventana (grados de longitud) a partir de la fila de Nominatim. */
export function placeFromRow(row: NomRow, name: string): GeoPlace | undefined {
  const lat = Number(row.lat),
    lon = Number(row.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  if (row.category !== "place" && row.category !== "boundary") return undefined;
  const at = (row.addresstype ?? row.type ?? "").toLowerCase();
  const kind: GeoPlace["kind"] =
    at === "country" ? "country" : /state|region|province|county|island|archipelago/.test(at) ? "region" : "city";
  const bb = row.boundingbox?.map(Number);
  const lonSpan = bb && bb.every(Number.isFinite) ? Math.abs(bb[3]! - bb[2]!) : 0;
  const span =
    kind === "country"
      ? Math.min(70, Math.max(10, lonSpan * 1.6))
      : kind === "region"
        ? Math.min(30, Math.max(8, lonSpan * 2.2))
        : 14; // una ciudad: su país alrededor (el contorno 1:110m no tiene calles; con menos ventana, una ciudad de interior se queda sin costa a la vista)
  return {
    name,
    lat: Math.round(lat * 1e4) / 1e4,
    lon: Math.round(lon * 1e4) / 1e4,
    span: Math.round(span * 10) / 10,
    kind
  };
}

let lastCall = 0;
/** Un lugar por su nombre literal. `undefined` si no hay coincidencia clara (nombre igual, importancia suficiente, tipo lugar/frontera). */
export async function geocodePlace(name: string, o: GeocodeOptions): Promise<GeoPlace | undefined> {
  const key = strip(name)
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80);
  if (!key) return undefined;
  const file = path.join(o.cacheDir, `${key}.json`);
  try {
    const c = JSON.parse(await readFile(file, "utf8")) as GeoPlace | null;
    return c ?? undefined;
  } catch {
    /* sin caché: se pregunta */
  }
  const now = o.now ?? Date.now,
    sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  // turno reservado ANTES de esperar (sin carrera entre renders simultáneos): cada petición sale ≥ 1,1 s después de la anterior
  const slot = Math.max(now(), lastCall + 1100);
  lastCall = slot;
  const wait = slot - now();
  if (wait > 0) await sleep(wait);
  const url = new URL(o.baseUrl ?? NOMINATIM_URL);
  url.searchParams.set("q", name);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "3");
  url.searchParams.set("accept-language", o.lang ?? "es");
  const res = await (o.fetch ?? fetch)(url, {
    headers: { "user-agent": UA, accept: "application/json" },
    signal: AbortSignal.timeout(15_000)
  });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  const body = (await res.json()) as unknown;
  const rows = Array.isArray(body) ? (body as NomRow[]) : [];
  // coincidencia clara: mismo nombre (sin tildes ni mayúsculas), tipo lugar/frontera e importancia suficiente (evita que un apellido
  // o una palabra común caiga en una aldea homónima)
  const want = strip(name);
  const hit = rows.find(
    (r) =>
      strip(r.name ?? "") === want &&
      (r.importance ?? 0) >= 0.35 &&
      (r.category === "place" || r.category === "boundary")
  );
  const place = hit ? placeFromRow(hit, name) : undefined;
  await mkdir(o.cacheDir, { recursive: true });
  await writeFile(file, JSON.stringify(place ?? null)).catch(() => undefined);
  o.log?.(place ? `mapa: «${name}» localizado con OpenStreetMap` : `mapa: «${name}» no se localizó con claridad`);
  return place;
}

/** Para las pruebas: olvida el instante de la última petición. */
export function resetGeocodeClock(): void {
  lastCall = 0;
}

/**
 * Mapa de un lugar fuera del catálogo: prueba los candidatos del texto (máx. 2 peticiones) y devuelve el primero que se localiza, con su
 * rótulo literal. Cualquier error de red se registra y se omite (el vídeo sigue sin mapa).
 */
export async function geocodeMapPlace(
  title: string,
  body: string,
  o: GeocodeOptions & { known?: PlaceHit[] }
): Promise<PlaceHit | undefined> {
  for (const label of placeCandidates(title, body, o.known)) {
    try {
      const place = await geocodePlace(label, o);
      if (place) return { place, label, count: 1 };
    } catch (e) {
      o.log?.(`mapa: OpenStreetMap no respondió (${(e as Error).message})`);
      return undefined;
    }
  }
  return undefined;
}
