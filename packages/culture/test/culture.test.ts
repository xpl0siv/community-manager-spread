import { describe, expect, it } from "vitest";
import { artistCandidates, resolveArtist } from "../src/index.js";

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const wait = async () => undefined;
const art = (over: object) => ({ id: "m1", name: "Rosalía", score: 100, type: "Person", country: "ES", ...over });
const rgs = {
  "release-groups": [
    { title: "Lux", "first-release-date": "2025-11-07", "secondary-types": [] },
    { title: "Motomami", "first-release-date": "2022-03-18", "secondary-types": [] },
    { title: "Motomami (Live)", "first-release-date": "2026-01-01", "secondary-types": ["Live"] }
  ]
};
const mk = (artists: object[]) =>
  (async (url: string) => (url.includes("/artist/") ? json({ artists }) : json(rgs))) as unknown as typeof fetch;

describe("cultura: ficha de artista", () => {
  it("propone nombres del titular, también palabras sueltas salvo la primera", () => {
    expect(artistCandidates("Nuevo disco de Rosalía", "")).toContain("Rosalía");
  });

  it("ficha con último álbum de estudio (sin directos), país y géneros", async () => {
    const r = await resolveArtist("Nuevo disco de Rosalía", "", {
      fetch: mk([
        art({
          "life-span": { begin: "2017" },
          tags: [
            { name: "flamenco", count: 5 },
            { name: "pop", count: 2 }
          ]
        })
      ]),
      wait
    });
    expect(r).toMatchObject({
      mbid: "m1",
      name: "Rosalía",
      kind: "Artista",
      country: "España",
      beginYear: 2017,
      tags: ["flamenco", "pop"],
      lastAlbum: { title: "Lux", year: 2025 },
      source: "MusicBrainz"
    });
  });

  it("si hay dos artistas con ese nombre no se adivina", async () => {
    expect(
      await resolveArtist("Nuevo disco de Rosalía", "", { fetch: mk([art({}), art({ id: "m2" })]), wait })
    ).toBeUndefined();
  });

  it("si la API falla no hay ficha y se avisa", async () => {
    const logs: string[] = [];
    const bad = (async () => new Response("busy", { status: 503 })) as unknown as typeof fetch;
    expect(
      await resolveArtist("Nuevo disco de Rosalía", "", { fetch: bad, wait, log: (m) => logs.push(m) })
    ).toBeUndefined();
    expect(logs[0]).toMatch(/HTTP 503/);
  });
});
