import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import type { Config } from "@cms/config";
import { DEMO_ARTICLE } from "./demo.js";
import { formatLog } from "./devlog.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface DevOptions { root: string; noDemo?: boolean; verbose?: boolean }

/** Una sola terminal: arranca API y workers, muestra sus logs formateados y guía la demo (guion → vídeo → aprobación). */
export async function devSession(config: Config, o: DevOptions): Promise<void> {
  const tsx = path.join(o.root, "node_modules", "tsx", "dist", "cli.mjs");
  const base = `http://127.0.0.1:${config.API_PORT}`;
  const headers = { "x-api-key": config.API_KEY, "content-type": "application/json" };
  const color = !!process.stdout.isTTY;
  const children: ChildProcess[] = [];
  let quitting = false;

  const out = (s: string) => process.stdout.write(`${s}\n`);
  const say = (s: string) => out(`\x1b[1m${s}\x1b[0m`);
  const pipeLogs = (tag: string, child: ChildProcess) => {
    for (const stream of [child.stdout, child.stderr]) {
      if (!stream) continue;
      const rl = readline.createInterface({ input: stream });
      rl.on("line", (l) => { const f = formatLog(tag, l, { color, verbose: o.verbose }); if (f) out(f); });
    }
    child.on("exit", (code) => { if (!quitting) out(`\x1b[31m${tag} terminó (código ${code}). Cierra con Ctrl+C y revisa el error de arriba.\x1b[0m`); });
  };
  const start = (tag: string, script: string) => {
    const c = spawn(process.execPath, [tsx, path.join(o.root, script)], { cwd: o.root, env: { ...process.env, FORCE_COLOR: "0" }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    children.push(c); pipeLogs(tag, c); return c;
  };
  const stopAll = () => { quitting = true; for (const c of children) { try { c.kill(); } catch { /* ya terminó */ } } };
  process.on("SIGINT", () => { stopAll(); process.exit(0); });
  process.on("SIGTERM", () => { stopAll(); process.exit(0); });

  const api = async (p: string, init?: RequestInit) => {
    const r = await fetch(`${base}${p}`, { ...init, headers: { ...headers, ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(15_000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${p}: ${(j as { error?: string }).error ?? r.status}`);
    return j as any;
  };
  const healthy = async () => { try { return (await fetch(`${base}/health`, { signal: AbortSignal.timeout(2000) })).ok; } catch { return false; } };

  say("Media Factory · modo desarrollo (una sola terminal)");
  if (await healthy()) out(`La API ya está en marcha en el puerto ${config.API_PORT}: se reutiliza.`);
  else start("api", "apps/api/src/main.ts");
  start("workers", "apps/workers/src/main.ts");
  for (let i = 0; i < 90 && !(await healthy()); i++) await sleep(1000);
  if (!(await healthy())) { stopAll(); throw new Error("La API no respondió en 90 s: mira el error de arriba."); }
  out(`API lista en ${base}  ·  panel: ${base}/admin  ·  modo editorial: ${config.EDITORIAL_MODE}`);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q: string) => new Promise<string>((res) => rl.question(q, res));
  const yes = async (q: string) => /^(s|si|sí|y|yes)$/i.test((await ask(`${q} [s/N]: `)).trim());
  const open = (target: string) => {
    const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", target]] as const : process.platform === "darwin" ? ["open", [target]] as const : ["xdg-open", [target]] as const;
    try { spawn(cmd[0], [...cmd[1]], { detached: true, stdio: "ignore", windowsHide: true }).unref(); } catch { /* sin navegador */ }
  };

  const waitStatus = async (id: string, until: string[], maxSec: number, dots = true): Promise<string> => {
    const end = Date.now() + maxSec * 1000;
    while (Date.now() < end) {
      const a = await api(`/v1/articles/${id}`);
      if (until.includes(a.status) || a.status === "FAILED") { if (a.status === "FAILED") throw new Error(`La noticia falló: ${a.error ?? "sin detalle"}`); return a.status; }
      if (dots) process.stdout.write("");
      await sleep(1500);
    }
    throw new Error(`Tiempo agotado esperando ${until.join("/")}`);
  };

  const demo = async () => {
    say("\n▶ Demo: insertando una noticia de ejemplo");
    const r = await api("/v1/articles", { method: "POST", body: JSON.stringify({ sourceId: "demo", externalId: `demo-${Date.now()}`, url: DEMO_ARTICLE.url, title: DEMO_ARTICLE.title, content: DEMO_ARTICLE.content, language: DEMO_ARTICLE.language }) });
    const id: string = r.id;
    out(`  id ${id.slice(0, 8)} · esperando al análisis de Ollama (máx. 300 s)…`);
    const st = await waitStatus(id, ["AWAITING_REVIEW", "APPROVED", "RENDERING", "AWAITING_VIDEO_REVIEW", "RENDERED"], 300);
    if (st === "AWAITING_REVIEW") {
      const item = (await api("/v1/review")).items.find((x: { id: string }) => x.id === id);
      say(`\n  Título: ${item?.title}`);
      out(`  Guion : ${item?.analysis?.script}`);
      if (item?.needs_human_review) out(`  ⚠ Revisión recomendada: ${(item.analysis?.reviewReasons ?? []).join(" · ")}`);
      if (!(await yes("\n  ¿Aprobar el guion y generar el vídeo?"))) { out("  No aprobado. Puedes decidirlo luego en el panel."); return; }
      await api(`/v1/articles/${id}/decision`, { method: "POST", body: JSON.stringify({ decision: "approve", decidedBy: "dev" }) });
    }
    out("  Generando voz y vídeo (máx. 600 s)…");
    const st2 = await waitStatus(id, ["AWAITING_VIDEO_REVIEW", "RENDERED"], 600);
    const file = path.join(config.DATA_ROOT, "renders", `${id}.mp4`);
    say(`\n  ✔ Vídeo listo: ${file}`);
    open(file);
    if (st2 === "AWAITING_VIDEO_REVIEW") {
      if (await yes("  ¿Aprobar el vídeo para publicar?")) { await api(`/v1/articles/${id}/video-decision`, { method: "POST", body: JSON.stringify({ decision: "approve", decidedBy: "dev" }) }); out("  Aprobado: se encola la publicación en las cuentas habilitadas."); }
      else { await api(`/v1/articles/${id}/video-decision`, { method: "POST", body: JSON.stringify({ decision: "reject", decidedBy: "dev" }) }); out("  Rechazado."); }
    }
  };

  const help = () => out("\n\x1b[2m  d = otra demo · a = abrir el panel · l = pendientes · v = más/menos logs · q = salir\x1b[0m");
  if (!o.noDemo) { try { await demo(); } catch (e) { out(`\x1b[31m  Demo: ${(e as Error).message}\x1b[0m`); } }
  help();
  let verbose = !!o.verbose;
  rl.setPrompt("> ");
  rl.prompt();
  await new Promise<void>((resolve) => {
    rl.on("line", async (line) => {
      const k = line.trim().toLowerCase();
      try {
        if (k === "q" || k === "salir") return resolve();
        if (k === "d") await demo();
        else if (k === "a") open(`${base}/admin`);
        else if (k === "l") { const [s, v] = await Promise.all([api("/v1/review"), api("/v1/review/videos")]); out(`  Guiones pendientes: ${s.items.length} · vídeos pendientes: ${v.items.length}`); }
        else if (k === "v") { verbose = !verbose; out(`  Logs ${verbose ? "detallados" : "resumidos"} (aplica a los procesos nuevos)`); }
        else if (k) help();
      } catch (e) { out(`\x1b[31m  ${(e as Error).message}\x1b[0m`); }
      rl.prompt();
    });
    rl.on("close", () => resolve());
  });
  stopAll();
  out("Hasta luego.");
}
