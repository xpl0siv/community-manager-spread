import { Worker } from "bullmq";
import { afterAll, describe, expect, it } from "vitest";
import { createConnection, createQueues } from "../src/index.js";

const URL_ = process.env.TEST_REDIS_URL;

describe.skipIf(!URL_)("bullmq + redis real", () => {
  const conn = createConnection(URL_ ?? "redis://127.0.0.1:1");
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
});
