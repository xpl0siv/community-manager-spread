import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { USER_AGENT } from "@cms/media-search";
import { parseFences, sceneFromFence, type CodeScene } from "@cms/renderer";

/**
 * Código REAL de la documentación oficial de una herramienta, a partir de su `llms.txt` (índice de páginas en Markdown que publican los
 * propios proyectos). Se muestra tal cual, con el nombre y la dirección de la página a la vista. Nada lo escribe un modelo y nunca se ejecuta.
 *
 * Seguridad: el contenido de la documentación NO es de confianza. Solo se leen vallas de código (texto), solo se piden direcciones https del
 * mismo dominio que el índice y se descartan bloques con caracteres de control o invisibles (ver `fitBlock`).
 */
export interface DocSource {
  id: string;
  name: string;
  /** Palabras (en minúscula, sin tildes) con las que el guion nombra la herramienta. */
  words: string[];
  /** Nombres que existen como palabra corriente (p. ej. «bun» = bollo): solo cuentan escritos tal cual, con mayúscula inicial. */
  cased?: string[];
  indexUrl: string;
  /** Dominios permitidos para las páginas. */
  hosts: string[];
  /** Licencia de la documentación: lo que se SABE, no lo comprobado en vivo (ver docs/VERIFIED.md V-250). */
  license: string;
}

export const SOURCES: DocSource[] = [
  { id: "vue", name: "Vue.js", words: ["vue", "vuejs"], indexUrl: "https://vuejs.org/llms.txt", hosts: ["vuejs.org"], license: "sin verificar" },
  { id: "react", name: "React", words: ["react"], indexUrl: "https://react.dev/llms.txt", hosts: ["react.dev"], license: "sin verificar" },
  { id: "vite", name: "Vite", words: ["vite"], indexUrl: "https://vite.dev/llms.txt", hosts: ["vite.dev"], license: "sin verificar" },
  { id: "node", name: "Node.js", words: ["nodejs", "node.js"], indexUrl: "https://nodejs.org/llms.txt", hosts: ["nodejs.org"], license: "sin verificar" },
  { id: "bun", name: "Bun", words: [], cased: ["Bun"], indexUrl: "https://bun.sh/llms.txt", hosts: ["bun.sh", "bun.com"], license: "sin verificar" }
];

export interface DocsOptions {
  fetch?: typeof fetch;
  cacheDir?: string;
  now?: () => Date;
  log?: (m: string) => void;
  sources?: DocSource[];
  ttlMs?: number;
  timeoutMs?: number;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
const MAX_BYTES = 1_500_000;
const TTL = 7 * 24 * 3600 * 1000;
/** Palabras demasiado comunes en títulos de documentación: no bastan para elegir una página. */
const GENERIC = new Set(["guide", "introduction", "getting", "started", "overview", "quick", "start", "learn", "docs", "with", "using", "from", "your", "what", "api", "the", "and"]);

/** Herramientas de la lista que el guion nombra (la primera mención manda). */
export function sourcesMentioned(text: string, sources: DocSource[] = SOURCES): DocSource[] {
  const t = " " + norm(text).replace(/[^a-z0-9.]+/g, " ") + " ";
  return sources
    .map((s) => ({
      s,
      at: Math.min(
        ...s.words.map((w) => (t.includes(` ${w} `) || t.includes(` ${w}. `) ? t.indexOf(w) : Infinity)),
        ...(s.cased ?? []).map((w) => (new RegExp(`(?<![\\p{L}\\d])${w}(?![\\p{L}\\d])`, "u").exec(text)?.index ?? Infinity))
      )
    }))
    .filter((x) => Number.isFinite(x.at))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.s);
}

export interface DocLink {
  title: string;
  url: string;
}
/** Enlaces `- [Título](url)` del índice, con la dirección resuelta y limitada a los dominios permitidos y a https. */
export function parseIndex(md: string, src: DocSource): DocLink[] {
  const out: DocLink[] = [];
  for (const m of md.matchAll(/\[([^\]\n]{2,120})\]\(([^)\s]+)\)/g)) {
    let u: URL;
    try {
      u = new URL(m[2]!, src.indexUrl);
    } catch {
      continue;
    }
    if (u.protocol !== "https:" || !src.hosts.includes(u.hostname)) continue;
    u.hash = "";
    const url = u.toString();
    if (!/\.md$/i.test(u.pathname)) continue; // solo páginas en Markdown (las que publican para modelos)
    const title = m[1]!.replace(/\s*\{#[^}]*\}\s*$/, "").trim();
    if (!out.some((x) => x.url === url)) out.push({ title, url });
  }
  return out;
}

/** Términos frecuentes del guion en español → su nombre en la documentación (en inglés), para casar títulos de páginas. */
const ES_EN: Record<string, string> = {
  estado: "state", plantilla: "template", plantillas: "template", componente: "component", componentes: "component",
  reactividad: "reactivity", reactivo: "reactivity", servidor: "server", configuracion: "config configuration", ruta: "routing router",
  rutas: "routing router", prueba: "test testing", pruebas: "test testing", instalacion: "installation install", propiedades: "props",
  eventos: "events", evento: "events", formulario: "forms form", formularios: "forms form", ciclo: "lifecycle", vida: "lifecycle",
  compilacion: "build", produccion: "production", despliegue: "deploy deploying", variables: "env variables", modulo: "module",
  modulos: "module", archivos: "file files", archivo: "file files", comandos: "cli command", asincrono: "async", asincronia: "async"
};
const words = (s: string) => {
  const base = norm(s).match(/[a-z][a-z0-9]{3,}/g) ?? [];
  const extra = base.flatMap((w) => (ES_EN[w] ?? "").split(" ").filter(Boolean));
  return new Set([...base, ...extra].filter((w) => !GENERIC.has(w)));
};

/** Páginas del índice ordenadas por cuánto de su título y ruta aparece en el guion (solo las que coinciden en algo). */
export function rankLinks(text: string, links: DocLink[], max = 3): DocLink[] {
  const t = words(text);
  return links
    .map((l) => {
      const lw = words(`${l.title} ${new URL(l.url).pathname.replace(/[/_.-]+/g, " ")}`);
      let score = 0;
      for (const w of lw) if (t.has(w)) score += w.length > 6 ? 2 : 1;
      return { l, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.l.url.length - b.l.url.length)
    .slice(0, max)
    .map((x) => x.l);
}

/** Si nada encaja por palabras, las páginas de arranque de la herramienta (instalación, primeros pasos), que casi siempre traen código. */
export function introLinks(links: DocLink[], max = 2): DocLink[] {
  return links.filter((l) => /quick ?start|getting started|installation|introduction|template syntax|^tutorial/i.test(l.title)).slice(0, max);
}

async function get(url: string, src: DocSource, o: DocsOptions): Promise<string | undefined> {
  const f = o.fetch ?? fetch;
  const cacheFile = o.cacheDir ? path.join(o.cacheDir, createHash("sha256").update(url).digest("hex").slice(0, 24) + ".md") : undefined;
  const now = (o.now?.() ?? new Date()).getTime();
  if (cacheFile) {
    try {
      const st = await stat(cacheFile);
      if (now - st.mtimeMs < (o.ttlMs ?? TTL)) return await readFile(cacheFile, "utf8");
    } catch {
      /* sin caché */
    }
  }
  try {
    const res = await f(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/markdown, text/plain" },
      signal: AbortSignal.timeout(o.timeoutMs ?? 12_000)
    });
    if (!res.ok) return undefined;
    // si una redirección nos llevó a otro dominio, no se fía
    if (res.url && !src.hosts.includes(new URL(res.url).hostname)) return undefined;
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) return undefined;
    const text = (await res.text()).slice(0, MAX_BYTES);
    if (cacheFile) {
      await mkdir(path.dirname(cacheFile), { recursive: true });
      await writeFile(cacheFile, text);
    }
    return text;
  } catch (e) {
    o.log?.(`docs: ${url}: ${(e as Error).message}`);
    return undefined;
  }
}

/** Lenguajes que se aceptan (otros, como jsonc o los de configuración exótica, suelen llevar marcas propias de la web de la documentación). */
const ALLOWED = new Set(["js", "javascript", "ts", "typescript", "vue", "jsx", "tsx", "html", "css", "json", "sh", "bash", "diff", "shell", "svelte"]);

/**
 * Escena de código de la documentación oficial de la herramienta que el guion nombra, o undefined (sin herramienta conocida, sin página que
 * encaje, sin red o sin ningún bloque que quepa entero en la ventana). Elige el bloque que más palabras del guion comparte.
 */
export async function resolveDocsCode(text: string, o: DocsOptions = {}): Promise<CodeScene | undefined> {
  const all = o.sources ?? SOURCES;
  for (const src of sourcesMentioned(text, all)) {
    const index = await get(src.indexUrl, src, o);
    if (!index) continue;
    const all_ = parseIndex(index, src);
    const ranked = rankLinks(text, all_);
    const tw = words(text);
    // 1.º páginas elegidas por palabras del guion (el código debe compartir alguna); 2.º, si no hay nada, las páginas de arranque de la herramienta
    for (const [stage, links] of [
      ["words", ranked],
      ["intro", introLinks(all_)]
    ] as const) {
      let best: { sc: CodeScene; score: number } | undefined;
      for (const l of links) {
        const page = await get(l.url, src, o);
        if (!page) continue;
        for (const f of parseFences(page)) {
          if (!ALLOWED.has(f.lang) || /\[!code|<!--\s*prettier|@ts-expect/.test(f.code)) continue;
          const sc = sceneFromFence(f, "docs", src.id, { name: `${src.name} · ${l.title}`, url: l.url });
          if (!sc || sc.lines.length < 3) continue; // un fragmento de 1-2 líneas no enseña nada
          const code = sc.lines.map((ln) => ln.map((t) => t.t).join("")).join(" ");
          let score = Math.min(sc.lines.length, 8) / 2 - (f.lang === "json" ? 1.5 : 0);
          let shared = 0;
          for (const w of words(code)) if (tw.has(w)) shared++;
          if (stage === "words" && !shared) continue;
          score += shared * 2;
          if (!best || score > best.score) best = { sc, score };
        }
        if (best && best.score >= 4) break; // suficiente: no se pide más
      }
      if (best) return best.sc;
    }
  }
  return undefined;
}
