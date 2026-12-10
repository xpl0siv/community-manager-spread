import { describe, expect, it } from "vitest";
import { lintCoherence } from "../src/video-lint.js";
import type { BuildResult } from "../src/project.js";

const res = (o: Partial<BuildResult>) =>
  ({ images: 0, timeline: [], captionTimes: [], ...o }) as unknown as BuildResult;

const COHERENT = [
  "La fábrica automatizada de Getafe ha duplicado su producción este año.",
  "Los brazos robóticos de la fábrica ensamblan cada pieza sin pausa.",
  "Los ingenieros de la fábrica controlan la producción desde una sala central.",
  "Esa producción obliga a formar a los operarios para convivir con los robots.",
  "¿Crees que la producción automatizada de la fábrica es el futuro de la industria?"
].join(" ");
const SCATTERED = [
  "La fábrica automatizada de Getafe ha duplicado su producción este año.",
  "El gato de mi vecino duerme encima del coche durante las tardes soleadas.",
  "Los volcanes islandeses expulsan ceniza cuando menos nadie lo espera.",
  "La receta tradicional lleva harina, huevos, azúcar y bastante mantequilla.",
  "Mañana lloverá en toda la península según los meteorólogos locales."
].join(" ");

describe("lintCoherence: el guion como una historia y acorde con lo que se ve", () => {
  it("un guion con hilo no da avisos de cohesión", () => {
    expect(lintCoherence({ script: COHERENT, result: res({}) })).toEqual([]);
  });
  it("frases sueltas y un cierre que no retoma nada se avisan", () => {
    const w = lintCoherence({ script: SCATTERED, result: res({}) });
    expect(w.join("\n")).toMatch(/frases no conectan/);
    expect(w.join("\n")).toMatch(/cierre no retoma/);
  });
  it("manda mirar un gráfico que no hay", () => {
    const script = `${COHERENT} Como ves en el gráfico, todo sube.`;
    expect(lintCoherence({ script, result: res({}) }).join()).toMatch(/no enseña ninguno/);
    expect(
      lintCoherence({ script, result: res({ timeline: [{ layout: "stat", start: 0, end: 4 }] }) }).join()
    ).not.toMatch(/no enseña ninguno/);
  });
  it("un clip genérico sobre una cifra o un nombre propio, y una escena de cifras sin cifra", () => {
    const result = res({
      timeline: [
        { layout: "hero", start: 2, end: 6, clip: true },
        { layout: "stat", start: 6, end: 9 }
      ],
      captionTimes: [
        { start: 2, duration: 3, chars: 40, text: "La inversión llegó a 40 millones" },
        { start: 6, duration: 3, chars: 30, text: "Los vecinos están contentos" }
      ]
    });
    const w = lintCoherence({ script: COHERENT, result }).join("\n");
    expect(w).toMatch(/clip de 2 s es material genérico/);
    expect(w).toMatch(/escena de cifras de 6 s no coincide/);
  });
});
