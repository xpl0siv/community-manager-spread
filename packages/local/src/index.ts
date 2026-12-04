import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/** Tiempo o calidad del aire REAL de la ciudad de la noticia (Open-Meteo, sin clave). Nunca lo escribe un modelo. */
export type LocalKind = "weather" | "air";
export interface LocalDay {
  date: string;
  max: number;
  min: number;
  rain: number;
  label: string;
  icon: string;
}
export interface LocalData {
  kind: LocalKind;
  place: string;
  region?: string;
  country?: string;
  /** Hora de la medición (ISO local de la ciudad). */
  time: string;
  source: string;
  weather?: { temp: number; wind: number; label: string; icon: string; days: LocalDay[] };
  air?: { aqi: number; pm25?: number; pm10?: number; level: AirLevel };
}
export interface AirLevel {
  key: "good" | "fair" | "moderate" | "poor" | "verypoor" | "extreme";
  label: string;
}
export interface LocalOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const AIR =
  /(?<![a-z])(calidad del aire|contaminacion|polucion|particulas|pm2[.,]?5|pm10|episodio de contaminacion)(?![a-z])/;
const WEATHER =
  /(?<![a-z])(temperaturas?|calor|frio|ola de (?:calor|frio)|lluvias?|llover|lloviendo|tormentas?|nevadas?|nieve|granizo|vientos?|temporal|dana|aemet|meteorolog\w*|heladas?|grados)(?![a-z])/;

/** Tipo de noticia local con datos: calidad del aire o tiempo (el aire tiene prioridad). undefined si no es ninguna. */
export function detectLocalKind(title: string, body: string): LocalKind | undefined {
  const t = strip(`${title} ${title} ${body}`);
  if (AIR.test(t)) return "air";
  return WEATHER.test(t) ? "weather" : undefined;
}

/** Códigos meteorológicos WMO → descripción en español e icono del catálogo. */
export function weatherCode(code: number): { label: string; icon: string } {
  if (code === 0) return { label: "Despejado", icon: "weather-sunny" };
  if (code === 1 || code === 2) return { label: "Poco nuboso", icon: "cloud-sun" };
  if (code === 3) return { label: "Nublado", icon: "weather-cloudy" };
  if (code === 45 || code === 48) return { label: "Niebla", icon: "weather-fog" };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { label: "Lluvia", icon: "weather-rainy" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "Nieve", icon: "weather-snowy" };
  if (code >= 95 && code <= 99) return { label: "Tormenta", icon: "weather-lightning-rainy" };
  return { label: "Variable", icon: "weather-cloudy" };
}

/** Índice europeo de calidad del aire (EAQI): tramos de la Agencia Europea de Medio Ambiente. */
export function airLevel(aqi: number): AirLevel {
  if (aqi <= 20) return { key: "good", label: "Buena" };
  if (aqi <= 40) return { key: "fair", label: "Aceptable" };
  if (aqi <= 60) return { key: "moderate", label: "Moderada" };
  if (aqi <= 80) return { key: "poor", label: "Mala" };
  if (aqi <= 100) return { key: "verypoor", label: "Muy mala" };
  return { key: "extreme", label: "Extremadamente mala" };
}

async function getJson(f: typeof fetch, url: string): Promise<any> {
  const res = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

interface Geo {
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  country?: string;
}
/** Coordenadas de la ciudad (geocodificación de Open-Meteo): el primer resultado, que es el más relevante. */
export async function geocode(place: string, f: typeof fetch): Promise<Geo | undefined> {
  const j = await getJson(
    f,
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=es&format=json`
  );
  const r = j?.results?.[0];
  const ok =
    r &&
    Number.isFinite(r.latitude) &&
    Number.isFinite(r.longitude) &&
    Math.abs(r.latitude) <= 90 &&
    Math.abs(r.longitude) <= 180;
  return ok
    ? { name: r.name, latitude: r.latitude, longitude: r.longitude, admin1: r.admin1, country: r.country }
    : undefined;
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

async function weather(g: Geo, f: typeof fetch): Promise<LocalData["weather"] & { time: string }> {
  const j = await getJson(
    f,
    `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&forecast_days=3&timezone=auto`
  );
  const cur = j?.current;
  const temp = num(cur?.temperature_2m);
  const code = num(cur?.weather_code);
  const d = j?.daily;
  const dates: string[] = d?.time ?? [];
  if (temp === undefined || code === undefined || !dates.length || Math.abs(temp) > 70)
    throw new Error("respuesta de Open-Meteo no válida");
  const days: LocalDay[] = dates.flatMap((date, k) => {
    const max = num(d.temperature_2m_max?.[k]);
    const min = num(d.temperature_2m_min?.[k]);
    const wc = num(d.weather_code?.[k]);
    if (max === undefined || min === undefined || wc === undefined) return [];
    return [{ date, max, min, rain: num(d.precipitation_sum?.[k]) ?? 0, ...weatherCode(wc) }];
  });
  if (!days.length) throw new Error("sin previsión diaria");
  return { temp, wind: num(cur.wind_speed_10m) ?? 0, ...weatherCode(code), days, time: String(cur.time ?? "") };
}

async function air(g: Geo, f: typeof fetch): Promise<NonNullable<LocalData["air"]> & { time: string }> {
  const j = await getJson(
    f,
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${g.latitude}&longitude=${g.longitude}&current=european_aqi,pm2_5,pm10&timezone=auto`
  );
  const aqi = num(j?.current?.european_aqi);
  if (aqi === undefined || aqi < 0 || aqi > 500) throw new Error("sin índice de calidad del aire");
  return {
    aqi: Math.round(aqi),
    pm25: num(j.current.pm2_5),
    pm10: num(j.current.pm10),
    level: airLevel(aqi),
    time: String(j.current.time ?? "")
  };
}

/** Contrasta los grados que dice el texto con la temperatura actual y los máximos/mínimos de los próximos días (±2,5 °). */
export function contrastTemperature(
  text: string,
  w: NonNullable<LocalData["weather"]>
): { ok: boolean; said: number } | undefined {
  const m = /(-?\d{1,2}(?:[.,]\d)?)\s?(?:°|grados)/.exec(strip(text));
  if (!m) return undefined;
  const said = Number(m[1]!.replace(",", "."));
  const real = [w.temp, ...w.days.flatMap((d) => [d.max, d.min])];
  return { ok: real.some((v) => Math.abs(v - said) <= 2.5), said };
}

/** Noticia + ciudad → datos reales de Open-Meteo (caché de 30 min). Si algo falla, undefined (con aviso): el vídeo sale sin tarjeta. */
export async function resolveLocal(
  title: string,
  body: string,
  place: string | undefined,
  o: LocalOptions = {}
): Promise<{ data: LocalData; contrast?: { ok: boolean; said: number } } | undefined> {
  const kind = detectLocalKind(title, body);
  if (!kind || !place?.trim()) return undefined;
  const f = o.fetch ?? fetch;
  const now = (o.now ?? (() => new Date()))();
  const key = `${kind}-${strip(place).replace(/[^a-z0-9]+/g, "-")}-${now.toISOString().slice(0, 13)}`;
  const cacheFile = o.cacheDir ? path.join(o.cacheDir, `${key.slice(0, 100)}.json`) : undefined;
  try {
    if (cacheFile) {
      try {
        const st = await stat(cacheFile);
        if (now.getTime() - st.mtimeMs < 30 * 60_000)
          return (
            (JSON.parse(await readFile(cacheFile, "utf8")) as {
              data: LocalData;
              contrast?: { ok: boolean; said: number };
            } | null) ?? undefined
          );
      } catch {
        /* sin caché */
      }
    }
    const g = await geocode(place.trim(), f);
    if (!g) {
      o.log?.(`tarjeta local omitida: no se encontró «${place}»`);
      return undefined;
    }
    const base = { place: g.name, region: g.admin1, country: g.country, source: "Open-Meteo" };
    let result: { data: LocalData; contrast?: { ok: boolean; said: number } };
    if (kind === "air") {
      const { time, ...a } = await air(g, f);
      result = { data: { kind, ...base, time, air: a } };
    } else {
      const { time, ...w } = await weather(g, f);
      result = { data: { kind, ...base, time, weather: w }, contrast: contrastTemperature(`${title} ${body}`, w) };
    }
    if (cacheFile) {
      await mkdir(path.dirname(cacheFile), { recursive: true })
        .then(() => writeFile(cacheFile, JSON.stringify(result)))
        .catch(() => undefined);
    }
    return result;
  } catch (e) {
    o.log?.(`tarjeta local omitida (${place}): ${(e as Error).message}`);
    return undefined;
  }
}
