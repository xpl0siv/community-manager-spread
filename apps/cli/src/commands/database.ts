import { migrate } from "@cms/database";
import { MIGRATIONS } from "./paths.js";
import type { Pool } from "./types.js";

/** Aplica las migraciones pendientes de infra/migrations. */
export async function migrateDb(pool: Pool): Promise<void> {
  const done = await migrate(pool, MIGRATIONS);
  console.log(done.length ? `Aplicadas: ${done.join(", ")}` : "Base de datos al día.");
}
