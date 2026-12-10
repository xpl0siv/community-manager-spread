import { describe, expect, it } from "vitest";
import type { N } from "../src/native.js";
import { IN, OUT, Timeline, enter, enterStagger, leave, pulse, shake, staggerDelays } from "../src/motion.js";

const node = (): N => ({ k: "rect" }) as unknown as N;
const tw = (n: N): Array<Record<string, unknown>> => (n as unknown as { tw?: Array<Record<string, unknown>> }).tw ?? [];

describe("motion · staggerDelays", () => {
  it("start / end / center / edges", () => {
    expect(staggerDelays(4, 0.1, "start")).toEqual([0, 0.1, 0.2, 0.3]);
    expect(staggerDelays(4, 0.1, "end")).toEqual([0.3, 0.2, 0.1, 0]);
    expect(staggerDelays(5, 0.1, "center")).toEqual([0.2, 0.1, 0, 0.1, 0.2]);
    expect(staggerDelays(5, 0.1, "edges")).toEqual([0, 0.1, 0.2, 0.1, 0]);
    expect(staggerDelays(0, 0.1)).toEqual([]);
  });
  it("random es determinista y una permutación", () => {
    const a = staggerDelays(6, 1, "random", 3);
    expect(a).toEqual(staggerDelays(6, 1, "random", 3));
    expect([...a].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe("motion · presets", () => {
  it("todos los presets de entrada y salida producen tweens", () => {
    for (const k of Object.keys(IN)) {
      const n = node();
      const end = enter(n, k, 1);
      expect(end).toBeGreaterThan(1);
      expect(tw(n).length).toBeGreaterThan(0);
    }
    for (const k of Object.keys(OUT)) {
      const n = node();
      expect(leave(n, k, 2)).toBeGreaterThan(2);
      expect(tw(n).length).toBeGreaterThan(0);
    }
  });
  it("speed escala la duración", () => {
    const a = enter(node(), "fade", 0);
    const b = enter(node(), "fade", 0, { speed: 2 });
    expect(b).toBeCloseTo(a * 2, 2);
  });
  it("bucles añaden tweens con repetición", () => {
    const n = node();
    pulse(n, 1);
    shake(n, 2);
    expect(tw(n).some((t) => t.yoyo)).toBe(true);
    expect(tw(n).length).toBeGreaterThanOrEqual(2);
  });
  it("enterStagger devuelve el fin del último", () => {
    const ns = [node(), node(), node()];
    const end = enterStagger(ns, "fadeUp", 1, { each: 0.2 });
    const one = enter(node(), "fadeUp", 0);
    expect(end).toBeCloseTo(1 + 0.4 + one, 2);
  });
});

describe("motion · Timeline", () => {
  it("posiciones <, >, +=, etiquetas", () => {
    const tl = new Timeline(0);
    tl.fromTo(node(), undefined, { opacity: 1, duration: 1 }); // 0-1
    expect(tl.end).toBe(1);
    tl.fromTo(node(), undefined, { opacity: 1, duration: 0.5 }, "<"); // arranca a la vez (0)
    expect(tl.end).toBe(1);
    tl.fromTo(node(), undefined, { opacity: 1, duration: 1 }, "+=0.5"); // 1.5-2.5
    expect(tl.end).toBe(2.5);
    tl.label("x", 1);
    expect(tl.pos("x+=0.25")).toBe(1.25);
    expect(tl.pos("x-=0.25")).toBe(0.75);
    expect(tl.pos(">")).toBe(2.5);
    expect(tl.pos(0.3)).toBe(0.3);
  });
  it("t0 desplaza las posiciones absolutas", () => {
    const tl = new Timeline(5);
    tl.enter(node(), "fade", 0.5);
    expect(tl.end).toBeGreaterThan(5.5);
  });
});
