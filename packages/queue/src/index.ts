import { Queue } from "bullmq";
import { Redis } from "ioredis";

export const QUEUE_NAMES = ["editorial", "render", "publish"] as const;
export type QueueName = (typeof QUEUE_NAMES)[number];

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

export function createQueues(connection: Redis) {
  const queues = Object.fromEntries(
    QUEUE_NAMES.map((n) => [n, new Queue(n, { connection, defaultJobOptions: DEFAULT_JOB_OPTIONS })])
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
