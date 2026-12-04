import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Descargas reales de un paquete de npm (API pública de npm, sin clave) para las noticias de tecnología. El paquete se reconoce por
 * alias literal en un catálogo CERRADO; las cifras las pone npm, nunca un modelo. Devuelve una serie lista para el gráfico animado.
 */
export interface TechPackage {
  /** Nombre en el registro de npm. */
  pkg: string;
  name: string;
  /** Alias en minúsculas y sin tildes; se busca como palabra completa. */
  aliases: string[];
}
const p = (pkg: string, name: string, ...aliases: string[]): TechPackage => ({
  pkg,
  name,
  aliases: [...new Set([name.toLowerCase(), ...aliases])]
});

export const PACKAGES: TechPackage[] = [
  p("react", "React", "reactjs", "react.js"),
  p("vue", "Vue", "vuejs", "vue.js"),
  p("@angular/core", "Angular"),
  p("svelte", "Svelte", "sveltekit"),
  p("next", "Next.js", "nextjs", "next.js"),
  p("nuxt", "Nuxt", "nuxtjs"),
  p("express", "Express", "expressjs", "express.js"),
  p("typescript", "TypeScript"),
  p("vite", "Vite"),
  p("webpack", "Webpack"),
  p("tailwindcss", "Tailwind CSS", "tailwind"),
  p("eslint", "ESLint"),
  p("prettier", "Prettier"),
  p("jest", "Jest"),
  p("vitest", "Vitest"),
  p("axios", "Axios"),
  p("lodash", "Lodash"),
  p("electron", "Electron"),
  p("playwright", "Playwright"),
  p("prisma", "Prisma"),
  p("zod", "Zod"),
  p("astro", "Astro")
];

export interface TechChart {
  ticker: string;
  name: string;
  currency: string;
  source: string;
  mark: { icon?: string; glyph?: string };
  points: number[];
  dates: string[];
  first: number;
  last: number;
  changePct: number;
  high: number;
  low: number;
  asOf: string;
  /** Pie de la escena (sustituye al de precios). */
  caption: string;
  version?: string;
  /** Decimales y sufijo del valor mostrado (millones → «M»). */
  decimals: number;
  unitLabel: string;
}
export interface TechOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Paquete más mencionado (el título pesa ×3); hace falta una mención en el título o dos en el texto. */
export function detectPackage(title: string, body: string): TechPackage | undefined {
  const t = strip(title);
  const b = strip(body);
  let best: { pkg: TechPackage; score: number } | undefined;
  for (const pk of PACKAGES) {
    const re = new RegExp(`(?<![a-z0-9.])(?:${pk.aliases.map((a) => esc(strip(a))).join("|")})(?![a-z0-9])`, "g");
    const inT = (t.match(re) ?? []).length;
    const inB = (b.match(re) ?? []).length;
    if (!(inT >= 1 || inB >= 2)) continue;
    const score = inT * 3 + inB;
    if (!best || score > best.score) best = { pkg: pk, score };
  }
  return best?.pkg;
}

async function getJson(f: typeof fetch, url: string): Promise<any> {
  const res = await f(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Media móvil de 7 días: quita el «diente de sierra» de los fines de semana. */
export function movingAverage(values: number[], window = 7): number[] {
  return values.flatMap((_, k) =>
    k + 1 < window ? [] : [Math.round(values.slice(k + 1 - window, k + 1).reduce((a, b) => a + b, 0) / window)]
  );
}

/** Serie de descargas de un paquete (último mes) con su última versión. Lanza si npm falla o los datos no son fiables. */
export async function fetchDownloads(pk: TechPackage, o: TechOptions = {}): Promise<TechChart> {
  const f = o.fetch ?? fetch;
  const now = (o.now ?? (() => new Date()))();
  const slug = pk.pkg.replace(/[^a-z0-9]+/gi, "-");
  const cacheFile = o.cacheDir ? path.join(o.cacheDir, `${slug}-${now.toISOString().slice(0, 13)}.json`) : undefined;
  if (cacheFile) {
    try {
      const st = await stat(cacheFile);
      if (now.getTime() - st.mtimeMs < 3 * 3_600_000) return JSON.parse(await readFile(cacheFile, "utf8")) as TechChart;
    } catch {
      /* sin caché */
    }
  }
  const j = await getJson(f, `https://api.npmjs.org/downloads/range/last-month/${encodeURIComponent(pk.pkg)}`);
  const rows = (j?.downloads ?? []) as { downloads: number; day: string }[];
  const ok =
    rows.length >= 20 &&
    rows.every((r) => Number.isFinite(r.downloads) && r.downloads >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.day));
  if (!ok || rows.some((r, k) => k > 0 && r.day <= rows[k - 1]!.day))
    throw new Error(`descargas de ${pk.pkg} no fiables`);
  const ma = movingAverage(rows.map((r) => r.downloads));
  const dates = rows.slice(6).map((r) => r.day);
  if (ma.length < 8 || ma.some((v) => v <= 0)) throw new Error(`descargas de ${pk.pkg} insuficientes`);
  const version = await getJson(
    f,
    `https://registry.npmjs.org/${encodeURIComponent(pk.pkg).replace("%40", "@")}/latest`
  )
    .then((v) =>
      typeof v?.version === "string" && /^[0-9][0-9A-Za-z.+-]{0,30}$/.test(v.version)
        ? (v.version as string)
        : undefined
    )
    .catch(() => undefined);
  const first = ma[0]!;
  const last = ma[ma.length - 1]!;
  // la cifra se muestra en millones (M) o miles (K) para que quepa en pantalla
  const unit =
    last >= 1_000_000
      ? { div: 1_000_000, label: "M", decimals: 1 }
      : last >= 10_000
        ? { div: 1_000, label: "K", decimals: 1 }
        : { div: 1, label: "", decimals: 0 };
  const scaled = (v: number) => +(v / unit.div).toFixed(3);
  const chart: TechChart = {
    ticker: pk.name.toUpperCase().slice(0, 12),
    name: `${pk.name} en npm`,
    currency: "descargas/día",
    source: "npm",
    mark: { icon: "package" },
    points: ma.map(scaled),
    dates,
    first: scaled(first),
    last: scaled(last),
    changePct: +(((last - first) / first) * 100).toFixed(2),
    high: scaled(Math.max(...ma)),
    low: scaled(Math.min(...ma)),
    decimals: unit.decimals,
    unitLabel: unit.label,
    asOf: dates[dates.length - 1]!,
    version,
    caption: `Datos: npm · descargas diarias (media de 7 días)${version ? ` · última versión ${version}` : ""}`
  };
  if (cacheFile) {
    await mkdir(path.dirname(cacheFile), { recursive: true })
      .then(() => writeFile(cacheFile, JSON.stringify(chart)))
      .catch(() => undefined);
  }
  return chart;
}

/** Noticia → paquete de npm → descargas reales. Si algo falla, undefined (con aviso): el vídeo sale sin gráfico. */
export async function resolveTech(title: string, body: string, o: TechOptions = {}): Promise<TechChart | undefined> {
  const pk = detectPackage(title, body);
  if (!pk) return undefined;
  try {
    return await fetchDownloads(pk, o);
  } catch (e) {
    o.log?.(`gráfico de npm omitido (${pk.pkg}): ${(e as Error).message}`);
    return undefined;
  }
}
export * from "./hn.js";
