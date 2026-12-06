import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import type { Config } from "@cms/config";
import { languageName, needsTranslation } from "@cms/ai";
import { nativeBinary } from "@cms/renderer";
import { readFile } from "node:fs/promises";
import {
  articleFromHit,
  feedGroups,
  feedHealth,
  fetchArticle,
  fetchFeed,
  httpsUrl,
  listFeeds,
  searchNews,
  type CatalogFeed,
  type NewsHit
} from "@cms/media-search";
import { DEMO_ARTICLE } from "./demo.js";
import { features, ICON, STATE_LABEL, summary, type FeatureState, type Probes } from "./features.js";
import { formatLog } from "./devlog.js";
import { Screen } from "./screen.js";
import { paint, stageOf, statusBar, table, wrap, type StageIndex } from "./tui.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface DevOptions {
  root: string;
  demo?: boolean;
  verbose?: boolean;
}

/**
 * Una sola terminal de posición fija: arranca API y workers, muestra sus logs formateados en una franja y guía el flujo SPREAD
 * (Source → Plan → Review → Encode → Approve → Distribute). Cada decisión se pinta en el mismo sitio: no hay scroll.
 */
export async function devSession(config: Config, o: DevOptions): Promise<void> {
  const base = `http://127.0.0.1:${config.API_PORT}`;
  const headers = { "x-api-key": config.API_KEY, "content-type": "application/json" };
  const fancy = process.platform !== "win32" || !!process.env.WT_SESSION || !!process.env.TERM_PROGRAM;
  const ui = new Screen({ color: !!process.stdout.isTTY, fancy });
  const st = ui.st;
  const lang = config.CONTENT_LANGUAGE;
  const children: ChildProcess[] = [];
  let quitting = false;

  const stopAll = () => {
    quitting = true;
    for (const c of children) {
      try {
        if (process.platform === "win32" && c.pid)
          spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); // mata también a los nietos
        else c.kill("SIGTERM");
      } catch {
        /* ya terminó */
      }
    }
  };
  const quit = () => {
    ui.stop();
    stopAll();
    console.log("Hasta luego. SPREAD the news.");
    process.exit(0);
  };
  ui.onQuit = quit;
  process.on("SIGINT", quit);
  process.on("SIGTERM", quit);

  const pipeLogs = (tag: string, child: ChildProcess) => {
    for (const stream of [child.stdout, child.stderr]) {
      if (!stream) continue;
      const rl = readline.createInterface({ input: stream });
      rl.on("line", (l) => {
        const f = formatLog(tag, l, { color: st.color, verbose: o.verbose });
        if (f) ui.log(f);
      });
    }
    child.on("exit", (code) => {
      if (!quitting) ui.log(paint.red(st, `${tag} terminó (código ${code}). Pulsa Ctrl+C y revisa el error.`));
    });
  };
  const start = (tag: string, script: string) => {
    // `--import tsx` ejecuta el programa en ESTE proceso hijo (con `tsx cli.mjs` habría un nieto que sobrevive al cierre)
    const c = spawn(process.execPath, ["--import", "tsx", path.join(o.root, script)], {
      cwd: o.root,
      env: { ...process.env, FORCE_COLOR: "0" },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    children.push(c);
    pipeLogs(tag, c);
    return c;
  };
  const api = async (p: string, init?: RequestInit) => {
    const r = await fetch(`${base}${p}`, {
      ...init,
      headers: { ...headers, ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(15_000)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${p}: ${(j as { error?: string }).error ?? r.status}`);
    return j as any;
  };
  const ping = async (url: string, headers?: Record<string, string>) => {
    try {
      return (await fetch(url, { headers, signal: AbortSignal.timeout(2000) })).ok;
    } catch {
      return false;
    }
  };
  const healthy = () => ping(`${base}/health`);
  const open = (target: string) => {
    const cmd =
      process.platform === "win32"
        ? (["cmd", ["/c", "start", "", target]] as const)
        : process.platform === "darwin"
          ? (["open", [target]] as const)
          : (["xdg-open", [target]] as const);
    try {
      spawn(cmd[0], [...cmd[1]], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    } catch {
      /* sin navegador */
    }
  };

  // ---------- arranque con progreso ----------
  const dim = (s: string) => paint.dim(st, s),
    b = (s: string) => paint.bold(st, s),
    ok = fancy ? "✔" : "+";
  const engine =
    config.RENDER_ENGINE === "hyperframes"
      ? "hyperframes"
      : nativeBinary()
        ? "nativo (Rust)"
        : config.RENDER_ENGINE === "auto"
          ? "hyperframes (sin binario nativo)"
          : "NATIVO SIN BINARIO";
  const items: { name: string; ok: boolean | "wait"; detail?: string }[] = [
    { name: "API", ok: "wait", detail: `:${config.API_PORT}` },
    { name: "WORKERS", ok: "wait" },
    { name: "OLLAMA", ok: "wait", detail: config.OLLAMA_MODEL },
    { name: "RENDER", ok: !engine.startsWith("NATIVO"), detail: engine }
  ];
  const refreshStatus = () =>
    ui.set({
      status: statusBar(items, st, ui.spin),
      urls: `${dim("API")} ${base}  ${dim("panel")} ${base}/admin  ${dim("n8n")} http://127.0.0.1:5679  ${dim("idioma")} ${lang}`
    });
  const mode = () =>
    `${dim("modo")} ${config.EDITORIAL_MODE} ${dim("· IA")} ${config.AI_MODE} ${dim("· render")} ${config.RENDER_ENGINE} ${dim("· publicación en")} ${lang}`;
  const timer = setInterval(refreshStatus, 200);
  timer.unref();
  ui.start();
  refreshStatus();

  // sondas rápidas para el resumen de funciones (no bloquean el arranque más de ~4 s)
  const probeCmd = (cmd: string, args: string[]) =>
    new Promise<boolean>((res) => {
      try {
        const c = spawn(cmd, args, { stdio: "ignore", windowsHide: true });
        const t = setTimeout(() => {
          c.kill();
          res(false);
        }, 4000);
        c.on("error", () => {
          clearTimeout(t);
          res(false);
        });
        c.on("exit", (code) => {
          clearTimeout(t);
          res(code === 0);
        });
      } catch {
        res(false);
      }
    });
  const probes: Probes = { nativeBinary: !!nativeBinary() };
  const probing = Promise.all([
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
  const steps: string[] = [];
  const loading = (extra?: string) =>
    ui.panel([
      "",
      `  ${b("Arrancando")}  ${mode()}`,
      "",
      ...steps.map((s) => `  ${s}`),
      ...(extra ? [`  ${paint.cyan(st, ui.spin)} ${extra}`] : [])
    ]);
  if (await healthy()) steps.push(`${paint.green(st, ok)} API ya en marcha (se reutiliza)`);
  else start("api", "apps/api/src/main.ts");
  start("workers", "apps/workers/src/main.ts");
  items[1]!.ok = true;
  const llmPingHeaders =
    process.env.LLM_API === "openai" && config.LLM_API_KEY ? { authorization: `Bearer ${config.LLM_API_KEY}` } : undefined;
  const ollama = ping(
    `${config.OLLAMA_BASE_URL}${process.env.LLM_API === "openai" ? "/v1/models" : "/api/tags"}`,
    llmPingHeaders
  ).then(
    (r) => {
      items[2]!.ok = r;
      steps.push(
        r
          ? `${paint.green(st, ok)} Ollama ${config.OLLAMA_BASE_URL} · ${config.OLLAMA_MODEL}`
          : `${paint.yellow(st, "⚠")} Ollama no responde en ${config.OLLAMA_BASE_URL} (abre la app de Ollama)`
      );
    }
  );
  for (let i = 0; i < 90 && !(await healthy()); i++) {
    loading("Arrancando la API…");
    await sleep(500);
  }
  if (!(await healthy())) {
    ui.stop();
    stopAll();
    throw new Error("La API no respondió en 45 s: mira el error de los registros (ejecuta con --verbose).");
  }
  // Una API ya en marcha (p. ej. el contenedor de docker-compose.full.yml en el mismo puerto) puede usar OTRA API_KEY: se avisa antes de fallar en cada paso
  const authOk = await fetch(`${base}/v1/review`, {
    headers: { "x-api-key": config.API_KEY },
    signal: AbortSignal.timeout(5000)
  }).then(
    (r) => r.status !== 401,
    () => true
  );
  if (!authOk) {
    ui.stop();
    stopAll();
    throw new Error(
      `La API del puerto ${config.API_PORT} rechaza la API_KEY de tu .env (otra clave). Suele ser el stack de Docker (docker-compose.full.yml) usando el mismo puerto: páralo con «docker compose -f docker-compose.full.yml --env-file docker.env down», o cambia API_PORT en .env. Si prefieres el stack Docker, no uses dev: abre http://127.0.0.1:${config.API_PORT}/admin con la API_KEY de docker.env.`
    );
  }
  items[0]!.ok = true;
  await ollama;
  await probing;
  probes.ollama = items[2]!.ok === true;
  steps.unshift(`${paint.green(st, ok)} API lista en ${base}`);
  steps.push(
    `${paint.green(st, ok)} Render: ${engine}`,
    `${paint.green(st, ok)} Publicaciones en ${b(languageName(lang))} (${lang}); si la fuente está en otro idioma, Ollama la traduce`
  );
  loading();
  await sleep(600);

  // ---------- componentes de interacción ----------
  const E = (s: string) => `  ${s}`;
  const yesNo = async (q: string) => (await ui.key(`${q} ${dim("[s/N]")}`, "sn", "n")) === "s";
  const setStage = (i: StageIndex | -1) => ui.setStage(i);
  /** Panel informativo que el usuario debe poder leer: el menú espera una tecla antes de volver a pintarse. */
  let pause = false;
  const note = (lines: string[]) => {
    ui.panel(lines);
    pause = true;
  };
  const hint = (h: string) => ui.set({ hint: h });

  /** Tabla con paginación: número = elegir, `>`/`<` = página, Enter/Esc = cancelar. */
  const pick = async (o2: {
    title: string;
    cols: { title: string; width?: number; align?: "left" | "right" | "center" }[];
    rows: string[][];
    label: string;
    /** Si se escribe algo que no es número ni paginación, se devuelve como texto (búsqueda libre). */ allowText?: boolean;
  }): Promise<number | string | undefined> => {
    const per = Math.max(3, ui.panelRows - 5);
    let page = 0;
    const pages = Math.max(1, Math.ceil(o2.rows.length / per));
    for (;;) {
      const from = page * per,
        slice = o2.rows.slice(from, from + per);
      const t = table(
        [{ title: "#", align: "right" }, ...o2.cols],
        slice.map((r, i) => [String(from + i + 1), ...r]),
        { maxWidth: ui.width - 2, fancy, indent: " " }
      );
      ui.panel([
        "",
        E(`${b(o2.title)} ${dim(`· ${o2.rows.length} resultado(s) · página ${page + 1}/${pages}`)}`),
        ...t
      ]);
      hint(`${pages > 1 ? "> siguiente · < anterior · " : ""}número = elegir · Enter = cancelar`);
      const a = await ui.line(` ${o2.label}`);
      if (a === ">" || a === ".") {
        page = Math.min(pages - 1, page + 1);
        continue;
      }
      if (a === "<" || a === ",") {
        page = Math.max(0, page - 1);
        continue;
      }
      const n = Number(a);
      if (o2.allowText && a && !Number.isInteger(n)) return a;
      return Number.isInteger(n) && n >= 1 && n <= o2.rows.length ? n - 1 : undefined;
    }
  };

  const waitStatus = async (id: string, until: string[], maxSec: number, label: string): Promise<string> => {
    const end = Date.now() + maxSec * 1000,
      t0 = Date.now();
    try {
      while (Date.now() < end) {
        const a = await api(`/v1/articles/${id}`);
        setStage(stageOf(a.status));
        ui.busy(`${label} ${dim(`${Math.round((Date.now() - t0) / 1000)} s`)}`);
        if (a.status === "FAILED") throw new Error(`La noticia falló: ${a.error ?? "sin detalle"}`);
        if (until.includes(a.status)) return a.status;
        await sleep(1200);
      }
      throw new Error(`Tiempo agotado esperando ${until.join("/")}`);
    } finally {
      ui.busy(undefined);
    }
  };

  /** Pequeña celebración «spread»: la señal se propaga por la terminal. */
  const burst = async () => {
    ui.busy(paint.magenta(st, "SPREAD"));
    await sleep(1400);
    ui.busy(undefined);
  };

  /** Guion → aprobación → voz y vídeo → aprobación, para una noticia ya insertada. */
  const pipeline = async (id: string, title: string) => {
    setStage(1);
    ui.panel([
      "",
      E(`${b("P · PLAN")}  ${dim(`id ${id.slice(0, 8)}`)}`),
      E(title),
      "",
      E("Ollama escribe el guion con los hechos de la noticia…")
    ]);
    const s1 = await waitStatus(
      id,
      ["AWAITING_REVIEW", "APPROVED", "RENDERING", "AWAITING_VIDEO_REVIEW", "RENDERED"],
      300,
      "Ollama escribe el guion"
    );
    if (s1 === "AWAITING_REVIEW") {
      const item = (await api("/v1/review")).items.find((x: { id: string }) => x.id === id);
      const a = item?.analysis ?? {};
      const lines = [
        "",
        E(`${b("R · REVIEW")}  ${dim("revisa el guion antes de gastar tiempo de vídeo")}`),
        E(`${dim("Título")} ${item?.title ?? title}`),
        "",
        ...wrap(String(a.script ?? ""), ui.width - 4, "  ")
      ];
      for (const r of a.reviewReasons ?? []) lines.push(E(paint.yellow(st, `⚠ ${r}`)));
      for (const n of a.notes ?? []) lines.push(E(dim(`ℹ ${n}`)));
      ui.panel(lines);
      setStage(2);
      if (!(await yesNo(" ¿Aprobar el guion y generar el vídeo?"))) {
        note(["", E("No aprobado. Puedes decidirlo luego en el panel (a).")]);
        return;
      }
      await api(`/v1/articles/${id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision: "approve", decidedBy: "dev" })
      });
    }
    ui.panel(["", E(`${b("E · ENCODE")}  ${dim("voz de Edge TTS + render del vídeo")}`), E(title)]);
    const s2 = await waitStatus(id, ["AWAITING_VIDEO_REVIEW", "RENDERED"], 600, "Generando voz y vídeo");
    const file = path.join(config.DATA_ROOT, "renders", `${id}.mp4`);
    open(file);
    ui.panel([
      "",
      E(`${b("A · APPROVE")}  ${paint.green(st, `${ok} vídeo listo`)}`),
      E(file),
      E(dim("(se ha abierto en tu reproductor)"))
    ]);
    setStage(4);
    if (s2 === "AWAITING_VIDEO_REVIEW") {
      if (await yesNo(" ¿Aprobar el vídeo para publicar?")) {
        await api(`/v1/articles/${id}/video-decision`, {
          method: "POST",
          body: JSON.stringify({ decision: "approve", decidedBy: "dev" })
        });
        setStage(5);
        await burst();
        note([
          "",
          E(`${b("D · DISTRIBUTE")}  ${paint.green(st, `${ok} aprobado`)}`),
          E("Se encola la publicación en las redes configuradas (mira /admin → Publicaciones).")
        ]);
      } else {
        await api(`/v1/articles/${id}/video-decision`, {
          method: "POST",
          body: JSON.stringify({ decision: "reject", decidedBy: "dev" })
        });
        note(["", E("Vídeo rechazado.")]);
      }
    }
  };
  const ingest = async (a: {
    url: string;
    title: string;
    content: string;
    language?: string;
    sourceId: string;
    externalId: string;
  }) => {
    const r = await api("/v1/articles", {
      method: "POST",
      body: JSON.stringify({
        sourceId: a.sourceId,
        externalId: a.externalId,
        url: a.url,
        title: a.title.slice(0, 500),
        content: a.content,
        language: a.language
      })
    });
    if (r.status === "duplicate") ui.log(dim("(esa noticia ya se había recibido: se reutiliza)"));
    return r.id as string;
  };
  const demo = async () => {
    await pipeline(
      await ingest({ ...DEMO_ARTICLE, sourceId: "demo", externalId: `demo-${Date.now()}` }),
      DEMO_ARTICLE.title
    );
  };

  const pickHit = async (hits: NewsHit[]) => {
    const i = await pick({
      title: "S · SOURCE — titulares",
      label: "Número de la noticia:",
      cols: [{ title: "Titular" }, { title: "Fuente", width: 18 }, { title: "Texto", width: 8 }],
      rows: hits.map((h) => [h.title, h.source ?? "", h.content ? "completo" : "resumen"])
    });
    return typeof i === "number" ? hits[i] : undefined;
  };
  const confirmAndRun = async (art: {
    url: string;
    title: string;
    content: string;
    language?: string;
    siteName?: string;
    limited?: boolean;
    reason?: string;
  }) => {
    const tr = needsTranslation(art, lang);
    const lines = [
      "",
      E(`${b("S · SOURCE")}  ${dim("confirma la noticia")}`),
      E(`«${art.title}»${art.siteName ? ` — ${art.siteName}` : ""}`),
      E(dim(`${art.content.length} caracteres · idioma ${art.language ?? "?"}`))
    ];
    lines.push(
      E(
        tr
          ? paint.cyan(st, `Traducción: ${art.language ?? "?"} → ${lang} (${languageName(lang)}) con Ollama`)
          : dim(`Sin traducción (la fuente ya está en ${lang})`)
      )
    );
    if (art.limited)
      lines.push(
        E(paint.yellow(st, `⚠ Fuente limitada: la web no se pudo leer (${art.reason}); solo hay el resumen del RSS.`))
      );
    lines.push("", E(dim("Usa solo fuentes que permitan reutilizar su contenido; el vídeo cita la fuente en el pie.")));
    ui.panel(lines);
    if (!(await yesNo(" ¿Crear el vídeo con esta noticia?"))) return;
    await pipeline(
      await ingest({
        url: art.url,
        title: art.title,
        content: art.content,
        language: art.language,
        sourceId: "manual",
        externalId: art.url.slice(0, 500)
      }),
      art.title
    );
  };
  const readHit = async (h: NewsHit) => {
    ui.busy("Leyendo la noticia…");
    try {
      return await articleFromHit(h);
    } finally {
      ui.busy(undefined);
    }
  };

  /** Catálogo de ≈ 830 feeds: país/tema (o texto) → tabla de feeds → tabla de titulares. */
  const browseCatalog = async () => {
    setStage(0);
    // Tabla catalogada: países y temas con cuántos feeds utilizables tienen (y cuántos traen el texto completo = nota A)
    const hl0 = feedHealth().grades;
    const groups = feedGroups(false, true).sort((x, y) =>
      x.kind === y.kind ? y.count - x.count : x.kind === "country" ? -1 : 1
    );
    const rows = groups.map((g) => [
      g.kind === "country" ? "País" : "Tema",
      g.name,
      String(g.count),
      String(listFeeds({ group: g.name, onlyUsable: true }).filter((f) => hl0.get(f.id) === "A").length)
    ]);
    hint("número = elegir · o escribe una palabra a buscar · Enter = cancelar");
    const choice = await pick({
      title: "S · SOURCE — catálogo (solo feeds validados A/B)",
      label: "Número, o palabra a buscar:",
      allowText: true,
      cols: [
        { title: "Tipo", width: 5 },
        { title: "País / tema" },
        { title: "Feeds", width: 5, align: "right" },
        { title: "A", width: 3, align: "right" }
      ],
      rows
    });
    if (choice === undefined) return;
    const q = typeof choice === "number" ? groups[choice]!.name : choice;
    let feeds: CatalogFeed[] = listFeeds({ group: q, onlyUsable: true });
    if (!feeds.length) feeds = listFeeds({ q, onlyUsable: true });
    if (!feeds.length) {
      note(["", E("Sin feeds para esa búsqueda.")]);
      return;
    }
    // mejores primero: suscritos, y luego por nota de la validación real (A texto completo · B activo · C flojo · X falla · ? sin validar)
    const hl = feedHealth().grades,
      order: Record<string, number> = { A: 0, B: 1, "?": 2, C: 3, X: 4 };
    const subs = await subscribedIds();
    feeds = [...feeds].sort(
      (a, b) =>
        Number(subs.has(b.id)) - Number(subs.has(a.id)) || order[hl.get(a.id) ?? "?"]! - order[hl.get(b.id) ?? "?"]!
    );
    return pickFeedAndRun(feeds, "S · SOURCE — feeds (★ = suscrito · nota: A texto completo · B activo)", subs);
  };

  /** Ids de los feeds suscritos para n8n (vacío si la API no responde). */
  const subscribedIds = async (): Promise<Set<string>> => {
    try {
      return new Set(((await api("/v1/feeds/subscriptions")).items as { id: string }[]).map((x) => x.id));
    } catch {
      return new Set();
    }
  };

  /** Tabla de feeds → elegir uno → tabla de titulares → confirmar y crear el vídeo. */
  const pickFeedAndRun = async (feeds: CatalogFeed[], title: string, subs: Set<string>) => {
    const hl = feedHealth().grades;
    const i = await pick({
      title,
      label: "Número del feed:",
      cols: [
        { title: "★", width: 1, align: "center" },
        { title: "Nota", width: 4, align: "center" },
        { title: "Feed" },
        { title: "Idioma", width: 9 },
        { title: "País / tema", width: 20 }
      ],
      rows: feeds.map((f) => [
        subs.has(f.id) ? "★" : "",
        hl.get(f.id) ?? "?",
        f.title,
        f.lang ? (f.lang === lang ? f.lang : `${f.lang}→${lang}`) : "?",
        f.country ?? f.groups[0] ?? ""
      ])
    });
    if (typeof i !== "number") return;
    ui.busy("Leyendo el feed…");
    let hits: NewsHit[] = [];
    try {
      hits = await fetchFeed(httpsUrl(feeds[i]!.url), { limit: 40 });
    } catch (e) {
      note(["", E(paint.yellow(st, `No se pudo leer el feed: ${(e as Error).message}`))]);
      return;
    } finally {
      ui.busy(undefined);
    }
    if (!hits.length) {
      note(["", E("El feed no tiene entradas (puede haber cambiado: prueba otro).")]);
      return;
    }
    const h = await pickHit(hits);
    if (!h) return;
    return confirmAndRun(await readHit(h));
  };

  /** Los feeds que sondea n8n (los que suscribiste con feeds:subscribe). */
  const mySubscriptions = async () => {
    setStage(0);
    const subs = await subscribedIds();
    const byId = new Map(listFeeds({ includeNonNews: true }).map((f) => [f.id, f]));
    const feeds = [...subs].flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []));
    if (!feeds.length) {
      note([
        "",
        E("Aún no hay feeds suscritos."),
        E(dim("Suscribe los buenos con:  npm run cms -- feeds:subscribe --grade B --group Spain --limit 20"))
      ]);
      return;
    }
    return pickFeedAndRun(feeds, `S · SOURCE — mis feeds suscritos (n8n los lee cada 15 min)`, subs);
  };

  /** Tu propio texto: título + texto (pegado o escrito) + idioma → guion → vídeo. No se consulta ninguna web. */
  const ownText = async () => {
    setStage(0);
    ui.panel([
      "",
      E(`${b("S · SOURCE — tu propio texto")}  ${dim("el vídeo usará solo lo que escribas")}`),
      "",
      E("1) Escribe el título."),
      E("2) Pega o escribe el texto. Para terminar, una línea con solo un punto (.) y Enter."),
      E("3) Indica el idioma si no es el de tus publicaciones; si es otro, Ollama lo traduce."),
      "",
      E(dim("Todo lo que salga en el vídeo debe estar en tu texto; no se añade nada más."))
    ]);
    hint("Esc = cancelar");
    const title = await ui.line(" Título:");
    if (!title) return;
    ui.panel([
      "",
      E(`${b("S · SOURCE — tu propio texto")}`),
      E(`«${title}»`),
      "",
      E("Pega o escribe el texto ahora. Termina con una línea que sea solo un punto (.) y Enter.")
    ]);
    hint("pegar texto · línea con «.» = terminar · Esc = cancelar");
    const content = await ui.multiline(" Texto");
    if (!content) return;
    if (content.length < 80) {
      note([
        "",
        E(
          paint.yellow(
            st,
            `El texto es muy corto (${content.length} caracteres): escribe al menos unas frases con los datos que quieres contar.`
          )
        )
      ]);
      return;
    }
    hint("Enter = " + lang);
    const l = (await ui.line(` Idioma del texto (ISO, Enter = ${lang}):`)).toLowerCase();
    const language = /^[a-z]{2}$/.test(l) ? l : lang;
    return confirmAndRun({
      url: `https://manual.local/${Date.now()}`,
      title,
      content,
      language,
      siteName: "Texto propio"
    });
  };

  /** Noticia real: un tema, la URL de una noticia o de un feed, un .txt, o «f» para el catálogo. */
  const real = async () => {
    setStage(0);
    ui.panel([
      "",
      E(`${b("S · SOURCE")}  ${dim("¿de dónde sale la noticia?")}`),
      "",
      E("Escribe un TEMA (busca titulares), la URL de una NOTICIA o de un FEED RSS/Atom,"),
      E("la ruta de un .txt, o  f  para navegar el catálogo de feeds por país/tema.")
    ]);
    hint("Esc = volver");
    const q = (await ui.line(" >")).replace(/^["']|["']$/g, "");
    if (!q) return;
    if (q.toLowerCase() === "f" || q.toLowerCase() === "feeds") return browseCatalog();
    if (!/^https?:\/\//i.test(q) && /\.(txt|md)$/i.test(q)) {
      const content = await readFile(q, "utf8");
      const title = await ui.line(" Titular de la noticia:");
      if (!title) return;
      return confirmAndRun({ url: "https://manual.local/" + Date.now(), title, content, language: lang });
    }
    if (!/^https?:\/\//i.test(q)) {
      ui.busy(`Buscando noticias sobre «${q}»…`);
      const hits = await searchNews(q, { lang, limit: 10 }).finally(() => ui.busy(undefined));
      if (!hits.length) {
        note(["", E("Sin resultados. Prueba con otras palabras o pega la URL de un feed.")]);
        return;
      }
      const h = await pickHit(hits);
      if (!h) return;
      return confirmAndRun(await readHit(h));
    }
    if (/(rss|atom|feed|\.xml)/i.test(new URL(q).pathname + new URL(q).search)) {
      ui.busy("Leyendo el feed…");
      const hits = await fetchFeed(q, { limit: 40 }).finally(() => ui.busy(undefined));
      if (!hits.length) {
        note(["", E("El feed no tiene entradas.")]);
        return;
      }
      const h = await pickHit(hits);
      if (!h) return;
      return confirmAndRun(await readHit(h));
    }
    ui.busy("Descargando y leyendo la noticia…");
    let art: Awaited<ReturnType<typeof fetchArticle>> | undefined;
    let err = "";
    try {
      art = await fetchArticle(q);
    } catch (e) {
      err = (e as Error).message;
    } finally {
      ui.busy(undefined);
    }
    if (!art) {
      note([
        "",
        E(paint.yellow(st, `No se pudo leer la página: ${err}`)),
        "",
        E("Alternativas: busca la noticia por tema (usa el resumen del RSS), el feed RSS del medio,"),
        E("o guarda su texto en un .txt y escribe aquí la ruta.")
      ]);
      return;
    }
    return confirmAndRun(art);
  };

  // ---------- funciones activables por .env ----------
  const featureColor = (s: FeatureState, t: string) =>
    s === "on" ? paint.green(st, t) : s === "off" ? dim(t) : s === "warn" ? paint.yellow(st, t) : paint.red(st, t);
  const icon = (s: FeatureState) => (fancy ? ICON[s].fancy : ICON[s].plain);
  const featureLine = () => {
    const z = summary(features(config, probes));
    return `${featureColor("on", `${icon("on")} ${z.on}`)} ${featureColor("off", `${icon("off")} ${z.off}`)}${z.warn ? ` ${featureColor("warn", `${icon("warn")} ${z.warn}`)}` : ""}${z.bad ? ` ${featureColor("bad", `${icon("bad")} ${z.bad}`)}` : ""} ${dim("activas · apagadas · avisos")}`;
  };
  const showEnvironment = async () => {
    const list = features(config, probes);
    const rows = list.map((x) => [
      x.group,
      x.name,
      featureColor(x.state, `${icon(x.state)} ${STATE_LABEL[x.state]}`),
      x.detail
    ]);
    const per = Math.max(4, ui.panelRows - 5);
    let page = 0;
    const pages = Math.max(1, Math.ceil(rows.length / per));
    for (;;) {
      const t = table(
        [
          { title: "Grupo", width: 6 },
          { title: "Función", width: 20 },
          { title: "Estado", width: 16 },
          { title: "Detalle" }
        ],
        rows.slice(page * per, page * per + per),
        { maxWidth: ui.width - 2, fancy, indent: " " }
      );
      ui.panel([
        "",
        E(
          `${b("Entorno")} ${dim(`· lo que activa tu .env · página ${page + 1}/${pages} · los valores secretos nunca se muestran`)}`
        ),
        ...t
      ]);
      hint(`${pages > 1 ? "> siguiente · < anterior · " : ""}Enter = volver`);
      const k = await ui.key(" ", "*");
      if (k === ">" || k === ".") page = Math.min(pages - 1, page + 1);
      else if (k === "<" || k === ",") page = Math.max(0, page - 1);
      else return;
    }
  };

  // ---------- menú ----------
  const menu = () => {
    setStage(-1);
    ui.panel([
      "",
      E(`${b("¿Qué quieres repartir hoy?")}   ${mode()}`),
      "",
      E(`${paint.cyan(st, "[n]")} Noticia real       tema, URL, feed RSS o archivo .txt`),
      E(`${paint.cyan(st, "[f]")} Catálogo de feeds    solo los validados (A/B), por país y tema`),
      E(`${paint.cyan(st, "[m]")} Mis feeds           los que tienes suscritos para n8n (★)`),
      E(`${paint.cyan(st, "[t]")} Mi propio texto    escribe o pega el texto del vídeo`),
      E(`${paint.cyan(st, "[d]")} Demo               noticia de ejemplo, sin red`),
      E(`${paint.cyan(st, "[a]")} Panel /admin       se abre en el navegador`),
      E(`${paint.cyan(st, "[l]")} Pendientes         guiones y vídeos por aprobar`),
      E(`${paint.cyan(st, "[e]")} Entorno (.env)      ${featureLine()}`),
      E(`${paint.cyan(st, "[q]")} Salir`)
    ]);
    hint("pulsa una tecla · Ctrl+C también sale y para todo");
  };

  if (o.demo) {
    try {
      await demo();
    } catch (e) {
      ui.log(paint.red(st, `Demo: ${(e as Error).message}`));
    }
  }
  for (;;) {
    menu();
    const k = await ui.key(" Opción:", "nfmtedalq");
    pause = false;
    try {
      if (k === "q") break;
      if (k === "n") await real();
      else if (k === "f") await browseCatalog();
      else if (k === "m") await mySubscriptions();
      else if (k === "t") await ownText();
      else if (k === "e") await showEnvironment();
      else if (k === "d") await demo();
      else if (k === "a") open(`${base}/admin`);
      else if (k === "l") {
        const [s, v] = await Promise.all([api("/v1/review"), api("/v1/review/videos")]);
        ui.panel([
          "",
          E(b("Pendientes")),
          "",
          E(`Guiones por revisar: ${s.items.length}`),
          E(`Vídeos por aprobar: ${v.items.length}`),
          "",
          E(dim("Se resuelven aquí (n) o en el panel (a)."))
        ]);
        await ui.key(" Pulsa una tecla para volver", "*");
      }
    } catch (e) {
      setStage(-1);
      note(["", E(paint.red(st, `✗ ${(e as Error).message}`))]);
    }
    if (pause) {
      hint("pulsa una tecla para volver al menú");
      await ui.key(" Pulsa una tecla para volver al menú", "*");
    }
  }
  clearInterval(timer);
  quit();
}
