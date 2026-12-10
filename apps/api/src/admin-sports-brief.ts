import { createHash } from "node:crypto";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import {
  articlesLastHour,
  getChannelContext,
  parseArticleVisuals,
  receiveArticle,
  setArticleContext,
  setArticleVisuals
} from "@cms/database";
import { LITERAL_WORDS, literalContent } from "@cms/ai";
import { narratePreview, narrateRecap, resolvePreview, resolveRecap } from "@cms/sports";

/**
 * Noticia deportiva comentada a partir de los datos: «previa» (estimación propia de probabilidades) o «resumen» de la jornada. El guion lo
 * escribe el código con plantillas y cifras de la fuente (ver narrate.ts); sin `create` solo se devuelve la propuesta para revisarla. Al crear,
 * entra por el mismo camino que un guion escrito a mano (ingesta literal): el pipeline monta las escenas de datos del mismo tema.
 */
export function registerAdminSportsBrief(app: FastifyInstance, config: Config, pool: Pool) {
  let calls: number[] = [];
  app.post<{ Body: { kind?: unknown; league?: unknown; create?: unknown; context?: unknown; visuals?: unknown } }>(
    "/v1/admin/sports/brief",
    async (req, reply) => {
      const now = Date.now();
      calls = calls.filter((t) => now - t < 60_000);
      if (calls.length >= 6) return reply.code(429).send({ error: "rate_limited" });
      calls.push(now);
      const kind = req.body?.kind === "previa" || req.body?.kind === "resumen" ? req.body.kind : undefined;
      const league =
        typeof req.body?.league === "string" ? req.body.league.replace(/\s+/g, " ").trim().slice(0, 60) : "";
      if (!kind || league.length < 3)
        return reply.code(400).send({
          error: "invalid_body",
          message: "Indica «previa» o «resumen» y la liga (p. ej. La Liga, NBA, Euroliga)."
        });
      const common = { fetch: undefined, log: (m: string) => req.log.warn(m) };
      const brief =
        kind === "previa"
          ? await resolvePreview(`Previa de ${league}: probabilidades`, "", {
              ...common,
              cacheDir: path.join(config.DATA_ROOT, "previews")
            }).then((d) => (d ? narratePreview(d) : undefined))
          : await resolveRecap(`Resumen de la jornada de ${league}`, "", {
              ...common,
              cacheDir: path.join(config.DATA_ROOT, "recaps")
            }).then((d) => (d ? narrateRecap(d) : undefined));
      if (!brief)
        return reply.code(404).send({
          error: "no_data",
          message: `No hay datos fiables para ${kind === "previa" ? "una previa" : "un resumen"} de «${league}» ahora mismo (liga sin fuente, sin partidos próximos/recientes o la fuente no responde).`
        });
      const words = brief.script.split(" ").length;
      if (words < LITERAL_WORDS[0] || words > LITERAL_WORDS[1])
        return reply.code(422).send({ error: "script_length", words });
      const info = {
        title: brief.title,
        script: brief.script,
        words,
        seconds: Math.round(words / 2.8),
        facts: brief.facts
      };
      if (req.body?.create !== true) return info;
      if (config.INGEST_MAX_PER_HOUR > 0 && (await articlesLastHour(pool)) >= config.INGEST_MAX_PER_HOUR)
        return reply.code(429).send({ error: "ingest_rate_limited", limitPerHour: config.INGEST_MAX_PER_HOUR });
      const key = createHash("sha256").update(`sports|${brief.script}`).digest("hex").slice(0, 24);
      const r = await receiveArticle(pool, {
        sourceId: "admin",
        externalId: `script:${key}`,
        url: `https://topic.local/script-${key}`,
        title: brief.title,
        content: literalContent(brief.script),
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
      return reply
        .code(r.created ? 202 : 200)
        .send({ ...info, status: r.created ? "accepted" : "duplicate", id: r.id });
    }
  );
}
