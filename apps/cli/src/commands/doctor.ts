import { access, constants } from "node:fs/promises";
import { createRequire } from "node:module";
import { loadConfig, type Config } from "@cms/config";
import { createPool, listAccounts } from "@cms/database";
import { hyperframesDoctor } from "@cms/renderer";
import { parseKey } from "@cms/secrets";
import { ensureDataDirs } from "@cms/storage";
import { findPythonWithEdgeTts } from "@cms/tts";
import { ENV_HINT, hasEnvFile, run, tryRun } from "./system.js";

type Check = { name: string; ok: boolean; detail: string };
type CheckFn = () => Promise<string>;

/** Ejecuta una comprobación y la registra como OK/FAIL (solo la primera línea del error, para que el informe sea legible). */
async function record(checks: Check[], name: string, fn: CheckFn): Promise<void> {
  try {
    checks.push({ name, ok: true, detail: await fn() });
  } catch (e) {
    checks.push({ name, ok: false, detail: (e as Error).message.split("\n")[0]! });
  }
}

async function checkNode(): Promise<string> {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 26) throw new Error(`v${process.versions.node}`);
  return `v${process.versions.node}`;
}

async function checkDatabase(c: Config): Promise<string> {
  const pool = createPool(c.DATABASE_URL);
  try {
    const done = (await pool.query("SELECT count(*)::int n FROM schema_migrations")).rows[0].n;
    return `${done} migraciones aplicadas`;
  } finally {
    await pool.end();
  }
}

async function checkRedis(c: Config): Promise<string> {
  const { Redis } = await import("ioredis");
  const r = new Redis(c.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1, retryStrategy: () => null });
  r.on("error", () => undefined);
  try {
    await r.connect();
    return await r.ping();
  } finally {
    r.disconnect();
  }
}

/** llama-server (llama.cpp): /v1/models responde si hay un modelo cargado (con LLM_API_KEY si el servidor la pide). */
async function checkLlamaServer(c: Config): Promise<string> {
  const r = await fetch(new URL("/v1/models", c.OLLAMA_BASE_URL), {
    headers: c.LLM_API_KEY ? { authorization: `Bearer ${c.LLM_API_KEY}` } : {},
    signal: AbortSignal.timeout(5000)
  });
  if (!r.ok) throw new Error(`llama-server respondió ${r.status}`);
  const ids = ((await r.json()) as { data?: { id: string }[] }).data?.map((m) => m.id) ?? [];
  return `llama-server en ${c.OLLAMA_BASE_URL}${ids.length ? ` · ${ids[0]}` : ""}`;
}

async function checkOllama(c: Config): Promise<string> {
  if (process.env.LLM_API === "openai") return checkLlamaServer(c);
  const res = await fetch(new URL("/api/tags", c.OLLAMA_BASE_URL), { signal: AbortSignal.timeout(5000) });
  const names = ((await res.json()) as { models: { name: string }[] }).models.map((m) => m.name);
  if (!c.OLLAMA_MODEL) throw new Error(`OLLAMA_MODEL vacío. Modelos instalados: ${names.join(", ") || "ninguno"}`);
  if (!names.some((n) => n === c.OLLAMA_MODEL || n === `${c.OLLAMA_MODEL}:latest`))
    throw new Error(`modelo ${c.OLLAMA_MODEL} no instalado (hay: ${names.join(", ") || "ninguno"})`);
  return `modelo ${c.OLLAMA_MODEL} disponible`;
}

async function checkFfmpeg(c: Config): Promise<string> {
  const first = (await run(c.FFMPEG_PATH, ["-version"])).stdout.split("\n")[0]!;
  const major = Number(/version\D*(\d+)/.exec(first)?.[1] ?? 0);
  if (major && major < 5)
    throw new Error(
      `${first} es antiguo: HyperFrames desactiva su captura rápida y el render va mucho más lento. Instala uno reciente (winget install Gyan.FFmpeg) y pon FFMPEG_PATH y FFPROBE_PATH en .env con sus rutas completas`
    );
  return `${first} (${c.FFMPEG_PATH})`;
}

async function checkEdgeTts(c: Config): Promise<string> {
  const v = await tryRun(c.TTS_COMMAND, ["--version"]);
  if (!v) throw new Error(`no se puede ejecutar "${c.TTS_COMMAND}". Instálalo con: npm run cms -- setup:tts`);
  return v;
}

async function checkWordSubtitles(c: Config): Promise<string> {
  if (!c.TTS_WORDS) return "desactivados (TTS_WORDS=false): tiempos por frase";
  const py = await findPythonWithEdgeTts(c.TTS_PYTHON || undefined);
  return py
    ? `sí (Python: ${[py.cmd, ...py.pre].join(" ")})`
    : "no: no hay Python con edge_tts; se usarán tiempos por frase (ejecuta: npm run cms -- setup:tts)";
}

async function checkHyperframes(c: Config): Promise<string> {
  const v = (createRequire(import.meta.url)("hyperframes/package.json") as { version: string }).version;
  const d = await hyperframesDoctor(c.HYPERFRAMES_CLI);
  if (!d.ok) throw new Error(d.output.trim().split("\n").slice(-3).join(" | "));
  return `v${v}`;
}

async function checkDataRoot(c: Config): Promise<string> {
  await ensureDataDirs(c.DATA_ROOT);
  await access(c.DATA_ROOT, constants.W_OK);
  return c.DATA_ROOT;
}

async function checkEnabledAccounts(c: Config): Promise<string> {
  const pool = createPool(c.DATABASE_URL);
  try {
    const n = (await listAccounts(pool)).filter((a) => a.enabled).length;
    if (!n) throw new Error("ninguna: los vídeos se generan pero no se publican");
    return String(n);
  } finally {
    await pool.end();
  }
}

/** Diagnóstico completo (solo lectura). Termina con código 1 si alguna comprobación falla. */
export async function doctor(): Promise<void> {
  const checks: Check[] = [];
  await record(checks, "Node >= 26", checkNode);
  let config: Config | undefined;
  await record(checks, "Configuración (.env)", async () => {
    if (!(await hasEnvFile()) && !process.env.API_KEY) throw new Error(ENV_HINT);
    config = loadConfig();
    return `modo editorial: ${config.EDITORIAL_MODE}`;
  });
  if (config) {
    const c = config;
    const rest: [string, CheckFn][] = [
      [
        "Clave de cifrado",
        async () => {
          parseKey(c.CREDENTIALS_ENCRYPTION_KEY);
          return "válida (32 bytes)";
        }
      ],
      ["PostgreSQL + migraciones", () => checkDatabase(c)],
      ["Redis", () => checkRedis(c)],
      ["Ollama", () => checkOllama(c)],
      ["FFmpeg", () => checkFfmpeg(c)],
      ["FFprobe", async () => (await run(c.FFPROBE_PATH, ["-version"])).stdout.split("\n")[0]!],
      ["Edge TTS", () => checkEdgeTts(c)],
      ["Subtítulos por palabra", () => checkWordSubtitles(c)],
      ["HyperFrames (versión fijada)", () => checkHyperframes(c)],
      ["DATA_ROOT escribible", () => checkDataRoot(c)],
      ["Cuentas habilitadas", () => checkEnabledAccounts(c)]
    ];
    // en orden y de uno en uno: el informe sale en el mismo orden que la lista
    for (const [name, fn] of rest) await record(checks, name, fn);
  }
  for (const k of checks) console.log(`[${k.ok ? "OK" : "FAIL"}] ${k.name} - ${k.detail}`);
  const failed = checks.filter((k) => !k.ok).length;
  console.log(failed ? `\n${failed} comprobación(es) con problemas.` : "\nTodo correcto.");
  process.exitCode = failed ? 1 : 0;
}
