import { describe, expect, it } from "vitest";
import { planCamera, planTransitions } from "../src/camera.js";
import { buildNativePlan, type N } from "../src/native.js";
import type { PlannedScene } from "../src/scenes.js";

const sc = (layout: string, start: number): PlannedScene =>
  ({ layout, start, end: start + 3, icons: [], text: "x" }) as unknown as PlannedScene;
const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];

describe("transiciones coordinadas con la cámara", () => {
  const scenes = [sc("hero", 0), sc("map", 4), sc("stat", 8), sc("summary", 12), sc("cta", 16)];
  const fx = planTransitions(scenes, planCamera(scenes));
  it("elige según lo que entra: lugar → desenfoque, cifra → blanco, resumen → negro, CTA → quemar; nunca en la primera", () => {
    expect(fx[0]).toBeUndefined();
    expect(fx[1]).toBe("blur");
    expect(fx[2]).toBe("dip-white");
    expect(fx[3]).toBe("dip-black");
    expect(fx[4]).toBe("burn");
  });
  it("respeta el ritmo: nada de dos especiales a menos de 3,5 s ni la misma dos veces seguidas", () => {
    const close = [sc("hero", 0), sc("map", 4), sc("stat", 5.5), sc("quake", 9.8)];
    const r = planTransitions(close, planCamera(close));
    expect(r[1]).toBe("blur");
    expect(r[2]).toBeUndefined();
    expect(r[3]).toBeUndefined(); // «quake» también pediría desenfoque, igual que la anterior
  });
  it("el plan emite un nodo fx con ventana y val animada, o superposiciones; y se puede apagar", () => {
    const base = {
      template: "news-vertical" as const,
      projectDir: "/tmp/x",
      title: "Sevilla estrena metro",
      script: "Sevilla estrena metro con un gran estreno. Segunda frase larga. Tercera frase final y cuarta.",
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 16,
      category: "society" as const,
      map: {
        label: "Sevilla",
        lat: 37.4,
        lon: -6,
        span: 14,
        kind: "city" as const,
        source: "Natural Earth",
        landPath: "M0,0Z"
      }
    };
    const on = buildNativePlan(base);
    const nodes = flat(on.plan.root);
    const f = nodes.find((n) => n.k === "fx");
    if (on.result.transitions?.some(Boolean)) {
      expect(nodes.some((n) => n.k === "fx" || n.tw?.some((t) => t.p === "op"))).toBe(true);
      if (f) expect(f.tw?.some((t) => t.p === "val")).toBe(true);
    }
    const off = buildNativePlan({ ...base, transitions: false });
    expect(off.result.transitions).toBeUndefined();
    expect(flat(off.plan.root).some((n) => n.k === "fx")).toBe(false);
  });
});
