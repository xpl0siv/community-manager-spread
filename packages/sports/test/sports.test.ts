import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastScore, detectClubs, fetchMatch, resolveMatch, toMatch, CLUBS } from "../src/index.js";

const NOW = new Date("2026-12-04T10:00:00Z");
const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "content-type": "application/json" } });
const ev = {
  dateEvent: "2026-12-02",
  strLeague: "Spanish La Liga",
  strHomeTeam: "Barcelona",
  strAwayTeam: "Atlético Madrid",
  intHomeScore: "2",
  intAwayScore: "1",
  strStatus: "FT",
  strHomeTeamBadge: "https://r2.thesportsdb.com/a.png",
  strAwayTeamBadge: "http://x/insegura.png"
};

describe("detección de clubes", () => {
  it("necesita dos clubes distintos y los ordena por aparición", () => {
    const [a, b] = detectClubs("El Barça gana 2-1 al Atlético de Madrid", "")!;
    expect([a.name, b.name]).toEqual(["Barcelona", "Atlético Madrid"]);
    expect(detectClubs("El Barça celebra su victoria", "El Barça jugó bien")).toBeUndefined();
    expect(detectClubs("Real Madrid y Bayern Múnich empatan", "")?.map((c) => c.name)).toEqual([
      "Real Madrid",
      "Bayern Munich"
    ]);
  });
  it("los alias no se repiten entre clubes", () => {
    const all = CLUBS.flatMap((c) => c.aliases);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("partido real", () => {
  it("solo acepta partidos terminados, con marcador entero y fecha reciente; los escudos solo si son https", () => {
    expect(toMatch(ev, NOW, 10)).toMatchObject({
      home: "Barcelona",
      homeScore: 2,
      awayScore: 1,
      homeBadge: "https://r2.thesportsdb.com/a.png",
      awayBadge: undefined
    });
    expect(toMatch({ ...ev, strStatus: "NS" }, NOW, 10)).toBeUndefined();
    expect(toMatch({ ...ev, intHomeScore: null }, NOW, 10)).toBeUndefined();
    expect(toMatch({ ...ev, dateEvent: "2026-10-01" }, NOW, 10)).toBeUndefined();
    expect(toMatch({ ...ev, intHomeScore: "2; DROP" }, NOW, 10)).toBeUndefined();
  });
  it("busca el equipo, su último partido y comprueba que el rival es el otro club; usa caché", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "sp-"));
    let calls = 0;
    const f = (async (u: string) => {
      calls++;
      if (u.includes("searchteams"))
        return json({ teams: [{ idTeam: "133739", strTeam: "Barcelona", strSport: "Soccer" }] });
      if (u.includes("eventslast")) return json({ results: [ev] });
      throw new Error("url inesperada " + u);
    }) as unknown as typeof fetch;
    const clubs = detectClubs("Barça y Atlético", "")!;
    const m = await fetchMatch(clubs, { fetch: f, now: () => NOW, cacheDir: dir });
    expect(m).toMatchObject({ homeScore: 2, awayScore: 1, source: "TheSportsDB" });
    const n = calls;
    expect((await fetchMatch(clubs, { fetch: f, now: () => NOW, cacheDir: dir }))?.homeScore).toBe(2);
    expect(calls).toBe(n); // segunda vez: caché
    const other = (async (u: string) =>
      u.includes("searchteams")
        ? json({ teams: [{ idTeam: "1", strTeam: "Barcelona", strSport: "Soccer" }] })
        : json({ results: [{ ...ev, strAwayTeam: "Sevilla" }] })) as unknown as typeof fetch;
    expect(await fetchMatch(clubs, { fetch: other, now: () => NOW })).toBeUndefined(); // el último partido fue contra otro rival
  });
  it("un fallo de la API no rompe el vídeo (resolveMatch devuelve undefined y avisa)", async () => {
    const msgs: string[] = [];
    expect(
      await resolveMatch("Barça y Atlético", "", {
        fetch: (async () => new Response("x", { status: 500 })) as unknown as typeof fetch,
        log: (m) => msgs.push(m)
      })
    ).toBeUndefined();
    expect(msgs[0]).toMatch(/Barcelona – Atlético Madrid.*HTTP 500/);
  });
});

describe("contraste del marcador", () => {
  const m = toMatch(ev, NOW, 10)!;
  it("detecta coincidencia, marcador distinto y ausencia de marcador", () => {
    expect(contrastScore("El Barça ganó 2-1 al Atlético", m)).toEqual({ ok: true, said: "2-1" });
    expect(contrastScore("El Barça ganó por 3-0", m)).toEqual({ ok: false, said: "3-0" });
    expect(contrastScore("El Barça ganó con un gol de penalti", m)).toBeUndefined();
    expect(contrastScore("Dos a uno, 1-2 visto desde el visitante", m)?.ok).toBe(true);
  });
});
