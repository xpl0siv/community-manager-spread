import { paint } from "../tui.js";
import { browseCatalog, mySubscriptions } from "./catalog.js";
import type { DevCtx } from "./context.js";
import { featureLine, showEnvironment } from "./env.js";
import { api } from "./http.js";
import { demo } from "./pipeline.js";
import { openTarget } from "./process.js";
import { ownText, real } from "./sources.js";
import { bold, dim, E, hint, modeLine, note, setStage } from "./ui.js";

function drawMenu(c: DevCtx): void {
  const k = (s: string) => paint.cyan(c.st, s);
  setStage(c, -1);
  c.ui.panel([
    "",
    E(`${bold(c, "¿Qué quieres repartir hoy?")}   ${modeLine(c)}`),
    "",
    E(`${k("[n]")} Noticia real       tema, URL, feed RSS o archivo .txt`),
    E(`${k("[f]")} Catálogo de feeds    solo los validados (A/B), por país y tema`),
    E(`${k("[m]")} Mis feeds           los que tienes suscritos para n8n (★)`),
    E(`${k("[t]")} Mi propio texto    escribe o pega el texto del vídeo`),
    E(`${k("[d]")} Demo               noticia de ejemplo, sin red`),
    E(`${k("[a]")} Panel /admin       se abre en el navegador`),
    E(`${k("[l]")} Pendientes         guiones y vídeos por aprobar`),
    E(`${k("[e]")} Entorno (.env)      ${featureLine(c)}`),
    E(`${k("[q]")} Salir`)
  ]);
  hint(c, "pulsa una tecla · Ctrl+C también sale y para todo");
}

/** Cuenta los guiones y vídeos que esperan decisión. */
async function showPending(c: DevCtx): Promise<void> {
  const [s, v] = await Promise.all([api(c, "/v1/review"), api(c, "/v1/review/videos")]);
  c.ui.panel([
    "",
    E(bold(c, "Pendientes")),
    "",
    E(`Guiones por revisar: ${s.items.length}`),
    E(`Vídeos por aprobar: ${v.items.length}`),
    "",
    E(dim(c, "Se resuelven aquí (n) o en el panel (a)."))
  ]);
  await c.ui.key(" Pulsa una tecla para volver", "*");
}

/** Ejecuta la opción elegida. Devuelve false cuando hay que salir del bucle del menú. */
async function runOption(c: DevCtx, k: string): Promise<boolean> {
  if (k === "q") return false;
  if (k === "n") await real(c);
  else if (k === "f") await browseCatalog(c);
  else if (k === "m") await mySubscriptions(c);
  else if (k === "t") await ownText(c);
  else if (k === "e") await showEnvironment(c);
  else if (k === "d") await demo(c);
  else if (k === "a") openTarget(`${c.base}/admin`);
  else if (k === "l") await showPending(c);
  return true;
}

/** Bucle del menú: cada error se muestra en un panel sin romper la sesión. */
export async function menuLoop(c: DevCtx): Promise<void> {
  for (;;) {
    drawMenu(c);
    const k = await c.ui.key(" Opción:", "nfmtedalq");
    c.pause = false;
    try {
      if (!(await runOption(c, k))) break;
    } catch (e) {
      setStage(c, -1);
      note(c, ["", E(paint.red(c.st, `✗ ${(e as Error).message}`))]);
    }
    if (c.pause) {
      hint(c, "pulsa una tecla para volver al menú");
      await c.ui.key(" Pulsa una tecla para volver al menú", "*");
    }
  }
}
