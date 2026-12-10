import { describe, expect, it } from "vitest";
import { cosine, embedTexts, makeEmbedder, nearest } from "../src/embed.js";

/** Servicio simulado: el vector de un texto depende de las palabras clave que lleva. */
const KEYS = ["huracan", "luz", "volcan"];
const vec = (t: string) => KEYS.map((k) => (t.toLowerCase().includes(k) ? 1 : 0.05));
const fakeFetch = (calls: { n: number; body?: any }, shape: "ollama" | "openai" = "ollama"): typeof fetch =>
  (async (_u: any, init: any) => {
    calls.n++;
    const body = JSON.parse(init.body);
    calls.body = body;
    const v = body.input.map(vec);
    return new Response(
      JSON.stringify(
        shape === "ollama" ? { embeddings: v } : { data: v.map((embedding: number[]) => ({ embedding })) }
      ),
      { status: 200 }
    );
  }) as typeof fetch;

describe("embeddings (BGE-M3)", () => {
  it("devuelve vectores normalizados, usa caché y manda num_gpu 0 por defecto en Ollama", async () => {
    const calls = { n: 0 } as { n: number; body?: any };
    const o = { baseUrl: "http://x:1", fetcher: fakeFetch(calls) };
    const a = (await embedTexts(["el huracan sube", "la luz sube"], o))!;
    expect(a).toHaveLength(2);
    expect(Math.hypot(...a[0]!)).toBeCloseTo(1, 5);
    expect(calls.body.options).toEqual({ num_gpu: 0 });
    expect(calls.body.model).toBe("bge-m3");
    await embedTexts(["el huracan sube"], o);
    expect(calls.n).toBe(1); // ya estaba en caché
    expect(cosine(a[0]!, a[0]!)).toBeCloseTo(1, 5);
    expect(cosine(a[0]!, a[1]!)).toBeLessThan(0.99);
  });
  it("modo OpenAI y degradación: sin URL, con error HTTP o con excepción devuelve undefined", async () => {
    const calls = { n: 0 };
    expect(
      await embedTexts(["un volcan"], { baseUrl: "http://x:1", api: "openai", fetcher: fakeFetch(calls, "openai") })
    ).toHaveLength(1);
    expect(await embedTexts(["algo"], { baseUrl: "" })).toBeUndefined();
    expect(
      await embedTexts(["otra cosa distinta"], {
        baseUrl: "http://x:1",
        fetcher: (async () => new Response("", { status: 500 })) as typeof fetch
      })
    ).toBeUndefined();
    expect(
      await embedTexts(["y otra mas"], {
        baseUrl: "http://x:1",
        fetcher: (async () => {
          throw new Error("caído");
        }) as typeof fetch
      })
    ).toBeUndefined();
    expect(makeEmbedder({ baseUrl: "" })).toBeUndefined();
  });
  it("nearest ordena por cercanía y descarta lo lejano", async () => {
    const calls = { n: 0 };
    const embed = makeEmbedder({ baseUrl: "http://x:1", fetcher: fakeFetch(calls) })!;
    const r = await nearest(
      embed,
      "un huracan enorme",
      [
        { item: "a", text: "volcan" },
        { item: "b", text: "huracan tropical" },
        { item: "c", text: "luz" }
      ],
      2,
      0.5
    );
    expect(r?.[0]?.item).toBe("b");
    expect(await nearest(undefined, "x", [{ item: 1, text: "y" }], 3)).toBeUndefined();
  });
});
