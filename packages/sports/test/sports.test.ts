import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BASKET_CLUBS,
  contrastScore,
  detectClubs,
  fetchMatch,
  resolveMatch,
  toMatch,
  withBadges,
  CLUBS
} from "../src/index.js";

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

describe("escudos y colores", () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  it("el partido se completa con el escudo y el color del club de la búsqueda de equipos", async () => {
    const f = (async (u: string) => {
      if (u.includes("searchteams"))
        return json({
          teams: [
            {
              idTeam: "1",
              strTeam: u.includes("Atl") ? "Atlético Madrid" : "Barcelona",
              strSport: "Soccer",
              strBadge: `https://r2.thesportsdb.com/${u.includes("Atl") ? "atm" : "fcb"}.png`,
              strColour1: u.includes("Atl") ? "#cb3524" : "#a50044"
            }
          ]
        });
      return json({ results: [{ ...ev, strHomeTeamBadge: undefined, strAwayTeamBadge: undefined }] });
    }) as unknown as typeof fetch;
    const m = await fetchMatch(detectClubs("Barça y Atlético", "")!, { fetch: f, now: () => NOW });
    expect(m).toMatchObject({
      homeBadge: "https://r2.thesportsdb.com/fcb.png",
      awayBadge: "https://r2.thesportsdb.com/atm.png",
      homeColor: "#a50044",
      awayColor: "#cb3524"
    });
  });
  it("un escudo descargado se guarda y se reutiliza aunque luego falle la red", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "bd-"));
    const m = toMatch(ev, NOW, 10)!;
    const ok = (async () => new Response(png, { headers: { "content-type": "image/png" } })) as unknown as typeof fetch;
    const first = await withBadges({ ...m, awayBadge: undefined }, dir, { fetch: ok });
    expect(first.homeBadgePath).toMatch(/barcelona\.png$/);
    const msgs: string[] = [];
    const down = (async () => {
      throw new Error("sin red");
    }) as unknown as typeof fetch;
    const second = await withBadges({ ...m, awayBadge: "https://r2.thesportsdb.com/x.png" }, dir, {
      fetch: down,
      log: (x) => msgs.push(x)
    });
    expect(second.homeBadgePath).toBe(first.homeBadgePath); // del disco, sin red
    expect(second.awayBadgePath).toBeUndefined(); // el otro club nunca se descargó
    expect(msgs[0]).toMatch(/escudo omitido \(Atlético Madrid\)/);
  });
});

describe("contraste del marcador: horas y rangos no son marcadores", () => {
  const m = { homeScore: 2, awayScore: 1 } as Parameters<typeof contrastScore>[1];
  it("ignora «a las 21:00», «de 3 a 5» y «entre 2 y 4»; acepta «2-1» y «2 a 1»", () => {
    expect(contrastScore("El partido de las 21:00 acabó 2-1", m)).toEqual({ ok: true, said: "2-1" });
    expect(contrastScore("Convocó de 3 a 5 jugadores y ganó 2 a 1", m)).toEqual({ ok: true, said: "2-1" });
    expect(contrastScore("Empieza a las 21:00 con de 3 a 5 suplentes", m)).toBeUndefined();
    expect(contrastScore("Perdió 0-3", m)).toEqual({ ok: false, said: "0-3" });
  });
});

describe("partido de liga que ya no es el último del club", () => {
  it("si el último partido es de Champions, busca el duelo en la jornada de su liga", async () => {
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      if (u.includes("searchteams"))
        return json({
          teams: [
            {
              idTeam: u.includes("Celta") ? "2" : "1",
              idLeague: "4335",
              strTeam: u.includes("Celta") ? "Celta Vigo" : "Barcelona",
              strSport: "Soccer"
            }
          ]
        });
      if (u.includes("eventslast") && u.endsWith("id=2")) return json({ results: [] });
      if (u.includes("eventslast"))
        return json({ results: [{ ...ev, strLeague: "UEFA Champions League", strAwayTeam: "Manchester City" }] });
      if (u.includes("eventsnextleague")) return json({ events: [{ intRound: "16" }] });
      if (u.includes("r=16")) return json({ events: [] });
      if (u.includes("r=15"))
        return json({
          events: [
            {
              ...ev,
              dateEvent: "2026-12-01",
              strHomeTeam: "Barcelona",
              strAwayTeam: "Celta Vigo",
              intHomeScore: "4",
              intAwayScore: "1"
            }
          ]
        });
      return json({});
    }) as unknown as typeof fetch;
    const m = await fetchMatch(
      [CLUBS.find((c) => c.name === "Barcelona")!, CLUBS.find((c) => c.name === "Celta Vigo")!],
      {
        fetch: f,
        now: () => NOW
      }
    );
    expect(m).toMatchObject({ home: "Barcelona", away: "Celta Vigo", homeScore: 4, awayScore: 1 });
    expect(urls.some((u) => u.includes("eventsround") && u.includes("s=2026-2027"))).toBe(true);
  });
  it("clubes de ligas distintas no consultan jornadas", async () => {
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      if (u.includes("searchteams"))
        return json({
          teams: [
            {
              idTeam: "1",
              idLeague: u.includes("Bayern") ? "4331" : "4335",
              strTeam: u.includes("Bayern") ? "Bayern Munich" : "Barcelona",
              strSport: "Soccer"
            }
          ]
        });
      return json({ results: [] });
    }) as unknown as typeof fetch;
    const m = await fetchMatch(
      [CLUBS.find((c) => c.name === "Barcelona")!, CLUBS.find((c) => c.name === "Bayern Munich")!],
      { fetch: f, now: () => NOW }
    );
    expect(m).toBeUndefined();
    expect(urls.some((u) => u.includes("eventsround"))).toBe(false);
  });
});

describe("límite de ráfagas de la API gratuita", () => {
  it("reintenta tras un 429 y no pierde la petición", async () => {
    const { retrying } = await import("../src/http.js");
    let n = 0;
    const f = (async () =>
      ++n < 3 ? new Response("x", { status: 429 }) : json({ ok: true })) as unknown as typeof fetch;
    const res = await retrying(f, 1)("https://x");
    expect(res.status).toBe(200);
    expect(n).toBe(3);
    let m = 0;
    const g = (async () => (++m, new Response("x", { status: 429 }))) as unknown as typeof fetch;
    expect((await retrying(g, 1)("https://x")).status).toBe(429);
    expect(m).toBe(3); // un intento y dos reintentos, no más
  });
});

describe("nombre de la competición", () => {
  it("se muestra en español y lo desconocido se deja tal cual", async () => {
    const { leagueName } = await import("../src/index.js");
    expect(leagueName("Spanish La Liga")).toBe("La Liga");
    expect(leagueName("UEFA Champions League")).toBe("Champions League");
    expect(leagueName("Portuguese Primeira Liga")).toBe("Liga portuguesa");
    expect(leagueName("Liga X")).toBe("Liga X");
  });
});

describe("otros deportes", () => {
  it("un deporte sin datos (tenis) no recibe marcador ni tabla de fútbol", async () => {
    let calls = 0;
    const f = (async () => (++calls, json({}))) as unknown as typeof fetch;
    const { resolveStandings } = await import("../src/index.js");
    expect(await resolveMatch("El Real Madrid gana al Barça en la final de tenis", "", { fetch: f })).toBeUndefined();
    expect(
      await resolveStandings("Clasificación de balonmano: el Real Madrid y el Barça", "balonmano", { fetch: f })
    ).toBeUndefined();
    expect(calls).toBe(0);
  });
});

describe("índice local de clubes", () => {
  it("con el índice no se buscan los equipos en la API (menos llamadas, menos 429)", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "idx-"));
    const { buildClubIndex, loadClubIndex } = await import("../src/index.js");
    const team = (n: string, id: string) => ({
      idTeam: id,
      idLeague: "4335",
      strTeam: n,
      strSport: "Soccer",
      strBadge: `https://r2.thesportsdb.com/${id}.png`,
      strColour1: "#004d98"
    });
    const build = (async (u: string) =>
      json({
        teams: [u.includes("Celta") ? team("Celta Vigo", "2") : team("Barcelona", "1")]
      })) as unknown as typeof fetch;
    const r = await buildClubIndex(dir, { fetch: build, pauseMs: 0, retryMs: 1, only: ["Barcelona", "Celta Vigo"] });
    expect(r).toMatchObject({ total: 2, added: 2, missing: [] });
    const idx = await loadClubIndex(dir);
    expect(idx.get("barcelona")).toMatchObject({ idTeam: "1", region: "es" });
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      if (u.includes("eventslast") && u.endsWith("id=1"))
        return json({ results: [{ ...ev, strAwayTeam: "Celta Vigo" }] });
      return json({ results: [] });
    }) as unknown as typeof fetch;
    const m = await fetchMatch(
      [CLUBS.find((c) => c.name === "Barcelona")!, CLUBS.find((c) => c.name === "Celta Vigo")!],
      {
        fetch: f,
        now: () => NOW,
        indexDir: dir
      }
    );
    expect(m).toMatchObject({ home: "Barcelona", away: "Celta Vigo" });
    expect(urls.filter((u) => u.includes("searchteams"))).toHaveLength(0);
    expect(m?.homeColor).toBe("#004d98");
  });
  it("un índice dañado o con datos raros se ignora entrada a entrada", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "idx-"));
    const { writeFile } = await import("node:fs/promises");
    const { loadClubIndex } = await import("../src/index.js");
    await writeFile(
      path.join(dir, "clubs.json"),
      JSON.stringify({
        a: { name: "A", idTeam: "../x", region: "es" },
        b: { name: "B", idTeam: "7", strBadge: "http://x/y.png", region: "es" }
      })
    );
    const idx = await loadClubIndex(dir);
    expect([...idx.keys()]).toEqual(["b"]);
    expect(idx.get("b")?.strBadge).toBeUndefined();
    await writeFile(path.join(dir, "clubs.json"), "{no es json");
    expect((await loadClubIndex(dir)).size).toBe(0);
  });
});

describe("elección del equipo en la búsqueda", () => {
  it("prefiere el nombre idéntico y nunca un equipo de otro país o femenino", async () => {
    const { pickTeam } = await import("../src/index.js");
    const t = (strTeam: string) => ({ strTeam, strSport: "Soccer" });
    expect(pickTeam([t("Alavés Gloriosas")], "Deportivo Alavés")).toBeUndefined(); // …pero un equipo femenino jamás
    expect(pickTeam([t("Celta Vigo B"), t("Celta Vigo")], "Celta Vigo")?.strTeam).toBe("Celta Vigo");
    expect(pickTeam([{ strTeam: "Barcelona", strSport: "Basketball" }], "Barcelona")).toBeUndefined();
    expect(CLUBS.find((c) => c.aliases.includes("athletic club"))?.name).toBe("Athletic Bilbao");
  });
});

describe("jornada de liga", () => {
  it("solo habla de jornada si el texto lo pide y no si habla de la clasificación; y no con otros deportes", async () => {
    const { resolveRound, hasRoundIntent, toRound } = await import("../src/index.js");
    expect(hasRoundIntent("Así queda la jornada")).toBe(true);
    expect(hasRoundIntent("El Barça gana")).toBe(false);
    let calls = 0;
    const f = (async () => (++calls, json({}))) as unknown as typeof fetch;
    expect(
      await resolveRound("Tras la jornada 15 el Barça lidera la clasificación de La Liga", "con 45 puntos", {
        fetch: f
      })
    ).toBeUndefined();
    expect(await resolveRound("Resultados de la jornada del torneo de tenis", "La Liga", { fetch: f })).toBeUndefined();
    expect(await resolveRound("Resultados de la jornada", "sin liga", { fetch: f })).toBeUndefined();
    expect(calls).toBe(0);
    const evs = [
      {
        strHomeTeam: "Barcelona",
        strAwayTeam: "Celta Vigo",
        intHomeScore: "4",
        intAwayScore: "1",
        strStatus: "FT",
        dateEvent: "2026-12-05"
      },
      {
        strHomeTeam: "A",
        strAwayTeam: "B",
        intHomeScore: null,
        intAwayScore: null,
        strStatus: "NS",
        dateEvent: "2026-12-12"
      },
      {
        strHomeTeam: "C",
        strAwayTeam: "D",
        intHomeScore: "x",
        intAwayScore: "1",
        strStatus: "FT",
        dateEvent: "2026-12-05"
      }
    ];
    expect(toRound(evs, "results", (n) => n === "Barcelona")).toEqual([
      expect.objectContaining({ home: "Barcelona", homeScore: 4, main: true })
    ]);
    expect(toRound(evs, "fixtures", () => false).map((m) => m.home)).toEqual(["A"]);
  });
  it("busca la última jornada jugada con ≥ 4 partidos y marca los clubes de la noticia", async () => {
    const mk = (h: string, a: string, d: string) => ({
      strHomeTeam: h,
      strAwayTeam: a,
      intHomeScore: "1",
      intAwayScore: "0",
      strStatus: "FT",
      dateEvent: d,
      strHomeTeamBadge: "https://r2.thesportsdb.com/x.png/tiny"
    });
    const f = (async (u: string) => {
      if (u.includes("eventsnextleague")) return json({ events: [{ intRound: "16" }] });
      if (u.includes("r=15"))
        return json({
          events: [
            mk("Barcelona", "Celta Vigo", "2026-12-05"),
            mk("a", "b", "2026-12-05"),
            mk("c", "d", "2026-12-06"),
            mk("e", "f", "2026-12-06")
          ]
        });
      return json({ events: [] });
    }) as unknown as typeof fetch;
    const { resolveRound } = await import("../src/index.js");
    const r = await resolveRound("Resultados de la jornada de La Liga", "El Barça ganó", { fetch: f, now: () => NOW });
    expect(r).toMatchObject({ league: "La Liga", round: 15, kind: "results" });
    expect(r?.matches).toHaveLength(4);
    expect(r?.matches[0]).toMatchObject({
      home: "Barcelona",
      main: true,
      homeBadge: "https://r2.thesportsdb.com/x.png"
    });
    expect(r?.matches[1]?.main).toBe(false);
  });
});

describe("ascensos y descensos", () => {
  it("compara las temporadas y solo vale con ligas completas y pocos cambios", async () => {
    const { diffTeams, teamsOf, hasMovesIntent, resolveMoves } = await import("../src/index.js");
    const mk = (names: string[]) =>
      teamsOf([names.map((n, i) => ({ strHomeTeam: n, strAwayTeam: names[(i + 1) % names.length] }))]);
    const prev = mk(Array.from({ length: 20 }, (_, i) => `T${i}`));
    const cur = mk([...Array.from({ length: 17 }, (_, i) => `T${i}`), "N1", "N2", "N3"]);
    const d = diffTeams(prev, cur)!;
    expect(d.promoted.map((t) => t.name)).toEqual(["N1", "N2", "N3"]);
    expect(d.relegated.map((t) => t.name)).toEqual(["T17", "T18", "T19"]);
    expect(d.stay).toBe(17);
    expect(diffTeams(mk(["a", "b", "c"]), cur)).toBeUndefined(); // liga incompleta
    expect(hasMovesIntent("Quién subió y quién quedó fuera de Primera")).toBe(true);
    expect(hasMovesIntent("El Barça gana al Celta")).toBe(false);
    expect(hasMovesIntent("Quién subió a Primera y los descensos")).toBe(true);
    let calls = 0;
    const f = (async () => (++calls, json({}))) as unknown as typeof fetch;
    expect(await resolveMoves("Los ascensos de la Euroliga de baloncesto", "La Liga", { fetch: f })).toBeUndefined();
    expect(await resolveMoves("Los ascensos y descensos", "sin liga", { fetch: f })).toBeUndefined();
    expect(calls).toBe(0);
  });
});

describe("baloncesto (ACB y NBA)", () => {
  it("con palabras de baloncesto se usan los clubes de baloncesto, sin mezclarlos con los de fútbol", () => {
    expect(detectClubs("El Real Madrid gana al Barça en la ACB", "baloncesto")?.map((c) => c.name)).toEqual([
      "Real Madrid Baloncesto",
      "FC Barcelona Basquet"
    ]);
    expect(detectClubs("El Real Madrid gana al Barça", "fútbol")?.map((c) => c.name)).toEqual([
      "Real Madrid",
      "Barcelona"
    ]);
    expect(detectClubs("Lakers y Celtics en la NBA", "")?.map((c) => c.sport)).toEqual(["Basketball", "Basketball"]);
    for (const list of [CLUBS, BASKET_CLUBS]) {
      const all = list.flatMap((c) => c.aliases);
      expect(new Set(all).size).toBe(all.length);
    }
  });
  it("marcador de baloncesto: solo equipos de baloncesto, y la jornada de la ACB si no es el último partido", async () => {
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      const name = decodeURIComponent(u.split("t=")[1] ?? "");
      if (u.includes("searchteams"))
        return json({
          teams: [
            { idTeam: "9", idLeague: "99", strTeam: name, strSport: "Soccer" },
            {
              idTeam: name.startsWith("Real") ? "1" : "2",
              idLeague: "4408",
              strTeam: name,
              strSport: "Basketball",
              strBadge: "https://r2.thesportsdb.com/b.png"
            }
          ]
        });
      if (u.includes("eventslast")) return json({ results: [] });
      if (u.includes("eventsnextleague")) return json({ events: [{ intRound: "11" }] });
      if (u.includes("r=10"))
        return json({
          events: [
            {
              dateEvent: "2026-12-03",
              strLeague: "Spanish Liga ACB",
              strHomeTeam: "Real Madrid Baloncesto",
              strAwayTeam: "FC Barcelona Basquet",
              intHomeScore: "116",
              intAwayScore: "78",
              strStatus: "FT"
            }
          ]
        });
      return json({ events: [] });
    }) as unknown as typeof fetch;
    const m = await resolveMatch("El Real Madrid gana al Barça en la ACB", "baloncesto", {
      fetch: f,
      now: () => NOW,
      maxAgeDays: 20,
      retryMs: 1
    });
    expect(m).toMatchObject({ home: "Real Madrid Baloncesto", homeScore: 116, awayScore: 78, league: "Liga ACB" });
    expect(urls.some((u) => u.includes("id=4408"))).toBe(true);
  });
  it("jornada de la ACB", async () => {
    const { resolveRound } = await import("../src/index.js");
    const mk = (h: string, a: string) => ({
      strHomeTeam: h,
      strAwayTeam: a,
      intHomeScore: "90",
      intAwayScore: "80",
      strStatus: "FT",
      dateEvent: "2026-12-06"
    });
    const f = (async (u: string) => {
      if (u.includes("eventsnextleague")) return json({ events: [{ intRound: "11" }] });
      if (u.includes("r=10"))
        return json({ events: [mk("Baskonia", "CB Murcia"), mk("a", "b"), mk("c", "d"), mk("e", "f")] });
      return json({ events: [] });
    }) as unknown as typeof fetch;
    const r = await resolveRound("Resultados de la jornada de la ACB", "baloncesto", { fetch: f, now: () => NOW });
    expect(r).toMatchObject({ league: "Liga ACB", round: 10 });
  });
});

describe("grupo de equipos", () => {
  it("con tres o más clubes devuelve todos, por orden de aparición, con su escudo; con menos o con otro deporte, nada", async () => {
    const { resolveGroup, groupClubs } = await import("../src/index.js");
    expect(groupClubs("El Betis, el Barça y el Sevilla", "Soccer").map((c) => c.name)).toEqual([
      "Real Betis",
      "Barcelona",
      "Sevilla"
    ]);
    const f = (async (u: string) => {
      const name = decodeURIComponent(u.split("t=")[1] ?? "");
      return json({
        teams: [{ strTeam: name, strSport: "Soccer", strBadge: `https://r2.thesportsdb.com/${name.length}.png` }]
      });
    }) as unknown as typeof fetch;
    const g = await resolveGroup("Candidatos", "El Betis, el Barça y el Sevilla pelean en La Liga", {
      fetch: f,
      retryMs: 1
    });
    expect(g?.teams.map((t) => t.name)).toEqual(["Real Betis", "Barcelona", "Sevilla"]);
    expect(g?.teams.every((t) => t.badge?.startsWith("https://"))).toBe(true);
    expect(g?.title).toBe("La Liga");
    expect(await resolveGroup("x", "El Betis y el Barça", { fetch: f })).toBeUndefined();
    expect(await resolveGroup("x", "El Betis, el Barça y el Sevilla juegan al tenis", { fetch: f })).toBeUndefined();
    const nba = await resolveGroup("NBA", "Lakers, Celtics y Warriors lideran la NBA", {
      fetch: (async (u: string) =>
        json({
          teams: [
            {
              strTeam: decodeURIComponent(u.split("t=")[1] ?? ""),
              strSport: "Basketball",
              strBadge: "https://r2.thesportsdb.com/x.png"
            }
          ]
        })) as unknown as typeof fetch,
      retryMs: 1
    });
    expect(nba?.sport).toBe("Basketball");
    expect(nba?.title).toBe("NBA");
  });
});
