import path from "node:path";
import { DEMO_ARTICLE } from "../demo.js";
import { paint, stageOf, wrap } from "../tui.js";
import type { DevCtx } from "./context.js";
import { api } from "./http.js";
import { openTarget } from "./process.js";
import { bold, burst, dim, E, note, okMark, setStage, yesNo } from "./ui.js";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Sondea el estado de la noticia hasta que llegue a uno de `until`; falla si la noticia falla o se agota el tiempo. */
async function waitStatus(ctx: DevCtx, id: string, until: string[], maxSec: number, label: string): Promise<string> {
  const end = Date.now() + maxSec * 1000,
    t0 = Date.now();
  try {
    while (Date.now() < end) {
      const a = await api(ctx, `/v1/articles/${id}`);
      setStage(ctx, stageOf(a.status));
      ctx.ui.busy(`${label} ${dim(ctx, `${Math.round((Date.now() - t0) / 1000)} s`)}`);
      if (a.status === "FAILED") throw new Error(`La noticia falló: ${a.error ?? "sin detalle"}`);
      if (until.includes(a.status)) return a.status;
      await sleep(1200);
    }
    throw new Error(`Tiempo agotado esperando ${until.join("/")}`);
  } finally {
    ctx.ui.busy(undefined);
  }
}

const decide = (ctx: DevCtx, id: string, path2: string, decision: "approve" | "reject"): Promise<unknown> =>
  api(ctx, `/v1/articles/${id}/${path2}`, { method: "POST", body: JSON.stringify({ decision, decidedBy: "dev" }) });

/** Muestra el guion y pide aprobación. Devuelve false si el usuario no lo aprueba (se corta el flujo). */
async function reviewScript(ctx: DevCtx, id: string, title: string): Promise<boolean> {
  const { st } = ctx;
  const item = (await api(ctx, "/v1/review")).items.find((x: { id: string }) => x.id === id);
  const a = item?.analysis ?? {};
  const lines = [
    "",
    E(`${bold(ctx, "R · REVIEW")}  ${dim(ctx, "revisa el guion antes de gastar tiempo de vídeo")}`),
    E(`${dim(ctx, "Título")} ${item?.title ?? title}`),
    "",
    ...wrap(String(a.script ?? ""), ctx.ui.width - 4, "  ")
  ];
  for (const r of a.reviewReasons ?? []) lines.push(E(paint.yellow(st, `⚠ ${r}`)));
  for (const n of a.notes ?? []) lines.push(E(dim(ctx, `ℹ ${n}`)));
  ctx.ui.panel(lines);
  setStage(ctx, 2);
  if (!(await yesNo(ctx, " ¿Aprobar el guion y generar el vídeo?"))) {
    note(ctx, ["", E("No aprobado. Puedes decidirlo luego en el panel (a).")]);
    return false;
  }
  await decide(ctx, id, "decision", "approve");
  return true;
}

/** Aprobación (o rechazo) del vídeo ya renderizado. */
async function approveVideo(ctx: DevCtx, id: string): Promise<void> {
  if (await yesNo(ctx, " ¿Aprobar el vídeo para publicar?")) {
    await decide(ctx, id, "video-decision", "approve");
    setStage(ctx, 5);
    await burst(ctx);
    note(ctx, [
      "",
      E(`${bold(ctx, "D · DISTRIBUTE")}  ${paint.green(ctx.st, `${okMark(ctx)} aprobado`)}`),
      E("Se encola la publicación en las redes configuradas (mira /admin → Publicaciones).")
    ]);
  } else {
    await decide(ctx, id, "video-decision", "reject");
    note(ctx, ["", E("Vídeo rechazado.")]);
  }
}

/** Guion → aprobación → voz y vídeo → aprobación, para una noticia ya insertada. */
export async function pipeline(ctx: DevCtx, id: string, title: string): Promise<void> {
  setStage(ctx, 1);
  ctx.ui.panel([
    "",
    E(`${bold(ctx, "P · PLAN")}  ${dim(ctx, `id ${id.slice(0, 8)}`)}`),
    E(title),
    "",
    E("Ollama escribe el guion con los hechos de la noticia…")
  ]);
  const s1 = await waitStatus(
    ctx,
    id,
    ["AWAITING_REVIEW", "APPROVED", "RENDERING", "AWAITING_VIDEO_REVIEW", "RENDERED"],
    300,
    "Ollama escribe el guion"
  );
  if (s1 === "AWAITING_REVIEW" && !(await reviewScript(ctx, id, title))) return;
  ctx.ui.panel(["", E(`${bold(ctx, "E · ENCODE")}  ${dim(ctx, "voz de Edge TTS + render del vídeo")}`), E(title)]);
  const s2 = await waitStatus(ctx, id, ["AWAITING_VIDEO_REVIEW", "RENDERED"], 600, "Generando voz y vídeo");
  const file = path.join(ctx.config.DATA_ROOT, "renders", `${id}.mp4`);
  openTarget(file);
  ctx.ui.panel([
    "",
    E(`${bold(ctx, "A · APPROVE")}  ${paint.green(ctx.st, `${okMark(ctx)} vídeo listo`)}`),
    E(file),
    E(dim(ctx, "(se ha abierto en tu reproductor)"))
  ]);
  setStage(ctx, 4);
  if (s2 === "AWAITING_VIDEO_REVIEW") await approveVideo(ctx, id);
}

export interface IngestArticle {
  url: string;
  title: string;
  content: string;
  language?: string;
  sourceId: string;
  externalId: string;
}

/** Inserta la noticia en la API y devuelve su id (si ya existía, se reutiliza). */
export async function ingest(ctx: DevCtx, a: IngestArticle): Promise<string> {
  const r = await api(ctx, "/v1/articles", {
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
  if (r.status === "duplicate") ctx.ui.log(dim(ctx, "(esa noticia ya se había recibido: se reutiliza)"));
  return r.id as string;
}

/** Noticia de ejemplo, sin red. */
export async function demo(ctx: DevCtx): Promise<void> {
  await pipeline(
    ctx,
    await ingest(ctx, { ...DEMO_ARTICLE, sourceId: "demo", externalId: `demo-${Date.now()}` }),
    DEMO_ARTICLE.title
  );
}
