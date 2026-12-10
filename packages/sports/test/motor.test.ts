import { describe, expect, it } from "vitest";
import { detectMotor, motorNamed, resolveStandings } from "../src/index.js";

const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });
const NOW = new Date("2026-12-10T10:00:00Z");
const drv = (pos: number, given: string, family: string, pts: number, wins: number, team: string) => ({
  position: String(pos),
  points: String(pts),
  wins: String(wins),
  Driver: { givenName: given, familyName: family },
  Constructors: [{ name: team }]
});
const drivers = {
  MRData: {
    StandingsTable: {
      season: "2026",
      round: "23",
      StandingsLists: [
        {
          DriverStandings: [
            drv(1, "Andrea Kimi", "Antonelli", 442, 10, "Mercedes"),
            drv(2, "Max", "Verstappen", 341, 5, "Red Bull"),
            drv(3, "Lando", "Norris", 300, 4, "McLaren"),
            drv(4, "Oscar", "Piastri", 280, 3, "McLaren"),
            drv(5, "George", "Russell", 260, 2, "Mercedes"),
            drv(6, "Fernando", "Alonso", 120, 0, "Aston Martin")
          ]
        }
      ]
    }
  }
};
const rk = (n: number, name: string, pts: number, prev = n) => ({
  current: n,
  previous: prev,
  points: pts,
  athlete: { displayName: name, flag: "https://a.espncdn.com/i/teamlogos/countries/500/esp.png" }
});
const tennis = {
  rankings: [
    {
      update: "2026-12-03T08:00Z",
      ranks: [
        rk(1, "Alexander Zverev", 10350),
        rk(2, "Jannik Sinner", 7950),
        rk(3, "Carlos Alcaraz", 7600, 5),
        rk(4, "Novak Djokovic", 6000),
        rk(5, "Taylor Fritz", 5000),
        rk(6, "Rafael Nadal", 4000, 4)
      ]
    }
  ]
};
const fake = (async (u: string) => {
  if (u.includes("jolpi.ca") && u.includes("driverStandings")) return json(drivers);
  if (u.includes("tennis/atp/rankings")) return json(tennis);
  return new Response("{}", { status: 404 });
}) as unknown as typeof fetch;

describe("F1 y tenis", () => {
  it("detecta el deporte solo con intención de clasificación", () => {
    expect(detectMotor("Antonelli lidera el mundial de Fórmula 1")).toBe("f1");
    expect(detectMotor("Alcaraz sube en el ranking ATP")).toBe("atp");
    expect(detectMotor("Ranking WTA: Rybakina líder")).toBe("wta");
    expect(detectMotor("Alonso estrena coche en Fórmula 1")).toBeUndefined();
    expect(detectMotor("El Barça lidera la clasificación")).toBeUndefined();
  });
  it("mundial de pilotos: top 4 + mencionados, con cabeceras propias", async () => {
    const s = await resolveStandings(
      "Alonso en el mundial de pilotos de Fórmula 1",
      "Antonelli lidera la clasificación",
      {
        fetch: fake,
        now: () => NOW
      }
    );
    expect(s?.league).toBe("Fórmula 1 · Pilotos");
    expect(s?.heads).toEqual(["VIC", "EQUIPO", "PTS"]);
    expect(s?.rows.map((r) => r.team)).toEqual([
      "A. Antonelli",
      "Max Verstappen",
      "Lando Norris",
      "Oscar Piastri",
      "Fernando Alonso"
    ]);
    expect(s?.rows.filter((r) => r.main).map((r) => r.team)).toContain("Fernando Alonso");
    expect(s?.rows[0]).toMatchObject({ pts: 442, played: 10, mid: "Mercedes" });
  });
  it("ranking ATP con movimiento y bandera de ESPN", async () => {
    const s = await resolveStandings("Alcaraz en el ranking ATP", "", { fetch: fake, now: () => NOW });
    expect(s?.heads).toEqual(["ANT", "MOV", "PTS"]);
    const a = s?.rows.find((r) => r.team === "Carlos Alcaraz");
    expect(a).toMatchObject({ main: true, mid: "▲2", pts: 7600 });
    expect(a?.badge).toMatch(/^https:\/\/a\.espncdn\.com\//);
  });
  it("sin respuesta válida no inventa nada", async () => {
    const bad = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    expect(
      await resolveStandings("Ranking ATP de tenis", "", { fetch: bad, retryMs: 1, now: () => NOW })
    ).toBeUndefined();
  });
  it("motorNamed usa palabras completas", () => {
    expect(motorNamed("Verstappen gana", "Max Verstappen")).toBe(true);
    expect(motorNamed("Max gana", "Max Verstappen")).toBe(false);
  });
});
