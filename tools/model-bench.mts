// Compara modelos con las tareas reales de la aplicación. Uso: npm run model:bench [-- --model nombre] [--base-url http://127.0.0.1:11434] [--ctx 12288]
import { existsSync } from "node:fs";
import { loadConfig } from "../packages/config/src/index.js";
import { formatReport, runBench } from "../apps/workers/src/model-bench.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const c = loadConfig(process.env);
const model = arg("model") ?? c.OLLAMA_MODEL;
if (!model) {
  console.error("Indica el modelo: --model <nombre> o define OLLAMA_MODEL en .env");
  process.exit(2);
}
console.log(
  `Probando «${model}» con las tareas reales (plan de búsqueda, guion desde el informe, revisión). Tarda unos minutos…\n`
);
const report = await runBench({
  baseUrl: arg("base-url") ?? c.OLLAMA_BASE_URL,
  model,
  numCtx: arg("ctx") ? Number(arg("ctx")) : c.OLLAMA_NUM_CTX,
  allowRemote: c.ALLOW_REMOTE_OLLAMA,
  timeoutMs: 300_000
});
console.log(formatReport(report));
process.exit(report.passed === report.tasks.length ? 0 : 1);
