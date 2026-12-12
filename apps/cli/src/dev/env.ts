import { features, ICON, STATE_LABEL, summary, type FeatureState } from "../features.js";
import { paint, table } from "../tui.js";
import type { DevCtx } from "./context.js";
import { bold, dim, E, hint } from "./ui.js";

const featureColor = (c: DevCtx, s: FeatureState, t: string): string =>
  s === "on"
    ? paint.green(c.st, t)
    : s === "off"
      ? dim(c, t)
      : s === "warn"
        ? paint.yellow(c.st, t)
        : paint.red(c.st, t);
const icon = (c: DevCtx, s: FeatureState): string => (c.fancy ? ICON[s].fancy : ICON[s].plain);

/** Resumen de una línea (activas · apagadas · avisos) para el menú. */
export function featureLine(c: DevCtx): string {
  const z = summary(features(c.config, c.probes));
  const part = (s: FeatureState, n: number) => featureColor(c, s, `${icon(c, s)} ${n}`);
  return `${part("on", z.on)} ${part("off", z.off)}${z.warn ? ` ${part("warn", z.warn)}` : ""}${z.bad ? ` ${part("bad", z.bad)}` : ""} ${dim(c, "activas · apagadas · avisos")}`;
}

/** Pantalla «Entorno»: qué funciones activa el .env, paginada. Nunca muestra valores secretos. */
export async function showEnvironment(c: DevCtx): Promise<void> {
  const rows = features(c.config, c.probes).map((x) => [
    x.group,
    x.name,
    featureColor(c, x.state, `${icon(c, x.state)} ${STATE_LABEL[x.state]}`),
    x.detail
  ]);
  const per = Math.max(4, c.ui.panelRows - 5);
  let page = 0;
  const pages = Math.max(1, Math.ceil(rows.length / per));
  for (;;) {
    const t = table(
      [
        { title: "Grupo", width: 6 },
        { title: "Función", width: 20 },
        { title: "Estado", width: 16 },
        { title: "Detalle" }
      ],
      rows.slice(page * per, page * per + per),
      { maxWidth: c.ui.width - 2, fancy: c.fancy, indent: " " }
    );
    c.ui.panel([
      "",
      E(
        `${bold(c, "Entorno")} ${dim(c, `· lo que activa tu .env · página ${page + 1}/${pages} · los valores secretos nunca se muestran`)}`
      ),
      ...t
    ]);
    hint(c, `${pages > 1 ? "> siguiente · < anterior · " : ""}Enter = volver`);
    const k = await c.ui.key(" ", "*");
    if (k === ">" || k === ".") page = Math.min(pages - 1, page + 1);
    else if (k === "<" || k === ",") page = Math.max(0, page - 1);
    else return;
  }
}
