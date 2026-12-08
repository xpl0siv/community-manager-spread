import { describe, expect, it } from "vitest";
import { SIZE_GROUP, SIZE_SCALE, planCamera, settlePoses, shotPoses, type Shot } from "../src/camera.js";
import { buildNativePlan, type N } from "../src/native.js";
import type { PlannedScene } from "../src/scenes.js";

const sc = (
  layout: PlannedScene["layout"],
  start: number,
  end: number,
  extra: Partial<PlannedScene> = {}
): PlannedScene => ({
  layout,
  icons: [],
  start,
  end,
  ...extra
});

describe("camarógrafo: plano, ángulo y movimiento por escena", () => {
  it("la primera escena abre con plano general que sitúa; el lugar es gran plano general que se abre", () => {
    const s = planCamera([sc("hero", 0, 4), sc("place", 4, 8)]);
    expect(s[0]).toMatchObject({ size: "PG", move: "pull-out" });
    expect(SIZE_GROUP[s[0]!.size]).toBe("descriptivo");
    expect(s[1]!.size).toBe("GPG");
  });

  it("las cifras piden primer plano (expresivo) que se acerca; las escenas con texto, plano medio casi estático y sin zoom", () => {
    const s = planCamera([sc("hero", 0, 3), sc("stat", 3, 7), sc("compare", 7, 11), sc("summary", 11, 14)]);
    expect(SIZE_GROUP[s[1]!.size]).toBe("expresivo");
    expect(s[1]!.move).toBe("push-in");
    for (const k of [2, 3]) {
      expect(SIZE_GROUP[s[k]!.size]).toBe("narrativo");
      expect(s[k]!.amount).toBeLessThanOrEqual(0.5);
    }
    // un plano estático de texto no se amplía: sin reescalado
    const { from, to } = shotPoses({ ...s[3]!, move: "static", amount: 0.35 }, 936, 870);
    expect(from).toEqual(to);
    expect(from.scale).toBe(1);
  });

  it("ángulo según el sentido del dato: sube → contrapicado (magnifica), baja → picado (frágil), alerta → holandés", () => {
    const s = planCamera([
      sc("hero", 0, 3),
      sc("change", 3, 7, { from: 100, value: 200 }),
      sc("fall", 7, 11),
      sc("change", 11, 15, { from: 200, value: 100 }),
      sc("alert", 15, 19)
    ]);
    expect(s[1]!.angle).toBe("contrapicado");
    expect(s[3]!.angle).toBe("picado");
    expect(s[4]!.angle).toBe("holandes");
  });

  it("ritmo: no se repite el mismo (tamaño, movimiento) en escenas seguidas y hay como mucho un ángulo marcado cada tres (salvo los que pide el dato)", () => {
    const layouts: PlannedScene["layout"][] = [
      "hero",
      "stat",
      "stat",
      "stat",
      "rise",
      "fall",
      "rise",
      "duo",
      "duo",
      "stat"
    ];
    const scenes = layouts.map((l, k) => sc(l, k * 4, k * 4 + 4));
    const s = planCamera(scenes);
    expect(s).toHaveLength(scenes.length);
    for (let k = 1; k < s.length; k++) {
      const same = s[k]!.size === s[k - 1]!.size && s[k]!.move === s[k - 1]!.move;
      expect(same && s[k]!.move !== "static").toBe(false);
    }
    for (let k = 2; k < s.length; k++) {
      const marked = [k - 2, k - 1, k].filter((j) => s[j]!.angle !== "normal").length;
      expect(marked).toBeLessThanOrEqual(2);
    }
    for (let k = 1; k < s.length; k++)
      expect(s[k]!.angle === "contrapicado" && s[k - 1]!.angle === "contrapicado").toBe(false);
  });

  it("las escenas cortas se mueven menos que las largas y los datos en barras (databars) son estáticos", () => {
    const s = planCamera([sc("stat", 0, 1.5), sc("duo", 2, 9), sc("databars", 9, 12)]);
    expect(s[0]!.amount).toBeLessThan(s[1]!.amount);
    expect(s[2]!.move).toBe("static");
  });

  it("las poses respetan el límite de zoom (el escenario recorta lo que se sale) y el sentido de cada movimiento", () => {
    const sizes = Object.keys(SIZE_SCALE) as (keyof typeof SIZE_SCALE)[];
    for (const size of sizes)
      for (const move of ["push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down", "static"] as const) {
        const shot: Shot = { size, angle: "normal", move, amount: 1, why: "" };
        const { from, to } = shotPoses(shot, 936, 870);
        expect(Math.max(from.scale, to.scale)).toBeLessThanOrEqual(1.13);
        expect(Math.min(from.scale, to.scale)).toBeGreaterThanOrEqual(0.9);
      }
    const base: Shot = { size: "PM", angle: "normal", move: "push-in", amount: 1, why: "" };
    expect(shotPoses(base, 936, 870).to.scale).toBeGreaterThan(shotPoses(base, 936, 870).from.scale);
    const out = shotPoses({ ...base, move: "pull-out" }, 936, 870);
    expect(out.from.scale).toBeGreaterThan(out.to.scale);
    const pl = shotPoses({ ...base, move: "pan-left" }, 936, 870);
    expect(pl.from.x).toBeGreaterThan(pl.to.x);
    expect(shotPoses({ ...base, angle: "picado" }, 936, 870).to.scaleY).toBeLessThan(1);
    expect(shotPoses({ ...base, angle: "contrapicado" }, 936, 870).to.scaleY).toBeGreaterThan(1);
    expect(Math.abs(shotPoses({ ...base, angle: "holandes" }, 936, 870).to.rotation)).toBeLessThanOrEqual(4);
  });
});

describe("camarógrafo en el plan: solo transformaciones del grupo de cada escena", () => {
  const all = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(all)];
  const input = {
    template: "news-vertical" as const,
    projectDir: "/tmp/x",
    title: "El gasto público se dispara",
    audioPath: "/tmp/a.mp3",
    audioDurationSec: 20,
    script:
      "El Banco de España advierte de que la deuda pública es una amenaza. El gasto público pasó de 503.000 a más de 766.000 en cinco años. Y la OCDE proyecta un 2,6 % más. Y tú, ¿lo notas?",
    cues: [],
    language: "es",
    category: "economy" as const,
    urgency: 0.2,
    images: [],
    sourceText: "El gasto público pasó de 503.000 a 766.000 euros"
  };
  it("con cámara (por defecto) cada escena va en un grupo envolvente con ≤ 5 tweens y el resultado lista los planos; sin cámara no hay envoltorio", () => {
    const on = buildNativePlan(input);
    expect(on.result.shots).toHaveLength(on.result.sceneLayouts.length);
    const stage = on.plan.root.kids!.find((n) => n.k === "group" && n.st?.clip === true)!;
    const wrappers = (stage.kids ?? []).filter(
      (n) => n.k === "group" && n.kids?.length === 1 && n.kids[0]!.st?.layer === true
    );
    expect(wrappers.length).toBe(on.result.sceneLayouts.length);
    for (const w of wrappers) expect((w.tw ?? []).length).toBeLessThanOrEqual(5);
    const off = buildNativePlan({ ...input, camera: false });
    expect(off.result.shots).toBeUndefined();
    const stage2 = off.plan.root.kids!.find((n) => n.k === "group" && n.st?.clip === true)!;
    expect((stage2.kids ?? []).every((n) => n.st?.layer === true)).toBe(true);
    // la escena «change» (de 503.000 a 766.000, sube) se ve en contrapicado
    expect(on.result.sceneLayouts).toContain("change");
    expect(on.result.shots![on.result.sceneLayouts.indexOf("change")]).toMatch(/contrapicado/);
  });
  it("nada de 3D ni de trabajo por píxel: los tweens solo tocan escala, desplazamiento y rotación", () => {
    const { plan } = buildNativePlan(input);
    const stage = plan.root.kids!.find((n) => n.k === "group" && n.st?.clip === true)!;
    const props = new Set<string>();
    for (const w of stage.kids ?? [])
      if (w.kids?.length === 1 && w.kids[0]!.st?.layer === true) for (const t of w.tw ?? []) props.add(t.p);
    for (const p of props) expect(["s", "sy", "x", "y", "r"]).toContain(p);
    expect(all(plan.root).some((n) => String(n.k).includes("3d"))).toBe(false);
  });
});

describe("cámara de llegada (coste casi nulo)", () => {
  const base: Shot = { size: "PM", angle: "normal", move: "static", amount: 0.8, why: "" };
  it("todos los planos terminan asentados en el encuadre completo: escala 1 y sin desplazamiento (camino rápido, texto nítido)", () => {
    for (const move of ["static", "push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down"] as const)
      for (const size of ["GPG", "PG", "PM", "PP", "PD"] as const) {
        const { to } = settlePoses({ ...base, move, size }, 936, 870);
        expect(to.scale).toBe(1);
        expect(to.x).toBe(0);
        expect(to.y).toBe(0);
      }
  });
  it("llega desde más lejos con el plano abierto o el push-in y desde más cerca con el plano cerrado o el pull-out", () => {
    expect(settlePoses({ ...base, size: "GPG" }, 936, 870).from.scale).toBeLessThan(1);
    expect(settlePoses({ ...base, size: "PP" }, 936, 870).from.scale).toBeGreaterThan(1);
    expect(settlePoses({ ...base, move: "push-in", size: "PM" }, 936, 870).from.scale).toBeLessThan(
      settlePoses({ ...base, size: "PM" }, 936, 870).from.scale
    );
    expect(settlePoses({ ...base, move: "pull-out", size: "PM" }, 936, 870).from.scale).toBeGreaterThan(
      settlePoses({ ...base, size: "PM" }, 936, 870).from.scale
    );
    const pan = settlePoses({ ...base, move: "pan-left" }, 936, 870);
    expect(Math.abs(pan.from.x)).toBeGreaterThan(0);
  });
  it("el recorrido de la llegada es corto (≤ 13 %) y el ángulo es lo único que persiste", () => {
    for (const size of ["GPG", "PD"] as const) {
      const { from } = settlePoses({ ...base, size, move: "push-in", amount: 1 }, 936, 870);
      expect(Math.abs(from.scale - 1)).toBeLessThanOrEqual(0.13);
    }
    expect(settlePoses({ ...base, angle: "holandes" }, 936, 870).to.rotation).not.toBe(0);
    expect(settlePoses({ ...base, angle: "picado" }, 936, 870).to.scaleY).toBeLessThan(1);
    expect(settlePoses({ ...base, angle: "normal" }, 936, 870).to.rotation).toBe(0);
  });
  it("un plano estático de texto no se mueve ni se remuestrea (sin tweens)", () => {
    const { from, to } = settlePoses({ ...base, amount: 0.3 }, 936, 870);
    expect(from).toEqual(to);
  });
});
