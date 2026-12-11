/** TikTok y publicación del vídeo. */
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { Config } from "@cms/config";
import { publishVideoNow } from "@cms/database";
import { checkTikTokPublish, registerAdminTikTok } from "../../admin-tiktok.js";
import { UUID } from "../schema.js";

export function registerPublishRoutes(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string,
  c: object
) {
  // Publicar un vídeo ya aprobado en las cuentas elegidas (también las conectadas o activadas después del render).
  registerAdminTikTok(app, config, pool);
  const PublishBody = z
    .object({
      accountIds: z.array(z.string().regex(UUID)).min(1).max(20),
      // ajustes por cuenta elegidos en el panel (TikTok: privacidad, interacciones, marca) y consentimiento expreso para enviar el archivo
      options: z.record(z.string().regex(UUID), z.record(z.string(), z.unknown())).optional(),
      consent: z.boolean().optional()
    })
    .strict();
  app.post<{ Params: { id: string }; Body: unknown }>("/v1/admin/videos/:id/publish", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const b = PublishBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_body" });
    const tt = await checkTikTokPublish(pool, b.data.accountIds, b.data);
    if (tt.error) return reply.code(400).send({ error: "tiktok_options_required", message: tt.error });
    const r = await publishVideoNow(pool, req.params.id, b.data.accountIds, "admin-panel", { ...tt.options });
    if ("error" in r) return reply.code(r.error === "not_found" ? 404 : 409).send({ error: r.error });
    return r;
  });
  return {};
}
