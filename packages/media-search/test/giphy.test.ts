import { describe, expect, it } from "vitest";
import { downloadGif, GiphyError, RateBudget, reactionQuery, searchGiphy } from "../src/index.js";

const KEY = "GIPHY_KEY_SECRET_123456";
const gif = (id: string, over: object = {}) => ({
  id,
  title: "t",
  url: `https://giphy.com/gifs/${id}`,
  username: "u",
  rating: "g",
  images: {
    fixed_height: { url: `https://media0.giphy.com/media/${id}/200.gif`, width: "200", height: "200", size: "100000" }
  },
  ...over
});
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(20)]);

describe("giphy", () => {
  it("busca stickers g con la clave solo en la URL de api.giphy.com y devuelve candidatos válidos", async () => {
    const urls: string[] = [];
    const f = (async (u: URL) => {
      urls.push(String(u));
      return json({
        data: [
          gif("a"),
          gif("b", { rating: "r" }),
          gif("c", { images: { fixed_height: { url: "https://x/y.gif", size: "9999999" } } })
        ]
      });
    }) as unknown as typeof fetch;
    const r = await searchGiphy("Money!!", { apiKey: KEY, fetch: f }, new RateBudget());
    expect(r.map((x) => x.id)).toEqual(["a"]);
    expect(urls[0]).toMatch(/^https:\/\/api\.giphy\.com\/v1\/stickers\/search\?/);
    expect(urls[0]).toContain("rating=g");
    expect(urls[0]).toContain("q=money");
  });
  it("los errores no contienen la clave; 429/403 se distinguen; el presupuesto se agota", async () => {
    const boom = (async () => {
      throw new Error(`fetch https://api.giphy.com/?api_key=${KEY} failed`);
    }) as unknown as typeof fetch;
    const e = await searchGiphy("a", { apiKey: KEY, fetch: boom }, new RateBudget()).catch((x: Error) => x);
    expect(e).toBeInstanceOf(GiphyError);
    expect((e as Error).message).not.toContain(KEY);
    const f429 = (async () => json({}, 429)) as unknown as typeof fetch;
    expect(
      await searchGiphy("a", { apiKey: KEY, fetch: f429 }, new RateBudget()).catch((x: GiphyError) => x.rateLimited)
    ).toBe(true);
    const f403 = (async () => json({}, 403)) as unknown as typeof fetch;
    expect(
      ((await searchGiphy("a", { apiKey: KEY, fetch: f403 }, new RateBudget()).catch((x: Error) => x)) as Error).message
    ).toMatch(/rechazó la clave/);
    const b = new RateBudget(2);
    expect([b.take(), b.take(), b.take(), b.left]).toEqual([true, true, false, 0]);
    expect(
      ((await searchGiphy("a", { apiKey: KEY, fetch: f429 }, b).catch((x: GiphyError) => x)) as GiphyError).rateLimited
    ).toBe(true);
    expect(await searchGiphy("   ", { apiKey: KEY }).catch((x: Error) => x.message)).toMatch(/vacía/);
    expect(await searchGiphy("a", { apiKey: "" }).catch((x: Error) => x.message)).toMatch(/GIPHY_API_KEY/);
  });
  it("descarga solo de giphy.com, con firma GIF, tamaño máximo y sin redirecciones", async () => {
    const lookup = async () => ["151.101.1.1"];
    const ok = (async () => new Response(GIF, { status: 200 })) as unknown as typeof fetch;
    expect(
      (await downloadGif({ gifUrl: "https://media0.giphy.com/media/a/200.gif" }, { fetch: ok, lookup })).length
    ).toBe(26);
    await expect(downloadGif({ gifUrl: "https://evil.example.com/a.gif" }, { fetch: ok, lookup })).rejects.toThrow(
      /no está en un servidor de GIPHY/
    );
    await expect(downloadGif({ gifUrl: "http://media0.giphy.com/a.gif" }, { fetch: ok, lookup })).rejects.toThrow(
      /https/
    );
    await expect(
      downloadGif({ gifUrl: "https://media0.giphy.com/a.gif" }, { fetch: ok, lookup: async () => ["10.0.0.1"] })
    ).rejects.toThrow(/no pública/);
    const png = (async () => new Response(Buffer.from("\x89PNG....."), { status: 200 })) as unknown as typeof fetch;
    await expect(downloadGif({ gifUrl: "https://media0.giphy.com/a.gif" }, { fetch: png, lookup })).rejects.toThrow(
      /no es un GIF/
    );
    const big = (async () =>
      new Response(Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(4000)]), {
        status: 200
      })) as unknown as typeof fetch;
    await expect(
      downloadGif({ gifUrl: "https://media0.giphy.com/a.gif" }, { fetch: big, lookup, maxBytes: 1000 })
    ).rejects.toThrow(/demasiado grande/);
  });
  it("las palabras de búsqueda son genéricas y no dependen de la noticia", () => {
    expect(reactionQuery("economy", 0.1, 0)).toBe("money");
    expect(reactionQuery("local", 0.1, 1)).toBe("bicycle");
    expect(reactionQuery("sports", 0.9, 0)).toBe("breaking news");
    expect(reactionQuery("desconocida", 0, 0)).toBe("news");
  });
});
