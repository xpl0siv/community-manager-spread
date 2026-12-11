/** Rutas del editor de vídeo: orquesta las etapas de routes/. */
import path from "node:path";
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { access, copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { Config } from "@cms/config";
import { Category, EditorialAnalysis, UploadName } from "@cms/contracts";
import type { PinnedImage } from "@cms/contracts";
import { resolveInside, sha256File } from "@cms/storage";
import { resolveMarketChart } from "@cms/market";
import { LAND_PATH, resolveQuake } from "@cms/quakes";
import { resolveMatch, withBadges } from "@cms/sports";
import { COVER_VARIANTS, depthModelPath, loadWatermark, nativeBinary, pickPalette, renderCover } from "@cms/renderer";
import type { CoverVariant } from "@cms/renderer";
import { assessScript, fixScriptWithOllama, ollamaErrorKind } from "@cms/ai";
import {
  getArticleSource,
  getSetting,
  getVideoEditRow,
  getVisuals,
  listReviewQueue,
  listVideoTargets,
  listVideos,
  publishVideoNow,
  requestRegenerate,
  saveVideoEdits
} from "@cms/database";
import { ICON_KEYS, iconCategory } from "@cms/icons";
import { cachedAverages, computeProgress, phaseViews } from "../progress.js";
import { checkTikTokPublish, registerAdminTikTok } from "../admin-tiktok.js";
import { downloadImage, searchImages, searchPixabay } from "@cms/media-search";
import type { ImageCandidate } from "@cms/media-search";
import { ICON_LAYOUTS, MAX_UPLOAD, MAX_UPLOADS_PER_ARTICLE, Patch, TOKEN, UUID, safeEq, sniffImage } from "./schema.js";
import { TTL, fetchPreview, ollamaFetch, putThumb, thumbs, withThumbSlot } from "./thumbs.js";
import { iconSvg, searchIcons } from "./icons.js";
import { uploadKit } from "./routes/upload-kit.js";
import { registerDetailRoutes } from "./routes/detail.js";
import { registerEditRoutes } from "./routes/edit.js";
import { registerPublishRoutes } from "./routes/publish.js";
import { registerCoverRoutes } from "./routes/covers.js";
import { registerFixRoutes } from "./routes/fix.js";
import { registerUploadRoutes } from "./routes/uploads.js";
import { registerFollowRoutes } from "./routes/follow.js";
import { registerSearchRoutes } from "./routes/search.js";

export function registerAdminVideos(
  app: FastifyInstance,
  config: Config,
  pool: Pool,
  signUrl: (id: string, exp: number) => string
) {
  // ayudantes compartidos (carpetas y URL firmadas); cada bloque de rutas vive en routes/
  const kit = uploadKit(app, config, pool, signUrl, {});
  registerDetailRoutes(app, config, pool, signUrl, kit);
  registerEditRoutes(app, config, pool, signUrl, kit);
  registerPublishRoutes(app, config, pool, signUrl, kit);
  registerCoverRoutes(app, config, pool, signUrl, kit);
  registerFixRoutes(app, config, pool, signUrl, kit);
  registerUploadRoutes(app, config, pool, signUrl, kit);
  registerFollowRoutes(app, config, pool, signUrl, kit);
  registerSearchRoutes(app, config, pool, signUrl, kit);
}
