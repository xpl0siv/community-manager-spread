import { readFile } from "node:fs/promises";
import { decideReview, decideVideo, listAwaitingReview, listAwaitingVideo, receiveArticle } from "@cms/database";
import { fetchArticle } from "@cms/media-search";
import { DEMO_ARTICLE } from "../demo.js";
import type { DbContext } from "./types.js";

/** Añade una noticia real: descarga la URL o usa el texto/fichero dado. */
export async function addArticle({ pos, flags, pool }: DbContext): Promise<void> {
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
}

export async function demoArticle({ pool }: DbContext): Promise<void> {
  const r = await receiveArticle(pool, {
    sourceId: "demo",
    externalId: `demo-${Date.now()}`,
    url: DEMO_ARTICLE.url,
    language: DEMO_ARTICLE.language,
    title: DEMO_ARTICLE.title,
    content: DEMO_ARTICLE.content
  });
  console.log(`Artículo ${r.created ? "creado" : "duplicado"}: ${r.id}`);
}

export async function reviewList({ pool }: DbContext): Promise<void> {
  console.log(JSON.stringify(await listAwaitingReview(pool), null, 2));
}

/** Aprobar/rechazar el GUION (antes de generar el vídeo). */
export async function reviewDecide({ cmd, pos, pool }: DbContext): Promise<void> {
  if (!pos[0]) throw new Error("Falta el id");
  const ok = await decideReview(pool, pos[0], cmd === "review:approve" ? "approve" : "reject", "cli");
  console.log(ok ? "Decisión registrada." : "El artículo no está pendiente de revisión.");
}

export async function videoList({ pool }: DbContext): Promise<void> {
  console.log(JSON.stringify(await listAwaitingVideo(pool), null, 2));
}

/** Aprobar el VÍDEO (encola la publicación) o rechazarlo (cancela las publicaciones). */
export async function videoDecide({ cmd, pos, pool }: DbContext): Promise<void> {
  if (!pos[0]) throw new Error("Falta el id");
  const ok = await decideVideo(pool, pos[0], cmd === "video:approve" ? "approve" : "reject", "cli");
  console.log(
    ok
      ? cmd === "video:approve"
        ? "Vídeo aprobado: publicación encolada."
        : "Vídeo rechazado: publicaciones canceladas."
      : "El artículo no está pendiente de aprobación de vídeo."
  );
}
