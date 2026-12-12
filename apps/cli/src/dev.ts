import type { Config } from "@cms/config";
import { createDevContext, type DevOptions } from "./dev/context.js";
import { menuLoop } from "./dev/menu.js";
import { demo } from "./dev/pipeline.js";
import { quit } from "./dev/process.js";
import { bootDev } from "./dev/startup.js";
import { paint } from "./tui.js";

export type { DevOptions } from "./dev/context.js";

/**
 * Una sola terminal de posición fija: arranca API y workers, muestra sus logs formateados en una franja y guía el flujo SPREAD
 * (Source → Plan → Review → Encode → Approve → Distribute). Cada decisión se pinta en el mismo sitio: no hay scroll.
 * Aquí solo se orquesta; cada responsabilidad vive en `./dev/*`.
 */
export async function devSession(config: Config, o: DevOptions): Promise<void> {
  const ctx = createDevContext(config, o);
  // Ctrl+C / SIGTERM y la tecla de salida de la pantalla paran también a los hijos
  const exit = () => quit(ctx);
  ctx.ui.onQuit = exit;
  process.on("SIGINT", exit);
  process.on("SIGTERM", exit);
  const timer = await bootDev(ctx);
  if (o.demo) {
    try {
      await demo(ctx);
    } catch (e) {
      ctx.ui.log(paint.red(ctx.st, `Demo: ${(e as Error).message}`));
    }
  }
  await menuLoop(ctx);
  clearInterval(timer);
  exit();
}
