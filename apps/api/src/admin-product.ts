import type { FastifyInstance } from "fastify";
import type { Config } from "@cms/config";
import { z } from "zod";
import { generateProductScript, ollamaErrorKind } from "@cms/ai";

/**
 * «Modo guion de producto» (skill de vídeos virales de producto): un formulario del panel → un documento de rodaje
 * escena por escena. Vive APARTE del pipeline de noticias: no crea artículos ni vídeos, solo genera texto para que
 * una persona grabe. La autenticación la pone el gancho general del servidor (x-api-key).
 */
const Body = z.object({
  product: z.string().trim().min(3, "describe el producto (mín. 3 caracteres)").max(2000),
  audience: z.string().trim().min(2).max(500),
  transformation: z.string().trim().min(2).max(1000),
  goal: z.string().trim().min(2).max(300),
  seconds: z.coerce.number().int().min(10).max(90),
  cast: z.string().trim().min(2).max(300),
  tone: z.string().trim().min(2).max(300),
  language: z
    .string()
    .regex(/^[a-z]{2}$/, "idioma ISO 639-1")
    .optional()
});

export function registerAdminProduct(app: FastifyInstance, config: Config) {
  // cada generación es una llamada al modelo: se limita para no saturarlo por error (el panel es de una persona)
  let calls: number[] = [];
  const limited = () => {
    const now = Date.now();
    calls = calls.filter((t) => now - t < 60_000);
    if (calls.length >= 6) return true;
    calls.push(now);
    return false;
  };

  app.post("/v1/admin/product-script", async (req, reply) => {
    const b = Body.safeParse(req.body);
    if (!b.success)
      return reply.code(400).send({
        error: "invalid_body",
        message: b.error.issues.map((i) => `${i.path.join(".") || "cuerpo"}: ${i.message}`).join("; ")
      });
    if (limited())
      return reply
        .code(429)
        .send({ error: "too_many_requests", message: "Demasiadas generaciones: espera un minuto." });
    const d = b.data;
    try {
      const r = await generateProductScript(
        { ...d, language: d.language ?? config.CONTENT_LANGUAGE },
        {
          baseUrl: config.OLLAMA_BASE_URL,
          model: config.OLLAMA_MODEL,
          numCtx: config.OLLAMA_NUM_CTX,
          allowRemote: config.ALLOW_REMOTE_OLLAMA
        }
      );
      return { script: r.script, model: config.OLLAMA_MODEL, stats: r.stats };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const kind = ollamaErrorKind(message);
      return reply.code(kind === "OLLAMA_NOT_CONFIGURED" ? 409 : 502).send({ error: message, kind });
    }
  });
}
