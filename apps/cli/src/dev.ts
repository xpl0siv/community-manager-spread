import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import type { Config } from "@cms/config";
import { readFile } from "node:fs/promises";
import { articleFromHit, feedGroups, fetchArticle, fetchFeed, httpsUrl, listFeeds, searchNews, type CatalogFeed, type NewsHit } from "@cms/media-search";
import { BANNER_NARROW, BANNER_WIDE } from "./banner.js";
import { DEMO_ARTICLE } from "./demo.js";
import { formatLog } from "./devlog.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface DevOptions { root: string; demo?: boolean; verbose?: boolean }

/** Una sola terminal: arranca API y workers, muestra sus logs formateados y guía la demo (guion → vídeo → aprobación). */
export async function devSession(config: Config, o: DevOptions): Promise<void> {
  const base = `http://127.0.0.1:${config.API_PORT}`;
  const headers = { "x-api-key": config.API_KEY, "content-type": "application/json" };
  const color = !!process.stdout.isTTY;
  const children: ChildProcess[] = [];
  let quitting = false;

  // indicador de progreso: braille en terminales modernas, ASCII en la consola clásica de Windows
  const fancy = process.platform !== "win32" || !!process.env.WT_SESSION || !!process.env.TERM_PROGRAM;
  const FRAMES = fancy ? ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] : ["|", "/", "-", "\\"];
  let spin: { label: string; t0: number; i: number; timer: NodeJS.Timeout } | undefined;
  const draw = () => { if (!spin || !color) return; const s = Math.round((Date.now() - spin.t0) / 1000); process.stdout.write(`\r\x1b[2K\x1b[36m${FRAMES[spin.i++ % FRAMES.length]}\x1b[0m ${spin.label} \x1b[2m(${s} s)\x1b[0m`); };
  const out = (s: string) => { if (spin && color) process.stdout.write("\r\x1b[2K"); process.stdout.write(`${s}\n`); draw(); };
  const spinStart = (label: string) => { spinStop(); spin = { label, t0: Date.now(), i: 0, timer: setInterval(draw, 90) }; if (!color) process.stdout.write(`  ${label}…\n`); draw(); };
  const spinStop = (done?: string) => { if (!spin) return; clearInterval(spin.timer); const s = spin; spin = undefined; if (color) process.stdout.write("\r\x1b[2K"); if (done) process.stdout.write(`\x1b[32m✔\x1b[0m ${done} \x1b[2m(${Math.round((Date.now() - s.t0) / 1000)} s)\x1b[0m\n`); };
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
    // `--import tsx` ejecuta el programa en ESTE proceso hijo (con `tsx cli.mjs` habría un nieto que sobrevive al cierre)
    const c = spawn(process.execPath, ["--import", "tsx", path.join(o.root, script)], { cwd: o.root, env: { ...process.env, FORCE_COLOR: "0" }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    children.push(c); pipeLogs(tag, c); return c;
  };
  const stopAll = () => {
    quitting = true;
    for (const c of children) {
      try {
        if (process.platform === "win32" && c.pid) spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); // mata también a los nietos
        else c.kill("SIGTERM");
      } catch { /* ya terminó */ }
    }
  };
  process.on("SIGINT", () => { stopAll(); process.exit(0); });
  process.on("SIGTERM", () => { stopAll(); process.exit(0); });

  const api = async (p: string, init?: RequestInit) => {
    const r = await fetch(`${base}${p}`, { ...init, headers: { ...headers, ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(15_000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${p}: ${(j as { error?: string }).error ?? r.status}`);
    return j as any;
  };
  const healthy = async () => { try { return (await fetch(`${base}/health`, { signal: AbortSignal.timeout(2000) })).ok; } catch { return false; } };

  const cols = process.stdout.columns ?? 100;
  const art = cols >= 95 ? BANNER_WIDE : cols >= 56 ? BANNER_NARROW : [];
  const grad = [36, 36, 36, 36, 35, 35, 35, 35, 95, 95, 95, 95];
  out("");
  if (art.length && color) art.forEach((l, i) => out(`\x1b[1;${grad[Math.min(i, grad.length - 1)]}m${l}\x1b[0m`));
  else say("COMMUNITY MANAGER SPREAD");
  out(`\x1b[2m  Noticias → IA local → vídeo → redes · modo desarrollo en una sola terminal\x1b[0m\n`);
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

  const waitStatus = async (id: string, until: string[], maxSec: number, label: string): Promise<string> => {
    const end = Date.now() + maxSec * 1000;
    spinStart(label);
    try {
    while (Date.now() < end) {
      const a = await api(`/v1/articles/${id}`);
      if (until.includes(a.status) || a.status === "FAILED") { if (a.status === "FAILED") throw new Error(`La noticia falló: ${a.error ?? "sin detalle"}`); spinStop(label.replace(/…$/, "")); return a.status; }
      await sleep(1500);
    }
    throw new Error(`Tiempo agotado esperando ${until.join("/")}`);
    } finally { spinStop(); }
  };

  /** Guion → aprobación → voz y vídeo → aprobación, para una noticia ya insertada. */
  const pipeline = async (id: string) => {
    out(`  id ${id.slice(0, 8)}`);
    const st = await waitStatus(id, ["AWAITING_REVIEW", "APPROVED", "RENDERING", "AWAITING_VIDEO_REVIEW", "RENDERED"], 300, "Analizando la noticia con Ollama…");
    if (st === "AWAITING_REVIEW") {
      const item = (await api("/v1/review")).items.find((x: { id: string }) => x.id === id);
      say(`\n  Título: ${item?.title}`);
      out(`  Guion : ${item?.analysis?.script}`);
      if (item?.needs_human_review) out(`  ⚠ Revisión recomendada: ${(item.analysis?.reviewReasons ?? []).join(" · ")}`);
      for (const n of item?.analysis?.notes ?? []) out(`  \x1b[2mℹ ${n}\x1b[0m`);
      if (!(await yes("\n  ¿Aprobar el guion y generar el vídeo?"))) { out("  No aprobado. Puedes decidirlo luego en el panel."); return; }
      await api(`/v1/articles/${id}/decision`, { method: "POST", body: JSON.stringify({ decision: "approve", decidedBy: "dev" }) });
    }
    const st2 = await waitStatus(id, ["AWAITING_VIDEO_REVIEW", "RENDERED"], 600, "Generando voz y vídeo…");
    const file = path.join(config.DATA_ROOT, "renders", `${id}.mp4`);
    say(`\n  ✔ Vídeo listo: ${file}`);
    open(file);
    if (st2 === "AWAITING_VIDEO_REVIEW") {
      if (await yes("  ¿Aprobar el vídeo para publicar?")) { await api(`/v1/articles/${id}/video-decision`, { method: "POST", body: JSON.stringify({ decision: "approve", decidedBy: "dev" }) }); out("  Aprobado: se encola la publicación en las cuentas habilitadas."); }
      else { await api(`/v1/articles/${id}/video-decision`, { method: "POST", body: JSON.stringify({ decision: "reject", decidedBy: "dev" }) }); out("  Rechazado."); }
    }
  };
  const ingest = async (a: { url: string; title: string; content: string; language?: string; sourceId: string; externalId: string }) => {
    const r = await api("/v1/articles", { method: "POST", body: JSON.stringify({ sourceId: a.sourceId, externalId: a.externalId, url: a.url, title: a.title.slice(0, 500), content: a.content, language: a.language }) });
    if (r.status === "duplicate") out("  (esa noticia ya se había recibido: se reutiliza)");
    return r.id as string;
  };
  const demo = async () => {
    say("\n▶ Demo: noticia de ejemplo");
    await pipeline(await ingest({ ...DEMO_ARTICLE, sourceId: "demo", externalId: `demo-${Date.now()}` }));
  };
  const pickHit = async (hits: NewsHit[]): Promise<NewsHit | undefined> => {
    hits.forEach((h, i) => out(`  ${i + 1}. ${h.title}${h.source ? `  \x1b[2m— ${h.source}\x1b[0m` : ""}${h.content ? "  \x1b[32m[texto completo]\x1b[0m" : ""}`));
    const n = Number((await ask("  Número de la noticia (vacío = cancelar): ")).trim());
    return Number.isInteger(n) && n >= 1 && n <= hits.length ? hits[n - 1] : undefined;
  };
  const confirmAndRun = async (art: { url: string; title: string; content: string; language?: string; siteName?: string; limited?: boolean; reason?: string }) => {
    out(`  «${art.title}»${art.siteName ? ` — ${art.siteName}` : ""} · ${art.content.length} caracteres`);
    if (art.limited) out(`  \x1b[33m⚠ Fuente limitada: la web no se pudo leer (${art.reason}); solo hay el resumen del RSS. El vídeo será corto y conviene revisar el guion.\x1b[0m`);
    out("  Usa solo fuentes que te permitan reutilizar su contenido; el vídeo cita la fuente en el pie.");
    if (!(await yes("  ¿Crear el vídeo con esta noticia?"))) return;
    await pipeline(await ingest({ url: art.url, title: art.title, content: art.content, language: art.language, sourceId: "manual", externalId: art.url.slice(0, 500) }));
  };
  /** Navegador del catálogo de ≈ 830 feeds: elige un país/tema (o escribe texto para buscar), un feed y luego una noticia. */
  const browseCatalog = async () => {
    const groups = feedGroups();
    out("\n  PAÍSES: " + groups.filter((g) => g.kind === "country").map((g, i) => `${g.name} (${g.count})`).join(" · "));
    out("  TEMAS : " + groups.filter((g) => g.kind === "topic").map((g) => `${g.name} (${g.count})`).join(" · "));
    const q = (await ask("  Escribe un país o tema (o una palabra a buscar, p. ej. «economía»; vacío = cancelar): ")).trim();
    if (!q) return;
    let feeds: CatalogFeed[] = listFeeds({ group: q });
    if (!feeds.length) feeds = listFeeds({ q });
    if (!feeds.length) { out("  Sin feeds para esa búsqueda."); return; }
    const shown = feeds.slice(0, 40);
    shown.forEach((f, i) => out(`  ${String(i + 1).padStart(2)}. ${f.title}${f.lang ? `  \x1b[2m[${f.lang}]\x1b[0m` : ""}`));
    if (feeds.length > shown.length) out(`  … y ${feeds.length - shown.length} más (afina la búsqueda)`);
    const n = Number((await ask("  Número del feed (vacío = cancelar): ")).trim());
    if (!Number.isInteger(n) || n < 1 || n > shown.length) return;
    spinStart("Leyendo el feed…");
    const hits = await fetchFeed(httpsUrl(shown[n - 1]!.url), { limit: 15 }).finally(() => spinStop());
    if (!hits.length) { out("  El feed no tiene entradas (puede haber cambiado: prueba otro)."); return; }
    const h = await pickHit(hits); if (!h) return;
    spinStart("Leyendo la noticia…");
    const art = await articleFromHit(h).finally(() => spinStop());
    return confirmAndRun(art);
  };
  /** Noticia real: un tema, la URL de una noticia, la URL de un feed RSS/Atom, o un archivo de texto. */
  const real = async () => {
    say("\n▶ Noticia real");
    out("  Escribe un TEMA (busca titulares), la URL de una NOTICIA o de un FEED RSS/Atom, la ruta de un .txt, o «f» para navegar el catálogo de feeds por país/tema.");
    const q = (await ask("  > ")).trim().replace(/^["']|["']$/g, "");
    if (!q) return;
    if (q.toLowerCase() === "f" || q.toLowerCase() === "feeds") return browseCatalog();
    if (!/^https?:\/\//i.test(q) && /\.(txt|md)$/i.test(q)) {
      const content = await readFile(q, "utf8");
      const title = (await ask("  Titular de la noticia: ")).trim();
      if (!title) return;
      return confirmAndRun({ url: "https://manual.local/" + Date.now(), title, content, language: "es" });
    }
    if (!/^https?:\/\//i.test(q)) {
      spinStart(`Buscando noticias sobre «${q}»…`);
      const hits = await searchNews(q, { lang: "es", limit: 8 }).finally(() => spinStop());
      if (!hits.length) { out("  Sin resultados. Prueba con otras palabras o pega la URL de un feed."); return; }
      const h = await pickHit(hits); if (!h) return;
      spinStart("Leyendo la noticia…");
      const art = await articleFromHit(h).finally(() => spinStop());
      return confirmAndRun(art);
    }
    if (/(rss|atom|feed|\.xml)/i.test(new URL(q).pathname + new URL(q).search)) {
      spinStart("Leyendo el feed…");
      const hits = await fetchFeed(q, { limit: 15 }).finally(() => spinStop());
      if (!hits.length) { out("  El feed no tiene entradas."); return; }
      const h = await pickHit(hits); if (!h) return;
      spinStart("Leyendo la noticia…");
      const art = await articleFromHit(h).finally(() => spinStop());
      return confirmAndRun(art);
    }
    spinStart("Descargando y leyendo la noticia…");
    let art: Awaited<ReturnType<typeof fetchArticle>> | undefined; let err = "";
    try { art = await fetchArticle(q); } catch (e) { err = (e as Error).message; } finally { spinStop(); }
    if (!art) {
      out(`  \x1b[33mNo se pudo leer la página: ${err}\x1b[0m`);
      out("  Alternativas: busca la noticia por tema (te da el resumen del RSS), usa el feed RSS del medio, o guarda su texto en un .txt y escribe aquí la ruta.");
      return;
    }
    return confirmAndRun(art);
  };

  const help = () => out("\n\x1b[1m  ¿Qué quieres hacer?\x1b[0m\x1b[2m  (escribe la letra y pulsa Enter)\n  n = noticia real (URL o tema) · d = demo · a = abrir el panel · l = pendientes · v = más/menos logs · q = salir\x1b[0m");
  if (o.demo) { try { await demo(); } catch (e) { out(`\x1b[31m  Demo: ${(e as Error).message}\x1b[0m`); } }
  help();
  let verbose = !!o.verbose;
  rl.setPrompt("> ");
  rl.prompt();
  await new Promise<void>((resolve) => {
    rl.on("line", async (line) => {
      const k = line.trim().toLowerCase();
      try {
        if (k === "q" || k === "salir") return resolve();
        if (k === "n") await real();
        else if (k === "d") await demo();
        else if (k === "a") open(`${base}/admin`);
        else if (k === "l") { const [s, v] = await Promise.all([api("/v1/review"), api("/v1/review/videos")]); out(`  Guiones pendientes: ${s.items.length} · vídeos pendientes: ${v.items.length}`); }
        else if (k === "v") { verbose = !verbose; out(`  Logs ${verbose ? "detallados" : "resumidos"} (aplica a los procesos nuevos)`); }
        else if (k) help();
      } catch (e) { out(`\x1b[31m  ${(e as Error).message}\x1b[0m`); }
      rl.prompt();
    });
    rl.on("close", () => resolve());
  });
  spinStop();
  stopAll();
  out("Hasta luego.");
  rl.close();
  // salida explícita: no deben quedar temporizadores, lectores de stdin ni tuberías de los hijos reteniendo el proceso
  setTimeout(() => process.exit(0), 300).unref();
  process.exit(0);
}
