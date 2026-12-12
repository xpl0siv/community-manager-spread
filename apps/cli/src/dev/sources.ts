import { readFile } from "node:fs/promises";
import { fetchArticle, fetchFeed, searchNews } from "@cms/media-search";
import { paint } from "../tui.js";
import { browseCatalog } from "./catalog.js";
import { confirmAndRun, pickHit, readHit } from "./confirm.js";
import type { DevCtx } from "./context.js";
import { bold, dim, E, hint, note, setStage } from "./ui.js";

/** Tu propio texto: título + texto (pegado o escrito) + idioma → guion → vídeo. No se consulta ninguna web. */
export async function ownText(ctx: DevCtx): Promise<void> {
  const { lang, st, ui } = ctx;
  setStage(ctx, 0);
  ui.panel([
    "",
    E(`${bold(ctx, "S · SOURCE — tu propio texto")}  ${dim(ctx, "el vídeo usará solo lo que escribas")}`),
    "",
    E("1) Escribe el título."),
    E("2) Pega o escribe el texto. Para terminar, una línea con solo un punto (.) y Enter."),
    E("3) Indica el idioma si no es el de tus publicaciones; si es otro, Ollama lo traduce."),
    "",
    E(dim(ctx, "Todo lo que salga en el vídeo debe estar en tu texto; no se añade nada más."))
  ]);
  hint(ctx, "Esc = cancelar");
  const title = await ui.line(" Título:");
  if (!title) return;
  ui.panel([
    "",
    E(`${bold(ctx, "S · SOURCE — tu propio texto")}`),
    E(`«${title}»`),
    "",
    E("Pega o escribe el texto ahora. Termina con una línea que sea solo un punto (.) y Enter.")
  ]);
  hint(ctx, "pegar texto · línea con «.» = terminar · Esc = cancelar");
  const content = await ui.multiline(" Texto");
  if (!content) return;
  if (content.length < 80) {
    note(ctx, [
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
  hint(ctx, "Enter = " + lang);
  const l = (await ui.line(` Idioma del texto (ISO, Enter = ${lang}):`)).toLowerCase();
  const language = /^[a-z]{2}$/.test(l) ? l : lang;
  return confirmAndRun(ctx, {
    url: `https://manual.local/${Date.now()}`,
    title,
    content,
    language,
    siteName: "Texto propio"
  });
}

/** Elige un titular de la lista (si hay) y sigue con confirmar y crear el vídeo. */
async function chooseHitAndRun(ctx: DevCtx, hits: Awaited<ReturnType<typeof searchNews>>): Promise<void> {
  const h = await pickHit(ctx, hits);
  if (!h) return;
  return confirmAndRun(ctx, await readHit(ctx, h));
}

/** Búsqueda por tema: titulares → elegir. */
async function fromTopic(ctx: DevCtx, q: string): Promise<void> {
  ctx.ui.busy(`Buscando noticias sobre «${q}»…`);
  const hits = await searchNews(q, { lang: ctx.lang, limit: 10 }).finally(() => ctx.ui.busy(undefined));
  if (!hits.length) {
    note(ctx, ["", E("Sin resultados. Prueba con otras palabras o pega la URL de un feed.")]);
    return;
  }
  return chooseHitAndRun(ctx, hits);
}

/** URL de un feed RSS/Atom: titulares → elegir. */
async function fromFeedUrl(ctx: DevCtx, q: string): Promise<void> {
  ctx.ui.busy("Leyendo el feed…");
  const hits = await fetchFeed(q, { limit: 40 }).finally(() => ctx.ui.busy(undefined));
  if (!hits.length) {
    note(ctx, ["", E("El feed no tiene entradas.")]);
    return;
  }
  return chooseHitAndRun(ctx, hits);
}

/** URL de una noticia: se descarga y se lee; si la web no deja, se explican las alternativas. */
async function fromArticleUrl(ctx: DevCtx, q: string): Promise<void> {
  ctx.ui.busy("Descargando y leyendo la noticia…");
  let art: Awaited<ReturnType<typeof fetchArticle>> | undefined;
  let err = "";
  try {
    art = await fetchArticle(q);
  } catch (e) {
    err = (e as Error).message;
  } finally {
    ctx.ui.busy(undefined);
  }
  if (!art) {
    note(ctx, [
      "",
      E(paint.yellow(ctx.st, `No se pudo leer la página: ${err}`)),
      "",
      E("Alternativas: busca la noticia por tema (usa el resumen del RSS), el feed RSS del medio,"),
      E("o guarda su texto en un .txt y escribe aquí la ruta.")
    ]);
    return;
  }
  return confirmAndRun(ctx, art);
}

/** Noticia real: un tema, la URL de una noticia o de un feed, un .txt, o «f» para el catálogo. */
export async function real(ctx: DevCtx): Promise<void> {
  const { ui } = ctx;
  setStage(ctx, 0);
  ui.panel([
    "",
    E(`${bold(ctx, "S · SOURCE")}  ${dim(ctx, "¿de dónde sale la noticia?")}`),
    "",
    E("Escribe un TEMA (busca titulares), la URL de una NOTICIA o de un FEED RSS/Atom,"),
    E("la ruta de un .txt, o  f  para navegar el catálogo de feeds por país/tema.")
  ]);
  hint(ctx, "Esc = volver");
  const q = (await ui.line(" >")).replace(/^["']|["']$/g, "");
  if (!q) return;
  if (q.toLowerCase() === "f" || q.toLowerCase() === "feeds") return browseCatalog(ctx);
  if (!/^https?:\/\//i.test(q) && /\.(txt|md)$/i.test(q)) {
    const content = await readFile(q, "utf8");
    const title = await ui.line(" Titular de la noticia:");
    if (!title) return;
    return confirmAndRun(ctx, { url: "https://manual.local/" + Date.now(), title, content, language: ctx.lang });
  }
  if (!/^https?:\/\//i.test(q)) return fromTopic(ctx, q);
  if (/(rss|atom|feed|\.xml)/i.test(new URL(q).pathname + new URL(q).search)) return fromFeedUrl(ctx, q);
  return fromArticleUrl(ctx, q);
}
