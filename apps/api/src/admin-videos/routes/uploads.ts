/** Subidas de imágenes propias y su descarga firmada. */
import path from "node:path";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { UploadName } from "@cms/contracts";
import { getVideoEditRow } from "@cms/database";
import { MAX_UPLOAD, MAX_UPLOADS_PER_ARTICLE, UUID, safeEq, sniffImage } from "../schema.js";
import type { uploadKit } from "./upload-kit.js";

export function registerUploadRoutes(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string,
  c: ReturnType<typeof uploadKit>
) {
  const { uploadsOf, upDir, upUrl } = c;
  // Imagen propia: cuerpo binario (image/jpeg|png|webp), ≤ 8 MB, tipo real comprobado por sus bytes. Se guarda con el hash del contenido.
  app.addContentTypeParser(
    ["image/jpeg", "image/png", "image/webp"],
    { parseAs: "buffer", bodyLimit: MAX_UPLOAD + 1024 },
    (_req, body, done) => done(null, body)
  );
  app.post<{ Params: { id: string } }>(
    "/v1/admin/videos/:id/uploads",
    { bodyLimit: MAX_UPLOAD + 1024 },
    async (req, reply) => {
      if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
      const row = await getVideoEditRow(pool, req.params.id);
      if (!row) return reply.code(404).send({ error: "not_found" });
      if (!["AWAITING_REVIEW", "AWAITING_VIDEO_REVIEW", "RENDERED", "REJECTED"].includes(row.status))
        return reply.code(409).send({ error: "render_in_progress" });
      const body = req.body;
      if (!Buffer.isBuffer(body) || !body.length)
        return reply.code(400).send({
          error: "image_required",
          message: "Envía la imagen como cuerpo (image/jpeg, image/png o image/webp)."
        });
      if (body.length > MAX_UPLOAD) return reply.code(413).send({ error: "image_too_large", maxBytes: MAX_UPLOAD });
      const kind = sniffImage(body);
      if (!kind)
        return reply
          .code(415)
          .send({ error: "unsupported_image", message: "Solo JPEG, PNG o WebP (no SVG ni otros formatos)." });
      const file = `${createHash("sha256").update(body).digest("hex").slice(0, 16)}.${kind.ext}`;
      const have = await uploadsOf(req.params.id);
      if (!have.includes(file) && have.length >= MAX_UPLOADS_PER_ARTICLE)
        return reply.code(409).send({ error: "too_many_uploads", limit: MAX_UPLOADS_PER_ARTICLE });
      await mkdir(upDir(req.params.id), { recursive: true });
      await writeFile(path.join(upDir(req.params.id), file), body);
      return { file, bytes: body.length, type: kind.mime, preview: upUrl(req.params.id, file) };
    }
  );
  app.get<{ Params: { id: string; file: string }; Querystring: { exp?: string; sig?: string } }>(
    "/media/upload/:id/:file",
    async (req, reply) => {
      const { id, file } = req.params;
      const exp = Number(req.query.exp);
      const sig = typeof req.query.sig === "string" ? req.query.sig : "";
      if (
        !UUID.test(id) ||
        !UploadName.safeParse(file).success ||
        !Number.isInteger(exp) ||
        exp < Date.now() / 1000 ||
        !safeEq(sig, signUrl(`up:${id}/${file}`, exp))
      )
        return reply.code(403).send({ error: "forbidden" });
      let p: string, size: number;
      try {
        p = path.join(upDir(id), file);
        size = (await stat(p)).size;
      } catch {
        return reply.code(404).send({ error: "not_found" });
      }
      const ext = file.split(".")[1]!;
      return reply
        .header("content-type", ext === "jpg" ? "image/jpeg" : `image/${ext}`)
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff")
        .header("content-length", size)
        .send(createReadStream(p));
    }
  );
  return {};
}
