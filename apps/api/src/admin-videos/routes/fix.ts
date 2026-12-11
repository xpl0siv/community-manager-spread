/** Corrección del guion por el modelo. */
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { EditorialAnalysis } from "@cms/contracts";
import { assessScript, fixScriptWithOllama } from "@cms/ai";
import { getArticleSource, getVideoEditRow } from "@cms/database";
import { UUID } from "../schema.js";
import { ollamaFetch } from "../thumbs.js";

export function registerFixRoutes(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string,
  c: object
) {
  // Pide a Ollama una PROPUESTA de guion que resuelva los avisos actuales. No guarda nada: la persona la acepta (PATCH) o la descarta.
  const fixing = new Set<string>();
  app.post<{ Params: { id: string }; Body: { script?: unknown; hint?: unknown } }>(
    "/v1/admin/videos/:id/fix-warnings",
    async (req, reply) => {
      if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
      if (!config.OLLAMA_MODEL)
        return reply
          .code(503)
          .send({ error: "ollama_not_configured", message: "Falta OLLAMA_MODEL en la configuración." });
      const row = await getVideoEditRow(pool, req.params.id);
      if (!row) return reply.code(404).send({ error: "not_found" });
      if (row.status !== "AWAITING_REVIEW" && row.status !== "AWAITING_VIDEO_REVIEW" && row.status !== "REJECTED")
        return reply.code(409).send({ error: `status_${row.status}` });
      const cur = EditorialAnalysis.safeParse(row.analysis);
      const src = await getArticleSource(pool, req.params.id);
      if (!cur.success || !src) return reply.code(422).send({ error: "analysis_not_editable" });
      const script =
        typeof req.body?.script === "string" && req.body.script.trim().length >= 20
          ? req.body.script.trim().slice(0, 2500)
          : row.script;
      const hint = typeof req.body?.hint === "string" ? req.body.hint.trim().slice(0, 300) : "";
      // lo que ve la persona en pantalla: los avisos guardados (del análisis) más los del texto actual si lo ha editado
      const now = assessScript(src, script, { targetLanguage: cur.data.language });
      const before = {
        reasons: [...new Set([...(script === row.script ? cur.data.reviewReasons : []), ...now.reasons])],
        notes: [...new Set([...(script === row.script ? cur.data.notes : []), ...now.notes])]
      };
      const warnings = [...before.reasons, ...before.notes];
      if (!warnings.length && !hint)
        return reply.code(400).send({ error: "no_warnings", message: "No hay avisos que corregir." });
      if (fixing.has(req.params.id)) return reply.code(409).send({ error: "already_fixing" });
      fixing.add(req.params.id);
      try {
        const out = await fixScriptWithOllama(
          src,
          script,
          warnings.length ? warnings : ["(sin avisos: aplica solo las indicaciones del editor)"],
          {
            baseUrl: config.OLLAMA_BASE_URL,
            model: config.OLLAMA_MODEL,
            numCtx: config.OLLAMA_NUM_CTX,
            allowRemote: config.ALLOW_REMOTE_OLLAMA,
            fetch: ollamaFetch.fn,
            hint,
            targetLanguage: cur.data.language ?? config.CONTENT_LANGUAGE
          }
        );
        const after = assessScript(src, out.script, { targetLanguage: cur.data.language });
        return {
          script: out.script,
          ms: out.ms,
          before,
          after,
          resolved: warnings.filter((w) => ![...after.reasons, ...after.notes].includes(w)).length,
          remaining: after.reasons.length + after.notes.length
        };
      } catch (e) {
        return reply.code(502).send({ error: "ollama_failed", message: (e as Error).message });
      } finally {
        fixing.delete(req.params.id);
      }
    }
  );
  return {};
}
