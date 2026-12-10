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

describe("assignClips: clips anclados a un concepto", () => {
  const mk = () => [sc("hero", 0, 2), sc("travel", 2, 16), sc("duo", 16, 20), sc("cta", 20, 22)];
  it("se superponen solo en el tramo de la frase, sobre una escena larga de iconos", () => {
    const s = mk();
    assignClips(s, [{ ...clip("a"), at: 3 }], 22);
    expect(s[1]!.overlays?.map((o) => o.win)).toEqual([[2.9, 7.4]]);
    expect(s[1]!.clip).toBeUndefined();
    expect(s[2]!.clip).toBeUndefined();
  });
  it("sin escena que hable de él, no se fuerza en otra", () => {
    const s = mk();
    expect(assignClips(s, [{ ...clip("a"), at: 21 }], 22)).toBe(0); // la última escena nunca lleva clip
    expect(s.some((x) => x.clip)).toBe(false);
  });
  it("prueba cada vez que se dice el concepto y admite dos tramos en una escena larga sin solaparlos", () => {
    const s = [sc("hero", 0, 4), sc("rise", 4, 8), sc("travel", 8, 18), sc("cta", 18, 20)];
    // «a»: la 1.ª mención cae en la portada y la 2.ª en «rise» (no admite clip) → la 3.ª, en «travel»
    expect(
      assignClips(
        s,
        [
          { ...clip("a"), ats: [1, 5, 9] },
          { ...clip("b"), ats: [10, 14] }
        ],
        20
      )
    ).toBe(2);
    expect(s[2]!.overlays?.map((o) => [o.path, o.win])).toEqual([
      ["a", [8.9, 13.4]],
      ["b", [13.9, 18]]
    ]);
  });
  it("si el clip anterior aún se ve, el siguiente entra justo después (no se pierde)", () => {
    const s = [sc("hero", 0, 2), sc("travel", 2, 12), sc("cta", 12, 14)];
    expect(
      assignClips(
        s,
        [
          { ...clip("a"), ats: [2.1] },
          { ...clip("b"), ats: [6] }
        ],
        14
      )
    ).toBe(2);
    expect(s[1]!.overlays?.map((o) => o.win)).toEqual([
      [2, 6.5],
      [6.8, 11.3]
    ]);
  });
  it("si la escena del concepto no admite clip, entra en la siguiente si empieza enseguida (misma frase)", () => {
    const s = [sc("hero", 0, 2), sc("flow", 2, 6), sc("hero", 6.5, 10), sc("cta", 10, 12)];
    expect(assignClips(s, [{ ...clip("a"), ats: [5] }], 12)).toBe(1);
    expect(s[2]!.overlays?.map((o) => o.win)).toEqual([[6.5, 10]]);
    const t = [sc("hero", 0, 2), sc("flow", 2, 9), sc("hero", 9, 12), sc("cta", 12, 14)];
    expect(assignClips(t, [{ ...clip("a"), ats: [4] }], 14)).toBe(0); // 5 s después ya es otra frase
  });
  it("no tapa un esquema", () => {
    const s = [sc("hero", 0, 2), sc("flow", 2, 9), sc("cta", 9, 11)];
    expect(assignClips(s, [{ ...clip("a"), at: 3 }], 11)).toBe(0);
  });
  it("no pisa escenas de datos", () => {
    const s = [sc("hero", 0, 2), sc("stat", 2, 8), sc("cta", 8, 10)];
    expect(assignClips(s, [{ ...clip("a"), at: 3 }], 10)).toBe(0);
  });
});
