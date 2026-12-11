/** Edición del vídeo (PATCH) y regeneración. */
import path from "node:path";
import { existsSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
import { EditorialAnalysis } from "@cms/contracts";
import type { PinnedImage } from "@cms/contracts";
import { assessScript } from "@cms/ai";
import { getArticleSource, getVideoEditRow, getVisuals, requestRegenerate, saveVideoEdits } from "@cms/database";
import { ICON_KEYS, iconCategory } from "@cms/icons";
import { ICON_LAYOUTS, Patch, UUID } from "../schema.js";
import { thumbs } from "../thumbs.js";
import type { uploadKit } from "./upload-kit.js";

export function registerEditRoutes(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string,
  c: ReturnType<typeof uploadKit>
) {
  const { upDir, sweepUploads } = c;
  app.patch<{ Params: { id: string }; Body: unknown }>("/v1/admin/videos/:id", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const p = Patch.safeParse(req.body);
    if (!p.success)
      return reply.code(400).send({
        error: "invalid_body",
        detail: p.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`)
      });
    const row = await getVideoEditRow(pool, req.params.id);
    if (!row) return reply.code(404).send({ error: "not_found" });
    const cur = EditorialAnalysis.safeParse(row.analysis);
    if (!cur.success) return reply.code(422).send({ error: "analysis_not_editable" });
    const next = structuredClone(cur.data);
    const changed: string[] = [];
    const d = p.data;
    if (d.title !== undefined && d.title !== next.title) {
      next.title = d.title;
      changed.push("title");
    }
    if (d.script !== undefined && d.script !== next.script) {
      next.script = d.script;
      changed.push("script");
      // los avisos dependían del guion anterior: se recalculan con las mismas reglas (si no, quedarían avisos obsoletos)
      const src = await getArticleSource(pool, req.params.id);
      if (src) {
        const a2 = assessScript(src, d.script, { targetLanguage: cur.data.language });
        next.reviewReasons = a2.reasons;
        next.notes = a2.notes;
        next.needsHumanReview = a2.reasons.length > 0;
        changed.push("warnings");
      }
    }
    if (d.category !== undefined && d.category !== next.category) {
      next.category = d.category;
      changed.push("category");
    }
    if (d.description !== undefined && d.description !== next.description) {
      next.description = d.description;
      changed.push("description");
    }
    if (d.hashtags && JSON.stringify(d.hashtags) !== JSON.stringify(next.hashtags)) {
      next.hashtags = d.hashtags;
      changed.push("hashtags");
    }
    if (d.imageQueries) {
      next.imageQueries = d.imageQueries;
      changed.push("imageQueries");
    }
    if (d.scenes) {
      for (const s of d.scenes) {
        const sc = next.scenes[s.index];
        if (!sc) return reply.code(400).send({ error: "unknown_scene", index: s.index });
        if (s.icons !== undefined) {
          if (!ICON_LAYOUTS.has(sc.layout))
            return reply.code(400).send({ error: "scene_has_no_icons", index: s.index });
          const bad = s.icons.filter((k) => !ICON_KEYS.includes(k) && !(k.startsWith("emoji:") && iconCategory(k)));
          if (bad.length) return reply.code(400).send({ error: "unknown_icon", icons: bad.slice(0, 5) });
          if (!s.icons.length) return reply.code(400).send({ error: "scene_needs_an_icon", index: s.index });
          if (JSON.stringify(sc.icons) !== JSON.stringify(s.icons)) {
            sc.icons = s.icons;
            changed.push(`scene${s.index}.icons`);
          }
        }
        if (s.context !== undefined && s.context !== sc.context) {
          sc.context = s.context;
          changed.push(`scene${s.index}.context`);
        }
        for (const it of s.items ?? []) {
          const target = sc.items?.[it.index];
          if (!target) return reply.code(400).send({ error: "unknown_scene_item", scene: s.index, index: it.index });
          if (it.unit !== undefined && it.unit !== target.unit) {
            target.unit = it.unit;
            changed.push(`scene${s.index}.item${it.index}.unit`);
          }
        }
      }
    }
    if (d.dataPoints) {
      for (const dp of d.dataPoints) {
        const target = next.dataPoints[dp.index];
        if (!target) return reply.code(400).send({ error: "unknown_data_point", index: dp.index });
        if (dp.label !== undefined && dp.label !== target.label) {
          target.label = dp.label;
          changed.push(`dataPoint${dp.index}.label`);
        }
        if (dp.unit !== undefined && dp.unit !== target.unit) {
          target.unit = dp.unit;
          changed.push(`dataPoint${dp.index}.unit`);
        }
        if (dp.value !== undefined && dp.value !== target.value) {
          target.value = dp.value;
          changed.push(`dataPoint${dp.index}.value`);
        }
      }
    }
    if (d.images) {
      if (d.images.mode === "pinned") {
        const list: PinnedImage[] = [];
        for (const it of d.images.pinned ?? []) {
          if ("token" in it) {
            const t = thumbs.get(it.token);
            if (!t)
              return reply
                .code(410)
                .send({ error: "preview_expired", message: "La búsqueda de fondos caducó: vuelve a buscar." });
            const c = t.cand;
            list.push({
              url: c.url,
              provider: c.provider,
              landingUrl: c.landingUrl,
              license: c.license,
              licenseVersion: c.licenseVersion,
              creator: c.creator,
              title: c.title,
              thumbUrl: c.thumbUrl
            });
          } else if ("file" in it) {
            if (!existsSync(path.join(upDir(req.params.id), it.file)))
              return reply.code(400).send({ error: "unknown_upload", file: it.file });
            list.push({ file: it.file, provider: "own", license: "propia", creator: "Imagen propia" });
          } else if ("visual" in it) {
            // «fijar» un fondo usado en el último render para poder reordenarlo o quitarlo
            const v0 = (await getVisuals(pool, req.params.id)).filter(
              (x: { provider?: string }) => x.provider !== "giphy"
            )[it.visual] as
              | {
                  sourceUrl: string;
                  provider?: string;
                  landingUrl?: string;
                  license: string;
                  licenseVersion?: string;
                  creator?: string;
                }
              | undefined;
            if (!v0) return reply.code(400).send({ error: "unknown_visual", index: it.visual });
            if (v0.sourceUrl.startsWith("upload://"))
              list.push({ file: v0.sourceUrl.slice(9), provider: "own", license: "propia", creator: "Imagen propia" });
            else
              list.push({
                url: v0.sourceUrl,
                provider: v0.provider ?? undefined,
                landingUrl: v0.landingUrl ?? undefined,
                license: v0.license,
                licenseVersion: v0.licenseVersion ?? undefined,
                creator: v0.creator ?? undefined
              });
          } else {
            const k = cur.data.pinnedImages?.[it.keep];
            if (!k) return reply.code(400).send({ error: "unknown_pinned", index: it.keep });
            list.push(k);
          }
        }
        if (!list.length) return reply.code(400).send({ error: "pinned_needs_at_least_one_image" });
        next.pinnedImages = list;
        next.imagesMode = "pinned";
      } else {
        next.imagesMode = d.images.mode;
        if (d.images.mode === "none") next.pinnedImages = [];
      }
      changed.push("images");
    }
    if (d.parallax !== undefined && d.parallax !== (next.parallax ?? config.PARALLAX_DEFAULT)) {
      next.parallax = d.parallax;
      changed.push("parallax");
    }
    if (d.overlay !== undefined) {
      if (d.overlay === null) {
        if (next.overlay) {
          delete next.overlay;
          changed.push("overlay");
        }
      } else {
        if (!existsSync(path.join(upDir(req.params.id), d.overlay.file)))
          return reply.code(400).send({ error: "unknown_upload", file: d.overlay.file });
        next.overlay = {
          file: d.overlay.file,
          position: d.overlay.position,
          size: d.overlay.size,
          opacity: d.overlay.opacity ?? (d.overlay.position === "center" ? 0.4 : 1)
        };
        changed.push("overlay");
      }
    }
    if (!changed.length) return { ok: true, changed };
    const v = EditorialAnalysis.safeParse(next);
    if (!v.success)
      return reply.code(400).send({
        error: "invalid_result",
        detail: v.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`)
      });
    const res = await saveVideoEdits(pool, req.params.id, v.data, "admin-panel", changed);
    if (res === "busy") return reply.code(409).send({ error: "render_in_progress" });
    if (res === "not_found") return reply.code(404).send({ error: "not_found" });
    await sweepUploads(req.params.id, v.data);
    return { ok: true, changed };
  });
  app.post<{ Params: { id: string } }>("/v1/admin/videos/:id/regenerate", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    const r = await requestRegenerate(pool, req.params.id, "admin-panel");
    return r.ok ? { ok: true } : reply.code(r.reason === "not_found" ? 404 : 409).send({ error: r.reason });
  });
  return {};
}
