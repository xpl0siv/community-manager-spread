import { beforeEach, describe, expect, it } from "vitest";
import { creditLine, fetchIllustrations } from "../src/index.js";
import { _resetPixabay, searchPixabay } from "../src/pixabay.js";

const hit = (n: number) => ({
  largeImageURL: `https://cdn.pixabay.com/photo/${n}.jpg`,
  pageURL: `https://pixabay.com/photos/${n}/`,
  user: "autor" + n,
  tags: "city",
  imageWidth: 1920,
  imageHeight: 1280
});
const mk = (counter: { n: number }, status = 200) =>
  (async (u: URL | string) => {
    counter.n++;
    const url = String(u);
    expect(url).toContain("safesearch=true");
    return new Response(JSON.stringify({ hits: [hit(1), hit(2), hit(3)] }), {
      status,
      headers: { "x-ratelimit-remaining": "99", "x-ratelimit-reset": "10" }
    });
  }) as unknown as typeof fetch;

describe("pixabay", () => {
  beforeEach(() => _resetPixabay());
  it("convierte hits en candidatos con crédito y los cachea 24 h", async () => {
    const c = { n: 0 };
    let t = 1_000_000;
    const o = { apiKey: "k", fetch: mk(c), now: () => t };
    const a = await searchPixabay("ciudad", o);
    const b = await searchPixabay("ciudad", o);
    expect(c.n).toBe(1);
    expect(b).toEqual(a);
    expect(a[0]).toMatchObject({ provider: "pixabay", license: "pixabay", creator: "autor1" });
    expect(creditLine(a[0]!)).toBe("Pixabay · autor1");
    t += 25 * 3600 * 1000;
    await searchPixabay("ciudad", o);
    expect(c.n).toBe(2);
  });
  it("sin clave no hace nada y los errores no filtran la clave", async () => {
    expect(await searchPixabay("x", { apiKey: "", fetch: mk({ n: 0 }) })).toEqual([]);
    const f = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    await expect(searchPixabay("y", { apiKey: "SECRETO", fetch: f })).rejects.not.toThrow(/SECRETO/);
  });
  it("respeta el límite: con Remaining=0 no vuelve a pedir", async () => {
    const c = { n: 0 };
    const f = (async () => {
      c.n++;
      return new Response(JSON.stringify({ hits: [] }), {
        headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "30" }
      });
    }) as unknown as typeof fetch;
    const o = { apiKey: "k", fetch: f, now: () => 5_000_000 };
    await searchPixabay("uno", o);
    await expect(searchPixabay("dos", o)).rejects.toThrow(/límite|alcanzado/);
    expect(c.n).toBe(1);
  });
  it("la semilla cambia la imagen elegida entre artículos", async () => {
    const png = new Uint8Array([137, 80, 78, 71]);
    const f = (async (u: URL | string) =>
      String(u).includes("/api/")
        ? new Response(JSON.stringify({ hits: [hit(1), hit(2), hit(3), hit(4), hit(5), hit(6)] }), { headers: {} })
        : new Response(png, { headers: { "content-type": "image/png" } })) as unknown as typeof fetch;
    const lookup = async () => ["8.8.8.8"];
    const picks = new Set<string>();
    for (const seed of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      _resetPixabay();
      const r = await fetchIllustrations(["ciudad"], {
        licenses: [],
        fetch: f,
        lookup,
        minSide: 0,
        seed,
        pixabay: { apiKey: "k", fetch: f, lookup }
      });
      picks.add(r[0]?.candidate.url ?? "");
    }
    expect(picks.size).toBeGreaterThan(2);
  });
});
