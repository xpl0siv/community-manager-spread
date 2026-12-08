import { describe, expect, it } from "vitest";
import { Gate, createTracker } from "../src/phases.js";

describe("semáforo del render (CPU)", () => {
  it("solo uno a la vez, en orden de llegada, y anuncia si hay cola", async () => {
    const g = new Gate();
    const log: string[] = [];
    expect(g.busy).toBe(false);
    const job = async (name: string, ms: number) => {
      const rel = await g.acquire();
      log.push(`+${name}`);
      await new Promise((r) => setTimeout(r, ms));
      log.push(`-${name}`);
      rel();
    };
    const a = job("a", 30);
    expect(g.busy).toBe(true);
    const b = job("b", 10);
    const c = job("c", 5);
    await Promise.all([a, b, c]);
    expect(log).toEqual(["+a", "-a", "+b", "-b", "+c", "-c"]); // nunca dos dentro a la vez
    expect(g.busy).toBe(false);
  });
  it("liberar dos veces no deja pasar a dos ni bloquea", async () => {
    const g = new Gate();
    const r1 = await g.acquire();
    const p2 = g.acquire();
    r1();
    r1();
    const r2 = await p2;
    const p3 = g.acquire();
    let got = false;
    void p3.then(() => (got = true));
    await new Promise((r) => setTimeout(r, 10));
    expect(got).toBe(false); // mientras el 2.º no libera, el 3.º espera
    r2();
    await p3;
  });
  it("la voz de un trabajo se hace mientras otro renderiza (se solapan), pero los renders no", async () => {
    const g = new Gate();
    const t = { voice: [] as [number, number][], render: [] as [number, number][] };
    const job = async (voiceMs: number, renderMs: number) => {
      const v0 = Date.now();
      await new Promise((r) => setTimeout(r, voiceMs)); // voz (red): sin semáforo
      t.voice.push([v0, Date.now()]);
      const rel = await g.acquire();
      const r0 = Date.now();
      await new Promise((r) => setTimeout(r, renderMs)); // render (CPU): con semáforo
      t.render.push([r0, Date.now()]);
      rel();
    };
    const t0 = Date.now();
    await Promise.all([job(20, 60), job(20, 60)]);
    const total = Date.now() - t0;
    const [r1, r2] = t.render.sort((a, b) => a[0] - b[0]);
    expect(r2![0]).toBeGreaterThanOrEqual(r1![1] - 2); // renders en serie
    expect(total).toBeLessThan(20 + 60 + 20 + 60 - 15); // pero la voz del segundo no suma: ≈ 20 + 60 + 60
  });
});

describe("registro de las dos cargas", () => {
  const mkPool = () => {
    const rows: Record<string, unknown> = {};
    const calls: string[] = [];
    return {
      rows,
      calls,
      pool: {
        query: async (sql: string, params: unknown[]) => {
          calls.push(sql.slice(0, 20));
          if (/INSERT INTO system_settings/i.test(sql)) rows[String(params[0])] = JSON.parse(String(params[1]));
          return { rows: [] };
        }
      } as never
    };
  };
  it("anota cada fase con su estado y duración y nunca lanza aunque falle la base de datos", async () => {
    let t = 1000;
    const m = mkPool();
    const tr = createTracker(m.pool, "abc", () => t);
    await tr.set("voice", { state: "running" });
    await tr.set("voice", { state: "running", done: 1, total: 3 });
    t = 8200;
    const ms = await tr.finish("voice");
    await tr.flush();
    expect(ms).toBe(7200);
    expect(m.rows["phase:abc"]).toMatchObject({ voice: { state: "done", ms: 7200 } });
    const bad = createTracker({ query: async () => Promise.reject(new Error("db caída")) } as never, "x");
    await expect(bad.set("video", { state: "waiting" })).resolves.toBeUndefined();
  });
});
