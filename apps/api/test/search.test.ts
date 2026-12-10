import { describe, expect, it } from "vitest";
import { factsBlock, webSearch } from "../src/search.js";
import { inventedFigures, reviseScript } from "../src/revise.js";

const json = (o: unknown) => ({ ok: true, status: 200, json: async () => o }) as Response;
const RES = {
  results: [
    { title: "Precio <b>hoy</b>", url: "https://a.es/p", content: "El aceite cuesta 4,2 euros el litro." },
    { title: "Otra de a.es", url: "https://a.es/q", content: "repetida del mismo sitio" },
    { title: "Peligro", url: "javascript:alert(1)", content: "x" },
    { title: "Sin texto", url: "https://c.es", content: "" },
    { title: "Boletín", url: "https://b.es/x", content: "Campaña 2026-2027: la cosecha baja." }
  ]
};

describe("búsqueda web (SearXNG)", () => {
  it("un resultado por sitio, solo http(s), sin etiquetas y con la fuente", async () => {
    let url = "";
    const hits = await webSearch("aceite de oliva", {
      baseUrl: "http://searxng:8080",
      fetcher: (async (u: URL) => ((url = String(u)), json(RES))) as unknown as typeof fetch
    });
    expect(url).toContain("http://searxng:8080/search?q=aceite+de+oliva&format=json");
    expect(hits.map((h) => new URL(h.url).hostname)).toEqual(["a.es", "b.es"]);
    expect(hits[0]!.title).toBe("Precio hoy");
    expect(factsBlock(hits)).toMatch(/^\[1\] Precio hoy \(a\.es\): El aceite cuesta 4,2 euros/);
    expect(factsBlock([])).toBe("");
  });
  it("si el servicio falla, lanza error (la API sigue sin datos)", async () => {
    await expect(
      webSearch("x", {
        baseUrl: "http://s",
        fetcher: (async () => ({ ok: false, status: 500 })) as unknown as typeof fetch
      })
    ).rejects.toThrow(/HTTP 500/);
  });
  it("los datos llegan al guionista y sus cifras cuentan como dadas", async () => {
    const seen: string[] = [];
    const body = `${Array.from({ length: 97 }, (_, k) => `palabra${k}`).join(" ")} 4,2 euros ¿Tú qué opinas?`;
    const ask = async (m: { role: string; content: string }[]) => {
      seen.push(m.map((x) => x.content).join("\n"));
      return seen.length === 1
        ? JSON.stringify({ guion: body, titulo: null, resumen: "ok" })
        : JSON.stringify({ cumple: true });
    };
    const r = await reviseScript(
      {
        script: body,
        change: "revisa",
        topic: "palabra1 palabra2 palabra3",
        generated: true,
        facts: "[1] Precio (a.es): cuesta 4,2 euros"
      },
      ask as never
    );
    expect(seen[0]).toContain("DATOS DE LA WEB");
    expect(r.problems).toEqual([]);
  });
  it("con datos de la web, un número dicho en palabras no se marca; sí una cifra con dígitos que nadie dio", () => {
    const dado = "aceite 2,90 euros el kilo";
    expect(inventedFigures("a dos noventa euros", dado, true)).toEqual([]);
    expect(inventedFigures("a dos noventa euros", dado)).toEqual(["noventa"]);
    expect(inventedFigures("subió un 35 %", dado, true)).toEqual(["35"]);
  });
});

import { classifyFigures, extractFigures, research, researchBlock, type WebHitD } from "../src/search.js";

describe("investigación: cifras contrastadas y con fecha", () => {
  const now = new Date("2026-12-09T10:00:00Z");
  const hits: WebHitD[] = [
    {
      title: "Precio de la luz",
      url: "https://www.a.es/x",
      content: "La luz sube un 12 % en 2026. Hay 3.500 habitantes afectados.",
      date: "2026-11-30"
    },
    { title: "Luz", url: "https://b.com/y", content: "Según datos, subió un 12 % este año.", date: "2026-12-01" },
    { title: "Antiguo", url: "https://c.org/z", content: "En 2019 costaba 40 euros.", date: "2019-05-01" }
  ];
  it("agrupa por valor y unidad, cuenta sitios distintos y reconoce la antigüedad", () => {
    const f = extractFigures(hits, now);
    const p = f.find((x) => x.value === 12 && x.unit === "%")!;
    expect(p.hosts).toEqual(["a.es", "b.com"]);
    expect(f.find((x) => x.value === 3500)?.unit).toBe("habitantes");
    const c = classifyFigures(f, now);
    expect(c.verified.map((x) => x.value)).toEqual([12]);
    expect(c.single.map((x) => x.value)).toContain(3500);
    expect(c.stale.map((x) => x.value)).toEqual([40]);
  });
  it("el bloque lleva la fecha de hoy y separa contrastadas, una fuente y antiguas", () => {
    const b = researchBlock(classifyFigures(extractFigures(hits, now), now), hits, now);
    expect(b).toMatch(/HOY ES 9 de diciembre de 2026/);
    expect(b).toMatch(/CIFRAS CONTRASTADAS[\s\S]*12 %/);
    expect(b).toMatch(/UNA SOLA FUENTE[\s\S]*3\.500/);
    expect(b).toMatch(/ANTIGUAS[\s\S]*40 €|ANTIGUAS[\s\S]*40 euros/);
  });
  it("lanza varias consultas y falla si el buscador no está", async () => {
    const urls: string[] = [];
    const ok = (async (u: URL) => (
      urls.push(String(u)),
      { ok: true, json: async () => ({ results: hits.map((h) => ({ ...h, publishedDate: h.date })) }) }
    )) as never;
    const r = await research("luz unico-tema", { baseUrl: "http://s", now, fetcher: ok });
    expect(urls).toHaveLength(3);
    expect(urls.every((u) => u.includes("time_range=year"))).toBe(true);
    expect(r.verified).toHaveLength(1);
    await expect(
      research("otro tema", {
        baseUrl: "http://s",
        now,
        fetcher: (async () => {
          throw new Error("x");
        }) as never
      })
    ).rejects.toThrow();
  });
});

import { rankHits, refineFigures } from "../src/search.js";
describe("BGE-M3 en la investigación", () => {
  // vectores a mano: tema = eje 0; «luz» = eje 0; «tenis» = eje 1; matiz para equivalentes
  const V: Record<string, number[]> = {
    "precio luz": [1, 0, 0],
    "la luz cuesta 181.000 millones": [0.95, 0, 0.3],
    "unos 181.200 millones en luz": [0.93, 0, 0.3],
    "el tenis cuesta 90 euros": [0, 1, 0],
    "luz 2,90 euros": [0.9, 0, -0.4]
  };
  const embed = async (t: string[]) =>
    t.map((x) => {
      const v = V[x] ?? (x.includes("tenis") ? [0, 1, 0] : [0.9, 0, 0.1]);
      const n = Math.hypot(...v);
      return v.map((c) => c / n);
    });
  it("descarta las fuentes que hablan de otra cosa y ordena por cercanía", async () => {
    const hits = [
      { title: "Tenis", url: "https://a.es/1", content: "el tenis cuesta 90 euros" },
      { title: "Luz", url: "https://b.es/1", content: "la luz cuesta 181.000 millones" },
      { title: "Luz 2", url: "https://c.es/1", content: "unos 181.200 millones en luz" }
    ];
    const r = await rankHits("precio luz", hits, embed);
    expect(r.map((h) => h.url)).not.toContain("https://a.es/1");
    expect(r).toHaveLength(1); // las dos de la luz cuentan lo mismo: una sola, anotando que otra coincidía
    expect(r[0]!.also).toBe(1);
    expect((await rankHits("precio luz", hits, undefined)).length).toBe(3); // sin embeddings, igual
  });
  it("descarta duplicados (la misma noticia en varios sitios), conserva la más reciente a igualdad y cuenta la corroboración", async () => {
    // ejes: [luz, apagón, tenis]; a1 y a2 son casi el mismo texto; b habla de otro aspecto del tema
    const V2: Record<string, number[]> = {
      "precio luz": [1, 1, 0],
      "A. la luz sube": [1, 0.05, 0],
      "A. la luz sube hoy": [1, 0.06, 0],
      "A. luz: sube el recibo": [1, 0.07, 0],
      "B. apagón en la península": [0.2, 1, 0]
    };
    const e = async (t: string[]) =>
      t.map((x) => {
        const v = V2[x] ?? [0, 0, 1];
        const n = Math.hypot(...v);
        return v.map((c) => c / n);
      });
    const hits = [
      { title: "A", url: "https://a.es/1", content: "la luz sube", date: "2026-12-01" },
      { title: "A", url: "https://b.es/1", content: "la luz sube hoy", date: "2026-12-03" },
      { title: "A", url: "https://c.es/1", content: "luz: sube el recibo", date: "2026-12-02" },
      { title: "B", url: "https://d.es/1", content: "apagón en la península", date: "2026-12-02" }
    ];
    const r = await rankHits("precio luz", hits, e);
    expect(r).toHaveLength(2); // una de la luz y la del apagón (otro ángulo: no es duplicado)
    expect(r.map((h) => h.title).sort()).toEqual(["A", "B"]);
    expect(r.find((h) => h.title === "A")!.also).toBe(2);
    expect(r.find((h) => h.title === "B")!.also).toBeUndefined();
    // el LLM ve la corroboración (no el texto repetido)
    expect(researchBlock({ verified: [], single: [], stale: [] }, r)).toMatch(/la misma noticia en 2 sitios más/);
  });
  it("fusiona cifras equivalentes de sitios distintos (contraste) y descarta las ajenas al tema", async () => {
    const mk = (sentence: string, value: number, host: string) => ({
      text: String(value),
      value,
      unit: "M",
      sentence,
      hosts: [host],
      urls: [`https://${host}/x`]
    });
    const out = await refineFigures(
      "precio luz",
      [
        mk("la luz cuesta 181.000 millones", 181000, "b.es"),
        mk("unos 181.200 millones en luz", 181200, "c.es"),
        mk("el tenis cuesta 90 euros", 90, "a.es")
      ],
      embed
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.hosts.sort()).toEqual(["b.es", "c.es"]);
    // valores distintos de verdad NO se fusionan
    const sep = await refineFigures(
      "precio luz",
      [mk("la luz cuesta 181.000 millones", 181000, "b.es"), mk("luz 2,90 euros", 290000, "c.es")],
      embed
    );
    expect(sep).toHaveLength(2);
  });
});
