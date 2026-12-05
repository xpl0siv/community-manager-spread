import { get, type NewsHit } from "./article.js";
import type { FetchDeps } from "./index.js";

/**
 * Wikipedia (API pública, sin clave) como fuente de CONSULTA: sirve para fijar fechas y hechos de referencia (elecciones, crisis, decisiones de
 * bancos centrales) que las noticias de última hora no repiten. Se usa el extracto de texto plano de cada página; se cita como «Wikipedia».
 */
export async function searchWiki(q: string, o: FetchDeps & { lang?: string; limit?: number } = {}): Promise<NewsHit[]> {
  const query = q.replace(/\s+/g, " ").trim().slice(0, 120);
  if (query.length < 3) return [];
  const lang = /^[a-z]{2}$/.test(o.lang ?? "") ? o.lang! : "es";
  const url =
    `https://${lang}.wikipedia.org/w/api.php?` +
    new URLSearchParams({
      action: "query",
      generator: "search",
      gsrsearch: query,
      gsrlimit: String(o.limit ?? 3),
      prop: "extracts",
      explaintext: "1",
      exlimit: String(o.limit ?? 3),
      exchars: "3500",
      format: "json",
      redirects: "1"
    }).toString();
  const r = await get(url, { ...o, accept: "application/json", maxBytes: 1024 * 1024 });
  const j = JSON.parse(new TextDecoder().decode(r.body)) as {
    query?: { pages?: Record<string, { title?: string; index?: number; extract?: string }> };
  };
  return Object.values(j.query?.pages ?? {})
    .filter((p) => p.title && p.extract && p.extract.length > 80)
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .map((p) => ({
      title: p.title!,
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title!.replace(/ /g, "_"))}`,
      source: "Wikipedia",
      content: p.extract!.replace(/\n{2,}/g, "\n"),
      summary: p.extract!.slice(0, 300)
    }));
}
