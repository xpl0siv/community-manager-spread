/** Iconos, búsqueda de imágenes y miniaturas. */
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { searchImages, searchPixabay } from "@cms/media-search";
import type { ImageCandidate } from "@cms/media-search";
import { TOKEN } from "../schema.js";
import { TTL, fetchPreview, putThumb, thumbs, withThumbSlot } from "../thumbs.js";
import { searchIcons } from "../icons.js";
import type { uploadKit } from "./upload-kit.js";

export function registerSearchRoutes(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string,
  c: ReturnType<typeof uploadKit>
) {
  const { root } = c;
  app.get<{ Querystring: { q?: string; category?: string } }>("/v1/admin/icons", async (req) => ({
    items: searchIcons((req.query.q ?? "").slice(0, 40), req.query.category)
  }));
  // Búsqueda de fondos en los servicios activos (Openverse siempre que IMAGES_ENABLED; Pixabay si está activo y con clave).
  let searches: number[] = [];
  app.post<{ Body: { q?: unknown } }>("/v1/admin/images/search", async (req, reply) => {
    const q =
      typeof req.body?.q === "string"
        ? req.body.q
            .replace(/[^\p{L}\p{N} \-]/gu, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 60)
        : "";
    if (q.length < 2) return reply.code(400).send({ error: "query_too_short" });
    const now = Date.now();
    searches = searches.filter((t) => now - t < 60_000);
    if (searches.length >= 20) return reply.code(429).send({ error: "too_many_searches" });
    searches.push(now);
    const warnings: string[] = [];
    const found: ImageCandidate[] = [];
    if (config.IMAGES_ENABLED) {
      try {
        found.push(
          ...(await searchImages(q, { licenses: config.IMAGE_LICENSES, pageSize: 12 })).filter(
            (c) => !/\.svg(\?|$)/i.test(c.url)
          )
        );
      } catch (e) {
        warnings.push(`Openverse: ${(e as Error).message}`);
      }
    }
    if (config.PIXABAY_ENABLED && config.PIXABAY_API_KEY) {
      try {
        found.push(
          ...(
            await searchPixabay(q, { apiKey: config.PIXABAY_API_KEY, cacheDir: path.join(root, "cache", "pixabay") })
          ).slice(0, 12)
        );
      } catch (e) {
        warnings.push(`Pixabay: ${(e as Error).message}`);
      }
    }
    return {
      warnings,
      services: { openverse: config.IMAGES_ENABLED, pixabay: config.PIXABAY_ENABLED && !!config.PIXABAY_API_KEY },
      items: found.map((c) => {
        const token = putThumb(c);
        return {
          token,
          provider: c.provider ?? "openverse",
          title: c.title ?? "",
          creator: c.creator ?? "",
          license: c.license,
          width: c.width ?? null,
          height: c.height ?? null,
          thumb: `/media/thumb/${token}`,
          src: c.url ?? null,
          landing: c.landingUrl ?? null
        };
      })
    };
  });
  // Miniatura de un candidato: se descarga aquí (con protección SSRF) para no depender de ningún dominio externo en el navegador.
  app.get<{ Params: { token: string } }>("/media/thumb/:token", async (req, reply) => {
    const t = TOKEN.test(req.params.token) ? thumbs.get(req.params.token) : undefined;
    if (!t || Date.now() - t.at > TTL) return reply.code(404).send({ error: "not_found" });
    if (!t.bytes) {
      if (t.err && Date.now() - (t.errAt ?? 0) < 5_000)
        return reply.code(502).send({ error: "preview_unavailable", reason: t.err });
      try {
        const dl = await withThumbSlot(() => fetchPreview(t.cand));
        t.bytes = dl.data;
        t.type = dl.contentType;
        t.err = undefined;
      } catch (e) {
        t.err = (e as Error).message.slice(0, 300);
        t.errAt = Date.now();
        req.log.warn({ provider: t.cand.provider, reason: t.err }, "vista previa no disponible");
        return reply.code(502).send({ error: "preview_unavailable", reason: t.err });
      }
    }
    return reply
      .header("content-type", t.type ?? "image/jpeg")
      .header("cache-control", "private, max-age=600")
      .header("x-content-type-options", "nosniff")
      .send(t.bytes);
  });
}
