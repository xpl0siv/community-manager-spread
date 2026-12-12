import { articleFromHit, type NewsHit } from "@cms/media-search";
import { languageName, needsTranslation } from "@cms/ai";
import { paint } from "../tui.js";
import type { DevCtx } from "./context.js";
import { ingest, pipeline } from "./pipeline.js";
import { bold, dim, E, pick, yesNo } from "./ui.js";

export interface ConfirmArticle {
  url: string;
  title: string;
  content: string;
  language?: string;
  siteName?: string;
  limited?: boolean;
  reason?: string;
}

/** Tabla de titulares → la elegida (o undefined si se cancela). */
export async function pickHit(ctx: DevCtx, hits: NewsHit[]): Promise<NewsHit | undefined> {
  const i = await pick(ctx, {
    title: "S · SOURCE — titulares",
    label: "Número de la noticia:",
    cols: [{ title: "Titular" }, { title: "Fuente", width: 18 }, { title: "Texto", width: 8 }],
    rows: hits.map((h) => [h.title, h.source ?? "", h.content ? "completo" : "resumen"])
  });
  return typeof i === "number" ? hits[i] : undefined;
}

/** Descarga el texto de un titular con el indicador de «ocupado» puesto. */
export async function readHit(ctx: DevCtx, h: NewsHit): Promise<Awaited<ReturnType<typeof articleFromHit>>> {
  ctx.ui.busy("Leyendo la noticia…");
  try {
    return await articleFromHit(h);
  } finally {
    ctx.ui.busy(undefined);
  }
}

/** Resumen de la fuente (traducción, fuente limitada…) y, si el usuario confirma, lanza el flujo completo. */
export async function confirmAndRun(ctx: DevCtx, art: ConfirmArticle): Promise<void> {
  const { st, lang } = ctx;
  const tr = needsTranslation(art, lang);
  const lines = [
    "",
    E(`${bold(ctx, "S · SOURCE")}  ${dim(ctx, "confirma la noticia")}`),
    E(`«${art.title}»${art.siteName ? ` — ${art.siteName}` : ""}`),
    E(dim(ctx, `${art.content.length} caracteres · idioma ${art.language ?? "?"}`))
  ];
  lines.push(
    E(
      tr
        ? paint.cyan(st, `Traducción: ${art.language ?? "?"} → ${lang} (${languageName(lang)}) con Ollama`)
        : dim(ctx, `Sin traducción (la fuente ya está en ${lang})`)
    )
  );
  if (art.limited)
    lines.push(
      E(paint.yellow(st, `⚠ Fuente limitada: la web no se pudo leer (${art.reason}); solo hay el resumen del RSS.`))
    );
  lines.push(
    "",
    E(dim(ctx, "Usa solo fuentes que permitan reutilizar su contenido; el vídeo cita la fuente en el pie."))
  );
  ctx.ui.panel(lines);
  if (!(await yesNo(ctx, " ¿Crear el vídeo con esta noticia?"))) return;
  await pipeline(
    ctx,
    await ingest(ctx, {
      url: art.url,
      title: art.title,
      content: art.content,
      language: art.language,
      sourceId: "manual",
      externalId: art.url.slice(0, 500)
    }),
    art.title
  );
}
