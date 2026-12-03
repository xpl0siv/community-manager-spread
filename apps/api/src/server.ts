import { timingSafeEqual } from "node:crypto";
import Fastify from "fastify";
import { IncomingArticle } from "@cms/contracts";
import type { Config } from "./config.js";

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function buildServer(config: Config) {
  const app = Fastify({ logger: config.APP_ENV !== "test", bodyLimit: 1_000_000 });

  app.addHook("onRequest", async (req, reply) => {
    if (req.url === "/health") return;
    const key = req.headers["x-api-key"];
    if (typeof key !== "string" || !safeEqual(key, config.API_KEY)) {
      return reply.code(401).send({ error: "unauthorized" });
    }
  });

  app.get("/health", async () => ({ status: "ok", editorialMode: config.EDITORIAL_MODE }));

  // Fase 1: valida y acepta. La persistencia + outbox llegan en el siguiente incremento.
  app.post("/v1/articles", async (req, reply) => {
    const parsed = IncomingArticle.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_article", issues: parsed.error.issues });
    return reply.code(202).send({ status: "accepted", externalId: parsed.data.externalId });
  });

  return app;
}
