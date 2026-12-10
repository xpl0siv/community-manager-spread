import { currentProfile, probeTokensPerSec } from "@cms/ai";
import { loadConfig, loadDotEnv } from "@cms/config";
import { createPool } from "@cms/database";
import { buildServer } from "./server.js";

loadDotEnv();
const config = loadConfig();
const pool = createPool(config.DATABASE_URL);
const app = buildServer(config, pool);
await app.listen({ host: config.API_HOST, port: config.API_PORT });
// mide la velocidad real del modelo local (≈ 3-5 s con el modelo ya cargado) y ajusta rondas/director a esta máquina (packages/ai/src/profile.ts)
if (config.OLLAMA_MODEL)
  void probeTokensPerSec({ baseUrl: config.OLLAMA_BASE_URL, model: config.OLLAMA_MODEL }).then((tps) => {
    const p = currentProfile();
    app.log.info(
      { tokensPerSec: tps, perfil: p.tier, rondas: p.rounds, directorLlm: p.directorLlm },
      "perfil del modelo local"
    );
  });
const stop = async () => {
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
