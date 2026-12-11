import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { DossierData } from "@cms/contracts";
import {
  articlesLastHour,
  getChannelContext,
  receiveArticle,
  setArticleContext,
  setArticleVisuals,
  parseArticleVisuals,
  setSetting
} from "@cms/database";
import {
  analyzeTopic,
  clampDossier,
  dossierFacts,
  dossierReady,
  fallbackContent,
  type Dossier,
  type DossierHit,
  type TopicDeps
} from "@cms/dossier";
import { fetchSeries, lookupInstrument } from "@cms/market";
import { planTopic, type ModelPlan } from "@cms/ai";
import { netMark, netSince } from "@cms/netwatch";
import {
  articleFromHit,
  fetchSiteLogo,
  planSearch,
  researchNews,
  searchNews,
  searchWiki,
  type ResearchResult
} from "@cms/media-search";

/**
 * Formato de bolsa («porquecae»): de un TEMA a un dossier verificado. Se buscan noticias, se detectan instrumentos y hechos con fecha, se descargan
 * las series reales y cada hecho se contrasta con la serie. La persona ve la propuesta (con avisos) antes de crear nada; el vídeo recalcula los
 * precios con los datos del día del render. Ningún modelo escribe cifras.
 */
interface Entry {
  at: number;
  dossier: Dossier;
  /** Noticias leídas: sirven de texto base si el dossier no puede llevar gráficos. */
  hits: DossierHit[];
}
const cache = new Map<string, Entry>();
const TTL = 30 * 60 * 1000;
export const _dossierCache = cache; // tests
/** Solo tests: sustituye la red (búsqueda, lectura y series). */
export const dossierDeps: {
  deps?: TopicDeps;
  resetLimit?: () => void;
  /** Solo tests: sustituye al modelo local que planifica la búsqueda. */
  planner?: (text: string) => Promise<{ plan?: ModelPlan; error?: string }>;
  /** Solo tests: sustituye la descarga del logotipo desde la web oficial. */
  fetchSiteLogo?: typeof fetchSiteLogo;
} = {};

export function registerAdminDossier(app: FastifyInstance, config: Config, pool: Pool) {
  let calls: number[] = [];
  dossierDeps.resetLimit = () => {
    calls = [];
  };
  const limited = () => {
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (calls.length >= 6) return true;
    calls.push(now);
    return false;
  };
  const realDeps = (): TopicDeps => ({
    lookup: (name) => lookupInstrument(name),
    wiki: (q) => searchWiki(q, { lang: config.CONTENT_LANGUAGE }),
    search: (q) => searchNews(q, { lang: config.CONTENT_LANGUAGE, limit: 10 }),
    read: async (h) => (await articleFromHit(h)).content,
    series: (i, days) =>
      fetchSeries(i, days, {
        twelveDataKey: config.TWELVEDATA_API_KEY || undefined,
        cacheDir: path.join(config.DATA_ROOT, "market")
      })
  });

  const analyze = async (text: string, ranking: boolean) => {
    const hits: DossierHit[] = [];
    const mark = netMark(); // para saber cuántas peticiones de red fallaron DURANTE este análisis
    const det = planSearch(text);
    // 1) el modelo local interpreta el tema y decide QUÉ buscar (consultas, valores, hechos con fecha); si no está, se sigue con reglas
    const planner =
      dossierDeps.planner ??
      ((t: string) =>
        planTopic(t, {
          baseUrl: config.OLLAMA_BASE_URL,
          model: config.OLLAMA_MODEL,
          numCtx: config.OLLAMA_NUM_CTX,
          allowRemote: config.ALLOW_REMOTE_OLLAMA
        }));
    const mp = await planner(text);
    const model = mp.plan;
    let research: ResearchResult | undefined;
    const base = dossierDeps.deps ?? realDeps();
    const deps: TopicDeps = {
      ...base,
      searchQuery: base.search,
      // 2) se investiga el texto (consultas del modelo + reglas + 2.ª ronda) con el buscador real o el simulado de los tests
      search: async () => {
        research = await researchNews(text, (x) => base.search(x), { limit: 10, queries: model?.queries });
        return research.hits;
      }
    };
    const d = await analyzeTopic(model?.title || det.title || text.slice(0, 80), deps, {
      ranking,
      hitsOut: hits,
      modelPlan: model
    });
    const now = Date.now();
    for (const [k, v] of cache) if (now - v.at > TTL) cache.delete(k);
    while (cache.size >= 50) cache.delete(cache.keys().next().value as string);
    const token = randomBytes(16).toString("hex");
    const entry: Entry = { at: now, dossier: d, hits };
    cache.set(token, entry);
    return {
      token,
      entry,
      net: netSince(mark),
      plan: {
        title: d.topic,
        entities: det.entities,
        searched: research?.searched ?? [],
        model: model
          ? {
              used: true,
              queries: model.queries,
              instruments: model.instruments,
              events: model.events.map((e) => e.label)
            }
          : { used: false, reason: mp.error ?? "" }
      }
    };
  };
  /** Se puede seguir con valores y gráficos, o al menos con las noticias leídas (vídeo normal). Solo no hay nada que hacer sin noticias ni datos. */
  const canContinue = (e: Entry) => dossierReady(e.dossier) || e.hits.some((h) => h.text.trim() || h.title.trim());

  app.post<{ Body: { q?: unknown; ranking?: unknown } }>("/v1/admin/sources/dossier", async (req, reply) => {
    if (limited()) return reply.code(429).send({ error: "too_many_requests" });
    const q = typeof req.body?.q === "string" ? req.body.q.replace(/\s+/g, " ").trim().slice(0, 2000) : "";
    if (q.length < 3) return reply.code(400).send({ error: "query_too_short" });
    const { token, entry, plan, net } = await analyze(q, req.body?.ranking === true);
    return {
      token,
      dossier: entry.dossier,
      ready: dossierReady(entry.dossier),
      canContinue: canContinue(entry),
      plan,
      net
    };
  });

  /**
   * Crea el artículo y, si se puede, guarda el dossier para el render con gráficos. NUNCA bloquea por un dossier imperfecto: si la propuesta caducó se
   * vuelve a analizar el tema; si no hay valores con serie o el formato no es válido se sigue como vídeo normal con las noticias leídas (y un aviso).
   * Solo se detiene cuando no hay ni noticias ni datos de los que partir.
   */
  app.post<{ Body: { token?: unknown; q?: unknown; context?: unknown; visuals?: unknown; logoSite?: unknown } }>(
    "/v1/admin/sources/dossier/create",
    async (req, reply) => {
      const t = typeof req.body?.token === "string" && /^[0-9a-f]{32}$/.test(req.body.token) ? req.body.token : "";
      let e = cache.get(t);
      let recovered = false;
      if (!e) {
        const q = typeof req.body?.q === "string" ? req.body.q.replace(/\s+/g, " ").trim().slice(0, 2000) : "";
        if (q.length < 3)
          return reply.code(410).send({ error: "expired", message: "La propuesta caducó: vuelve a analizar el tema." });
        if (limited()) return reply.code(429).send({ error: "too_many_requests" });
        e = (await analyze(q, false)).entry; // la propuesta caducó: se rehace sola y se sigue
        recovered = true;
      }
      const d0 = clampDossier(e.dossier);
      // logotipo de la empresa desde SU web oficial (opcional): si no se encuentra uno vectorial, se sigue sin logo y se avisa
      const logoNotes: string[] = [];
      let logo: DossierData["logo"];
      const site = typeof req.body?.logoSite === "string" ? req.body.logoSite.trim().slice(0, 200) : "";
      if (site) {
        try {
          if (!/^https:\/\//i.test(site)) throw new Error("la web debe empezar por https://");
          logo = (await (dossierDeps.fetchSiteLogo ?? fetchSiteLogo)(site)) ?? undefined;
          if (!logo) logoNotes.push("No se encontró un logotipo vectorial en esa web: el vídeo sale sin logo.");
        } catch (err) {
          logoNotes.push(`Logotipo omitido (${(err as Error).message}).`);
        }
      }
      const d = logo ? { ...d0, logo } : d0;
      const parsed = DossierData.safeParse(d);
      const full = dossierReady(d) && parsed.success;
      if (!full && !canContinue(e))
        return reply.code(422).send({
          error: "nothing_to_use",
          message:
            "No se encontraron noticias ni datos de ese tema. Prueba con otras palabras o pega tu propio texto en «Mi propio texto»."
        });
      const reasons: string[] = [...logoNotes];
      if (recovered) reasons.push("La propuesta había caducado: se volvió a analizar el tema.");
      if (!dossierReady(d))
        reasons.push("No hay valores con hechos verificables: se crea como vídeo normal, sin gráficos de bolsa.");
      else if (!parsed.success)
        reasons.push(
          `El dossier no cumple el formato (${parsed.error.issues
            .slice(0, 2)
            .map((i) => i.path.join("."))
            .join(", ")}): se crea como vídeo normal, sin gráficos de bolsa.`
        );
      if (config.INGEST_MAX_PER_HOUR > 0 && (await articlesLastHour(pool)) >= config.INGEST_MAX_PER_HOUR)
        return reply.code(429).send({ error: "ingest_rate_limited", limitPerHour: config.INGEST_MAX_PER_HOUR });
      // El informe es lo que manda: datos verificados (series, fechas de las fuentes, contraste) + el CONTEXTO de las noticias leídas, que sirve para
      // explicar el porqué con palabras propias pero NO para sacar cifras ni fechas (esas solo valen si están en el informe).
      const contexto = e.hits
        .filter((h) => h.text.trim())
        .slice(0, 6)
        .map((h) => `- ${h.source || "Fuente"}: ${h.title}. ${h.text.replace(/\s+/g, " ").trim().slice(0, 600)}`)
        .join("\n");
      const content = full
        ? `INFORME VERIFICADO (series de precios reales y fuentes contrastadas).\n\n${dossierFacts(d)}${
            contexto
              ? `\n\nCONTEXTO DE LAS NOTICIAS (solo para entender el porqué; NO uses cifras ni fechas de esta parte, solo las del informe):\n${contexto}`
              : ""
          }\n\nFuentes:\n${d.sources.map((s) => `- ${s.source}: ${s.title}`).join("\n")}`
        : fallbackContent(d, e.hits);
      const key = createHash("sha256")
        .update(`${full ? "d" : "n"}|${d.topic}|${d.asOf}|${d.tickers.map((x) => x.id).join(",")}`)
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
      if (full && parsed.success) await setSetting(pool, `dossier:${r.id}`, parsed.data);
      const c = req.body?.context;
      if (
        c === "none" ||
        (typeof c === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c) &&
          (await getChannelContext(pool, c)))
      )
        await setArticleContext(pool, r.id, c);
      const vis = parseArticleVisuals(req.body?.visuals);
      if (vis && r.created) await setArticleVisuals(pool, r.id, vis);
      return reply.code(r.created ? 202 : 200).send({
        status: r.created ? "accepted" : "duplicate",
        id: r.id,
        degraded: !full,
        notes: reasons
      });
    }
  );
}
