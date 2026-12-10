import { describe, expect, it } from "vitest";
import { contrastLeader, hasStandingsIntent, resolveStandings, seasonOf, toStandings } from "../src/index.js";

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const NOW = new Date("2026-12-04T20:00:00Z");
const row = (pos: number, team: string, played: number, gd: number, pts: number) => ({
  intRank: String(pos),
  strTeam: team,
  strBadge: `https://r2.thesportsdb.com/images/${team}.png/tiny`,
  intPlayed: String(played),
  intGoalDifference: String(gd),
  intPoints: String(pts),
  dateUpdated: "2026-12-04 20:16:01"
});
const liga = [
  row(1, "Barcelona", 15, 41, 42),
  row(2, "Real Madrid", 15, 25, 36),
  row(3, "Atlético Madrid", 15, 16, 34)
];
const premier = [row(1, "Arsenal", 13, 20, 33), row(2, "Chelsea", 13, 10, 28), row(3, "Liverpool", 13, 9, 26)];
const mk = (calls: string[] = []) =>
  (async (url: string) => {
    calls.push(url);
    const l = /l=(\d+)/.exec(url)![1];
    return json({ table: l === "4335" ? liga : l === "4328" ? premier : [] });
  }) as unknown as typeof fetch;

describe("deportes: clasificación real", () => {
  it("la temporada europea empieza en julio", () => {
    expect(seasonOf(NOW)).toBe("2026-2027");
    expect(seasonOf(new Date("2026-03-01T00:00:00Z"))).toBe("2025-2026");
    expect(seasonOf(NOW, 1)).toBe("2025-2026");
  });

  it("solo se habla de la tabla cuando el texto lo dice", () => {
    expect(hasStandingsIntent("El Barça es líder con 42 puntos")).toBe(true);
    expect(hasStandingsIntent("Fichaje sorpresa en el mercado")).toBe(false);
  });

  it("ignora filas no válidas y exige al menos tres", () => {
    expect(toStandings([row(1, "A", 1, 0, 3), { strTeam: "B" }], "2026-2027", "X")).toBeUndefined();
    expect(toStandings(liga, "2026-2027", "La Liga")?.rows[0]).toMatchObject({ pos: 1, team: "Barcelona", pts: 42 });
  });

  it("busca la liga entre las grandes por el club y lo deja marcado", async () => {
    const r = await resolveStandings("El Barcelona es líder", "Suma 42 puntos.", { fetch: mk(), now: () => NOW });
    expect(r).toMatchObject({ league: "La Liga", season: "2026-2027", asOf: "2026-12-04", source: "TheSportsDB" });
    expect(r?.rows.find((x) => x.main)?.team).toBe("Barcelona");
    expect(r?.rows[0]?.badge).toBe("https://r2.thesportsdb.com/images/Barcelona.png");
  });

  it("si la liga se nombra, solo se pide esa; sin tema de tabla no se pide nada", async () => {
    const calls: string[] = [];
    await resolveStandings("Así va la Premier League", "La clasificación sigue abierta.", {
      fetch: mk(calls),
      now: () => NOW
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("l=4328");
    const none: string[] = [];
    expect(await resolveStandings("Fichaje del Barcelona", "Un delantero nuevo.", { fetch: mk(none) })).toBeUndefined();
    expect(none).toHaveLength(0);
  });

  it("detecta a un club que el texto da por líder sin serlo", () => {
    const s = toStandings(liga, "2026-2027", "La Liga")!;
    expect(contrastLeader("El Real Madrid lidera la clasificación.", s)).toEqual({
      ok: false,
      club: "Real Madrid",
      real: 2
    });
    expect(contrastLeader("El Barcelona lidera la clasificación.", s)?.ok).toBe(true);
    expect(contrastLeader("El Real Madrid pierde el liderato.", s)).toBeUndefined();
  });

  it("si la API falla no hay tabla y se avisa", async () => {
    const logs: string[] = [];
    const bad = (async () => new Response("x", { status: 429 })) as unknown as typeof fetch;
    expect(
      await resolveStandings("Así va la Premier League", "Clasificación.", {
        fetch: bad,
        retryMs: 1,
        log: (m) => logs.push(m)
      })
    ).toBeUndefined();
    expect(logs[0]).toMatch(/HTTP 429/);
  });
});
