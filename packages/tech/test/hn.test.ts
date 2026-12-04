import { describe, expect, it } from "vitest";
import { pickRows, resolveHackerNews, sameStory } from "../src/hn.js";

const hit = (title: string, points: number, num_comments = 10) => ({ title, points, num_comments });
const front = [
  hit("Show HN: A tiny database", 120),
  hit("Rust 2.0 released with new borrow checker", 900, 410),
  hit("Why SQLite is great", 300),
  hit("Linux 7.0 kernel", 500),
  hit("Postgres tips", 200),
  hit("Ask HN: Favourite editor", 80),
  hit("Zig compiler gets faster", 60)
];
const ok = (hits: unknown) =>
  (async () =>
    new Response(JSON.stringify({ hits }), {
      headers: { "content-type": "application/json" }
    })) as unknown as typeof fetch;

describe("Hacker News: portada real", () => {
  it("reconoce la historia solo con dos palabras significativas en común", () => {
    expect(sameStory("Rust 2.0 llega con un nuevo borrow checker", "Rust 2.0 released with new borrow checker")).toBe(
      true
    );
    expect(sameStory("Rust gana popularidad", "Rust 2.0 released with new borrow checker")).toBe(false);
  });

  it("ordena por puntos, resalta la historia y la deja en último lugar si no entra en el top 5", () => {
    const top = pickRows(front, "Rust 2.0 llega con un nuevo borrow checker")!;
    expect(top.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(top[0]).toMatchObject({
      title: "Rust 2.0 released with new borrow checker",
      points: 900,
      comments: 410,
      main: true
    });
    const far = pickRows(front, "El compilador Zig compiler gets faster")!;
    expect(far).toHaveLength(5);
    expect(far[4]).toMatchObject({ rank: 7, main: true });
  });

  it("sin la historia en portada, o si la API falla, no hay ranking", async () => {
    expect(await resolveHackerNews("Cocina de otoño", "", { fetch: ok(front) })).toBeUndefined();
    const logs: string[] = [];
    const bad = (async () => new Response("x", { status: 500 })) as unknown as typeof fetch;
    expect(await resolveHackerNews("Rust 2.0 nuevo", "", { fetch: bad, log: (m) => logs.push(m) })).toBeUndefined();
    expect(logs[0]).toMatch(/HTTP 500/);
    const r = await resolveHackerNews("Rust 2.0 llega con nuevo borrow checker", "", {
      fetch: ok(front),
      now: () => new Date("2026-12-04T10:00:00Z")
    });
    expect(r).toMatchObject({ source: "Hacker News", asOf: "2026-12-04" });
  });
});
