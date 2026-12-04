import { loadConfig, loadDotEnv } from "@cms/config";
import { createPool } from "@cms/database";
import { buildServer } from "./server.js";

loadDotEnv();
const config = loadConfig();
const pool = createPool(config.DATABASE_URL);
const app = buildServer(config, pool);
await app.listen({ host: config.API_HOST, port: config.API_PORT });
const stop = async () => {
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
