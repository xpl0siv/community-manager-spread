import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { DossierData } from "@cms/contracts";
import { articlesLastHour, getChannelContext, receiveArticle, setArticleContext, setSetting } from "@cms/database";
import { analyzeTopic, clampDossier, dossierFacts, dossierReady, type Dossier, type TopicDeps } from "@cms/dossier";
import { fetchSeries, lookupInstrument } from "@cms/market";
import { articleFromHit, searchNews } from "@cms/media-search";

/**
 * Formato de bolsa («porquecae»): de un TEMA a un dossier verificado. Se buscan noticias, se detectan instrumentos y hechos con fecha, se descargan
 * las series reales y cada hecho se contrasta con la serie. La persona ve la propuesta (con avisos) antes de crear nada; el vídeo recalcula los
 * precios con los datos del día del render. Ningún modelo escribe cifras.
 */
interface Entry {
  at: number;
  dossier: Dossier;
}
const cache = new Map<string, Entry>();
const TTL = 30 * 60 * 1000;
export const _dossierCache = cache; // tests
/** Solo tests: sustituye la red (búsqueda, lectura y series). */
export const dossierDeps: { deps?: TopicDeps } = {};

export function registerAdminDossier(app: FastifyInstance, config: Config, pool: Pool) {
  let calls: number[] = [];
  const limited = () => {
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (calls.length >= 6) return true;
    calls.push(now);
    return false;
  };
  const realDeps = (): TopicDeps => ({
    lookup: (name) => lookupInstrument(name),
    search: (q) => searchNews(q, { lang: config.CONTENT_LANGUAGE, limit: 10 }),
    read: async (h) => (await articleFromHit(h)).content,
    series: (i, days) =>
      fetchSeries(i, days, {
        twelveDataKey: config.TWELVEDATA_API_KEY || undefined,
        cacheDir: path.join(config.DATA_ROOT, "market")
      })
  });

  app.post<{ Body: { q?: unknown; ranking?: unknown } }>("/v1/admin/sources/dossier", async (req, reply) => {
    if (limited()) return reply.code(429).send({ error: "too_many_requests" });
    const q = typeof req.body?.q === "string" ? req.body.q.replace(/\s+/g, " ").trim().slice(0, 120) : "";
    if (q.length < 3) return reply.code(400).send({ error: "query_too_short" });
    const d = await analyzeTopic(q, dossierDeps.deps ?? realDeps(), { ranking: req.body?.ranking === true });
    const now = Date.now();
    for (const [k, v] of cache) if (now - v.at > TTL) cache.delete(k);
    while (cache.size >= 50) cache.delete(cache.keys().next().value as string);
    const token = randomBytes(16).toString("hex");
    cache.set(token, { at: now, dossier: d });
    return { token, dossier: d, ready: dossierReady(d) };
  });

  /** Crea el artículo con los hechos verificados como texto base del guion y guarda el dossier para el render. */
  app.post<{ Body: { token?: unknown; context?: unknown } }>("/v1/admin/sources/dossier/create", async (req, reply) => {
    const t = typeof req.body?.token === "string" && /^[0-9a-f]{32}$/.test(req.body.token) ? req.body.token : "";
    const e = cache.get(t);
    if (!e)
      return reply.code(410).send({ error: "expired", message: "La propuesta caducó: vuelve a analizar el tema." });
    const d = e.dossier;
    if (!dossierReady(d))
      return reply
        .code(422)
        .send({ error: "dossier_incomplete", message: "No hay hechos verificados suficientes para el vídeo." });
    const parsed = DossierData.safeParse(clampDossier(d));
    if (!parsed.success) {
      const issues = parsed.error.issues.slice(0, 3);
      return reply.code(422).send({
        error: "dossier_invalid",
        message: `El dossier no cumple el formato (${issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}). Vuelve a analizar el tema; si persiste, avísanos con este texto.`,
        issues
      });
    }
    if (config.INGEST_MAX_PER_HOUR > 0 && (await articlesLastHour(pool)) >= config.INGEST_MAX_PER_HOUR)
      return reply.code(429).send({ error: "ingest_rate_limited", limitPerHour: config.INGEST_MAX_PER_HOUR });
    const content = `${dossierFacts(d)}\n\nFuentes:\n${d.sources.map((s) => `- ${s.source}: ${s.title}`).join("\n")}`;
    const key = createHash("sha256")
      .update(`${d.topic}|${d.asOf}|${d.tickers.map((x) => x.id).join(",")}`)
      .digest("hex")
      .slice(0, 24);
    const r = await receiveArticle(pool, {
      sourceId: "admin",
      externalId: `dossier:${key}`,
      url: `https://dossier.local/${key}`,
      title: d.topic,
      content: content.slice(0, 100_000),
      language: config.CONTENT_LANGUAGE
    });
    // el dossier se guarda aparte (se adjunta al análisis cuando el modelo escribe el guion)
    await setSetting(pool, `dossier:${r.id}`, parsed.data);
    const c = req.body?.context;
    if (c === "none" || (typeof c === "string" && /^[0-9a-f-]{36}$/i.test(c) && (await getChannelContext(pool, c))))
      await setArticleContext(pool, r.id, c);
    return reply.code(r.created ? 202 : 200).send({ status: r.created ? "accepted" : "duplicate", id: r.id });
  });
}
