import type { ChildProcess } from "node:child_process";
import type { Config } from "@cms/config";
import type { Probes } from "../features.js";
import { Screen } from "../screen.js";

export interface DevOptions {
  root: string;
  demo?: boolean;
  verbose?: boolean;
}

/**
 * Estado compartido de la sesión `dev`. Se pasa explícitamente a cada función (en vez de capturarlo en un cierre
 * gigante) para que cada módulo declare de qué depende. Los campos mutables son solo `quitting`, `pause` y `children`.
 */
export interface DevCtx {
  config: Config;
  /** Raíz del repositorio: de ahí se lanzan la API y los workers. */
  root: string;
  verbose: boolean;
  /** URL base de la API local. */
  base: string;
  /** Idioma de publicación (CONTENT_LANGUAGE). */
  lang: string;
  /** Terminal con Unicode/colores completos (en Windows clásico se usan símbolos ASCII). */
  fancy: boolean;
  ui: Screen;
  st: Screen["st"];
  probes: Probes;
  children: ChildProcess[];
  /** Evita avisar de «terminó» cuando los hijos mueren por una salida voluntaria. */
  quitting: boolean;
  /** Un panel informativo pide que el menú espere una tecla antes de repintarse. */
  pause: boolean;
}

export function createDevContext(config: Config, o: DevOptions): DevCtx {
  const fancy = process.platform !== "win32" || !!process.env.WT_SESSION || !!process.env.TERM_PROGRAM;
  const ui = new Screen({ color: !!process.stdout.isTTY, fancy });
  return {
    config,
    root: o.root,
    verbose: !!o.verbose,
    base: `http://127.0.0.1:${config.API_PORT}`,
    lang: config.CONTENT_LANGUAGE,
    fancy,
    ui,
    st: ui.st,
    probes: { nativeBinary: false },
    children: [],
    quitting: false,
    pause: false
  };
}
