import type { Config } from "@cms/config";
import { languageName } from "@cms/ai";
import { nativeBinary } from "@cms/renderer";
import { statusBar, paint } from "../tui.js";
import type { DevCtx } from "./context.js";
import { healthy, ping } from "./http.js";
import { probeCmd, startChild, stopAll } from "./process.js";
import { bold, dim, modeLine, okMark } from "./ui.js";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Piezas que muestra la barra de estado: `wait` hasta que se comprueban. */
export interface StatusItem {
  name: string;
  ok: boolean | "wait";
  detail?: string;
}

/** Motor de render efectivo, tal y como se enseña en el arranque. */
function renderEngine(config: Config): string {
  if (config.RENDER_ENGINE === "hyperframes") return "hyperframes";
  if (nativeBinary()) return "nativo (Rust)";
  return config.RENDER_ENGINE === "auto" ? "hyperframes (sin binario nativo)" : "NATIVO SIN BINARIO";
}

function statusItems(config: Config, engine: string): StatusItem[] {
  return [
    { name: "API", ok: "wait", detail: `:${config.API_PORT}` },
    { name: "WORKERS", ok: "wait" },
    { name: "OLLAMA", ok: "wait", detail: config.OLLAMA_MODEL },
    { name: "RENDER", ok: !engine.startsWith("NATIVO"), detail: engine }
  ];
}

/** Arranca la pantalla y repinta la barra de estado cada 200 ms (el temporizador no mantiene vivo el proceso). */
function startStatusLoop(ctx: DevCtx, items: StatusItem[]): NodeJS.Timeout {
  const refresh = () =>
    ctx.ui.set({
      status: statusBar(items, ctx.st, ctx.ui.spin),
      urls: `${dim(ctx, "API")} ${ctx.base}  ${dim(ctx, "panel")} ${ctx.base}/admin  ${dim(ctx, "n8n")} http://127.0.0.1:5679  ${dim(ctx, "idioma")} ${ctx.lang}`
    });
  const timer = setInterval(refresh, 200);
  timer.unref();
  ctx.ui.start();
  refresh();
  return timer;
}

/** Sondas rápidas para el resumen de funciones (no bloquean el arranque más de ~4 s). */
function startProbes(ctx: DevCtx): Promise<unknown> {
  const { config, probes } = ctx;
  probes.nativeBinary = !!nativeBinary();
  return Promise.all([
    probeCmd(config.FFMPEG_PATH, ["-version"]).then((r) => {
      probes.ffmpeg = r;
    }),
    probeCmd(config.TTS_COMMAND, ["--version"]).then((r) => {
      probes.tts = r;
    }),
    ping("http://127.0.0.1:5679/healthz").then((r) => {
      probes.n8n = r;
    })
  ]);
}

function showLoading(ctx: DevCtx, steps: string[], extra?: string): void {
  ctx.ui.panel([
    "",
    `  ${bold(ctx, "Arrancando")}  ${modeLine(ctx)}`,
    "",
    ...steps.map((s) => `  ${s}`),
    ...(extra ? [`  ${paint.cyan(ctx.st, ctx.ui.spin)} ${extra}`] : [])
  ]);
}

/** Pregunta a Ollama (o a llama-server) si responde; anota el resultado en la barra y en los pasos. */
function pingLlm(ctx: DevCtx, items: StatusItem[], steps: string[]): Promise<void> {
  const { config, st } = ctx;
  const openai = process.env.LLM_API === "openai";
  const headers = openai && config.LLM_API_KEY ? { authorization: `Bearer ${config.LLM_API_KEY}` } : undefined;
  return ping(`${config.OLLAMA_BASE_URL}${openai ? "/v1/models" : "/api/tags"}`, headers).then((r) => {
    items[2]!.ok = r;
    steps.push(
      r
        ? `${paint.green(st, okMark(ctx))} Ollama ${config.OLLAMA_BASE_URL} · ${config.OLLAMA_MODEL}`
        : `${paint.yellow(st, "⚠")} Ollama no responde en ${config.OLLAMA_BASE_URL} (abre la app de Ollama)`
    );
  });
}

/** Espera hasta 45 s a que la API conteste; si no, para los hijos y falla con una pista. */
async function waitForApi(ctx: DevCtx, steps: string[]): Promise<void> {
  for (let i = 0; i < 90 && !(await healthy(ctx)); i++) {
    showLoading(ctx, steps, "Arrancando la API…");
    await sleep(500);
  }
  if (!(await healthy(ctx))) {
    ctx.ui.stop();
    stopAll(ctx);
    throw new Error("La API no respondió en 45 s: mira el error de los registros (ejecuta con --verbose).");
  }
}

/**
 * Una API ya en marcha (p. ej. el contenedor de docker-compose.full.yml en el mismo puerto) puede usar OTRA API_KEY:
 * se avisa antes de fallar en cada paso.
 */
async function assertApiKeyAccepted(ctx: DevCtx): Promise<void> {
  const { config } = ctx;
  const authOk = await fetch(`${ctx.base}/v1/review`, {
    headers: { "x-api-key": config.API_KEY },
    signal: AbortSignal.timeout(5000)
  }).then(
    (r) => r.status !== 401,
    () => true
  );
  if (authOk) return;
  ctx.ui.stop();
  stopAll(ctx);
  throw new Error(
    `La API del puerto ${config.API_PORT} rechaza la API_KEY de tu .env (otra clave). Suele ser el stack de Docker (docker-compose.full.yml) usando el mismo puerto: páralo con «docker compose -f docker-compose.full.yml --env-file docker.env down», o cambia API_PORT en .env. Si prefieres el stack Docker, no uses dev: abre http://127.0.0.1:${config.API_PORT}/admin con la API_KEY de docker.env.`
  );
}

/**
 * Arranque con progreso: pinta la pantalla, lanza API y workers, espera a que todo responda y deja el resumen listo.
 * Devuelve el temporizador de la barra de estado para que el llamador lo pare al salir.
 */
export async function bootDev(ctx: DevCtx): Promise<NodeJS.Timeout> {
  const { config, st } = ctx;
  const engine = renderEngine(config);
  const items = statusItems(config, engine);
  const timer = startStatusLoop(ctx, items);
  const probing = startProbes(ctx);
  const steps: string[] = [];
  if (await healthy(ctx)) steps.push(`${paint.green(st, okMark(ctx))} API ya en marcha (se reutiliza)`);
  else startChild(ctx, "api", "apps/api/src/main.ts");
  startChild(ctx, "workers", "apps/workers/src/main.ts");
  items[1]!.ok = true;
  const ollama = pingLlm(ctx, items, steps);
  await waitForApi(ctx, steps);
  await assertApiKeyAccepted(ctx);
  items[0]!.ok = true;
  await ollama;
  await probing;
  ctx.probes.ollama = items[2]!.ok === true;
  steps.unshift(`${paint.green(st, okMark(ctx))} API lista en ${ctx.base}`);
  steps.push(
    `${paint.green(st, okMark(ctx))} Render: ${engine}`,
    `${paint.green(st, okMark(ctx))} Publicaciones en ${bold(ctx, languageName(ctx.lang))} (${ctx.lang}); si la fuente está en otro idioma, Ollama la traduce`
  );
  showLoading(ctx, steps);
  await sleep(600);
  return timer;
}
