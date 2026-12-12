import type { Config } from "@cms/config";
import type { createPool } from "@cms/database";

export type Pool = ReturnType<typeof createPool>;
export type Flags = Record<string, string>;

/** Lo que recibe todo comando: la línea de órdenes ya parseada y la raíz del repositorio. */
export interface BaseContext {
  cmd: string;
  pos: string[];
  flags: Flags;
  root: string;
}
export interface ConfigContext extends BaseContext {
  config: Config;
}
export interface DbContext extends ConfigContext {
  pool: Pool;
}

/**
 * Un comando declara qué necesita antes de ejecutarse, y `main()` lo prepara en este orden:
 * - `none`: corre antes de exigir `.env` (init, doctor, setup:tts), pues su trabajo es justo diagnosticarlo o crearlo.
 * - `config`: exige `.env` y carga la configuración, pero no abre la base de datos.
 * - `pool`: además abre el pool de PostgreSQL (y lo cierra al terminar, falle o no).
 */
export type Command =
  | { needs: "none"; run(ctx: BaseContext): Promise<void> }
  | { needs: "config"; run(ctx: ConfigContext): Promise<void> }
  | { needs: "pool"; run(ctx: DbContext): Promise<void> };

export const noEnv = (run: (ctx: BaseContext) => Promise<void>): Command => ({ needs: "none", run });
export const withConfig = (run: (ctx: ConfigContext) => Promise<void>): Command => ({ needs: "config", run });
export const withDb = (run: (ctx: DbContext) => Promise<void>): Command => ({ needs: "pool", run });
