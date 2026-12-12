import { fetchFeed, searchNews } from "@cms/media-search";
import type { ConfigContext } from "./types.js";

/** Lista titulares de un tema. Sin resultados termina con código de salida 1. */
export async function newsSearch({ pos, flags }: ConfigContext): Promise<void> {
  const q = pos.join(" ").trim();
  if (!q) throw new Error('Uso: news:search "tema"');
  const hits = await searchNews(q, { lang: flags.lang ?? "es", limit: 10 });
  if (!hits.length) {
    console.log("Sin resultados.");
    process.exitCode = 1;
    return;
  }
  hits.forEach((h, i) =>
    console.log(
      `${i + 1}. ${h.title}${h.source ? ` — ${h.source}` : ""}${h.content ? "  [texto completo]" : ""}\n   ${h.url}${h.summary ? `\n   ${h.summary.slice(0, 160)}` : ""}`
    )
  );
  console.log(
    "\nElige una y ejecuta: npm run cms -- article:add <url>   (o usa «dev» → n, que usa el resumen del RSS si la web bloquea la descarga)"
  );
}

export async function newsFeed({ pos }: ConfigContext): Promise<void> {
  if (!pos[0]) throw new Error("Uso: news:feed <url-del-feed-rss>");
  const hits = await fetchFeed(pos[0], { limit: 20 });
  hits.forEach((h, i) =>
    console.log(
      `${i + 1}. ${h.title}${h.content ? "  [texto completo]" : ""}\n   ${h.url}${h.summary ? `\n   ${h.summary.slice(0, 160)}` : ""}`
    )
  );
}
