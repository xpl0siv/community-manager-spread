import { netMark, netSince } from "@cms/netwatch";
import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { needsTranslation, languageName } from "@cms/ai";
import {
  articlesLastHour,
  getChannelContext,
  receiveArticle,
  setArticleContext,
  setArticleVisuals,
  parseArticleVisuals
} from "@cms/database";
import {
  articleFromHit,
  fetchArticle,
  fetchFeed,
  htmlToText,
  httpsUrl,
  isSafeFeedUrl,
  loadCatalog,
  looksLikeHtml,
  researchNews,
  searchNews,
  type NewsHit,
  type ResolvedArticle
} from "@cms/media-search";

/**
 * «Publicación individual» de /admin: el mismo flujo que `dev` en la terminal. Elegir un feed (o una URL, un tema o tu propio texto), elegir
 * una noticia, crear el artículo y seguirlo (guion con Ollama → render → aprobación → publicación). Todo lo que se descarga usa las protecciones
 * SSRF del resto del proyecto; el cliente nunca manda una URL de noticia al crear: solo un token que apunta a lo que el servidor ya leyó.
 */
interface Entry {
  at: number;
  hit?: NewsHit;
  article?: ResolvedArticle;
}
const cache = new Map<string, Entry>();
const TTL = 30 * 60 * 1000;
const put = (e: Omit<Entry, "at">): string => {
  const now = Date.now();
  for (const [k, v] of cache) if (now - v.at > TTL) cache.delete(k);
  while (cache.size >= 400) cache.delete(cache.keys().next().value as string);
  const t = randomBytes(16).toString("hex");
  cache.set(t, { ...e, at: now });
  return t;
};
const get = (t: unknown): Entry | undefined =>
  typeof t === "string" && /^[0-9a-f]{32}$/.test(t) ? cache.get(t) : undefined;
export const _sourceCache = cache; // tests

export const _hits = {
  list: (hits: NewsHit[]) =>
    hits.map((h) => ({
      token: put({ hit: h }),
      title: h.title,
      source: h.source ?? "",
      published: h.published ?? "",
      text: h.content ? "completo" : "resumen"
    }))
};

export function registerAdminSources(app: FastifyInstance, config: Config, pool: Pool) {
  let calls: number[] = [];
  const limited = () => {
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (calls.length >= 30) return true;
    calls.push(now);
    return false;
  };
  const fail = (e: unknown) => ({ error: "source_failed", message: (e as Error).message });

  const headlines = async (url: string) => _hits.list(await fetchFeed(url, { limit: 40 }));

  app.post<{ Body: { feedId?: unknown; url?: unknown } }>("/v1/admin/sources/feed", async (req, reply) => {
    if (limited()) return reply.code(429).send({ error: "too_many_requests" });
    const { feedId, url } = req.body ?? {};
    let target: string;
    if (typeof feedId === "string") {
      const f = loadCatalog().feeds.find((x) => x.id === feedId);
      if (!f) return reply.code(404).send({ error: "unknown_feed" });
      target = httpsUrl(f.url);
    } else if (typeof url === "string" && /^https?:\/\//i.test(url)) target = httpsUrl(url.trim());
    else return reply.code(400).send({ error: "feedId_or_url_required" });
    try {
      return { kind: "feed", items: await headlines(target) };
    } catch (e) {
      return reply.code(502).send(fail(e));
    }
  });

  // Tema o TEXTO libre: se planifican varias consultas (entidades y palabras clave), se busca y se «atan cabos» con una 2.ª ronda
  app.post<{ Body: { q?: unknown } }>("/v1/admin/sources/news", async (req, reply) => {
    if (limited()) return reply.code(429).send({ error: "too_many_requests" });
    const q = typeof req.body?.q === "string" ? req.body.q.replace(/\s+/g, " ").trim().slice(0, 2000) : "";
    if (q.length < 2) return reply.code(400).send({ error: "query_too_short" });
    try {
      const mark = netMark();
      const r = await researchNews(q, (x) => searchNews(x, { lang: config.CONTENT_LANGUAGE, limit: 8 }), { limit: 12 });
      return {
        kind: "feed",
        items: _hits.list(r.hits),
        plan: { title: r.plan.title, entities: r.plan.entities, searched: r.searched },
        net: netSince(mark)
      };
    } catch (e) {
      return reply.code(502).send(fail(e));
    }
  });

  // Una URL: si parece un feed RSS/Atom se listan sus noticias; si no, se lee como noticia.
  app.post<{ Body: { url?: unknown } }>("/v1/admin/sources/url", async (req, reply) => {
    if (limited()) return reply.code(429).send({ error: "too_many_requests" });
    const raw = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!/^https?:\/\//i.test(raw)) return reply.code(400).send({ error: "url_required" });
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      return reply.code(400).send({ error: "invalid_url" });
    }
    try {
      if (/(rss|atom|feed|\.xml)/i.test(u.pathname + u.search))
        return { kind: "feed", items: await headlines(httpsUrl(raw)) };
      const art = await fetchArticle(raw);
      return preview(
        { ...art, limited: false } as ResolvedArticle,
        put({ article: { ...art, limited: false } as ResolvedArticle }),
        "article"
      );
    } catch (e) {
      return reply.code(502).send(fail(e));
    }
  });

  const preview = (a: ResolvedArticle, token: string, kind: "article" = "article") => ({
    kind,
    token,
    title: a.title,
    siteName: a.siteName ?? "",
    url: a.url,
    language: a.language ?? null,
    chars: a.content.length,
    limited: a.limited,
    reason: a.reason ?? null,
    excerpt: a.content.slice(0, 700),
    target: config.CONTENT_LANGUAGE,
    targetName: languageName(config.CONTENT_LANGUAGE),
    translate: needsTranslation(a, config.CONTENT_LANGUAGE)
  });

  app.post<{ Body: { token?: unknown } }>("/v1/admin/sources/resolve", async (req, reply) => {
    if (limited()) return reply.code(429).send({ error: "too_many_requests" });
    const e = get(req.body?.token);
    if (!e) return reply.code(410).send({ error: "expired", message: "La lista caducó: vuelve a cargar el feed." });
    try {
      if (!e.article) e.article = await articleFromHit(e.hit!);
      return preview(e.article, req.body!.token as string);
    } catch (err) {
      return reply.code(502).send(fail(err));
    }
  });

  /** Crea el artículo (entra en el pipeline: Ollama → guion). Idempotente por URL: la misma noticia no se duplica. */
  const ingest = async (
    a: { url: string; title: string; content: string; language?: string | null },
    reply: { code: (n: number) => { send: (b: unknown) => unknown } },
    contextChoice?: string,
    visuals?: unknown
  ) => {
    // contexto elegido para este vídeo: una cuenta que TENGA contexto, o «none»
    if (contextChoice && contextChoice !== "none" && !(await getChannelContext(pool, contextChoice)))
      return reply.code(400).send({ error: "unknown_context", message: "Esa cuenta no tiene contexto guardado." });
    if (config.INGEST_MAX_PER_HOUR > 0 && (await articlesLastHour(pool)) >= config.INGEST_MAX_PER_HOUR)
      return reply.code(429).send({ error: "ingest_rate_limited", limitPerHour: config.INGEST_MAX_PER_HOUR });
    const content = looksLikeHtml(a.content) ? htmlToText(a.content) : a.content;
    const r = await receiveArticle(pool, {
      sourceId: "admin",
      externalId: a.url.slice(0, 500),
      url: a.url,
      title: a.title.replace(/\s+/g, " ").slice(0, 500),
      content: content.slice(0, 100_000),
      language: a.language ?? undefined
    });
    if (contextChoice) await setArticleContext(pool, r.id, contextChoice);
    const vis = parseArticleVisuals(visuals);
    if (vis && r.created) await setArticleVisuals(pool, r.id, vis);
    return reply.code(r.created ? 202 : 200).send({ status: r.created ? "accepted" : "duplicate", id: r.id });
  };
  const ctxOf = (v: unknown): string | undefined =>
    v === "none" || (typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))
      ? (v as string)
      : undefined;

  app.post<{ Body: { token?: unknown; context?: unknown; visuals?: unknown } }>(
    "/v1/admin/sources/create",
    async (req, reply) => {
      const e = get(req.body?.token);
      if (!e?.article)
        return reply.code(410).send({ error: "expired", message: "La noticia caducó: vuelve a elegirla." });
      return ingest(e.article, reply, ctxOf(req.body?.context), req.body?.visuals);
    }
  );

  app.post<{ Body: { title?: unknown; content?: unknown; language?: unknown; context?: unknown; visuals?: unknown } }>(
    "/v1/admin/sources/text",
    async (req, reply) => {
      const { title, content, language } = req.body ?? {};
      if (typeof title !== "string" || title.trim().length < 3 || title.length > 300)
        return reply.code(400).send({ error: "title_3_to_300" });
      if (typeof content !== "string" || content.trim().length < 80 || content.length > 100_000)
        return reply.code(400).send({ error: "content_80_to_100000" });
      const lang =
        typeof language === "string" && /^[a-z]{2}$/i.test(language) ? language.toLowerCase() : config.CONTENT_LANGUAGE;
      return ingest(
        { url: `https://manual.local/${Date.now()}`, title: title.trim(), content: content.trim(), language: lang },
        reply,
        ctxOf(req.body?.context),
        req.body?.visuals
      );
    }
  );
}
