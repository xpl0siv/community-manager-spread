import { describe, expect, it } from "vitest";
import { cachedAverages, computeProgress, phaseViews } from "../src/progress.js";

const NOW = new Date("2026-12-05T12:00:00Z");
const ago = (s: number) => new Date(NOW.getTime() - s * 1000);
const avg = { avgScriptSec: 40, avgRenderSec: 100 };

describe("progreso estimado de una publicación", () => {
  it("el guion avanza con el tiempo medio, nunca llega al final de su tramo y da el tiempo restante", () => {
    const a = computeProgress({ status: "ANALYZING", statusAt: ago(0), now: NOW, ...avg });
    const b = computeProgress({ status: "ANALYZING", statusAt: ago(20), now: NOW, ...avg });
    const c = computeProgress({ status: "ANALYZING", statusAt: ago(900), now: NOW, ...avg });
    expect([a.stage, a.step, a.percent, a.etaSec]).toEqual(["script", 1, 5, 40]);
    expect(b.percent).toBe(15);
    expect(b.etaSec).toBe(20);
    expect(c.percent).toBeLessThan(25); // nunca llega al 100 % del tramo mientras no termine
    expect(c.etaSec).toBe(3);
    expect(c.elapsedSec).toBe(900);
  });
  it("si Ollama falla y se reintenta lo dice y no promete tiempo", () => {
    const r = computeProgress({
      status: "RECEIVED",
      error: "No se pudo contactar con Ollama",
      statusAt: ago(5),
      now: NOW,
      ...avg
    });
    expect(r).toMatchObject({ stage: "script", label: "Ollama no responde: reintentando el guion…", etaSec: null });
  });
  it("revisar el guion y aprobar el vídeo esperan a una persona (sin tiempo estimado)", () => {
    expect(computeProgress({ status: "AWAITING_REVIEW", now: NOW, ...avg })).toMatchObject({
      stage: "script_review",
      step: 2,
      percent: 30,
      waitingForYou: true,
      etaSec: null
    });
    expect(computeProgress({ status: "AWAITING_VIDEO_REVIEW", now: NOW, ...avg })).toMatchObject({
      stage: "video_review",
      step: 4,
      percent: 90,
      waitingForYou: true
    });
  });
  it("el render ocupa del 40 al 85 % según lo que suelen tardar los renders", () => {
    expect(computeProgress({ status: "RENDERING", statusAt: ago(50), now: NOW, ...avg })).toMatchObject({
      stage: "render",
      step: 3,
      percent: 63,
      etaSec: 50
    });
    expect(computeProgress({ status: "APPROVED", statusAt: ago(0), now: NOW, ...avg }).percent).toBe(40);
  });
  it("publicar, publicado, fallo, rechazo y estados desconocidos", () => {
    expect(computeProgress({ status: "RENDERED", now: NOW, ...avg })).toMatchObject({
      stage: "publish",
      step: 5,
      percent: 95
    });
    expect(computeProgress({ status: "PUBLISHED", now: NOW, ...avg })).toMatchObject({ stage: "done", percent: 100 });
    expect(computeProgress({ status: "FAILED", now: NOW, ...avg })).toMatchObject({ stage: "failed", percent: null });
    expect(computeProgress({ status: "REJECTED", now: NOW, ...avg })).toMatchObject({
      stage: "rejected",
      percent: null
    });
    expect(computeProgress({ status: "RARO", now: NOW, ...avg })).toMatchObject({ stage: "unknown", label: "RARO" });
  });
  it("sin fecha de estado no inventa tiempos", () => {
    const r = computeProgress({ status: "RENDERING", now: NOW, ...avg });
    expect(r).toMatchObject({ elapsedSec: null, etaSec: null, percent: 40 });
  });
  it("los promedios se consultan una vez cada 5 minutos y, si la BD falla, hay valores por defecto", async () => {
    let calls = 0;
    const get = cachedAverages(async () => {
      calls++;
      return { avgScriptSec: 12, avgRenderSec: 34 };
    });
    await get(0);
    await get(1000);
    expect(calls).toBe(1);
    expect(await get(5 * 60_000 + 1)).toEqual({ avgScriptSec: 12, avgRenderSec: 34 });
    expect(calls).toBe(2);
    const bad = cachedAverages(async () => {
      throw new Error("BD caída");
    });
    expect(await bad()).toEqual({ avgScriptSec: 45, avgRenderSec: 90 });
  });
});

describe("las dos cargas: voz y vídeo", () => {
  const now = 1_000_000_000_000;
  it("sin registro: la voz en cola y el vídeo espera a la voz", () => {
    const [v, d] = phaseViews(undefined, undefined, 30_000, now);
    expect([v!.key, v!.state, v!.detail]).toEqual(["voice", "pending", "En cola"]);
    expect([d!.key, d!.state, d!.detail]).toEqual(["video", "pending", "Espera a la voz"]);
  });
  it("la voz en partes muestra «2 de 3 partes a la vez» y su porcentaje sigue a las partes terminadas", () => {
    const [v] = phaseViews(
      { voice: { state: "running", at: now - 2000, done: 2, total: 3 } },
      { voiceMs: 9000 },
      30_000,
      now
    );
    expect(v!.detail).toBe("2 de 3 partes a la vez");
    expect(v!.percent).toBe(67); // 2/3 de las partes (más que el 22 % por tiempo)
    expect(v!.etaSec).toBeGreaterThanOrEqual(2);
  });
  it("el vídeo en curso avanza con el tiempo frente a la media y no llega al 100 % hasta terminar", () => {
    const run = (secs: number) =>
      phaseViews(
        { voice: { state: "done", at: now, ms: 7000 }, video: { state: "running", at: now - secs * 1000 } },
        { videoMs: 30_000 },
        99_000,
        now
      )[1]!;
    expect(run(15).percent).toBe(50);
    expect(run(300).percent).toBe(95);
    expect(run(15).etaSec).toBe(15);
  });
  it("terminada = 100 % con lo que duró; en cola = 0 % y lo explica; error se muestra", () => {
    const [v, d] = phaseViews(
      { voice: { state: "done", at: now, ms: 6400 }, video: { state: "waiting", at: now - 5000 } },
      undefined,
      30_000,
      now
    );
    expect([v!.state, v!.percent, v!.elapsedSec]).toEqual(["done", 100, 6]);
    expect([d!.state, d!.percent, d!.detail]).toEqual(["waiting", 0, "En cola: otro vídeo se está generando"]);
    expect(phaseViews({ voice: { state: "error", at: now } }, undefined, 1000, now)[0]!.state).toBe("error");
  });
  it("sin medias usa valores razonables (voz 9 s; vídeo = la media del render)", () => {
    const [v, d] = phaseViews(
      { voice: { state: "running", at: now - 4000 }, video: { state: "running", at: now - 15_000 } },
      undefined,
      30_000,
      now
    );
    expect(v!.percent).toBe(44);
    expect(d!.percent).toBe(50);
  });
});
