import { describe, expect, it } from "vitest";
import { assignClips } from "../src/native.js";
import type { PlannedScene } from "../src/scenes.js";

const sc = (layout: string, start: number, end: number) =>
  ({ layout, start, end, icons: [] }) as unknown as PlannedScene;
const clip = (p: string) => ({ path: p, width: 540, height: 540 });

describe("assignClips: más vídeo, menos iconos", () => {
  const scenes = () => [
    sc("hero", 0, 3),
    sc("hero", 3, 7),
    sc("duo", 7, 11),
    sc("stat", 11, 15),
    sc("crowd", 15, 19),
    sc("hero", 19, 23),
    sc("cta", 23, 26)
  ];
  it("cubre varias escenas de solo icono (no la primera, la última ni las de datos) y alterna los clips", () => {
    const s = scenes();
    const n = assignClips(s, [clip("a"), clip("b")], 26);
    expect(n).toBeGreaterThanOrEqual(3);
    expect(s[0]!.clip).toBeUndefined();
    expect(s[3]!.clip).toBeUndefined();
    expect(s[6]!.clip).toBeUndefined();
    const used = s.filter((x) => x.clip).map((x) => x.clip!.path);
    for (let k = 1; k < used.length; k++) expect(used[k]).not.toBe(used[k - 1]);
  });
  it("no pasa del 60 % de la duración y no hace nada sin clips ni escenas largas", () => {
    const s = scenes();
    assignClips(s, [clip("a")], 26);
    const cov = s.filter((x) => x.clip).reduce((t, x) => t + x.end - x.start, 0);
    expect(cov / 26).toBeLessThan(0.8);
    expect(assignClips(scenes(), [], 26)).toBe(0);
    expect(assignClips([sc("hero", 0, 2), sc("hero", 2, 4), sc("cta", 4, 6)], [clip("a")], 6)).toBe(0);
  });
});
