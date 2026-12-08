import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import {
  articlesLastHour,
  getChannelContext,
  receiveArticle,
  setArticleContext,
  setArticleVisuals,
  parseArticleVisuals
} from "@cms/database";
import {
  CONCEPTS,
  FAMILY_LABEL,
  REAL_KINDS,
  coursePlan,
  missingPrereqs,
  parseTutorial,
  detectConcepts,
  TUTORIAL_MARK,
  tutorialContent,
  tutorialTitle
} from "@cms/renderer";
import { exampleInstruments } from "@cms/market";
import {
  LITERAL_WORDS,
  literalContent,
  planTopicResearch,
  verifyTopic,
  type TopicVerification,
  type VerifySource
} from "@cms/ai";
import { pool as runPool } from "@cms/dossier";
import { netMark, netSince } from "@cms/netwatch";
import {
  articleFromHit,
  planSearch,
  researchNews,
  searchNews,
  searchWiki,
  type NewsHit,
  type ResearchResult
} from "@cms/media-search";

/**
 * Tema general → vídeo verificado. El modelo local planifica qué buscar; la app trae las noticias reales (y Wikipedia como referencia) y las lee;
 * el modelo coteja los hechos entre fuentes (corroborado / una sola fuente / contradicho) y propone informe + guion borrador. La persona ve la
 * propuesta ANTES de crear nada; al aprobarla se crea el artículo con el informe verificado y el pipeline habitual (guion final solo con datos
 * corroborados, montaje y render) sigue su curso. Ningún hecho viaja al vídeo sin pasar por el cotejo.
 */
interface Entry {
  at: number;
  topic: string;
  verification: TopicVerification;
  sources: (VerifySource & { wiki?: boolean })[];
}
const cache = new Map<string, Entry>();
const TTL = 30 * 60 * 1000;
export const _topicCache = cache; // tests

export function registerAdminTopic(app: FastifyInstance, config: Config, pool: Pool) {
  let calls: number[] = [];
  const limited = () => {
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (calls.length >= 6) return true;
    calls.push(now);
    return false;
  };
  const readOne = async (h: NewsHit) => {
    let text = "";
    try {
      text = (await articleFromHit(h)).content;
    } catch {
      /* se usa el resumen */
    }
    return {
      title: h.title,
      url: h.url,
      source: h.source,
      published: h.published,
      text: text || h.content || h.summary || ""
    };
  };

  /** Tema → búsqueda real → lectura → cotejo del modelo → propuesta en caché con token. Nunca lanza: los fallos se devuelven como error. */
  const analyze = async (text: string) => {
    const mark = netMark(); // para saber cuántas peticiones de red fallaron DURANTE este análisis
    const det = planSearch(text);
    const llm = {
      baseUrl: config.OLLAMA_BASE_URL,
      model: config.OLLAMA_MODEL,
      numCtx: config.OLLAMA_NUM_CTX,
      allowRemote: config.ALLOW_REMOTE_OLLAMA
    };
    // 1) el modelo local decide QUÉ buscar (consultas variadas); si no está, se sigue con las reglas de siempre
    const mp = await planTopicResearch(text, llm);
    let research: ResearchResult | undefined;
    try {
      research = await researchNews(text, (x) => searchNews(x, { lang: config.CONTENT_LANGUAGE, limit: 10 }), {
        limit: 12,
        queries: mp.plan?.queries
      });
    } catch {
      /* researchNews ya captura los fallos por consulta; esto es solo red de seguridad */
    }
    // 2) se lee el texto de las noticias más relevantes (con límite de concurrencia para respetar a las fuentes)
    const sources: (VerifySource & { wiki?: boolean })[] = [];
    const read = await runPool((research?.hits ?? []).slice(0, 8), 3, readOne);
    sources.push(...read.filter((s) => s.text.trim() || s.title.trim()));
    // 3) Wikipedia como fuente de referencia adicional (no sustituye a las noticias: suma una voz independiente)
    try {
      const wiki = (await searchWiki(text, { lang: config.CONTENT_LANGUAGE, limit: 2 })).slice(0, 2);
      const w = await runPool(wiki, 2, readOne);
      sources.push(...w.map((s) => ({ ...s, wiki: true })));
    } catch {
      /* sin Wikipedia se sigue con las noticias */
    }
    // 4) el modelo coteja los hechos entre las fuentes y propone informe + guion borrador
    const v = await verifyTopic(text, sources, llm);
    if (v.error || !v.verification) throw new Error(v.error ?? "el modelo no devolvió una verificación válida");
    const now = Date.now();
    for (const [k, e] of cache) if (now - e.at > TTL) cache.delete(k);
    while (cache.size >= 50) cache.delete(cache.keys().next().value as string);
    const token = randomBytes(16).toString("hex");
    cache.set(token, { at: now, topic: text, verification: v.verification, sources });
    return {
      token,
      entry: cache.get(token)!,
      net: netSince(mark),
      plan: {
        title: mp.plan?.title || det.title || text.slice(0, 80),
        entities: det.entities,
        searched: research?.searched ?? [],
        model: mp.plan
          ? { used: true, queries: mp.plan.queries, instruments: [], events: [] }
          : { used: false, reason: mp.error ?? "" }
      }
    };
  };

  app.post<{ Body: { q?: unknown } }>("/v1/admin/topic/verify", async (req, reply) => {
    if (limited()) return reply.code(429).send({ error: "too_many_requests" });
    const q = typeof req.body?.q === "string" ? req.body.q.replace(/\s+/g, " ").trim().slice(0, 2000) : "";
    if (q.length < 3)
      return reply.code(400).send({ error: "query_too_short", message: "Escribe un tema (mínimo 3 letras)." });
    if (!config.OLLAMA_MODEL)
      return reply
        .code(409)
        .send({ error: "OLLAMA_NOT_CONFIGURED", message: "Define OLLAMA_MODEL para verificar temas." });
    let out;
    try {
      out = await analyze(q);
    } catch (e) {
      return reply
        .code(502)
        .send({ error: "verify_failed", message: `No se pudo verificar el tema: ${(e as Error).message}` });
    }
    if (!out.entry.sources.length)
      return reply.code(422).send({
        error: "nothing_to_use",
        message:
          "No se encontraron noticias ni fuentes sobre ese tema. Prueba con otras palabras o pega tu propio texto en «Mi propio texto»."
      });
    return {
      token: out.token,
      topic: out.entry.topic,
      verification: out.entry.verification,
      sources: out.entry.sources.map((s) => ({
        title: s.title,
        url: s.url,
        source: s.source,
        published: s.published,
        wiki: !!s.wiki
      })),
      net: out.net,
      plan: out.plan
    };
  });

  /**
   * Crea el artículo con el informe verificado como texto base: el pipeline escribe el guion final SOLO con esos datos (el contrato
   * «INFORME VERIFICADO» ya lo instruye) y lo monta con cms-render. Si la propuesta caducó se rehace sola con el tema que se mande.
   */
  app.post<{ Body: { token?: unknown; q?: unknown; context?: unknown; visuals?: unknown } }>(
    "/v1/admin/topic/create",
    async (req, reply) => {
      const t = typeof req.body?.token === "string" && /^[0-9a-f]{32}$/.test(req.body.token) ? req.body.token : "";
      let e = cache.get(t);
      let recovered = false;
      if (!e) {
        const q = typeof req.body?.q === "string" ? req.body.q.replace(/\s+/g, " ").trim().slice(0, 2000) : "";
        if (q.length < 3)
          return reply
            .code(410)
            .send({ error: "expired", message: "La propuesta caducó: vuelve a verificar el tema." });
        if (limited()) return reply.code(429).send({ error: "too_many_requests" });
        e = (await analyze(q)).entry; // la propuesta caducó: se rehace sola y se sigue
        recovered = true;
      }
      const ent = e;
      if (!ent.sources.length)
        return reply.code(422).send({
          error: "nothing_to_use",
          message: "No hay fuentes verificables para ese tema. Prueba con otras palabras."
        });
      if (config.INGEST_MAX_PER_HOUR > 0 && (await articlesLastHour(pool)) >= config.INGEST_MAX_PER_HOUR)
        return reply.code(429).send({ error: "ingest_rate_limited", limitPerHour: config.INGEST_MAX_PER_HOUR });
      const v = ent.verification;
      const by = (st: string) => v.claims.filter((c) => c.status === st);
      const nameOf = (n: number) => {
        const s = ent.sources[n - 1];
        if (!s) return `fuente ${n}`;
        if (s.source) return s.source;
        try {
          return new URL(s.url).hostname.replace(/^www\./, "");
        } catch {
          return `fuente ${n}`;
        }
      };
      const line = (c: (typeof v.claims)[number]) =>
        `- ${c.date ? `${c.date} · ` : ""}${c.statement} (${c.sources.map(nameOf).join(", ") || "sin fuente asignable"})`;
      // El informe es lo que manda: hechos cotejados entre fuentes. El contexto de las noticias sirve para explicar el porqué con palabras
      // propias pero NO para sacar cifras ni fechas (esas solo valen si están en el informe).
      const contexto = ent.sources
        .filter((s) => s.text.trim() && !s.wiki)
        .slice(0, 6)
        .map((s) => `- ${s.source || "Fuente"}: ${s.title}. ${s.text.replace(/\s+/g, " ").trim().slice(0, 600)}`)
        .join("\n");
      const content = [
        "INFORME VERIFICADO (tema general: los hechos fueron cotejados entre varias fuentes por el verificador local; usa como certeza SOLO los hechos corroborados).",
        "",
        v.report,
        by("corroborated").length
          ? `\nHECHOS CORROBORADOS (dos o más fuentes de acuerdo):\n${by("corroborated").map(line).join("\n")}`
          : "",
        by("unverified").length
          ? `\nHECHOS DE UNA SOLA FUENTE (menciónalos atribuyendo «según …», nunca como certeza):\n${by("unverified").map(line).join("\n")}`
          : "",
        by("contradicted").length
          ? `\nPUNTOS CONTRADICHOS ENTRE FUENTES (no los dé como hecho cerrado; cuente el desacuerdo):\n${by("contradicted").map(line).join("\n")}`
          : "",
        `\nFUENTES:\n${ent.sources.map((s) => `- ${s.source || "Fuente"}: ${s.title} (${s.url})`).join("\n")}`,
        contexto
          ? `\nCONTEXTO DE LAS NOTICIAS (solo para entender el porqué; NO uses cifras ni fechas de esta parte, solo las del informe):\n${contexto}`
          : ""
      ]
        .filter(Boolean)
        .join("\n");
      const key = createHash("sha256")
        .update(`t|${ent.topic}|${v.report.slice(0, 300)}|${v.claims.length}`)
        .digest("hex")
        .slice(0, 24);
      const r = await receiveArticle(pool, {
        sourceId: "admin",
        externalId: `topic:${key}`,
        url: `https://topic.local/${key}`,
        title: ent.topic.slice(0, 100),
        content: content.slice(0, 100_000),
        language: config.CONTENT_LANGUAGE
      });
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
      const notes: string[] = [];
      if (recovered) notes.push("La propuesta había caducado: se volvió a verificar el tema.");
      return reply.code(r.created ? 202 : 200).send({
        status: r.created ? "accepted" : "duplicate",
        id: r.id,
        notes
      });
    }
  );

  /**
   * GUION COMPLETO escrito en «Tema»: ingesta directa. Lo que escribe la persona es el guion que se locuta y se monta (sin modelo que lo
   * reescriba ni contraste). Si nombra conceptos de bolsa puede ir como clase (escenas de conceptos, sin fotos).
   */
  const scriptInfo = (raw: string) => {
    const script = raw.replace(/\s+/g, " ").trim();
    const words = script ? script.split(" ").length : 0;
    const concepts = detectConcepts(script, 4).map((c) => ({ id: c.kind, label: c.label }));
    // primera frase: termina en . ! ? … seguido de espacio o fin (el punto de «503.000» no corta)
    const first = (script.match(/^.+?[.!?…](?=\s|$)/)?.[0] ?? script).replace(/^[¿¡]/, "").trim();
    return { script, words, seconds: Math.round(words / 2.75), concepts, title: first.slice(0, 100) };
  };
  app.post<{ Body: { script?: unknown } }>("/v1/admin/topic/script/preview", async (req, reply) => {
    if (typeof req.body?.script !== "string") return reply.code(400).send({ error: "invalid_body" });
    const s = scriptInfo(req.body.script.slice(0, 20_000));
    return { words: s.words, seconds: s.seconds, concepts: s.concepts, title: s.title, range: LITERAL_WORDS };
  });
  app.post<{
    Body: { script?: unknown; title?: unknown; tutorial?: unknown; context?: unknown; visuals?: unknown };
  }>("/v1/admin/topic/script", async (req, reply) => {
    if (typeof req.body?.script !== "string") return reply.code(400).send({ error: "invalid_body" });
    const s = scriptInfo(req.body.script.slice(0, 20_000));
    if (s.words < LITERAL_WORDS[0] || s.words > LITERAL_WORDS[1])
      return reply.code(400).send({
        error: "script_length",
        message: `El guion debe tener entre ${LITERAL_WORDS[0]} y ${LITERAL_WORDS[1]} palabras (tiene ${s.words}).`
      });
    if (config.INGEST_MAX_PER_HOUR > 0 && (await articlesLastHour(pool)) >= config.INGEST_MAX_PER_HOUR)
      return reply.code(429).send({ error: "ingest_rate_limited", limitPerHour: config.INGEST_MAX_PER_HOUR });
    const ids = req.body.tutorial === true ? s.concepts.map((c) => c.id) : [];
    const title =
      typeof req.body.title === "string" && req.body.title.trim().length >= 3
        ? req.body.title.replace(/\s+/g, " ").trim().slice(0, 100)
        : ids.length
          ? tutorialTitle(ids)
          : s.title;
    const key = createHash("sha256").update(`lit|${s.script}`).digest("hex").slice(0, 24);
    const r = await receiveArticle(pool, {
      sourceId: "admin",
      externalId: `script:${key}`,
      url: `https://topic.local/script-${key}`,
      title,
      content: literalContent(s.script, ids.length ? { mark: TUTORIAL_MARK, ids } : undefined),
      language: config.CONTENT_LANGUAGE
    });
    const c = req.body.context;
    if (
      c === "none" ||
      (typeof c === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c) &&
        (await getChannelContext(pool, c)))
    )
      await setArticleContext(pool, r.id, c);
    const vis = parseArticleVisuals(req.body.visuals);
    if (vis && r.created) await setArticleVisuals(pool, r.id, vis);
    return reply.code(r.created ? 202 : 200).send({
      status: r.created ? "accepted" : "duplicate",
      id: r.id,
      words: s.words,
      tutorial: ids.length > 0,
      concepts: ids
    });
  });

  /** Catálogo de conceptos de bolsa para el selector del panel, agrupado por familia (de menos a más nivel dentro de cada una). */
  app.get("/v1/admin/topic/concepts", async () => {
    const fams = Object.entries(FAMILY_LABEL).map(([id, label]) => ({
      id,
      label,
      items: CONCEPTS.filter((c) => c.family === id)
        .sort((a, b) => a.level - b.level)
        .map((c) => ({
          id: c.id,
          label: c.label,
          level: c.level,
          def: c.def,
          requires: c.requires ?? [],
          real: REAL_KINDS.has(c.id)
        }))
    }));
    return {
      max: 3,
      maxExtended: 4,
      families: fams.filter((f) => f.items.length),
      // valores para el «ejemplo real» (velas diarias de verdad en los indicadores que se calculan de los precios)
      examples: exampleInstruments().map((i) => ({ id: i.id, label: `${i.name} (${i.ticker})`, kind: i.kind }))
    };
  });

  /**
   * Plan de curso: todos los conceptos en episodios de hasta 3, de menos a más nivel, cada uno apoyado solo en los anteriores. Marca como
   * hechos los episodios cuyos conceptos ya salieron en tutoriales creados (lectura de los artículos de tutorial; nada se crea aquí).
   */
  app.get("/v1/admin/topic/course", async () => {
    const rows = (
      await pool.query<{ content: string }>(
        "SELECT content FROM articles WHERE external_id LIKE 'tutorial:%' ORDER BY received_at DESC LIMIT 500"
      )
    ).rows;
    const covered = new Set(rows.flatMap((r) => parseTutorial(r.content)?.ids ?? []));
    const eps = coursePlan();
    return {
      episodes: eps.map((e) => ({
        ...e,
        familyLabel: FAMILY_LABEL[e.family],
        labels: e.ids.map((id) => CONCEPTS.find((c) => c.id === id)!.label),
        done: e.ids.every((id) => covered.has(id))
      })),
      done: eps.filter((e) => e.ids.every((id) => covered.has(id))).length,
      total: eps.length
    };
  });

  /**
   * Tutorial de conceptos de bolsa (tema libre): SIN búsqueda ni cotejo de fuentes. Crea el artículo con el texto didáctico (conceptos, definiciones y
   * reglas) y el pipeline habitual escribe el guion y monta el vídeo con las escenas ilustradas de cada concepto. Hasta 3 conceptos (4 como máximo).
   */
  app.post<{ Body: { concepts?: unknown; q?: unknown; context?: unknown; visuals?: unknown; example?: unknown } }>(
    "/v1/admin/topic/tutorial",
    async (req, reply) => {
      const raw = Array.isArray(req.body?.concepts) ? req.body.concepts : [];
      const known = new Set(CONCEPTS.map((c) => c.id));
      const ids = [...new Set(raw.filter((x): x is string => typeof x === "string" && known.has(x)))];
      if (!ids.length)
        return reply.code(400).send({ error: "no_concepts", message: "Elige al menos un concepto de la lista." });
      if (ids.length > 4)
        return reply
          .code(400)
          .send({ error: "too_many_concepts", message: "Como máximo 4 conceptos por vídeo (lo ideal: 2-3)." });
      const q = typeof req.body?.q === "string" ? req.body.q.replace(/\s+/g, " ").trim().slice(0, 500) : "";
      // ejemplo real (opcional): un valor del catálogo y al menos un concepto que se calcule de los precios
      let example: { id: string; name: string } | undefined;
      if (req.body?.example !== undefined && req.body.example !== "") {
        const ins = exampleInstruments().find((i) => i.id === req.body!.example);
        if (!ins)
          return reply.code(400).send({ error: "unknown_example", message: "Ese valor no está en el catálogo." });
        if (!ids.some((id) => REAL_KINDS.has(id)))
          return reply.code(400).send({
            error: "example_not_applicable",
            message:
              "El ejemplo real solo sirve para indicadores que se calculan de los precios (medias, bandas, MACD, RSI, estocástico, volumen)."
          });
        example = { id: ins.id, name: ins.name };
      }
      if (config.INGEST_MAX_PER_HOUR > 0 && (await articlesLastHour(pool)) >= config.INGEST_MAX_PER_HOUR)
        return reply.code(429).send({ error: "ingest_rate_limited", limitPerHour: config.INGEST_MAX_PER_HOUR });
      const key = createHash("sha256")
        .update(`tut|${ids.join(",")}|${q}|${randomBytes(6).toString("hex")}`)
        .digest("hex")
        .slice(0, 24);
      const r = await receiveArticle(pool, {
        sourceId: "admin",
        externalId: `tutorial:${key}`,
        url: `https://topic.local/tutorial-${key}`,
        title: (q || tutorialTitle(ids)).slice(0, 100),
        content: tutorialContent(ids, q, example),
        language: config.CONTENT_LANGUAGE
      });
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
      return reply.code(202).send({
        status: "accepted",
        id: r.id,
        concepts: ids,
        extended: ids.length > 3,
        example: example?.id ?? null,
        // aviso (no bloquea): lo que algún concepto da por sabido y no se ha elegido
        prereqs: missingPrereqs(ids)
      });
    }
  );
}
