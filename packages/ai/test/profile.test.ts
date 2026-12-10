import { afterEach, describe, expect, it } from "vitest";
import {
  currentProfile,
  observeTokensPerSec,
  probeTokensPerSec,
  profileFor,
  resetMeasuredTokensPerSec,
  tierFor
} from "../src/profile.js";

afterEach(() => resetMeasuredTokensPerSec());

describe("perfil del modelo local según los tokens/s reales", () => {
  it("sin medir (o con LLM_PROFILE=fast) conserva el comportamiento completo", () => {
    expect(tierFor(undefined, {})).toBe("fast");
    expect(currentProfile({})).toMatchObject({ tier: "fast", rounds: 3, check: true, directorLlm: true });
  });
  it("umbrales: ≥ 25 rápido, 10-25 medio, < 10 ligero; LLM_PROFILE manda", () => {
    expect(tierFor(40, {})).toBe("fast");
    expect(tierFor(25, {})).toBe("fast");
    expect(tierFor(12, {})).toBe("balanced");
    expect(tierFor(8, {})).toBe("lean");
    expect(tierFor(8, { LLM_PROFILE: "fast" })).toBe("fast");
    expect(tierFor(80, { LLM_PROFILE: "lean" })).toBe("lean");
    expect(tierFor(80, { LLM_PROFILE: "otra" })).toBe("fast");
  });
  it("el perfil ligero no pide segunda mirada ni director del LLM y topa los tokens de salida", () => {
    const p = profileFor("lean", 8);
    expect(p).toMatchObject({ rounds: 2, check: false, checkOnFix: false, directorLlm: false });
    expect(p.scriptCap).toBeLessThan(profileFor("fast").scriptCap);
  });
  it("mide en las respuestas (≥ 40 tokens) con media móvil e ignora las cortas", () => {
    observeTokensPerSec(8, 300);
    observeTokensPerSec(200, 5); // respuesta corta: no cuenta
    expect(currentProfile({}).tier).toBe("lean");
    observeTokensPerSec(60, 300);
    observeTokensPerSec(60, 300);
    observeTokensPerSec(60, 300);
    expect(currentProfile({}).tps).toBeGreaterThan(25);
    expect(currentProfile({}).tier).toBe("fast");
  });
  it("la sonda calcula tokens/s con eval_count y eval_duration de Ollama; error → undefined", async () => {
    const ok = (async () =>
      new Response(JSON.stringify({ eval_count: 48, eval_duration: 6e9 }), { status: 200 })) as unknown as typeof fetch;
    expect(await probeTokensPerSec({ baseUrl: "http://x", model: "m", fetch: ok })).toBe(8);
    expect(currentProfile({}).tier).toBe("lean");
    const bad = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    expect(await probeTokensPerSec({ baseUrl: "http://x", model: "m", fetch: bad })).toBeUndefined();
  });
});
