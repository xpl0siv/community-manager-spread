import { Worker } from "bullmq";
import { afterAll, describe, expect, it } from "vitest";
import {
  assertTestRedis,
  createConnection,
  createQueues,
  DEFAULT_JOB_OPTIONS,
  EDITORIAL_JOB_OPTIONS,
  jobOptionsFor
} from "../src/index.js";

const URL_ = process.env.TEST_REDIS_URL;

describe.skipIf(!URL_)("bullmq + redis real", () => {
  // los tests vacían Redis (FLUSHDB): solo en local y en una base 1–15, nunca la 0 de la aplicación
  const conn = createConnection(URL_ ? assertTestRedis(URL_) : "redis://127.0.0.1:1");
  const q = createQueues(conn);
  afterAll(async () => {
    await q.close();
    await conn.quit();
  });

  it("el mismo outbox id enviado dos veces se procesa una sola vez", async () => {
    await conn.flushdb();
    const seen: unknown[] = [];
    const w = new Worker(
      "editorial",
      async (job) => {
        seen.push(job.data);
      },
      { connection: conn }
    );
    await q.send({ id: "42", queue: "editorial", payload: { articleId: "a" } });
    await q.send({ id: "42", queue: "editorial", payload: { articleId: "a" } });
    await q.send({ id: "43", queue: "editorial", payload: { articleId: "b" } });
    await new Promise((r) => setTimeout(r, 1500));
    await w.close();
    expect(seen).toEqual([{ articleId: "a" }, { articleId: "b" }]);
  });
  it("rechaza colas desconocidas", async () => {
    await expect(q.send({ id: "1", queue: "nope", payload: {} })).rejects.toThrow(/desconocida/);
  });
  it("reintenta con backoff y falla definitivamente tras agotar intentos", async () => {
    await conn.flushdb();
    let n = 0;
    const w = new Worker(
      "render",
      async () => {
        n++;
        throw new Error("x");
      },
      { connection: conn }
    );
    await q.queues.render.add(
      "render",
      {},
      { attempts: 2, backoff: { type: "fixed", delay: 100 }, jobId: "retry-test" }
    );
    await new Promise((r) => setTimeout(r, 2000));
    await w.close();
    expect(n).toBe(2);
  });

  it("editorial: un trabajo que siempre falla se ejecuta exactamente 3 veces y se para", async () => {
    // sin FLUSHDB: id propio. Las pausas reales (3 s) se acortan solo aquí; el número de intentos es el de producción.
    let runs = 0;
    const w = new Worker(
      "editorial",
      async (job) => {
        if (job.id !== "tres-intentos") return;
        runs++;
        throw new Error("No se pudo contactar con Ollama");
      },
      { connection: conn }
    );
    await q.queues.editorial.add(
      "editorial",
      { articleId: "a" },
      { jobId: "tres-intentos", backoff: { type: "fixed", delay: 50 } }
    );
    await new Promise((r) => setTimeout(r, 2500));
    await w.close();
    expect(runs).toBe(3);
  });
});

describe("intentos por cola y protección de Redis de tests", () => {
  it("el guion (editorial, depende de Ollama) hace 3 intentos con pausas cortas; el resto mantiene 5", () => {
    expect(jobOptionsFor("editorial")).toBe(EDITORIAL_JOB_OPTIONS);
    expect(EDITORIAL_JOB_OPTIONS.attempts).toBe(3);
    expect(EDITORIAL_JOB_OPTIONS.backoff.delay).toBeLessThanOrEqual(5000);
    expect(jobOptionsFor("render").attempts).toBe(DEFAULT_JOB_OPTIONS.attempts);
    expect(jobOptionsFor("publish").attempts).toBe(5);
  });
  it("solo acepta un Redis local y una base numerada de 1 a 15", () => {
    expect(() => assertTestRedis("redis://127.0.0.1:6379/15")).not.toThrow();
    expect(() => assertTestRedis("redis://localhost:6379/1")).not.toThrow();
    expect(() => assertTestRedis("redis://127.0.0.1:6379")).toThrow(/1 a 15/);
    expect(() => assertTestRedis("redis://127.0.0.1:6379/0")).toThrow(/1 a 15/);
    expect(() => assertTestRedis("redis://127.0.0.1:6379/16")).toThrow(/1 a 15/);
    expect(() => assertTestRedis("redis://redis.interna.example:6379/15")).toThrow(/local/);
  });
});
