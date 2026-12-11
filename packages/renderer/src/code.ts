/**
 * Escena «code» de los reels técnicos: una ventana de editor con código que se escribe solo (máquina de escribir), con resaltado de sintaxis.
 *
 * Reglas (ver CLAUDE.md): la IA NO escribe código que se muestre ni que se ejecute. El código sale de un catálogo CERRADO de ejemplos cortos
 * escritos a mano en este fichero (nunca se ejecutan, solo se dibujan) y se rotula siempre «EJEMPLO ILUSTRATIVO»; el único texto que se elige
 * según el guion es QUÉ ejemplo se muestra (por palabras literales del guion), no su contenido.
 */

export type TokKind = "kw" | "str" | "num" | "com" | "fn" | "ty" | "pl" | "add" | "del" | "prm";
export interface Tok {
  t: string;
  k: TokKind;
}
export interface CodeScene {
  /** Lenguaje (rótulo de la barra de título). */
  lang: string;
  /** Nombre de fichero de la pestaña. */
  file: string;
  /** Líneas ya partidas en fragmentos coloreados (la concatenación de cada línea es el texto literal). */
  lines: Tok[][];
  /** true: ejemplo del catálogo cerrado (se rotula «EJEMPLO ILUSTRATIVO»). false: código LITERAL de una fuente (documentación o noticia). */
  example: boolean;
  /** De dónde sale: catálogo propio, documentación oficial (llms.txt) o un bloque de código de la propia noticia. */
  kind: "example" | "docs" | "article";
  /** Atribución visible cuando el código es de una documentación (nombre y dirección de la página). */
  source?: { name: string; url: string };
  /** Terminal (comandos con «$» delante, sin números de línea) en vez de editor de código. */
  term?: boolean;
  /** Salida de terminal que aparece al terminar de escribir (solo si es determinista). */
  output?: string[];
  /** Palabra del guion que lo motivó (para la traza). */
  trigger: string;
}

export const MAX_COLS = 40;
export const MAX_LINES = 12;

export interface Fence {
  lang: string;
  code: string;
  /** Nombre de fichero si el bloque lo declara (`/// file: x.js`, `// file: x.js`, `<!-- file: x -->`). */
  file?: string;
}

/** Bloques de código con valla (``` o ~~~) de un texto Markdown. No interpreta nada: solo copia lo que hay entre vallas. */
export function parseFences(md: string): Fence[] {
  const out: Fence[] = [];
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)[^\n]*$/.exec(lines[i]!);
    if (!m) continue;
    const fence = m[1]!;
    const body: string[] = [];
    let j = i + 1;
    while (
      j < lines.length &&
      !new RegExp(`^\\s{0,3}${fence[0] === "`" ? "`" : "~"}{${fence.length},}\\s*$`).test(lines[j]!)
    )
      body.push(lines[j++]!);
    if (j >= lines.length) break; // sin cierre: no se fía
    i = j;
    let file: string | undefined;
    const clean = body.filter((l) => {
      const f = /^\s*(?:\/\/\/?|#|<!--+|\/\*)\s*file:\s*([^\s>*-]+)/.exec(l);
      if (f) {
        file = f[1];
        return false;
      }
      return !/^\s*\/\/\/ /.test(l) && !/^\s*\/\/ @(?:errors|filename|noErrors|log|include)/.test(l);
    });
    out.push({ lang: (m[2] ?? "").toLowerCase(), code: clean.join("\n"), file });
  }
  return out;
}

/** Ajusta un bloque a la ventana SIN cambiarlo: solo quita líneas vacías de los bordes y expande tabuladores. undefined si no cabe entero. */
export function fitBlock(code: string, maxLines = MAX_LINES, maxCols = MAX_COLS): string[] | undefined {
  const lines = code
    .replace(/\t/g, "  ")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""));
  while (lines.length && !lines[0]!.trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1]!.trim()) lines.pop();
  if (lines.length < 2 || lines.length > maxLines) return undefined;
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
  const out = lines.map((l) => l.slice(indent));
  // texto imprimible y sin caracteres de control o invisibles (la fuente de la documentación no es de confianza)
  if (
    out.some(
      (l) => l.length > maxCols || /[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(l)
    )
  )
    return undefined;
  return out;
}

const EXT: Record<string, string> = {
  js: "js",
  javascript: "js",
  ts: "ts",
  typescript: "ts",
  jsx: "jsx",
  tsx: "tsx",
  svelte: "svelte",
  vue: "vue",
  html: "html",
  css: "css",
  json: "json",
  py: "py",
  python: "py",
  rust: "rs",
  rs: "rs",
  go: "go",
  sql: "sql",
  bash: "sh",
  sh: "sh",
  shell: "sh",
  dockerfile: "Dockerfile",
  yaml: "yml",
  yml: "yml",
  diff: "diff",
  astro: "astro",
  php: "php",
  java: "java",
  toml: "toml"
};
const LANG_NAME: Record<string, string> = {
  js: "JavaScript",
  ts: "TypeScript",
  sh: "Shell",
  py: "Python",
  rs: "Rust",
  yml: "YAML"
};

/** Escena a partir de un bloque con valla: el texto es el literal del bloque (resaltado por reglas), con su atribución. */
export function sceneFromFence(
  f: Fence,
  kind: "docs" | "article",
  trigger: string,
  source?: { name: string; url: string }
): CodeScene | undefined {
  const lines = fitBlock(f.code);
  if (!lines) return undefined;
  const ext = EXT[f.lang] ?? (f.lang || "txt");
  const lang = LANG_NAME[ext] ?? (f.lang ? f.lang.charAt(0).toUpperCase() + f.lang.slice(1) : "Código");
  const diff = ext === "diff";
  return {
    lang,
    file: f.file ?? (ext === "Dockerfile" ? "Dockerfile" : `ejemplo.${ext}`),
    lines: lines.map((l) =>
      diff && /^[+-](?![+-])/.test(l) ? [{ t: l, k: l.startsWith("+") ? "add" : "del" } as Tok] : tokenizeLine(l)
    ),
    example: false,
    kind,
    source,
    trigger
  };
}

/** Código que la propia noticia trae entre vallas: se muestra tal cual (es texto de la fuente). Elige el primero que cabe. */
export function codeFromArticle(text: string): CodeScene | undefined {
  for (const f of parseFences(text)) {
    const sc = sceneFromFence(f, "article", f.lang || "código");
    if (sc) return sc;
  }
  return undefined;
}

/** Todos los bloques de código literales de la fuente, en orden (el primero es el de `codeFromArticle`). */
export function codesFromArticle(text: string): CodeScene[] {
  return parseFences(text)
    .map((f) => sceneFromFence(f, "article", f.lang || "código"))
    .filter((x): x is CodeScene => !!x);
}

interface Snippet {
  id: string;
  lang: string;
  file: string;
  /** Palabras (en minúscula, sin tildes) que lo activan en el guion. */
  words: string[];
  code: string;
  /** Salida de terminal (solo si es determinista a partir del propio código). */
  output?: string[];
  /** true: se dibuja como terminal (comandos con «$»). */
  term?: boolean;
}

const KW = new Set(
  (
    "const let var function return if else for while of in import from export default class extends implements interface type new await async " +
    "fn pub struct impl enum match use mut self trait where def lambda None True False print with as try catch throw SELECT FROM WHERE JOIN " +
    "INSERT INTO VALUES UPDATE SET GROUP BY ORDER LIMIT AND OR ON CREATE TABLE INDEX NOT NULL PRIMARY KEY AS RUN COPY CMD WORKDIR EXPOSE ENV " +
    "true false null undefined this static readonly private public constructor"
  ).split(/\s+/)
);

/** Resalta una línea con reglas sencillas y comunes a los lenguajes del catálogo (no es un analizador, solo colorea). */
export function tokenizeLine(line: string): Tok[] {
  const out: Tok[] = [];
  const push = (t: string, k: TokKind) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && last.k === k) last.t += t;
    else out.push({ t, k });
  };
  const re =
    /(\/\/.*|#.*|--.*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_@$][\w$]*)(\s*\()?|(\s+|.)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m[1]) push(m[1], "com");
    else if (m[2]) push(m[2], "str");
    else if (m[3]) push(m[3], "num");
    else if (m[4]) {
      const w = m[4];
      if (KW.has(w)) push(w, "kw");
      else if (m[5]) push(w, "fn");
      else if (/^[A-Z][a-z]/.test(w) || w.startsWith("@")) push(w, "ty");
      else push(w, "pl");
      if (m[5]) push(m[5], "pl");
    } else push(m[6] ?? "", "pl");
  }
  return out;
}

/** Línea de terminal: el «$» va aparte (color de prompt) y el resto se resalta como código. */
export function tokenizeTerm(line: string): Tok[] {
  if (!line.startsWith("$ ")) return tokenizeLine(line);
  const rest = line.slice(2);
  const cmd = /^\S+/.exec(rest)?.[0] ?? "";
  const tail = rest
    .slice(cmd.length)
    .split(/("[^"]*")/)
    .filter(Boolean);
  return [
    { t: "$", k: "prm" },
    { t: " ", k: "pl" },
    { t: cmd, k: "fn" },
    ...tail.map((t): Tok => ({ t, k: t.startsWith('"') ? "str" : "pl" }))
  ];
}

const SNIPPETS: Snippet[] = [
  {
    id: "term-npm",
    lang: "Terminal",
    file: "terminal",
    term: true,
    words: ["npm", "vite", "pnpm", "yarn"],
    code: ["$ npm create vite@latest", "$ npm install", "$ npm run dev"].join("\n"),
    output: ["➜  Local:   http://localhost:5173/"]
  },
  {
    id: "term-git",
    lang: "Terminal",
    file: "terminal",
    term: true,
    words: ["git", "commit", "branch"],
    code: [
      "$ git switch -c mejora",
      "$ git add .",
      '$ git commit -m "feat: mejora"',
      "$ git push -u origin mejora"
    ].join("\n")
  },
  {
    id: "ts-api",
    lang: "TypeScript",
    file: "server.ts",
    words: ["typescript", "node", "fastify", "express", "backend", "servidor", "endpoint", "api"],
    code: [
      'import Fastify from "fastify";',
      "",
      "const app = Fastify();",
      "",
      'app.get("/salud", async () => {',
      '  return { estado: "ok" };',
      "});",
      "",
      "await app.listen({ port: 3000 });"
    ].join("\n")
  },
  {
    id: "angular",
    lang: "Angular",
    file: "contador.component.ts",
    words: ["angular", "signals", "componente", "frontend", "microfrontend", "microfrontends", "federation"],
    code: [
      "@Component({",
      '  selector: "app-contador",',
      '  template: "<b>{{ n() }}</b>",',
      "})",
      "export class Contador {",
      "  n = signal(0);",
      "  sumar() {",
      "    this.n.update((v) => v + 1);",
      "  }",
      "}"
    ].join("\n")
  },
  {
    id: "rust",
    lang: "Rust",
    file: "main.rs",
    words: ["rust", "cargo", "memoria", "rendimiento"],
    code: [
      "fn main() {",
      "    let v = vec![3, 1, 2];",
      "    let s: i32 = v.iter().sum();",
      '    println!("suma = {s}");',
      "}"
    ].join("\n"),
    output: ["suma = 6"]
  },
  {
    id: "python",
    lang: "Python",
    file: "analisis.py",
    words: ["python", "pandas", "datos", "script", "automatizar", "inteligencia", "modelo"],
    code: [
      "def media(v):",
      "    return sum(v) / len(v)",
      "",
      "precios = [10, 12, 11, 15]",
      'print("media:", media(precios))'
    ].join("\n"),
    output: ["media: 12.0"]
  },
  {
    id: "sql",
    lang: "SQL",
    file: "consulta.sql",
    words: ["sql", "postgres", "postgresql", "mysql", "consulta", "tabla"],
    code: [
      "SELECT pais, COUNT(*) AS total",
      "FROM usuarios",
      "WHERE activo = true",
      "GROUP BY pais",
      "ORDER BY total DESC",
      "LIMIT 5;"
    ].join("\n")
  },
  {
    id: "docker",
    lang: "Dockerfile",
    file: "Dockerfile",
    words: ["docker", "contenedor", "contenedores", "despliegue", "devops", "kubernetes"],
    code: [
      "FROM node:22-slim",
      "WORKDIR /app",
      "COPY . .",
      "RUN npm ci --omit=dev",
      "EXPOSE 3000",
      'CMD ["node", "server.js"]'
    ].join("\n")
  }
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Palabras que NUNCA bastan por sí solas (demasiado genéricas: «datos», «modelo», «script»…): solo cuentan si hay otra señal técnica. */
const WEAK = new Set(["datos", "script", "modelo", "memoria", "rendimiento", "tabla", "consulta", "api", "servidor"]);

export function snippetById(id: string): { lang: string; file: string; code: string } | undefined {
  return SNIPPETS.find((s) => s.id === id);
}

/**
 * Elige el ejemplo del catálogo que mejor encaja con el guion (solo noticias de tecnología). Una palabra «fuerte» (lenguaje, herramienta) activa;
 * las genéricas solo suman. Devuelve undefined si el guion no habla de programación.
 */
export function detectCode(text: string): CodeScene | undefined {
  const words = new Set(norm(text).match(/[a-z0-9]+/g) ?? []);
  let best: { s: Snippet; score: number; hit: string } | undefined;
  for (const s of SNIPPETS) {
    const strong = s.words.filter((w) => !WEAK.has(w) && words.has(w));
    const weak = s.words.filter((w) => WEAK.has(w) && words.has(w));
    if (!strong.length) continue;
    const score = strong.length * 3 + weak.length;
    if (!best || score > best.score) best = { s, score, hit: strong[0]! };
  }
  if (!best) return undefined;
  return {
    lang: best.s.lang,
    file: best.s.file,
    lines: best.s.code.split("\n").map((l) => (best!.s.term ? tokenizeTerm(l) : tokenizeLine(l))),
    example: true,
    term: best.s.term,
    kind: "example",
    output: best.s.output,
    trigger: best.hit
  };
}
