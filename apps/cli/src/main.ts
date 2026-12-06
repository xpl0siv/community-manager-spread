import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { access, constants, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import readline from "node:readline/promises";
import { loadConfig, loadDotEnv } from "@cms/config";
import { Platform } from "@cms/contracts";
import {
  addAccount,
  createPool,
  getFeedSubscriptions,
  saveFeedSubscriptions,
  decideReview,
  decideVideo,
  getAccountSecrets,
  listAccounts,
  listAwaitingReview,
  listAwaitingVideo,
  migrate,
  receiveArticle,
  requestReconcile,
  setAccountEnabled,
  updateAccountCredentials
} from "@cms/database";
import { ACCOUNT_FIELDS, createPublisher } from "@cms/publishers";
import {
  creditLine,
  defaultBudget,
  downloadGif,
  checkFeeds,
  feedHealth,
  saveHealth,
  feedGroups,
  importAtlas,
  reloadCatalog,
  fetchArticle,
  fetchFeed,
  fetchIllustrations,
  httpsUrl,
  listFeeds,
  loadCatalog,
  toOpml,
  reactionQuery,
  searchGiphy,
  searchNews
} from "@cms/media-search";
import { hyperframesDoctor } from "@cms/renderer";
import { decrypt, encrypt, generateKey, parseKey } from "@cms/secrets";
import { DEMO_ARTICLE } from "./demo.js";
import { devSession } from "./dev.js";
import { selfTest } from "./selftest.js";
import { ensureDataDirs } from "@cms/storage";
import { findPythonWithEdgeTts, synthesize as ttsSynthesize } from "@cms/tts";
import { createRequire } from "node:module";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const MIGRATIONS = path.join(ROOT, "infra", "migrations");

function parseArgs(argv: string[]): { cmd: string; pos: string[]; flags: Record<string, string> } {
  const [cmd = "help", ...rest] = argv;
  const pos: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!;
    if (a.startsWith("--")) {
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) {
        flags[a.slice(2)] = next;
        i++;
      } else flags[a.slice(2)] = "true";
    } else pos.push(a);
  }
  return { cmd, pos, flags };
}

const HELP = `cms <comando>
  setup:tts [--yes]                  Instala Edge TTS (pip --user) y lo registra en .env
  init [--data-root RUTA] [--force]  Crea .env con secretos generados (no sobrescribe si existe)
  migrate                            Aplica migraciones pendientes
  doctor                             Diagnóstico completo (solo lectura)
  accounts:add-telegram --label L --chat-id ID [--skip-verify]
                                     Token por TELEGRAM_BOT_TOKEN o prompt (nunca por argumento)
  accounts:add <plataforma> --label L [--<campo> V ...]
                                     youtube|facebook|instagram|tiktok|linkedin|x|telegram. Los secretos se piden por
                                     prompt (o variable CMS_<CAMPO>, p. ej. CMS_REFRESHTOKEN); la cuenta nace DESACTIVADA
  accounts:verify <id>               Comprueba la cuenta (solo lectura, no publica nada)
  accounts:enable <id> | accounts:disable <id>
  publications:reconcile <id>        Reconcilia un trabajo UNKNOWN con la pista guardada (lo ejecuta el worker)
  accounts:list                      Lista cuentas (sin credenciales)
  demo:article                       Inserta una noticia de ejemplo
  review:list                        Noticias pendientes de aprobación
  review:approve <id> | review:reject <id>   Aprobar/rechazar el GUION (antes de generar el vídeo)
  video:list                         Vídeos generados pendientes de aprobación (antes de publicar)
  video:approve <id> | video:reject <id>   Aprobar el VÍDEO (encola la publicación) o rechazarlo
  render:bench                       Prueba varias configuraciones de render en este equipo y recomienda la más rápida
  dev [--demo] [--verbose]           Todo en UNA pantalla fija: API + workers + flujo SPREAD (n noticia real, f catálogo, d demo)
  article:add <url> | --title T --text "..." [--url U] | --file ruta.txt [--title T]
                                     Añade una noticia real (descarga y lee la URL, o usa tu texto)
  news:search "tema" | news:feed <url-rss>   Lista titulares (con resumen) de un tema o de un feed RSS/Atom
  feeds:groups | feeds:list [--group Spain|Science] [--category economy] [--lang es] [--q texto] [--all]
                                     Catálogo de ≈ 830 feeds RSS (awesome-rss-feeds, CC0) por país, tema, categoría e idioma
  n8n:init                           Crea n8n/.env con una clave de cifrado generada para el n8n propio (Docker) de Media Factory
  feeds:import-atlas [--dry-run] | feeds:sources   Importa (opcional, uso personal) el directorio Atlas Feed y muestra los catálogos cargados
  feeds:subscribe [filtros] [--report informe.json --grade A|B|C] [--limit 50] [--max-items 3] [--replace] | feeds:subscribe <id…> | feeds:subscriptions | feeds:unsubscribe <id…>|--all
                                     Elige qué feeds sondea el workflow de n8n (se guardan en la base de datos)
  feeds:check [mismos filtros] [--limit 40|all] [--deep] [--out informe.json]   Comprueba cuáles responden hoy, cuántos traen texto completo y cuán recientes son (nota A/B/C/X)
  feeds:export [mismos filtros] [--out feeds.opml]   Exporta la selección como OPML (n8n, lectores RSS…)
  ai:test | tts:test | render:test   Prueba cada pieza por separado (Ollama real / Edge TTS real / HyperFrames+FFmpeg), sin BD
  tts:samples [voz…] [--rate +5%] [--pitch -2Hz]   Genera un mp3 con cada voz (por defecto, las de España) en DATA_ROOT/tts-samples para escucharlas y elegir TTS_VOICE, TTS_RATE y TTS_PITCH
  giphy:test ["<palabra>"]            Comprueba GIPHY_API_KEY (una llamada; límite 100/hora) y descarga un sticker de prueba
  images:test "<búsqueda>"           Comprueba la búsqueda de fotos libres (licencias de IMAGE_LICENSES)`;

export async function init(flags: Record<string, string>) {
  const file = path.join(process.cwd(), ".env");
  const exists = await access(file).then(
    () => true,
    () => false
  );
  if (exists && !flags.force) {
    console.log(
      ".env ya existe: no se modifica (usa --force para regenerarlo; las credenciales cifradas existentes dejarían de descifrarse)."
    );
    return;
  }
  const pg = randomBytes(18).toString("base64url");
  const dataRoot = flags["data-root"] ?? path.join(process.cwd(), "data");
  const tpl = await readFile(path.join(ROOT, ".env.example"), "utf8");
  const set = (s: string, k: string, v: string) => s.replace(new RegExp(`^${k}=.*$`, "m"), () => `${k}=${v}`);
  let out = tpl;
  out = set(out, "API_KEY", randomBytes(32).toString("base64url"));
  out = set(out, "DATABASE_URL", `postgresql://media:${pg}@127.0.0.1:5432/media`);
  out = set(out, "DATA_ROOT", dataRoot);
  out = set(out, "CREDENTIALS_ENCRYPTION_KEY", generateKey());
  out = set(out, "POSTGRES_PASSWORD", pg);
  await writeFile(file, out, { mode: 0o600 });
  console.log(
    `.env creado. DATA_ROOT=${dataRoot}\nSiguiente: define OLLAMA_MODEL, 'docker compose up -d', 'npm run cms -- migrate'.`
  );
}

const ENV_HINT = "No se encontró .env en la carpeta actual. Ejecuta primero: npm run cms -- init";
async function hasEnvFile(): Promise<boolean> {
  return access(path.join(process.cwd(), ".env")).then(
    () => true,
    () => false
  );
}

async function tryRun(cmd: string, args: string[]): Promise<string | undefined> {
  try {
    return (await run(cmd, args, { timeout: 30_000, windowsHide: true })).stdout.trim();
  } catch {
    return undefined;
  }
}

async function findPython(): Promise<{ cmd: string; pre: string[] } | undefined> {
  const candidates: [string, string[]][] =
    process.platform === "win32"
      ? [
          ["py", ["-3"]],
          ["python", []]
        ]
      : [
          ["python3", []],
          ["python", []]
        ];
  for (const [cmd, pre] of candidates)
    if ((await tryRun(cmd, [...pre, "--version"]))?.startsWith("Python 3")) return { cmd, pre };
  return undefined;
}

async function setEnvValue(key: string, value: string): Promise<void> {
  const file = path.join(process.cwd(), ".env");
  const text = await readFile(file, "utf8");
  const re = new RegExp(`^${key}=.*$`, "m");
  await writeFile(
    file,
    re.test(text) ? text.replace(re, () => `${key}=${value}`) : `${text.replace(/\s*$/, "\n")}${key}=${value}\n`,
    { mode: 0o600 }
  );
}

/** Instala Edge TTS para el usuario actual (pip --user, sin administrador) y lo registra en .env. */
async function setupTts(flags: Record<string, string>): Promise<void> {
  if (!(await hasEnvFile())) throw new Error(ENV_HINT);
  const current = loadConfig().TTS_COMMAND;
  const already = await tryRun(current, ["--version"]);
  if (already) {
    console.log(`Edge TTS ya funciona (${current}): ${already}`);
    return;
  }
  const py = await findPython();
  if (!py)
    throw new Error("No se encontró Python 3. Instálalo desde python.org (marca «Add python.exe to PATH») y repite.");
  console.log("Se ejecutará: python -m pip install --user edge-tts");
  console.log("Aviso: Edge TTS envía el texto de los guiones al servicio online de Microsoft.");
  if (!flags.yes) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ans = (await rl.question("¿Continuar? [s/N] ")).trim().toLowerCase();
    rl.close();
    if (!["s", "si", "sí", "y", "yes"].includes(ans)) {
      console.log("Cancelado.");
      return;
    }
  }
  await run(py.cmd, [...py.pre, "-m", "pip", "install", "--user", "--upgrade", "edge-tts"], {
    timeout: 300_000,
    windowsHide: true
  });
  const scheme = process.platform === "win32" ? "nt_user" : "posix_user";
  const dir = await tryRun(py.cmd, [
    ...py.pre,
    "-c",
    `import sysconfig;print(sysconfig.get_path("scripts","${scheme}"))`
  ]);
  if (!dir) throw new Error("Instalado, pero no se pudo localizar la carpeta de scripts de Python.");
  const exe = path.join(dir, process.platform === "win32" ? "edge-tts.exe" : "edge-tts");
  const version = await tryRun(exe, ["--version"]);
  if (!version) throw new Error(`Instalado, pero no se pudo ejecutar ${exe}`);
  if (await tryRun("edge-tts", ["--version"])) {
    console.log(`Edge TTS instalado (${version}) y disponible en el PATH.`);
    return;
  }
  await setEnvValue("TTS_COMMAND", exe);
  console.log(`Edge TTS instalado (${version}). No estaba en el PATH, así que se guardó TTS_COMMAND=${exe} en .env`);
}

type Check = { name: string; ok: boolean; detail: string };
async function doctor() {
  const checks: Check[] = [];
  const add = async (name: string, fn: () => Promise<string>) => {
    try {
      checks.push({ name, ok: true, detail: await fn() });
    } catch (e) {
      checks.push({ name, ok: false, detail: (e as Error).message.split("\n")[0]! });
    }
  };
  const major = Number(process.versions.node.split(".")[0]);
  await add("Node >= 26", async () => {
    if (major < 26) throw new Error(`v${process.versions.node}`);
    return `v${process.versions.node}`;
  });
  let config: ReturnType<typeof loadConfig> | undefined;
  await add("Configuración (.env)", async () => {
    if (!(await hasEnvFile()) && !process.env.API_KEY) throw new Error(ENV_HINT);
    config = loadConfig();
    return `modo editorial: ${config.EDITORIAL_MODE}`;
  });
  if (config) {
    const c = config;
    await add("Clave de cifrado", async () => {
      parseKey(c.CREDENTIALS_ENCRYPTION_KEY);
      return "válida (32 bytes)";
    });
    await add("PostgreSQL + migraciones", async () => {
      const pool = createPool(c.DATABASE_URL);
      try {
        const done = (await pool.query("SELECT count(*)::int n FROM schema_migrations")).rows[0].n;
        return `${done} migraciones aplicadas`;
      } finally {
        await pool.end();
      }
    });
    await add("Redis", async () => {
      const { Redis } = await import("ioredis");
      const r = new Redis(c.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1, retryStrategy: () => null });
      r.on("error", () => undefined);
      try {
        await r.connect();
        return await r.ping();
      } finally {
        r.disconnect();
      }
    });
    await add("Ollama", async () => {
      if (process.env.LLM_API === "openai") {
        // llama-server (llama.cpp): /v1/models responde si hay un modelo cargado (con LLM_API_KEY si el servidor la pide)
        const r = await fetch(new URL("/v1/models", c.OLLAMA_BASE_URL), {
          headers: c.LLM_API_KEY ? { authorization: `Bearer ${c.LLM_API_KEY}` } : {},
          signal: AbortSignal.timeout(5000)
        });
        if (!r.ok) throw new Error(`llama-server respondió ${r.status}`);
        const ids = ((await r.json()) as { data?: { id: string }[] }).data?.map((m) => m.id) ?? [];
        return `llama-server en ${c.OLLAMA_BASE_URL}${ids.length ? ` · ${ids[0]}` : ""}`;
      }
      const res = await fetch(new URL("/api/tags", c.OLLAMA_BASE_URL), { signal: AbortSignal.timeout(5000) });
      const names = ((await res.json()) as { models: { name: string }[] }).models.map((m) => m.name);
      if (!c.OLLAMA_MODEL) throw new Error(`OLLAMA_MODEL vacío. Modelos instalados: ${names.join(", ") || "ninguno"}`);
      if (!names.some((n) => n === c.OLLAMA_MODEL || n === `${c.OLLAMA_MODEL}:latest`))
        throw new Error(`modelo ${c.OLLAMA_MODEL} no instalado (hay: ${names.join(", ") || "ninguno"})`);
      return `modelo ${c.OLLAMA_MODEL} disponible`;
    });
    await add("FFmpeg", async () => {
      const first = (await run(c.FFMPEG_PATH, ["-version"])).stdout.split("\n")[0]!;
      const major = Number(/version\D*(\d+)/.exec(first)?.[1] ?? 0);
      if (major && major < 5)
        throw new Error(
          `${first} es antiguo: HyperFrames desactiva su captura rápida y el render va mucho más lento. Instala uno reciente (winget install Gyan.FFmpeg) y pon FFMPEG_PATH y FFPROBE_PATH en .env con sus rutas completas`
        );
      return `${first} (${c.FFMPEG_PATH})`;
    });
    await add("FFprobe", async () => (await run(c.FFPROBE_PATH, ["-version"])).stdout.split("\n")[0]!);
    await add("Edge TTS", async () => {
      const v = await tryRun(c.TTS_COMMAND, ["--version"]);
      if (!v) throw new Error(`no se puede ejecutar "${c.TTS_COMMAND}". Instálalo con: npm run cms -- setup:tts`);
      return v;
    });
    await add("Subtítulos por palabra", async () => {
      if (!c.TTS_WORDS) return "desactivados (TTS_WORDS=false): tiempos por frase";
      const py = await findPythonWithEdgeTts(c.TTS_PYTHON || undefined);
      return py
        ? `sí (Python: ${[py.cmd, ...py.pre].join(" ")})`
        : "no: no hay Python con edge_tts; se usarán tiempos por frase (ejecuta: npm run cms -- setup:tts)";
    });
    await add("HyperFrames (versión fijada)", async () => {
      const v = (createRequire(import.meta.url)("hyperframes/package.json") as { version: string }).version;
      const d = await hyperframesDoctor(c.HYPERFRAMES_CLI);
      if (!d.ok) throw new Error(d.output.trim().split("\n").slice(-3).join(" | "));
      return `v${v}`;
    });
    await add("DATA_ROOT escribible", async () => {
      await ensureDataDirs(c.DATA_ROOT);
      await access(c.DATA_ROOT, constants.W_OK);
      return c.DATA_ROOT;
    });
    await add("Cuentas habilitadas", async () => {
      const pool = createPool(c.DATABASE_URL);
      try {
        const n = (await listAccounts(pool)).filter((a) => a.enabled).length;
        if (!n) throw new Error("ninguna: los vídeos se generan pero no se publican");
        return String(n);
      } finally {
        await pool.end();
      }
    });
  }
  for (const k of checks) console.log(`[${k.ok ? "OK" : "FAIL"}] ${k.name} - ${k.detail}`);
  const failed = checks.filter((k) => !k.ok).length;
  console.log(failed ? `\n${failed} comprobación(es) con problemas.` : "\nTodo correcto.");
  process.exitCode = failed ? 1 : 0;
}

async function readToken(): Promise<string> {
  if (process.env.TELEGRAM_BOT_TOKEN) return process.env.TELEGRAM_BOT_TOKEN;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question("Token del bot de Telegram: ")).trim();
  } finally {
    rl.close();
  }
}

async function main() {
  const { cmd, pos, flags } = parseArgs(process.argv.slice(2));
  if (cmd === "help" || cmd === "--help") {
    console.log(HELP);
    return;
  }
  loadDotEnv();
  if (cmd === "init") return init(flags);
  if (cmd === "doctor") return doctor();
  if (cmd === "setup:tts") return setupTts(flags);
  if (!(await hasEnvFile()) && !process.env.API_KEY) throw new Error(ENV_HINT);
  const config = loadConfig();
  // catálogos de feeds extra del usuario (p. ej. Atlas): se leen de DATA_ROOT/catalogs
  process.env.CMS_CATALOG_DIR ??= path.join(config.DATA_ROOT, "catalogs");
  if (cmd === "dev") return devSession(config, { root: ROOT, demo: "demo" in flags, verbose: "verbose" in flags });
  if (cmd === "ai:test" || cmd === "tts:test" || cmd === "render:test" || cmd === "render:bench")
    return selfTest(cmd, config, flags);
  const pool = createPool(config.DATABASE_URL);
  try {
    switch (cmd) {
      case "migrate": {
        const done = await migrate(pool, MIGRATIONS);
        console.log(done.length ? `Aplicadas: ${done.join(", ")}` : "Base de datos al día.");
        break;
      }
      case "accounts:add-telegram": {
        if (!flags.label || !flags["chat-id"]) throw new Error("Faltan --label y --chat-id");
        const { TelegramPublisher } = await import("@cms/publisher-telegram");
        const token = await readToken();
        const pub = new TelegramPublisher({ botToken: token, chatId: flags["chat-id"] });
        const v = await pub.validate();
        if (!v.ok) throw new Error(v.problems.join("; "));
        if (!flags["skip-verify"]) {
          await pub.connect();
          console.log(`Verificado: ${(await pub.getAccountInfo()).name}`);
        }
        const id = await addAccount(pool, {
          platform: "telegram",
          label: flags.label,
          credentials: encrypt(parseKey(config.CREDENTIALS_ENCRYPTION_KEY), JSON.stringify({ botToken: token })),
          config: { chatId: flags["chat-id"] },
          enabled: true
        });
        console.log(`Cuenta guardada (cifrada): ${id}`);
        break;
      }
      case "accounts:add": {
        const platform = Platform.safeParse(pos[0]);
        if (!platform.success) throw new Error(`Plataforma no válida. Usa: ${Platform.options.join(", ")}`);
        if (!flags.label) throw new Error("Falta --label");
        const spec = ACCOUNT_FIELDS[platform.data];
        const cfgv: Record<string, string> = {};
        for (const k of spec.config) {
          if (!flags[k]) throw new Error(`Falta --${k}`);
          cfgv[k] = flags[k]!;
        }
        const secret: Record<string, string> = {};
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        try {
          for (const k of spec.secret) {
            secret[k] = (process.env[`CMS_${k.toUpperCase()}`] ?? (await rl.question(`${k}: `))).trim();
          }
        } finally {
          rl.close();
        }
        const pub = createPublisher(platform.data, cfgv, secret);
        const v = await pub!.validate();
        if (!v.ok) throw new Error(v.problems.join("; "));
        const id = await addAccount(pool, {
          platform: platform.data,
          label: flags.label,
          credentials: encrypt(parseKey(config.CREDENTIALS_ENCRYPTION_KEY), JSON.stringify(secret)),
          config: cfgv,
          enabled: platform.data === "telegram"
        });
        console.log(
          `Cuenta guardada (cifrada): ${id}${platform.data === "telegram" ? "" : "\nNace DESACTIVADA. Compruébala con 'accounts:verify' y actívala con 'accounts:enable'."}`
        );
        break;
      }
      case "accounts:verify": {
        if (!pos[0]) throw new Error("Falta el id");
        const a = await getAccountSecrets(pool, pos[0]);
        if (!a) throw new Error("Cuenta inexistente");
        const key = parseKey(config.CREDENTIALS_ENCRYPTION_KEY);
        const creds = JSON.parse(decrypt(key, a.credentials_encrypted)) as Record<string, string>;
        const pub = createPublisher(a.platform, a.config, creds, async (patch) =>
          updateAccountCredentials(pool, a.id, (cur) => ({ ...cur, ...patch }), {
            decrypt: (b) => decrypt(key, b),
            encrypt: (s) => encrypt(key, s)
          })
        );
        if (!pub) throw new Error("Plataforma no implementada");
        const v = await pub.validate();
        if (!v.ok) throw new Error(v.problems.join("; "));
        const info = await pub.getAccountInfo();
        console.log(`OK  ${a.platform}/${a.label}: ${info.name} (${info.id})`);
        break;
      }
      case "accounts:enable":
      case "accounts:disable": {
        if (!pos[0]) throw new Error("Falta el id");
        console.log(
          (await setAccountEnabled(pool, pos[0], cmd === "accounts:enable")) ? "Hecho." : "Cuenta inexistente."
        );
        break;
      }
      case "publications:reconcile": {
        if (!pos[0]) throw new Error("Falta el id");
        const r = await requestReconcile(pool, pos[0]);
        console.log(
          r === "queued"
            ? "Encolado: el worker consultará a la plataforma."
            : r === "no_hint"
              ? "Este trabajo no guardó pista: resuélvelo a mano (POST /v1/publications/:id/resolve)."
              : "El trabajo no está en estado UNKNOWN."
        );
        break;
      }
      case "accounts:list":
        console.table(await listAccounts(pool));
        break;
      case "article:add": {
        let art: { url: string; title: string; content: string; language?: string };
        if (pos[0] && /^https?:\/\//i.test(pos[0])) {
          art = await fetchArticle(pos[0]);
          console.log(`Leída «${art.title}» (${art.content.length} caracteres)`);
        } else {
          const body = flags.file ? await readFile(flags.file, "utf8") : flags.text;
          if (!body || !flags.title)
            throw new Error(
              'Uso: article:add <url>  |  article:add --title T --text "..." [--url U]  |  article:add --file ruta.txt --title T'
            );
          art = {
            url: flags.url ?? "https://manual.local/noticia",
            title: flags.title,
            content: body,
            language: flags.lang ?? "es"
          };
        }
        const r = await receiveArticle(pool, {
          sourceId: "manual",
          externalId: art.url.slice(0, 500) + (flags.url || /^https?:/i.test(pos[0] ?? "") ? "" : `#${Date.now()}`),
          url: art.url,
          language: art.language ?? "es",
          title: art.title.slice(0, 500),
          content: art.content
        });
        console.log(
          `Artículo ${r.created ? "creado" : "duplicado"}: ${r.id}\nSigue el flujo con review:list / review:approve ${r.id}, o usa 'npm run cms -- dev' para hacerlo todo guiado.`
        );
        break;
      }
      case "news:search": {
        const q = pos.join(" ").trim();
        if (!q) throw new Error('Uso: news:search "tema"');
        const hits = await searchNews(q, { lang: flags.lang ?? "es", limit: 10 });
        if (!hits.length) {
          console.log("Sin resultados.");
          process.exitCode = 1;
          break;
        }
        hits.forEach((h, i) =>
          console.log(
            `${i + 1}. ${h.title}${h.source ? ` — ${h.source}` : ""}${h.content ? "  [texto completo]" : ""}\n   ${h.url}${h.summary ? `\n   ${h.summary.slice(0, 160)}` : ""}`
          )
        );
        console.log(
          "\nElige una y ejecuta: npm run cms -- article:add <url>   (o usa «dev» → n, que usa el resumen del RSS si la web bloquea la descarga)"
        );
        break;
      }
      case "n8n:init": {
        const file = path.join(ROOT, "n8n", ".env");
        const exists = await access(file).then(
          () => true,
          () => false
        );
        if (exists && !flags.force) {
          console.log(
            "n8n/.env ya existe: no se modifica (--force lo regenera; los datos cifrados de n8n dejarían de leerse)."
          );
          break;
        }
        const tpl = await readFile(path.join(ROOT, "n8n", ".env.example"), "utf8");
        await writeFile(
          file,
          tpl.replace(/^N8N_ENCRYPTION_KEY=.*$/m, () => `N8N_ENCRYPTION_KEY=${randomBytes(32).toString("hex")}`),
          { mode: 0o600 }
        );
        console.log(
          "Creado n8n/.env con una clave de cifrado generada (no la compartas ni la subas a git).\n\nSiguiente:\n  1) cd n8n ; docker compose up -d\n  2) docker compose run --rm n8n import:workflow --input=/import/media-factory-feeds.json\n  3) abre http://127.0.0.1:5679, crea el usuario propietario y, en Credentials, una «Header Auth» llamada «Media Factory API key» (nombre x-api-key, valor tu API_KEY)\n  4) elige feeds: npm run cms -- feeds:subscribe --group Spain --limit 10\n  5) prueba con «Disparo manual» y activa el workflow\nVer docs/n8n.md (incluye cómo permitir que el contenedor llegue a la API sin abrirla a tu red)."
        );
        break;
      }
      case "feeds:import-atlas": {
        console.log(
          "Atlas Feed (atlasfeed.saynete.com) no declara licencia de reutilización: sus datos NO se incluyen en el repositorio.\nSe descargan a tu carpeta de datos para uso personal (3 peticiones, con pausa). Para uso intensivo, pide permiso al mantenedor."
        );
        const r = await importAtlas({
          pauseMs: 2000,
          onFile: (u, n) => console.log(`  ${u.split("/").pop()}: ${n} entradas`)
        });
        const base = loadCatalog().feeds.filter((f) => f.source !== "atlas");
        const known = new Set(
          base.map((f) =>
            f.url
              .replace(/^https?:\/\/(www\.)?/, "")
              .replace(/\/$/, "")
              .toLowerCase()
          )
        );
        const dup = r.feeds.filter((f) =>
          known.has(
            f.url
              .replace(/^https?:\/\/(www\.)?/, "")
              .replace(/\/$/, "")
              .toLowerCase()
          )
        ).length;
        console.log(
          `Atlas: ${r.feeds.length} feeds únicos (${dup} ya estaban en el catálogo base) de ${r.files} archivo(s).`
        );
        if ("dry-run" in flags) {
          console.log("(--dry-run: no se guarda nada)");
          break;
        }
        const dir = process.env.CMS_CATALOG_DIR!;
        await mkdir(dir, { recursive: true });
        await writeFile(
          path.join(dir, "atlas.json"),
          JSON.stringify({
            source: "https://atlasfeed.saynete.com",
            license: "sin licencia declarada (uso personal, no redistribuir)",
            fetchedAt: r.fetchedAt,
            groupKinds: r.groupKinds,
            feeds: r.feeds
          }),
          "utf8"
        );
        console.log(
          `Guardado en ${path.join(dir, "atlas.json")}. Total del catálogo ahora: ${reloadCatalog().feeds.length} feeds.`
        );
        break;
      }
      case "feeds:sources": {
        const c = loadCatalog();
        console.log(`Base : ${c.feeds.filter((f) => f.source !== "atlas").length} feeds · ${c.source} (${c.license})`);
        for (const e of c.extras)
          console.log(
            `Extra: ${e.name} · ${e.count} feeds · licencia: ${e.license}${e.fetchedAt ? ` · descargado ${e.fetchedAt.slice(0, 10)}` : ""}`
          );
        if (!c.extras.length) console.log("Extra: ninguno (añade Atlas con `feeds:import-atlas`)");
        break;
      }
      case "feeds:subscribe":
      case "feeds:subscriptions":
      case "feeds:unsubscribe": {
        const cur = await getFeedSubscriptions(pool);
        const byId = new Map(loadCatalog().feeds.map((f) => [f.id, f]));
        if (cmd === "feeds:subscriptions") {
          console.log(
            `${cur.ids.length} suscripciones · hasta ${cur.maxItems} noticias nuevas por feed y ejecución del workflow de n8n`
          );
          for (const id of cur.ids) {
            const f = byId.get(id);
            console.log(`  ${id}  ${f ? `${f.title}  [${f.groups.join(", ")}]` : "(ya no está en el catálogo)"}`);
          }
          break;
        }
        const maxItems = flags["max-items"] ? Number(flags["max-items"]) : cur.maxItems;
        if (cmd === "feeds:unsubscribe") {
          const rm = flags.all !== undefined ? new Set(cur.ids) : new Set(pos);
          await saveFeedSubscriptions(pool, { ids: cur.ids.filter((x) => !rm.has(x)), maxItems }, "cli");
          console.log(`Quedan ${cur.ids.filter((x) => !rm.has(x)).length} suscripciones.`);
          break;
        }
        const picked = pos.length
          ? pos.filter((id) => byId.has(id))
          : listFeeds({
              onlyUsable: flags["all-grades"] === undefined,
              unchecked: flags.unchecked !== undefined,
              group: flags.group,
              category: flags.category,
              lang: flags.lang,
              q: flags.q,
              includeNonNews: flags.all !== undefined
            }).map((f) => f.id);
        if (pos.length && picked.length !== pos.length)
          throw new Error(`Ids desconocidos: ${pos.filter((id) => !byId.has(id)).join(", ")}`);
        let pool2 = picked;
        if (flags.report || flags.grade) {
          // solo feeds con calidad suficiente (A > B > C): de tu informe de feeds:check o, sin --report, de la validación incluida en el catálogo
          const rank: Record<string, number> = { A: 3, B: 2, C: 1, X: 0 },
            min = rank[(flags.grade ?? "B").toUpperCase()] ?? 2;
          const grades = flags.report
            ? new Map(
                (
                  JSON.parse(await readFile(flags.report, "utf8")) as { results: { id: string; grade?: string }[] }
                ).results.map((r) => [r.id, r.grade ?? "X"])
              )
            : feedHealth().grades;
          if (!grades.size)
            throw new Error(
              "No hay datos de calidad: ejecuta feeds:check --limit all --out informe.json y usa --report informe.json"
            );
          pool2 = picked.filter((id) => (rank[grades.get(id) ?? ""] ?? -1) >= min);
          console.log(
            `${flags.report ? `Informe ${flags.report}` : `Validación incluida (${feedHealth().checkedAt?.slice(0, 10)})`}: ${pool2.length} de ${picked.length} feeds con calidad ≥ ${(flags.grade ?? "B").toUpperCase()}.`
          );
        }
        const limited = pool2.slice(0, Number(flags.limit ?? 50));
        const ids = [...new Set([...(flags.replace !== undefined ? [] : cur.ids), ...limited])].slice(0, 200);
        if (!limited.length) throw new Error("Ningún feed coincide: usa feeds:list para ver ids y filtros");
        await saveFeedSubscriptions(pool, { ids, maxItems }, "cli");
        console.log(
          `Suscrito a ${limited.length} feeds (total ${ids.length}, máx. ${maxItems} noticias nuevas por feed y ejecución).\nEl workflow de n8n los lee de GET /v1/feeds/subscriptions. Compruébalos antes con: feeds:check --group <…>`
        );
        break;
      }
      case "feeds:groups": {
        const cat = loadCatalog();
        console.log(`Catálogo: ${cat.feeds.length} feeds · ${cat.source} (${cat.license})\n`);
        for (const kind of ["country", "topic"] as const) {
          console.log(kind === "country" ? "PAÍSES (prensa generalista)" : "TEMAS");
          console.log(
            feedGroups(flags.all !== undefined)
              .filter((g) => g.kind === kind)
              .map((g) => `  ${g.name} (${g.count})`)
              .join("\n")
          );
        }
        break;
      }
      case "feeds:list":
      case "feeds:check":
      case "feeds:export": {
        // list/export: solo los validados como utilizables (A/B); check: todos (para poder validarlos). --all-grades y --unchecked amplían el listado
        const only = cmd !== "feeds:check" && flags["all-grades"] === undefined;
        const sel = listFeeds({
          group: flags.group,
          category: flags.category,
          lang: flags.lang,
          q: (flags.q ?? pos.join(" ")) || undefined,
          includeNonNews: flags.all !== undefined,
          onlyUsable: only,
          unchecked: flags.unchecked !== undefined
        });
        if (cmd === "feeds:export") {
          const xml = toOpml(sel, flags.group ?? "Media Factory");
          if (flags.out) {
            await writeFile(flags.out, xml, "utf8");
            console.log(`${sel.length} feeds → ${flags.out}`);
          } else process.stdout.write(xml);
          break;
        }
        if (cmd === "feeds:list") {
          const hl = feedHealth().grades;
          sel.forEach((f) =>
            console.log(
              `${f.id}  ${hl.get(f.id) ?? "?"}  ${f.title}  [${f.groups.join(", ")}${f.lang ? ` · ${f.lang}` : ""}]\n    ${f.url}`
            )
          );
          console.log(`\n${sel.length} feeds`);
          break;
        }
        const limit = flags.limit === "all" || flags.limit === "0" ? sel.length : Number(flags.limit ?? 40);
        const part = sel.slice(0, limit);
        console.log(`Comprobando ${part.length} de ${sel.length} feeds (GET público, 6 en paralelo)…`);
        const res = await checkFeeds(part, {
          deep: flags.deep !== undefined,
          onResult: (r) =>
            console.log(
              `${r.ok ? "OK   " : "FALLA"} ${r.title.slice(0, 44).padEnd(44)} ${r.grade} ${r.ok ? `${r.items} entradas${r.fullText ? `, ${r.fullText} con texto completo` : ""}${r.newestDays !== undefined ? `, última hace ${r.newestDays} d` : ""}` : r.error}  (${r.ms} ms)`
            )
        });
        const ok = res.filter((r) => r.ok);
        console.log(
          `\n${ok.length}/${res.length} responden · ${ok.filter((r) => (r.fullText ?? 0) > 0).length} con texto completo en alguna entrada`
        );
        const g = (x: string) => res.filter((r) => r.grade === x).length;
        console.log(
          `Calidad: A (texto completo y activo) ${g("A")} · B (activo, con resumen) ${g("B")} · C (pocas entradas o antiguo) ${g("C")} · X (no responde) ${g("X")}`
        );
        const saved = saveHealth(res);
        if (saved)
          console.log(
            `Catálogo filtrado: a partir de ahora feeds:list, feeds:subscribe y dev solo ofrecen los feeds con nota A/B (${feedHealth().grades.size} validados; los demás se ven con --all-grades). Guardado en ${saved}`
          );
        if (flags.out) {
          await writeFile(
            flags.out,
            JSON.stringify({ checkedAt: new Date().toISOString(), results: res }, null, 1),
            "utf8"
          );
          console.log(
            `Informe guardado en ${flags.out}. Suscribe solo los buenos con: feeds:subscribe --report ${flags.out} --grade B`
          );
        }
        break;
      }
      case "news:feed": {
        if (!pos[0]) throw new Error("Uso: news:feed <url-del-feed-rss>");
        const hits = await fetchFeed(pos[0], { limit: 20 });
        hits.forEach((h, i) =>
          console.log(
            `${i + 1}. ${h.title}${h.content ? "  [texto completo]" : ""}\n   ${h.url}${h.summary ? `\n   ${h.summary.slice(0, 160)}` : ""}`
          )
        );
        break;
      }
      case "demo:article": {
        const r = await receiveArticle(pool, {
          sourceId: "demo",
          externalId: `demo-${Date.now()}`,
          url: DEMO_ARTICLE.url,
          language: DEMO_ARTICLE.language,
          title: DEMO_ARTICLE.title,
          content: DEMO_ARTICLE.content
        });
        console.log(`Artículo ${r.created ? "creado" : "duplicado"}: ${r.id}`);
        break;
      }
      case "review:list":
        console.log(JSON.stringify(await listAwaitingReview(pool), null, 2));
        break;
      case "review:approve":
      case "review:reject": {
        if (!pos[0]) throw new Error("Falta el id");
        const ok = await decideReview(pool, pos[0], cmd === "review:approve" ? "approve" : "reject", "cli");
        console.log(ok ? "Decisión registrada." : "El artículo no está pendiente de revisión.");
        break;
      }
      case "video:list":
        console.log(JSON.stringify(await listAwaitingVideo(pool), null, 2));
        break;
      case "video:approve":
      case "video:reject": {
        if (!pos[0]) throw new Error("Falta el id");
        const ok = await decideVideo(pool, pos[0], cmd === "video:approve" ? "approve" : "reject", "cli");
        console.log(
          ok
            ? cmd === "video:approve"
              ? "Vídeo aprobado: publicación encolada."
              : "Vídeo rechazado: publicaciones canceladas."
            : "El artículo no está pendiente de aprobación de vídeo."
        );
        break;
      }
      case "tts:samples": {
        const voices = pos.length
          ? pos
          : [
              "es-ES-ElviraNeural",
              "es-ES-AlvaroNeural",
              "es-ES-XimenaNeural",
              "es-ES-ArabellaMultilingualNeural",
              "es-ES-TristanMultilingualNeural",
              "es-ES-VeraNeural",
              "es-ES-AbrilNeural",
              "es-ES-DarioNeural"
            ];
        const rate = flags.rate ?? config.TTS_RATE,
          pitch = flags.pitch ?? config.TTS_PITCH;
        const text =
          "Buenas noches. El Gobierno ha aprobado este martes un plan de 250 millones de euros para ampliar la red de cercanías. Según el ministerio, el 15 % de los usuarios ya viaja cada día en tren, y las obras comenzarán en septiembre. Seguimos informando.";
        const dir = path.join(config.DATA_ROOT, "tts-samples");
        await mkdir(dir, { recursive: true });
        console.log(
          `Ritmo ${rate} · tono ${pitch} · carpeta ${dir}\n(el texto de prueba se envía al servicio de Microsoft)`
        );
        for (const v of voices) {
          const out = path.join(dir, `${v}_${rate.replace("%", "pct")}_${pitch}.mp3`);
          try {
            await ttsSynthesize({
              text,
              outPath: out,
              voice: v,
              command: config.TTS_COMMAND,
              wordTimings: false,
              rate,
              pitch
            });
            console.log(`OK    ${v}  →  ${out}`);
          } catch (e) {
            console.log(
              `FALLA ${v}: ${(e as Error).message.split("\n")[0]?.slice(0, 120)} (puede que Microsoft no la ofrezca)`
            );
          }
        }
        console.log(
          "\nEscúchalas y copia la elegida a tu .env:  TTS_VOICE=es-ES-…Neural   TTS_RATE=+5%   TTS_PITCH=-2Hz"
        );
        break;
      }
      case "giphy:test": {
        if (!config.GIPHY_API_KEY) throw new Error("GIPHY_API_KEY está vacía en .env");
        const q = pos.join(" ").trim() || reactionQuery("local", 0.1, 0);
        console.log(
          `GIPHY_ENABLED=${config.GIPHY_ENABLED} · tipo ${config.GIPHY_KIND} · clasificación ${config.GIPHY_RATING} · búsqueda «${q}»`
        );
        const found = await searchGiphy(q, {
          apiKey: config.GIPHY_API_KEY,
          kind: config.GIPHY_KIND,
          rating: config.GIPHY_RATING
        });
        if (!found.length) {
          console.log("Sin resultados.");
          process.exitCode = 1;
          break;
        }
        const g = found[0]!;
        const data = await downloadGif(g);
        console.log(
          `OK  ${found.length} resultados. Primero: ${g.width}x${g.height}, ${(data.length / 1024).toFixed(0)} KB${g.username ? `, autor ${g.username}` : ""}\n    página: ${g.pageUrl}\n    llamadas restantes esta hora (este proceso): ${defaultBudget.left}\n    Recuerda: atribución «GIF vía GIPHY» y revisa sus condiciones de uso antes de publicar.`
        );
        break;
      }
      case "images:test": {
        const q = pos.join(" ").trim();
        if (!q) throw new Error('Uso: images:test "city street"');
        console.log(`Licencias: ${config.IMAGE_LICENSES.join(", ")}  (IMAGES_ENABLED=${config.IMAGES_ENABLED})`);
        const found = await fetchIllustrations([q], {
          licenses: config.IMAGE_LICENSES,
          maxImages: 1,
          onWarn: (m) => console.log(`aviso: ${m}`)
        });
        if (!found.length) {
          console.log("Sin resultados utilizables (revisa la conexión, la búsqueda o las licencias).");
          process.exitCode = 1;
          break;
        }
        const f = found[0]!;
        console.log(
          `OK  ${(f.data.length / 1024).toFixed(0)} KB ${f.contentType}  ${f.candidate.width ?? "?"}x${f.candidate.height ?? "?"}\n    crédito: ${creditLine(f.candidate)}\n    origen:  ${f.candidate.landingUrl ?? f.candidate.url}`
        );
        break;
      }
      default:
        console.log(HELP);
        process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(`Error: ${(e as Error).message}`);
  process.exit(1);
});
