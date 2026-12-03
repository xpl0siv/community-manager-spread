import { z } from "zod";
import { EditorialMode } from "@cms/contracts";

const Schema = z.object({
  APP_ENV: z.enum(["development", "production", "test"]).default("production"),
  API_HOST: z.string().default("127.0.0.1"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3100),
  API_KEY: z.string().min(32, "API_KEY debe tener al menos 32 caracteres"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  DATA_ROOT: z.string().min(1),
  OLLAMA_BASE_URL: z.string().url().default("http://127.0.0.1:11434"),
  OLLAMA_MODEL: z.string().default(""),
  RENDER_CONCURRENCY: z.coerce.number().int().min(1).default(1),
  EDITORIAL_MODE: EditorialMode.default("review_all")
});
export type Config = z.infer<typeof Schema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const r = Schema.safeParse(env);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Configuración inválida: ${msg}`);
  }
  return r.data;
}
