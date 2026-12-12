import { paint, table, type StageIndex } from "../tui.js";
import type { DevCtx } from "./context.js";

// Pequeños ayudantes de presentación: reciben el contexto solo para leer los colores y el modo de la terminal.
export const E = (s: string): string => `  ${s}`;
export const dim = (c: DevCtx, s: string): string => paint.dim(c.st, s);
export const bold = (c: DevCtx, s: string): string => paint.bold(c.st, s);
/** Marca de «hecho»: Unicode si la terminal lo soporta, ASCII si no. */
export const okMark = (c: DevCtx): string => (c.fancy ? "✔" : "+");

export const modeLine = (c: DevCtx): string =>
  `${dim(c, "modo")} ${c.config.EDITORIAL_MODE} ${dim(c, "· IA")} ${c.config.AI_MODE} ${dim(c, "· render")} ${c.config.RENDER_ENGINE} ${dim(c, "· publicación en")} ${c.lang}`;

export const yesNo = async (c: DevCtx, q: string): Promise<boolean> =>
  (await c.ui.key(`${q} ${dim(c, "[s/N]")}`, "sn", "n")) === "s";

export const setStage = (c: DevCtx, i: StageIndex | -1): void => c.ui.setStage(i);
export const hint = (c: DevCtx, h: string): void => c.ui.set({ hint: h });

/** Panel informativo que el usuario debe poder leer: el menú espera una tecla antes de volver a pintarse. */
export function note(c: DevCtx, lines: string[]): void {
  c.ui.panel(lines);
  c.pause = true;
}

/** Pequeña celebración «spread»: la señal se propaga por la terminal. */
export async function burst(c: DevCtx): Promise<void> {
  c.ui.busy(paint.magenta(c.st, "SPREAD"));
  await new Promise((r) => setTimeout(r, 1400));
  c.ui.busy(undefined);
}

export interface PickOptions {
  title: string;
  cols: { title: string; width?: number; align?: "left" | "right" | "center" }[];
  rows: string[][];
  label: string;
  /** Si se escribe algo que no es número ni paginación, se devuelve como texto (búsqueda libre). */
  allowText?: boolean;
}

/** Tabla con paginación: número = elegir, `>`/`<` = página, Enter/Esc = cancelar. */
export async function pick(c: DevCtx, o: PickOptions): Promise<number | string | undefined> {
  const per = Math.max(3, c.ui.panelRows - 5);
  let page = 0;
  const pages = Math.max(1, Math.ceil(o.rows.length / per));
  for (;;) {
    const from = page * per,
      slice = o.rows.slice(from, from + per);
    const t = table(
      [{ title: "#", align: "right" }, ...o.cols],
      slice.map((r, i) => [String(from + i + 1), ...r]),
      { maxWidth: c.ui.width - 2, fancy: c.fancy, indent: " " }
    );
    c.ui.panel([
      "",
      E(`${bold(c, o.title)} ${dim(c, `· ${o.rows.length} resultado(s) · página ${page + 1}/${pages}`)}`),
      ...t
    ]);
    hint(c, `${pages > 1 ? "> siguiente · < anterior · " : ""}número = elegir · Enter = cancelar`);
    const a = await c.ui.line(` ${o.label}`);
    if (a === ">" || a === ".") {
      page = Math.min(pages - 1, page + 1);
      continue;
    }
    if (a === "<" || a === ",") {
      page = Math.max(0, page - 1);
      continue;
    }
    const n = Number(a);
    if (o.allowText && a && !Number.isInteger(n)) return a;
    return Number.isInteger(n) && n >= 1 && n <= o.rows.length ? n - 1 : undefined;
  }
}
