/** Portadas: generar, listar, elegir y quitar. */
import path from "node:path";
import { existsSync } from "node:fs";
import { copyFile, readFile, rm, writeFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { Config } from "@cms/config";
import { EditorialAnalysis, UploadName } from "@cms/contracts";
import { resolveInside, sha256File } from "@cms/storage";
import { resolveMarketChart } from "@cms/market";
import { LAND_PATH, resolveQuake } from "@cms/quakes";
import { resolveMatch, withBadges } from "@cms/sports";
import { COVER_VARIANTS, loadWatermark, nativeBinary, renderCover } from "@cms/renderer";
import type { CoverVariant } from "@cms/renderer";
import { getVideoEditRow } from "@cms/database";
import { downloadImage } from "@cms/media-search";
import type { ImageCandidate } from "@cms/media-search";
import { UUID, sniffImage } from "../schema.js";
import { thumbs } from "../thumbs.js";
import type { uploadKit } from "./upload-kit.js";

export function registerCoverRoutes(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string,
  c: ReturnType<typeof uploadKit>
) {
  const { root, signed, upDir } = c;
  // ---- portadas (miniaturas) con el título superpuesto: candidatas → elegir una → se sube a YouTube al publicar ----
  const rDir = () => resolveInside(root, "renders");
  const coverName = (id: string, v: string, f: string) => `${id}-cover-${v}-${f}.jpg`;
  const covering = new Set<string>();
  const coverList = async (id: string) => {
    const items = COVER_VARIANTS.flatMap((variant) =>
      (["wide", "tall"] as const).flatMap((format) =>
        existsSync(path.join(rDir(), coverName(id, variant, format)))
          ? [{ variant, format, url: signed(coverName(id, variant, format), `${id}-cover-${variant}-${format}`) }]
          : []
      )
    );
    let selected: { variant: string; format: string; title: string } | null = null;
    try {
      selected = JSON.parse(await readFile(path.join(rDir(), `${id}-thumb.json`), "utf8"));
    } catch {
      /* sin selección */
    }
    const hasThumb = !!selected && existsSync(path.join(rDir(), `${id}-thumb.jpg`));
    return {
      items,
      selected: hasThumb ? selected : null,
      thumbUrl: hasThumb ? signed(`${id}-thumb.jpg`, `${id}-thumb`) : null,
      backgrounds: [0, 1, 2].filter((n) => existsSync(path.join(rDir(), `${id}-bg${n}.jpg`)))
    };
  };
  app.get<{ Params: { id: string } }>("/v1/admin/videos/:id/covers", async (req, reply) => {
    if (!UUID.test(req.params.id)) return reply.code(400).send({ error: "invalid_id" });
    return { ...(await coverList(req.params.id)), engineReady: !!nativeBinary() };
  });
  const CoverBody = z
    .object({
      title: z.string().trim().min(3).max(80).optional(),
      format: z.enum(["wide", "tall"]).default("wide"),
      bg: z.union([z.literal("none"), z.number().int().min(0).max(2)]).optional(),
      /** Imagen de fondo de la portada elegida entre cualquiera de las que se ven: de la búsqueda (token), subida (file) o de los fondos guardados (pinned). Sirve aunque el vídeo no lleve fotos. */
      bgImage: z
        .union([
          z.object({ token: z.string().regex(/^[a-f0-9]{32}$/) }).strict(),
          z.object({ file: UploadName }).strict(),
          z.object({ pinned: z.number().int().min(0).max(2) }).strict()
        ])
        .optional()
    })
    .strict();
  app.post<{ Params: { id: string }; Body: unknown }>("/v1/admin/videos/:id/covers", async (req, reply) => {
    const id = req.params.id;
    if (!UUID.test(id)) return reply.code(400).send({ error: "invalid_id" });
    const b = CoverBody.safeParse(req.body ?? {});
    if (!b.success) return reply.code(400).send({ error: "invalid_body" });
    if (!nativeBinary())
      return reply.code(503).send({
        error: "render_native_missing",
        message: "Las portadas se componen con el motor nativo (cms-render), que no está disponible en este equipo."
      });
    const row = await getVideoEditRow(pool, id);
    if (!row) return reply.code(404).send({ error: "not_found" });
    if (!row.hasVideo) return reply.code(409).send({ error: "no_video" });
    if (covering.has(id)) return reply.code(409).send({ error: "busy" });
    covering.add(id);
    try {
      const a = EditorialAnalysis.safeParse(row.analysis);
      const title = b.data.title ?? row.title;
      const bgN =
        b.data.bg === "none"
          ? undefined
          : (b.data.bg ?? [0, 1, 2].find((n) => existsSync(path.join(rDir(), `${id}-bg${n}.jpg`))));
      let bgPath = bgN === undefined ? undefined : path.join(rDir(), `${id}-bg${bgN}.jpg`);
      if (b.data.bgImage) {
        const pick = b.data.bgImage;
        let cand: ImageCandidate | undefined;
        let own: string | undefined;
        if ("token" in pick) cand = thumbs.get(pick.token)?.cand;
        else if ("file" in pick) own = pick.file;
        else {
          const k = a.success ? a.data.pinnedImages?.[pick.pinned] : undefined;
          if (k?.file) own = k.file;
          else if (k?.url) cand = { url: k.url, license: k.license } as ImageCandidate;
        }
        try {
          if (own) {
            if (path.basename(own) !== own) throw new Error("archivo no válido");
            const f = path.join(upDir(id), own);
            if (!existsSync(f)) throw new Error("la imagen ya no existe");
            bgPath = f;
          } else if (cand) {
            // se baja el ORIGINAL (no la miniatura) con la misma protección SSRF; se guarda junto a las portadas
            const dl = await downloadImage(cand.url, { maxBytes: 8 * 1024 * 1024, timeoutMs: 20_000, pause: false });
            const kind = sniffImage(dl.data);
            if (!kind) throw new Error("formato de imagen no admitido");
            bgPath = path.join(rDir(), `${id}-coverbg.${kind.ext}`);
            await writeFile(bgPath, dl.data);
          } else throw new Error("la imagen elegida ya no está disponible: vuelve a buscarla");
        } catch (e) {
          return reply.code(400).send({ error: "cover_bg_unavailable", message: (e as Error).message.slice(0, 160) });
        }
      }
      const category = a.success ? a.data.category : undefined;
      const text = `${row.script} ${a.success ? a.data.description : ""}`;
      const market = config.MARKET_DATA
        ? await resolveMarketChart(row.title, text, {
            twelveDataKey: config.TWELVEDATA_API_KEY || undefined,
            cacheDir: path.join(root, "market")
          }).catch(() => undefined)
        : undefined;
      // marcador (deportes) y terremoto (mundo/ciencia): los mismos datos reales que usa el vídeo
      let score;
      if (!market && config.SPORTS_DATA && category === "sports") {
        const match = await resolveMatch(row.title, row.script, {
          apiKey: config.SPORTSDB_API_KEY,
          cacheDir: path.join(root, "sports")
        }).catch(() => undefined);
        score = match ? await withBadges(match, path.join(root, "badges")) : undefined;
      }
      let quake;
      if (!market && !score && config.QUAKES_DATA && (category === "world" || category === "science")) {
        const r = await resolveQuake(row.title, text, { cacheDir: path.join(root, "quakes") }).catch(() => undefined);
        quake = r && (!r.contrast || r.contrast.ok) ? { ...r.data, landPath: LAND_PATH } : undefined;
      }
      const available: Record<CoverVariant, boolean> = {
        bold: true,
        split: true,
        neon: true,
        market: !!market,
        score: !!score,
        quake: !!quake
      };
      const made: string[] = [];
      for (const variant of COVER_VARIANTS as readonly CoverVariant[]) {
        if (!available[variant]) continue;
        await renderCover(
          {
            variant,
            format: b.data.format,
            title,
            category,
            language: row.language,
            bgPath: bgPath && existsSync(bgPath) ? bgPath : undefined,
            market,
            score,
            quake,
            watermark: config.WATERMARK ? loadWatermark(config.WATERMARK_PATH || undefined) : undefined
          },
          {
            dir: rDir(),
            basename: coverName(id, variant, b.data.format).replace(/\.jpg$/, ""),
            ffmpeg: config.FFMPEG_PATH
          }
        );
        made.push(variant);
      }
      return {
        ...(await coverList(id)),
        made,
        marketAvailable: !!market,
        scoreAvailable: !!score,
        quakeAvailable: !!quake
      };
    } catch (e) {
      return reply.code(500).send({ error: "cover_failed", message: (e as Error).message.slice(0, 200) });
    } finally {
      covering.delete(id);
    }
  });
  const SelectBody = z
    .object({ variant: z.enum(COVER_VARIANTS), format: z.enum(["wide", "tall"]), title: z.string().max(80).optional() })
    .strict();
  app.post<{ Params: { id: string }; Body: unknown }>("/v1/admin/videos/:id/covers/select", async (req, reply) => {
    const id = req.params.id;
    if (!UUID.test(id)) return reply.code(400).send({ error: "invalid_id" });
    const b = SelectBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_body" });
    const src = path.join(rDir(), coverName(id, b.data.variant, b.data.format));
    if (!existsSync(src)) return reply.code(404).send({ error: "cover_not_found" });
    const dst = path.join(rDir(), `${id}-thumb.jpg`);
    await copyFile(src, dst);
    await writeFile(
      path.join(rDir(), `${id}-thumb.json`),
      JSON.stringify({ variant: b.data.variant, format: b.data.format, title: b.data.title ?? "" })
    );
    await pool.query(
      "INSERT INTO media_assets (article_id, kind, path, sha256, validated) VALUES ($1,'thumbnail',$2,$3,true) ON CONFLICT (article_id, kind) DO UPDATE SET path=EXCLUDED.path, sha256=EXCLUDED.sha256, validated=true",
      [id, dst, await sha256File(dst)]
    );
    await pool.query(
      "INSERT INTO audit_logs (actor, action, target, detail) VALUES ('admin-panel','video.cover_selected',$1,$2)",
      [id, JSON.stringify({ variant: b.data.variant, format: b.data.format })]
    );
    return coverList(id);
  });
  app.delete<{ Params: { id: string } }>("/v1/admin/videos/:id/covers/selected", async (req, reply) => {
    const id = req.params.id;
    if (!UUID.test(id)) return reply.code(400).send({ error: "invalid_id" });
    await pool.query("DELETE FROM media_assets WHERE article_id=$1 AND kind='thumbnail'", [id]);
    await rm(path.join(rDir(), `${id}-thumb.jpg`), { force: true });
    await rm(path.join(rDir(), `${id}-thumb.json`), { force: true });
    return coverList(id);
  });
  return {};
}
