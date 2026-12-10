import { describe, expect, it } from "vitest";
import { espnRecapMatch, hasRecapIntent, resolveRecap } from "../src/index.js";

const NOW = new Date("2026-12-10T10:00:00Z");
const json = (b: unknown) => new Response(JSON.stringify(b));
const team = (id: string, n: string) => ({
  id,
  displayName: n,
  logo: `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`
});
const ev = (day: string, h: string, a: string, hs: string, as: string, details: unknown[] = []) => ({
  date: `${day}T15:00Z`,
  status: { type: { completed: true } },
  competitions: [
    {
      competitors: [
        { homeAway: "home", score: hs, team: team(h, `Local ${h}`) },
        { homeAway: "away", score: as, team: team(a, `Visita ${a}`) }
      ],
      details
    }
  ]
});
const goal = (min: string, tid: string, who: string, extra: object = {}) => ({
  type: { text: "Goal" },
  clock: { displayValue: min },
  team: { id: tid },
  scoringPlay: true,
  athletesInvolved: [{ displayName: who }],
  ...extra
});

describe("resumen de la jornada", () => {
  it("intención: exige resumen/resultados, no una noticia suelta", () => {
    expect(hasRecapIntent("Resumen de la jornada de La Liga")).toBe(true);
    expect(hasRecapIntent("El Barça gana en Balaídos")).toBe(false);
  });
  it("cronología: goles, penaltis, propia puerta y rojas; las amarillas no entran; minutos validados", () => {
    const m = espnRecapMatch(
      ev("2026-12-06", "1", "2", "2", "1", [
        goal("23'", "1", "Ana"),
        goal("45'+2'", "2", "Bea", { penaltyKick: true }),
        goal("70'", "1", "Cris", { ownGoal: true }),
        {
          type: { text: "Red Card" },
          clock: { displayValue: "80'" },
          team: { id: "2" },
          redCard: true,
          athletesInvolved: [{ displayName: "Dani" }]
        },
        {
          type: { text: "Yellow Card" },
          clock: { displayValue: "10'" },
          team: { id: "1" },
          athletesInvolved: [{ displayName: "Eva" }]
        },
        goal("malo", "1", "Fran")
      ]) as never,
      false,
      () => false
    )!;
    expect(m.events.map((e) => `${e.minute}:${e.kind}:${e.team}:${e.who}`)).toEqual([
      "23':goal:home:Ana",
      "45'+2':pen:away:Bea",
      "70':own:home:Cris",
      "80':red:away:Dani"
    ]);
  });
  it("partidos sin terminar o sin marcador válido se descartan", () => {
    const e = ev("2026-12-06", "1", "2", "x", "1") as { status: { type: { completed: boolean } } };
    expect(espnRecapMatch(e as never, false, () => false)).toBeUndefined();
    const f = ev("2026-12-06", "1", "2", "1", "1") as { status: { type: { completed: boolean } } };
    f.status.type.completed = false;
    expect(espnRecapMatch(f as never, false, () => false)).toBeUndefined();
  });
  it("jornada: el bloque de días seguidos más reciente con ≥ 4 partidos; un entre semana suelto no se mezcla", async () => {
    const days: Record<string, unknown[]> = {
      "20261209": [ev("2026-12-09", "9", "8", "0", "5")],
      "20261207": [ev("2026-12-07", "1", "2", "1", "0"), ev("2026-12-07", "3", "4", "2", "2")],
      "20261206": [ev("2026-12-06", "5", "6", "3", "1"), ev("2026-12-06", "7", "10", "0", "0")]
    };
    const f = (async (u: string) =>
      json({ events: days[/dates=(\d+)/.exec(u)![1]!] ?? [] })) as unknown as typeof fetch;
    const r = await resolveRecap("Resumen de la jornada de La Liga", "", { fetch: f, now: () => NOW });
    expect(r?.matches).toHaveLength(4);
    expect(r?.from).toBe("2026-12-06");
    expect(r?.to).toBe("2026-12-07");
    expect(r?.matches.every((m) => m.date !== "2026-12-09")).toBe(true);
  });
  it("ACB y ligas sin fuente no inventan nada", async () => {
    const f = (async () => json({ events: [] })) as unknown as typeof fetch;
    expect(
      await resolveRecap("Resumen de la jornada de la ACB", "baloncesto", { fetch: f, now: () => NOW })
    ).toBeUndefined();
    expect(await resolveRecap("Resumen de la jornada de La Liga", "", { fetch: f, now: () => NOW })).toBeUndefined();
  });
});
