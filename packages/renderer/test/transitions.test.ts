import { describe, expect, it } from "vitest";
import { planCamera, planTransitions } from "../src/camera.js";
import { buildNativePlan, transitionFx, type N } from "../src/native.js";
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

describe("las transiciones nunca dibujan una forma", () => {
  const mood = { speed: 1 } as never;
  it.each(["mosaic", "blur", "dip-black", "dip-white", "burn", "bands"] as const)(
    "%s es un único nodo fx de lienzo completo con ventana corta y val animada (sin rectángulos)",
    (fx) => {
      const nodes = transitionFx(fx, 10, 1080, 1920, mood);
      expect(nodes).toHaveLength(1);
      const n = nodes[0]!;
      expect(n.k).toBe("fx");
      expect(["mosaic", "blur", "white", "black", "burn", "bands"]).toContain(n.st?.kind);
      expect(n.vis![1] - n.vis![0]).toBeLessThanOrEqual(0.7);
      const val = n.tw!.filter((t) => t.p === "val");
      expect(Math.max(...val.map((t) => t.t))).toBe(1);
      expect(val.every((t) => t.t >= 0 && t.t <= 1)).toBe(true);
    }
  );
  it("en un plan completo no queda ningún rectángulo con ventana de tiempo corta que cubra la escena", () => {
    const { plan } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "Sevilla estrena metro",
      script:
        "Sevilla estrena su metro. Es la mayor obra en veinte años y costó 450 millones. Los vecinos celebran el estreno. El alcalde promete ampliarla. Cuéntanos qué opinas.",
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 30,
      category: "society",
      map: { label: "Sevilla", lat: 37.4, lon: -6, span: 14, kind: "city", source: "Natural Earth", landPath: "M0,0Z" }
    });
    const bad = flat(plan.root).filter(
      (n) => n.k === "rect" && n.vis && n.vis[1] - n.vis[0] <= 0.7 && (n.w ?? 0) >= 1000 && (n.h ?? 0) >= 150
    );
    expect(bad).toEqual([]);
  });
});
