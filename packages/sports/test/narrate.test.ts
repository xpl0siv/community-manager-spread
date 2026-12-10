import { describe, expect, it } from "vitest";
import { narratePreview, narrateRecap, type PreviewData, type RecapData } from "../src/index.js";

const pv = (home: string, away: string, h: number, d: number, a: number): PreviewData["matches"][number] => ({
  home,
  away,
  date: "2026-12-12",
  pHome: h,
  pDraw: d,
  pAway: a,
  main: false
});
describe("noticia comentada desde datos", () => {
  it("previa: favorito, más igualado y avisos; todas las cifras están en los datos", () => {
    const d: PreviewData = {
      league: "La Liga",
      kind: "football",
      method: "m",
      source: "s",
      matches: [pv("A", "B", 10, 15, 75), pv("C", "D", 34, 28, 38), pv("E", "F", 50, 26, 24)]
    };
    const b = narratePreview(d);
    expect(b.script).toMatch(/favorito más claro es B, que visita a A con un 75 %/);
    expect(b.script).toMatch(/más igualado es C contra D: 34 % para el local, 28 % de empate y 38 %/);
    const given = new Set(d.matches.flatMap((m) => [m.pHome, m.pDraw, m.pAway]));
    for (const n of b.script.match(/\d+(?= %)/g)!) expect(given.has(Number(n))).toBe(true);
    expect(b.script).toMatch(/no son cuotas/);
  });
  it("resumen de baloncesto: sin goles ni tarjetas, con el máximo anotador de los datos", () => {
    const r: RecapData = {
      league: "NBA",
      kind: "basketball",
      from: "2026-12-09",
      to: "2026-12-09",
      source: "ESPN",
      matches: [
        {
          home: "X",
          away: "Y",
          homeScore: 97,
          awayScore: 111,
          date: "2026-12-09",
          events: [],
          leaders: "J. Tatum 33 pts",
          main: true
        },
        {
          home: "Z",
          away: "W",
          homeScore: 91,
          awayScore: 109,
          date: "2026-12-09",
          events: [],
          leaders: "V. Wembanyama 35 pts",
          main: false
        }
      ]
    };
    const b = narrateRecap(r);
    expect(b.script).toMatch(/máximo anotador fue V\. Wembanyama, con 35 puntos/);
    expect(b.script).not.toMatch(/gol|roja/i);
    expect(b.script).toMatch(/Los locales ganaron 0 partidos y los visitantes 2/);
  });
  it("el título de la Euroliga no lleva el separador de la escena", () => {
    const r: RecapData = {
      league: "Euroliga · jornada 15",
      kind: "basketball",
      from: "a",
      to: "a",
      source: "s",
      matches: [{ home: "X", away: "Y", homeScore: 80, awayScore: 70, date: "2026-12-03", events: [], main: false }]
    };
    expect(narrateRecap(r).title).toBe("Resumen de la jornada de Euroliga, jornada 15");
  });
});
