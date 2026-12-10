/**
 * Escena «code» de los reels técnicos: una ventana de editor con código que se escribe solo (máquina de escribir), con resaltado de sintaxis.
 *
 * Reglas (ver CLAUDE.md): la IA NO escribe código que se muestre ni que se ejecute. El código sale de un catálogo CERRADO de ejemplos cortos
 * escritos a mano en este fichero (nunca se ejecutan, solo se dibujan) y se rotula siempre «EJEMPLO ILUSTRATIVO»; el único texto que se elige
 * según el guion es QUÉ ejemplo se muestra (por palabras literales del guion), no su contenido.
 */

export type TokKind = "kw" | "str" | "num" | "com" | "fn" | "ty" | "pl";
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
  /** Siempre true: es un ejemplo del catálogo, no código de la noticia. */
  example: true;
  /** Palabra del guion que lo motivó (para la traza). */
  trigger: string;
}

interface Snippet {
  id: string;
  lang: string;
  file: string;
  /** Palabras (en minúscula, sin tildes) que lo activan en el guion. */
  words: string[];
  code: string;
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

const SNIPPETS: Snippet[] = [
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
    ].join("\n")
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
    ].join("\n")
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
    lines: best.s.code.split("\n").map(tokenizeLine),
    example: true,
    trigger: best.hit
  };
}
