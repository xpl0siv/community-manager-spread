import { describe, expect, it } from "vitest";
import { powerLaw } from "../src/powerlaw.js";

describe("powerLaw", () => {
  it("sin muestra suficiente no concluye", () => {
    const r = powerLaw([{ title: "a", platform: "youtube", views: 10 }]);
    expect(r.topShare).toBeUndefined();
    expect(r.notes[0]).toMatch(/pocos datos/);
  });
  it("detecta que el mejor vale más que el resto y el canal dominante", () => {
    const r = powerLaw([
      { title: "Gana", platform: "youtube", views: 9000, shares: 90 },
      { title: "b", platform: "youtube", views: 800, shares: 1 },
      { title: "c", platform: "tiktok", views: 300 },
      { title: "d", platform: "youtube", views: 200 },
      { title: "e", platform: "tiktok", views: 100 }
    ]);
    expect(r.bestBeatsRest).toBe(true);
    expect(r.best?.title).toBe("Gana");
    expect(r.channels[0]).toMatchObject({ platform: "youtube", videos: 3 });
    expect(r.mostShared).toMatchObject({ title: "Gana", per1000: 10 });
    expect(r.notes.join(" ")).toMatch(/más vistas que todos los demás juntos/);
    expect(r.notes.join(" ")).toMatch(/un canal domina/);
  });
  it("vistas repartidas: no hay ganador", () => {
    const r = powerLaw(
      ["a", "b", "c", "d", "e", "f"].map((t, k) => ({ title: t, platform: k % 2 ? "x" : "y", views: 100 }))
    );
    expect(r.bestBeatsRest).toBe(false);
    expect(r.notes[0]).toMatch(/repartidas/);
    expect(r.notes.join(" ")).toMatch(/Ningún canal domina/);
  });
});
