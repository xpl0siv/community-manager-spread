import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Config } from "@cms/config";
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
  const kit = uploadKit(app, config, pool, signUrl);
  registerDetailRoutes(app, config, pool, signUrl, kit);
  registerEditRoutes(app, config, pool, signUrl, kit);
  registerPublishRoutes(app, config, pool);
  registerCoverRoutes(app, config, pool, signUrl, kit);
  registerFixRoutes(app, config, pool);
  registerUploadRoutes(app, config, pool, signUrl, kit);
  registerFollowRoutes(app, config, pool);
  registerSearchRoutes(app, config, pool, signUrl, kit);
}
