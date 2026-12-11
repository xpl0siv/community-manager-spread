/** Listado y detalle de un vídeo. */
import path from "node:path";
import { existsSync } from "node:fs";
import { access, readFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { Category, EditorialAnalysis } from "@cms/contracts";
import { depthModelPath, pickPalette } from "@cms/renderer";
import { getSetting, getVideoEditRow, getVisuals, listVideoTargets, listVideos } from "@cms/database";
import { ICON_LAYOUTS, UUID } from "../schema.js";
import { putThumb } from "../thumbs.js";
import { iconSvg } from "../icons.js";
import type { uploadKit } from "./upload-kit.js";

export function registerDetailRoutes(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string,
  c: ReturnType<typeof uploadKit>
) {
  const { bg, upUrl, upDir, root, signed, uploadsOf } = c;
  app.get("/v1/admin/videos", async () => ({
    items: (await listVideos(pool)).map((v: { id: string }) => ({ ...v, thumb: bg(v.id, 0) }))
  }));
  app.get<{ Params: { id: string } }>("/v1/admin/videos/:id", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const row = await getVideoEditRow(pool, req.params.id);
    if (!row) return reply.code(404).send({ error: "not_found" });
    // voz elegida en la revisión del guion (el panel la muestra y la envía con la aprobación)
    const voice =
      (await pool.query<{ voice: string | null }>("SELECT voice FROM scripts WHERE article_id=$1", [req.params.id]))
        .rows[0]?.voice ?? null;
    const parsed = EditorialAnalysis.safeParse(row.analysis);
    const a = parsed.success ? parsed.data : undefined;
    const visuals = (await getVisuals(pool, req.params.id)).filter(
      (v: { provider?: string }) => v.provider !== "giphy"
    );
    const backgrounds = [0, 1, 2].flatMap((n) => {
      const url = bg(req.params.id, n);
      const v = visuals[n];
      return url
        ? [
            {
              n,
              url,
              provider: v?.provider ?? null,
              creator: v?.creator ?? null,
              license: v?.license ?? null,
              src: v?.sourceUrl && !v.sourceUrl.startsWith("upload://") ? v.sourceUrl : null
            }
          ]
        : [];
    });
    const pinned = (a?.pinnedImages ?? []).map((p, index) => ({
      index,
      own: !!p.file,
      src: p.url ?? null,
      provider: p.provider ?? null,
      creator: p.creator ?? null,
      license: p.license,
      thumb: p.file
        ? upUrl(req.params.id, p.file)
        : `/media/thumb/${putThumb({ url: p.url!, thumbUrl: p.thumbUrl, license: p.license, creator: p.creator, provider: p.provider })}`
    }));
    const overlay =
      a?.overlay && existsSync(path.join(upDir(req.params.id), a.overlay.file))
        ? { ...a.overlay, preview: upUrl(req.params.id, a.overlay.file) }
        : null;
    // miniatura elegida (portada): sirve de «poster» del vídeo en la revisión y el editor
    let thumbnail: { url: string; format: string; variant: string } | null = null;
    if (existsSync(path.join(root, "renders", `${row.id}-thumb.jpg`))) {
      let meta: { variant?: string; format?: string } = {};
      try {
        meta = JSON.parse(await readFile(path.join(root, "renders", `${row.id}-thumb.json`), "utf8"));
      } catch {
        /* sin metadatos: se asume horizontal */
      }
      thumbnail = {
        url: signed(`${row.id}-thumb.jpg`, `${row.id}-thumb`),
        format: meta.format === "tall" ? "tall" : "wide",
        variant: meta.variant ?? ""
      };
    }
    const uploads = (await uploadsOf(req.params.id)).map((file) => ({ file, preview: upUrl(req.params.id, file) }));
    const jobs = row.hasVideo
      ? (
          await pool.query(
            "SELECT 1 FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1 AND m.kind='video' AND j.status IN ('PUBLISHED','PROCESSING','UNKNOWN') LIMIT 1",
            [req.params.id]
          )
        ).rows.length
      : 0;
    const regenOk = row.hasVideo && (row.status === "AWAITING_VIDEO_REVIEW" || row.status === "REJECTED") && !jobs;
    return {
      id: row.id,
      status: row.status,
      error: row.error,
      title: row.title,
      script: row.script,
      voice,
      language: row.language,
      category: a?.category ?? "other",
      description: a?.description ?? "",
      hashtags: a?.hashtags ?? [],
      reasons: a?.reviewReasons ?? [],
      notes: a?.notes ?? [],
      // revisión del vídeo hecha al renderizar (escenas que no se leen, tramos sin cambios, subtítulos rápidos, cierre sin tiempo…)
      visualNotes:
        (await getSetting<{ warnings?: string[] }>(pool, `visual_lint:${req.params.id}`).catch(() => undefined))
          ?.warnings ?? [],
      // contraste de las cifras de la noticia con series reales (se hizo antes de escribir el guion): confirmadas y corregidas
      contrast:
        a?.dossier?.checks ??
        (await getSetting<{ checks?: unknown[] }>(pool, `contrast:${req.params.id}`).catch(() => undefined))?.checks ??
        [],
      sourceUrl: row.sourceUrl ?? null,
      // texto completo de la noticia (para añadir datos al guion mientras se edita) y contexto de canal que se aplicó al escribir el guion
      sourceText: (
        (await pool.query("SELECT content FROM articles WHERE id=$1", [req.params.id])).rows[0]?.content ?? ""
      ).slice(0, 40_000),
      context:
        (await getSetting<{ label: string; seconds: number; origin: string }>(pool, `context_used:${req.params.id}`)) ??
        null,
      // paleta del vídeo según la categoría (si la IA fijó una, manda): se muestra junto al selector de categoría
      palette: pickPalette(a?.direction?.palette, a?.category ?? "other", (a?.urgency ?? 0) >= 0.8).name,
      palettes: Object.fromEntries(
        Category.options.map((c) => {
          const p = pickPalette(a?.direction?.palette, c, (a?.urgency ?? 0) >= 0.8);
          return [c, { name: p.name, a: p.a, b: p.b, bg0: p.bg0, bg1: p.bg1 }];
        })
      ),
      needsReview: a?.needsHumanReview ?? false,
      targets: row.hasVideo ? await listVideoTargets(pool, req.params.id) : [],
      accounts: (await pool.query("SELECT id, platform, label, enabled FROM social_accounts ORDER BY platform, label"))
        .rows,
      canPublish: row.hasVideo && row.status === "RENDERED",
      // TikTok pide no superponer marcas de agua ni logotipos: si están activadas, el panel avisa en la pantalla de TikTok
      watermark: config.WATERMARK,
      editable: !!a && ["AWAITING_REVIEW", "AWAITING_VIDEO_REVIEW", "RENDERED", "REJECTED"].includes(row.status),
      canRegenerate: regenOk,
      regenerateReason: regenOk
        ? null
        : jobs
          ? "Ya hay publicaciones hechas o en curso: no se puede rehacer."
          : !row.hasVideo
            ? "Todavía no hay vídeo."
            : `El estado ${row.status} no permite regenerar.`,
      busy: row.status === "APPROVED" || row.status === "RENDERING",
      scenes: (a?.scenes ?? []).map((s, index) => ({
        index,
        layout: s.layout,
        keyword: s.keyword ?? null,
        editable: ICON_LAYOUTS.has(s.layout),
        icons: s.icons.flatMap((key) => {
          const svg = iconSvg(key);
          return svg ? [{ key, svg }] : [];
        })
      })),
      imageQueries: a?.imageQueries ?? [],
      imagesMode: a?.imagesMode ?? "auto",
      parallax: a?.parallax ?? config.PARALLAX_DEFAULT,
      parallaxReady: await access(depthModelPath(config)).then(
        () => true,
        () => false
      ),
      pinned,
      backgrounds,
      overlay,
      uploads,
      visualsPinnable: visuals.slice(0, 3).length,
      thumbnail,
      video: row.hasVideo
        ? {
            url: signed(`${row.id}.mp4`, row.id),
            durationSec: row.durationMs ? Math.round(row.durationMs / 100) / 10 : null
          }
        : null,
      categories: Category.options,
      imagesEnabled: config.IMAGES_ENABLED
    };
  });
  return {};
}
