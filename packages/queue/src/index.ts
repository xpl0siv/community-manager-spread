import { Queue } from "bullmq";
import { Redis } from "ioredis";

export const QUEUE_NAMES = ["editorial", "render", "publish"] as const;
export type QueueName = (typeof QUEUE_NAMES)[number];

/**
 * Protección para los tests que vacían Redis (`FLUSHDB`): solo contra Redis en esta máquina y en una base numerada 1–15
 * (p. ej. `redis://127.0.0.1:6379/15`), nunca la 0, que es la que usa la aplicación.
 */
export function assertTestRedis(url: string): string {
  const u = new URL(url);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!["127.0.0.1", "::1", "localhost"].includes(host))
    throw new Error(`TEST_REDIS_URL debe ser un Redis local (127.0.0.1/localhost), no «${host}»`);
  const db = Number(u.pathname.replace(/^\//, "") || "0");
  if (!Number.isInteger(db) || db < 1 || db > 15)
    throw new Error(
      "TEST_REDIS_URL debe usar una base de datos numerada de 1 a 15 (p. ej. redis://127.0.0.1:6379/15), nunca la 0"
    );
  return url;
}

export function createConnection(redisUrl: string): Redis {
  // BullMQ exige maxRetriesPerRequest = null en las conexiones de worker.
  return new Redis(redisUrl, { maxRetriesPerRequest: null });
}

export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: "exponential" as const, delay: 5000 },
  removeOnComplete: 1000,
  removeOnFail: 5000
};

/** El guion (cola «editorial») depende de Ollama: si no responde, 3 intentos con pausas cortas y se avisa al usuario (no 5 intentos de ~75 s). */
export const EDITORIAL_JOB_OPTIONS = {
  ...DEFAULT_JOB_OPTIONS,
  attempts: 3,
  backoff: { type: "exponential" as const, delay: 3000 }
};
export const jobOptionsFor = (n: QueueName) => (n === "editorial" ? EDITORIAL_JOB_OPTIONS : DEFAULT_JOB_OPTIONS);

export function createQueues(connection: Redis) {
  const queues = Object.fromEntries(
    QUEUE_NAMES.map((n) => [n, new Queue(n, { connection, defaultJobOptions: jobOptionsFor(n) })])
  ) as Record<QueueName, Queue>;
  return {
    queues,
    /** Idempotente: el jobId derivado del id del outbox evita duplicados si se reenvía. */
    async send(row: { id: string; queue: string; payload: unknown }): Promise<void> {
      const q = queues[row.queue as QueueName];
      if (!q) throw new Error(`Cola desconocida: ${row.queue}`);
      await q.add(row.queue, row.payload, { jobId: `outbox-${row.id}` });
    },
    async close(): Promise<void> {
      await Promise.all(Object.values(queues).map((q) => q.close()));
    }
  };
}
