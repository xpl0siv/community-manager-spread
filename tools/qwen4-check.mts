// Prueba rápida del modelo local tal y como lo consume la app (config + chat del paquete ai). Uso: npx tsx tools/qwen4-check.mts
import { existsSync } from "node:fs";
import { loadConfig } from "../packages/config/src/index.js";
import { chat, llmApi, llmApiKey } from "../packages/ai/src/index.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const c = loadConfig(process.env);
console.log(
  `config: LLM_API=${llmApi()} · base=${c.OLLAMA_BASE_URL} · model=${c.OLLAMA_MODEL} · think=${c.OLLAMA_THINK} · key=${llmApiKey() ? `definida (${llmApiKey().length} chars)` : "VACÍA"} · numCtx=${c.OLLAMA_NUM_CTX}`
);
if (llmApi() !== "openai") {
  console.error("LLM_API no es openai: nada que probar.");
  process.exit(2);
}
const t0 = Date.now();
const r1 = await chat({
  baseUrl: c.OLLAMA_BASE_URL,
  model: c.OLLAMA_MODEL,
  messages: [{ role: "user", content: "Responde solo con la palabra: listo" }],
  maxTokens: 30,
  temperature: 0.2,
  timeoutMs: 120_000
});
console.log(`texto (${((Date.now() - t0) / 1000).toFixed(1)} s): «${r1.content.trim()}» · stats:`, r1.stats);
const t1 = Date.now();
const r2 = await chat({
  baseUrl: c.OLLAMA_BASE_URL,
  model: c.OLLAMA_MODEL,
  messages: [{ role: "user", content: "Devuelve JSON con las claves titulo y tema sobre: un zoo adopta un pingüino" }],
  json: true,
  maxTokens: 200,
  temperature: 0.2,
  timeoutMs: 120_000
});
console.log(`json (${((Date.now() - t1) / 1000).toFixed(1)} s):`, r2.content.slice(0, 200));
try {
  JSON.parse(r2.content);
  console.log("JSON válido ✔");
} catch {
  console.log("AVISO: la respuesta no es JSON válido");
  process.exit(1);
}
