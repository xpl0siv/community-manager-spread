import {
  feedGroups,
  feedHealth,
  fetchFeed,
  httpsUrl,
  listFeeds,
  type CatalogFeed,
  type NewsHit
} from "@cms/media-search";
import { paint } from "../tui.js";
import type { DevCtx } from "./context.js";
import { confirmAndRun, pickHit, readHit } from "./confirm.js";
import { subscribedIds } from "./http.js";
import { dim, E, hint, note, pick, setStage } from "./ui.js";

/** Tabla de feeds → elegir uno → tabla de titulares → confirmar y crear el vídeo. */
async function pickFeedAndRun(ctx: DevCtx, feeds: CatalogFeed[], title: string, subs: Set<string>): Promise<void> {
  const { lang, st } = ctx;
  const hl = feedHealth().grades;
  const i = await pick(ctx, {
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
  ctx.ui.busy("Leyendo el feed…");
  let hits: NewsHit[] = [];
  try {
    hits = await fetchFeed(httpsUrl(feeds[i]!.url), { limit: 40 });
  } catch (e) {
    note(ctx, ["", E(paint.yellow(st, `No se pudo leer el feed: ${(e as Error).message}`))]);
    return;
  } finally {
    ctx.ui.busy(undefined);
  }
  if (!hits.length) {
    note(ctx, ["", E("El feed no tiene entradas (puede haber cambiado: prueba otro).")]);
    return;
  }
  const h = await pickHit(ctx, hits);
  if (!h) return;
  return confirmAndRun(ctx, await readHit(ctx, h));
}

/** Países y temas con cuántos feeds utilizables tienen (y cuántos traen el texto completo = nota A). */
function groupRows(): { groups: ReturnType<typeof feedGroups>; rows: string[][] } {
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
  return { groups, rows };
}

/** Mejores primero: suscritos, y luego por nota de la validación real (A texto completo · B activo · C flojo · X falla · ? sin validar). */
function sortFeeds(feeds: CatalogFeed[], subs: Set<string>): CatalogFeed[] {
  const hl = feedHealth().grades,
    order: Record<string, number> = { A: 0, B: 1, "?": 2, C: 3, X: 4 };
  return [...feeds].sort(
    (a, b) =>
      Number(subs.has(b.id)) - Number(subs.has(a.id)) || order[hl.get(a.id) ?? "?"]! - order[hl.get(b.id) ?? "?"]!
  );
}

/** Catálogo de ≈ 830 feeds: país/tema (o texto) → tabla de feeds → tabla de titulares. */
export async function browseCatalog(ctx: DevCtx): Promise<void> {
  setStage(ctx, 0);
  const { groups, rows } = groupRows();
  hint(ctx, "número = elegir · o escribe una palabra a buscar · Enter = cancelar");
  const choice = await pick(ctx, {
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
    note(ctx, ["", E("Sin feeds para esa búsqueda.")]);
    return;
  }
  const subs = await subscribedIds(ctx);
  return pickFeedAndRun(
    ctx,
    sortFeeds(feeds, subs),
    "S · SOURCE — feeds (★ = suscrito · nota: A texto completo · B activo)",
    subs
  );
}

/** Los feeds que sondea n8n (los que suscribiste con feeds:subscribe). */
export async function mySubscriptions(ctx: DevCtx): Promise<void> {
  setStage(ctx, 0);
  const subs = await subscribedIds(ctx);
  const byId = new Map(listFeeds({ includeNonNews: true }).map((f) => [f.id, f]));
  const feeds = [...subs].flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []));
  if (!feeds.length) {
    note(ctx, [
      "",
      E("Aún no hay feeds suscritos."),
      E(dim(ctx, "Suscribe los buenos con:  npm run cms -- feeds:subscribe --grade B --group Spain --limit 20"))
    ]);
    return;
  }
  return pickFeedAndRun(ctx, feeds, `S · SOURCE — mis feeds suscritos (n8n los lee cada 15 min)`, subs);
}
