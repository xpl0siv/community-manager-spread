/**
 * Demo en vídeo de la terminal de `dev.ps1` (`cms dev`): fotogramas compuestos con el RENDERIZADOR REAL (`compose`, `header`, `statusBar`,
 * `table`, `spreadTrack`, `formatLog` de apps/cli) a partir de una sesión GUIONIZADA y SIMULADA (no se ejecutan la API, ni los workers, ni Ollama).
 * Genera docs/media/dev-terminal-demo.html con el reproductor; `record-terminal.cjs` lo graba a mp4/GIF.
 *   node --import tsx scripts/demo/terminal.mts
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  compose,
  paint,
  spreadTrack,
  statusBar,
  table,
  stripAnsi,
  type ScreenState,
  type Style
} from "../../apps/cli/src/tui.js";
import { formatLog } from "../../apps/cli/src/devlog.js";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/media/.dev-terminal.json");
const COLS = 112,
  ROWS = 30;
const st: Style = { color: true, fancy: true };
const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const dim = (s: string) => paint.dim(st, s);
const E = (s: string) => `  ${s}`;
const b = (s: string) => paint.bold(st, s);
const base = "http://127.0.0.1:3000";
const urls = `${dim("API")} ${base}  ${dim("panel")} ${base}/admin  ${dim("n8n")} http://127.0.0.1:5679  ${dim("idioma")} es`;

type Item = { name: string; ok: boolean | "wait"; detail?: string };
const items: Item[] = [
  { name: "API", ok: "wait", detail: ":3000" },
  { name: "WORKERS", ok: "wait" },
  { name: "OLLAMA", ok: "wait", detail: "qwen2.5:14b" },
  { name: "RENDER", ok: true, detail: "nativo (Rust)" }
];
const logs: string[] = [];
const S: ScreenState = { tick: 0, status: "", urls, stage: -1, panel: [], logs, prompt: "", input: "", hint: "" };
const frames: { t: number; rows: string[] }[] = [];
let clock = 0;
const snap = () => {
  S.status = statusBar(items, st, SPIN[S.tick % SPIN.length]!);
  frames.push({ t: clock, rows: compose(S, COLS, ROWS, st, SPIN) });
};
/** Avanza `sec` segundos a 10 fotogramas/s (el tick anima la cabecera, el pulso y el spinner, como en la terminal real). */
const wait = (sec: number) => {
  for (let i = 0; i < Math.round(sec * 10); i++) {
    S.tick++;
    clock += 100;
    snap();
  }
};
const log = (tag: string, o: Record<string, unknown>) => {
  const f = formatLog(tag, JSON.stringify({ level: 30, time: Date.UTC(2026, 11, 11, 9, 14, 0) + clock, ...o }), {
    color: true
  });
  if (f) logs.push(f);
};
const type = (txt: string, per = 0.07) => {
  for (const ch of txt) {
    S.input += ch;
    wait(per);
  }
};
const menu = () => {
  S.stage = -1;
  S.busy = undefined;
  S.panel = [
    "",
    E(`${b("¿Qué quieres repartir hoy?")}   ${paint.yellow(st, "modo: ")}${b("revisión humana")}`),
    "",
    E(`${paint.cyan(st, "[n]")} Noticia real       tema, URL, feed RSS o archivo .txt`),
    E(`${paint.cyan(st, "[f]")} Catálogo de feeds    solo los validados (A/B), por país y tema`),
    E(`${paint.cyan(st, "[m]")} Mis feeds           los que tienes suscritos para n8n (★)`),
    E(`${paint.cyan(st, "[t]")} Mi propio texto    escribe o pega el texto del vídeo`),
    E(`${paint.cyan(st, "[d]")} Demo               noticia de ejemplo, sin red`),
    E(`${paint.cyan(st, "[a]")} Panel /admin       se abre en el navegador`),
    E(`${paint.cyan(st, "[l]")} Pendientes         guiones y vídeos por aprobar`),
    E(
      `${paint.cyan(st, "[e]")} Entorno (.env)      ${paint.green(st, "●")} 9 activos  ${paint.dim(st, "○ 6 apagados")}`
    ),
    E(`${paint.cyan(st, "[q]")} Salir`)
  ];
  S.hint = "pulsa una tecla · Ctrl+C también sale y para todo";
  S.prompt = " Opción: ";
  S.input = "";
};

// ---- 1. arranque ----
S.panel = ["", E(dim("Arrancando API y workers…"))];
S.prompt = "";
wait(1.2);
log("api", { msg: "server listening", port: 3000 });
items[0] = { name: "API", ok: true, detail: ":3000" };
wait(0.9);
log("workers", { msg: "workers started", queues: 5 });
items[1] = { name: "WORKERS", ok: true };
wait(0.8);
log("workers", { msg: "ollama model preloaded", model: "qwen2.5:14b" });
items[2] = { name: "OLLAMA", ok: true, detail: "qwen2.5:14b" };
wait(1);
menu();
wait(2.2);

// ---- 2. catálogo de feeds (tabla ASCII) ----
type("f");
wait(0.4);
S.input = "";
S.hint = "número = elegir · > siguiente · < anterior · Enter = volver";
const feeds = [
  ["1", "A", "BBC Mundo", "es", "INT", "general", "30"],
  ["2", "A", "El País · Economía", "es", "ES", "economy", "20"],
  ["3", "A", "Expansión", "es", "ES", "economy", "25"],
  ["4", "A", "Infobae", "es", "AR", "general", "30"],
  ["5", "B", "El Economista", "es", "MX", "economy", "20"],
  ["6", "A", "Valor Econômico", "pt", "BR", "economy", "18"]
];
S.panel = [
  "",
  E(`${b("Catálogo de feeds")}  ${dim("solo validados (A/B) · página 1/70")}`),
  ...table(
    [
      { title: "#", width: 3, align: "right" },
      { title: "Nota", width: 5 },
      { title: "Feed" },
      { title: "Idioma", width: 7 },
      { title: "País", width: 5 },
      { title: "Tema", width: 9 },
      { title: "Entradas", width: 9, align: "right" }
    ],
    feeds,
    { maxWidth: COLS - 4, fancy: true, indent: "  " }
  )
];
S.prompt = " Elige número: ";
wait(2.6);
type("2", 0.25);
wait(0.5);

// ---- 3. noticia → S·P·R·E·A·D ----
S.input = "";
S.panel = [
  "",
  E(b("El País · Economía")),
  E(dim("La inflación de la eurozona se modera en noviembre y el BCE mantiene los tipos")),
  ""
];
S.stage = 0;
S.prompt = "";
log("api", { msg: "article received", id: "9f3c1a72-0000-4000-8000-000000000001" });
wait(1.2);
S.stage = 1;
S.busy = "Ollama escribe el guion (qwen2.5:14b)…";
log("workers", { msg: "editorial review started" });
wait(3.2);
log("workers", { msg: "script ready", words: 118 });
S.stage = 2;
S.busy = undefined;
S.panel = [
  "",
  E(b("Revisa el guion")),
  "",
  E("La inflación de la eurozona baja al 2,1 % en noviembre, según Eurostat."),
  E("El Banco Central Europeo mantiene los tipos de interés sin cambios."),
  E("Los analistas esperan que los precios sigan moderándose en 2027."),
  "",
  E(`${paint.cyan(st, "[a]")} aprobar   ${paint.cyan(st, "[e]")} editar   ${paint.cyan(st, "[r]")} rechazar`)
];
S.hint = "el guion no pasa a vídeo hasta que lo apruebas";
S.prompt = " Opción: ";
wait(3.2);
type("a", 0.3);
wait(0.4);
S.input = "";
S.prompt = "";
S.stage = 3;
S.busy = "Voz (Edge TTS) y vídeo (motor nativo)…";
log("workers", { msg: "tts done", voice: "es-ES-AlvaroNeural" });
wait(1.6);
log("workers", { msg: "render done", scenes: 6, ms: 4012 });
wait(1.6);
S.stage = 4;
S.busy = undefined;
S.panel = [
  "",
  E(b("Vídeo listo")),
  "",
  E(`${dim("archivo")}   data/renders/9f3c1a72.mp4   ${dim("duración")} 38 s   ${dim("escenas")} 6`),
  "",
  E(
    `${paint.cyan(st, "[v]")} abrir vídeo   ${paint.cyan(st, "[a]")} aprobar y publicar   ${paint.cyan(st, "[r]")} rechazar`
  )
];
S.hint = "nada se publica sin tu aprobación";
S.prompt = " Opción: ";
wait(3.2);
type("a", 0.3);
S.input = "";
S.prompt = "";
S.stage = 5;
S.busy = "Repartiendo a tus cuentas…";
wait(1.4);
log("workers", { msg: "published", platform: "youtube" });
wait(0.7);
log("workers", { msg: "published", platform: "tiktok" });
wait(1.4);
S.busy = undefined;
S.panel = [
  "",
  E(b("Publicado en 2 cuentas")),
  "",
  E(`${paint.green(st, "✔")} youtube   ${paint.green(st, "✔")} tiktok`),
  "",
  E(dim("Vuelve al menú con cualquier tecla"))
];
S.hint = "";
wait(2.4);
menu();
wait(2.2);
type("q", 0.3);
wait(0.8);

const html = frames.map((f) => f.rows.map((r) => stripAnsi(r).length).join(",")); // (sólo para comprobar que ninguna fila excede COLS)
if (Math.max(...html.flatMap((h) => h.split(",").map(Number))) > COLS)
  throw new Error("fila más ancha que la pantalla");
writeFileSync(out, JSON.stringify({ cols: COLS, rows: ROWS, frames: frames.map((f) => f.rows) }));
console.log("fotogramas", frames.length, "→", out);
void spreadTrack;
