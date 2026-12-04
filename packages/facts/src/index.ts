import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { USER_AGENT } from "@cms/media-search";
import { candidateNames } from "@cms/politics";

/**
 * Tarjeta «dato contrastado» para las noticias sin una categoría con datos propios: qué es lo que se nombra (una organización, un
 * lugar, un concepto), con el resumen LITERAL de Wikipedia (texto CC BY-SA, con su fuente a la vista). Nada lo escribe un modelo.
 * Nunca para personas (el proyecto no retrata a personas reales) ni si la página es ambigua.
 */
export interface FactCard {
  title: string;
  description?: string;
  /** Una o dos frases del resumen de Wikipedia, tal cual (≤ 230 caracteres). */
  summary: string;
  url: string;
  source: string;
}
export interface FactsOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  lang?: string;
}

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const MAX = 230;

/** Nombres que pueden ser una entidad: secuencias de 2+ palabras con mayúscula y siglas (3–6 letras). Las más largas, primero. Máx. 3. */
export function factCandidates(title: string, body: string, max = 3): string[] {
  const out = candidateNames(title, body, 8);
  for (const text of [title, body]) {
    for (const m of text.matchAll(/(?<![A-Za-zÁÉÍÓÚÑ])[A-ZÁÉÍÓÚÑ]{3,6}(?![A-Za-zÁÉÍÓÚÑ])/gu))
      if (!out.some((x) => strip(x) === strip(m[0]))) out.push(m[0]);
  }
  return out
    .map((n, i) => ({ n, i }))
    .sort((a, b) => b.n.split(" ").length - a.n.split(" ").length || a.i - b.i)
    .map((x) => x.n)
    .slice(0, max);
}

/** Primeras frases del resumen (hasta 230 caracteres, cortando solo en final de frase). undefined si la primera ya es demasiado larga. */
export function shortSummary(extract: string): string | undefined {
  const sentences = extract
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/);
  let out = "";
  for (const s of sentences) {
    const next = out ? `${out} ${s}` : s;
    if (next.length > MAX) break;
    out = next;
  }
  return out.length >= 30 ? out : undefined;
}

const PERSON =
  /(?:\bnacid[oa]\b|\([^)]*(?:\d{1,2} de \w+ de )?\b(?:1[5-9]|20)\d{2}\b[^)]*[-–][^)]*\b(?:1[5-9]|20)\d{2}\b[^)]*\)|\([^)]*\bn\.\s)/i;
const PERSON_DESC =
  /(político|política|cantante|actor|actriz|futbolista|deportista|escritor|escritora|empresari|periodista|presentador|músic|pintor|cineasta|jugador|entrenador|ministr|president[ea] d)/i;

/** Pide el resumen de una página por su título (la API sigue redirecciones). undefined si no es una página normal, es de una persona o es muy larga. */
export async function fetchFact(name: string, f: typeof fetch, lang = "es"): Promise<FactCard | undefined> {
  const res = await f(
    `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name.replace(/ /g, "_"))}`,
    {
      headers: { accept: "application/json", "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(15_000)
    }
  );
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = (await res.json()) as {
    type?: string;
    title?: string;
    description?: string;
    extract?: string;
    content_urls?: { desktop?: { page?: string } };
  };
  if (j.type !== "standard" || !j.title || !j.extract) return undefined; // «disambiguation», etc.
  if (PERSON.test(j.extract) || PERSON_DESC.test(j.description ?? "")) return undefined; // nunca personas
  const summary = shortSummary(j.extract);
  const url = j.content_urls?.desktop?.page;
  if (!summary || !url || !/^https:\/\/[a-z-]+\.wikipedia\.org\//.test(url)) return undefined;
  return { title: j.title, description: j.description, summary, url, source: "Wikipedia" };
}

/** Noticia → tarjeta de una entidad de Wikipedia. Se prueban hasta 3 nombres; si algo falla, undefined (con aviso). */
export async function resolveFact(title: string, body: string, o: FactsOptions = {}): Promise<FactCard | undefined> {
  const f = o.fetch ?? fetch,
    now = (o.now ?? (() => new Date()))(),
    lang = o.lang ?? "es";
  for (const name of factCandidates(title, body)) {
    const cacheFile = o.cacheDir
      ? path.join(
          o.cacheDir,
          `${lang}-${strip(name)
            .replace(/[^a-z0-9]+/g, "-")
            .slice(0, 60)}.json`
        )
      : undefined;
    try {
      let card: FactCard | null | undefined;
      if (cacheFile) {
        try {
          const st = await stat(cacheFile);
          if (now.getTime() - st.mtimeMs < 7 * 86_400_000)
            card = JSON.parse(await readFile(cacheFile, "utf8")) as FactCard | null;
        } catch {
          /* sin caché */
        }
      }
      if (card === undefined) {
        card = (await fetchFact(name, f, lang)) ?? null;
        if (cacheFile)
          await mkdir(path.dirname(cacheFile), { recursive: true })
            .then(() => writeFile(cacheFile, JSON.stringify(card)))
            .catch(() => undefined);
      }
      if (card) return card;
    } catch (e) {
      o.log?.(`dato contrastado omitido (${name}): ${(e as Error).message}`);
      return undefined;
    }
  }
  return undefined;
}
