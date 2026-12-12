import path from "node:path";
import { loadConfig, loadDotEnv } from "@cms/config";
import { createPool } from "@cms/database";
import { COMMANDS } from "./commands/index.js";
import { HELP } from "./commands/help.js";
import { ROOT } from "./commands/paths.js";
import { ENV_HINT, hasEnvFile } from "./commands/system.js";
import type { BaseContext, Flags } from "./commands/types.js";

// `init` forma parte de la API pública de este módulo (lo usan los scripts de instalación).
export { init } from "./commands/setup.js";

function parseArgs(argv: string[]): { cmd: string; pos: string[]; flags: Flags } {
  const [cmd = "help", ...rest] = argv;
  const pos: string[] = [];
  const flags: Flags = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!;
    if (a.startsWith("--")) {
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) {
        flags[a.slice(2)] = next;
        i++;
      } else flags[a.slice(2)] = "true";
    } else pos.push(a);
  }
  return { cmd, pos, flags };
}

/**
 * Parsea la línea de órdenes, resuelve el comando en el registro y lo ejecuta con lo que declara necesitar
 * (nada, la configuración o también el pool de PostgreSQL), en este orden: .env → configuración → pool.
 */
async function main(): Promise<void> {
  const { cmd, pos, flags } = parseArgs(process.argv.slice(2));
  if (cmd === "help" || cmd === "--help") {
    console.log(HELP);
    return;
  }
  loadDotEnv();
  const command = COMMANDS.get(cmd);
  const base: BaseContext = { cmd, pos, flags, root: ROOT };
  if (command?.needs === "none") return command.run(base);
  if (!(await hasEnvFile()) && !process.env.API_KEY) throw new Error(ENV_HINT);
  const config = loadConfig();
  // catálogos de feeds extra del usuario (p. ej. Atlas): se leen de DATA_ROOT/catalogs
  process.env.CMS_CATALOG_DIR ??= path.join(config.DATA_ROOT, "catalogs");
  if (command?.needs === "config") return command.run({ ...base, config });
  const pool = createPool(config.DATABASE_URL);
  try {
    if (command?.needs === "pool") await command.run({ ...base, config, pool });
    else {
      // comando desconocido: ayuda y código 1 (como siempre, tras comprobar el entorno)
      console.log(HELP);
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(`Error: ${(e as Error).message}`);
  process.exit(1);
});
