/** Registro de secciones del panel: nombre de la ruta → vista (cada una vive en su contexto de features/). */
import { nueva, revision } from "../features/editorial/index.js";
import { feeds } from "../features/sources/index.js";
import { panorama } from "../features/dashboard.js";
import { videos } from "../features/videos/index.js";
import { noticias } from "../features/articles.js";
import { publicaciones } from "../features/publishing/index.js";
import { cuentas } from "../features/accounts/index.js";
import { clips } from "../features/clips.js";
import { retencion } from "../features/analytics.js";
import { auditoria } from "../features/audit.js";
import { producto } from "../features/product.js";

export const views = {
  nueva,
  revision,
  feeds,
  panorama,
  videos,
  noticias,
  publicaciones,
  cuentas,
  clips,
  retencion,
  auditoria,
  producto
};
