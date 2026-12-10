import type { FastifyInstance } from "fastify";
import type { Config } from "@cms/config";
import {
  addLibraryClip,
  ClipLibraryError,
  clipCategories,
  CLIP_LICENSES,
  listLibrary,
  MAX_LIBRARY_BYTES,
  removeLibraryClip
} from "@cms/media-search";

/**
 * Biblioteca de clips autorizados: se sube un vídeo (cuerpo binario) con su origen y su licencia obligatorios. El panel o el bot de Telegram
 * (vía n8n) usan este mismo endpoint. Nada se descarga de redes sociales: solo lo que se sube aquí con licencia declarada.
 */
export function registerAdminClips(app: FastifyInstance, config: Config) {
  app.addContentTypeParser(
    ["video/mp4", "video/quicktime", "video/webm", "application/octet-stream"],
    { parseAs: "buffer", bodyLimit: MAX_LIBRARY_BYTES + 1024 },
    (_req, body, done) => done(null, body)
  );
  let calls: number[] = [];
  app.get("/v1/admin/clips", async () => ({
    licenses: CLIP_LICENSES,
    categories: clipCategories(),
    clips: await listLibrary(config.DATA_ROOT)
  }));
  app.post<{ Querystring: { origin?: string; license?: string; category?: string; via?: string } }>(
    "/v1/admin/clips",
    { bodyLimit: MAX_LIBRARY_BYTES + 1024 },
    async (req, reply) => {
      const now = Date.now();
      calls = calls.filter((t) => now - t < 60_000);
      if (calls.length >= 10) return reply.code(429).send({ error: "rate_limited" });
      calls.push(now);
      const body = req.body;
      if (!Buffer.isBuffer(body) || !body.length)
        return reply
          .code(400)
          .send({ error: "video_required", message: "Envía el vídeo como cuerpo (video/mp4, video/webm…)." });
      try {
        const clip = await addLibraryClip(
          config.DATA_ROOT,
          body,
          {
            origin: req.query.origin,
            license: req.query.license,
            category: req.query.category,
            via: req.query.via === "telegram" ? "telegram" : "panel"
          },
          { ffmpeg: config.FFMPEG_PATH }
        );
        return reply.code(201).send(clip);
      } catch (e) {
        if (e instanceof ClipLibraryError) {
          const status =
            e.code === "size" ? 413 : e.code === "unsupported" ? 415 : e.code === "library_full" ? 409 : 400;
          return reply.code(status).send({ error: e.code, message: e.message });
        }
        throw e;
      }
    }
  );
  app.delete<{ Params: { id: string } }>("/v1/admin/clips/:id", async (req, reply) => {
    return (await removeLibraryClip(config.DATA_ROOT, req.params.id))
      ? { ok: true }
      : reply.code(404).send({ error: "not_found" });
  });
}
