import { describe, expect, it } from "vitest";
import { extractEntities, planSearch, researchNews, type NewsHit } from "../src/index.js";

const TEXT =
  "Según Cinco Días, el IBEX 35 cayó un 3,62% en la sesión posterior a los comicios debido a la falta de visibilidad sobre la orientación de la futura política económica. Indra, sin embargo, cotiza a 65,96 €, con un alza del 22% desde el anuncio de los resultados electorales, según OCU, que sugiere que podría beneficiarse de una mayor inversión en defensa. El IBEX 35 cotiza a 19.466 €, manteniendo su nivel desde el cierre previo al primer hecho.";

describe("planificador de búsqueda a partir de un texto libre", () => {
  it("un tema corto se busca tal cual", () => {
    const p = planSearch("carril bici Valencia");
    expect(p.queries).toEqual(["carril bici Valencia"]);
    expect(p.title).toBe("carril bici Valencia");
  });
  it("un párrafo largo: entidades (siglas, nombres propios), palabras clave y varias consultas cortas", () => {
    const p = planSearch(TEXT);
    expect(p.entities).toEqual(expect.arrayContaining(["IBEX 35", "Indra"]));
    // «Según Cinco Días» / «según OCU» son la fuente, no el protagonista: no encabezan la búsqueda
    expect(p.entities.slice(0, 2)).toEqual(expect.arrayContaining(["IBEX 35", "Indra"]));
    expect(p.entities.join(" ")).not.toMatch(/Según/);
    expect(p.keywords.length).toBeGreaterThan(0);
    expect(p.keywords).not.toContain("indra");
    expect(p.queries[2]).not.toMatch(/^Según/);
    expect(p.queries.length).toBeGreaterThan(1);
    expect(p.queries.length).toBeLessThanOrEqual(5);
    for (const q of p.queries) expect(q.length).toBeLessThanOrEqual(100);
    expect(p.queries[0]).toContain("IBEX 35");
    expect(p.title.length).toBeLessThanOrEqual(80);
    expect(new Set(p.queries.map((q) => q.toLowerCase())).size).toBe(p.queries.length);
  });
  it("no toma como entidad una mayúscula de inicio de frase", () => {
    expect(extractEntities("Además el mercado sube. Hoy cierra la sesión. Indra gana mucho.")).toEqual(["Indra"]);
  });
});

describe("investigación en dos rondas («atar cabos»)", () => {
  const hit = (title: string, url: string, summary = ""): NewsHit => ({
    title,
    url,
    summary,
    source: new URL(url).hostname
  });
  const db: Record<string, NewsHit[]> = {
    "IBEX 35": [
      hit("El IBEX 35 sube tras las elecciones", "https://a.example/1", "Indra y Amazon Web Services lideran"),
      hit("Indra se dispara: acuerdo con Amazon Web Services", "https://b.example/2", "Indra, Amazon Web Services")
    ],
    "IBEX 35 Amazon Web Services": [
      hit("Amazon Web Services e Indra firman un acuerdo", "https://c.example/3", "Indra")
    ]
  };
  const search = async (q: string): Promise<NewsHit[]> => {
    const k = Object.keys(db)
      .filter((x) => q.toLowerCase().startsWith(x.toLowerCase()))
      .sort((a, b) => b.length - a.length)[0];
    return k ? db[k]! : [];
  };
  it("lanza las consultas del plan, busca los nombres nuevos de la 2.ª ronda, une sin duplicados y ordena por relevancia", async () => {
    const r = await researchNews(TEXT, search);
    expect(r.searched.some((s) => s.round === 2 && /Amazon Web Services/.test(s.q))).toBe(true);
    const urls = r.hits.map((h) => h.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toEqual(expect.arrayContaining(["https://a.example/1", "https://b.example/2", "https://c.example/3"]));
  });
  it("una consulta que falla no rompe la investigación", async () => {
    const r = await researchNews(TEXT, async (q) => {
      if (q.includes("Indra")) throw new Error("HTTP 429");
      return search(q);
    });
    expect(r.hits.length).toBeGreaterThan(0);
    expect(r.searched.some((s) => s.error)).toBe(true);
  });
  it("sin resultados devuelve una lista vacía y el plan", async () => {
    const r = await researchNews("tema rarísimo sin resultados en ninguna parte", async () => []);
    expect(r.hits).toEqual([]);
    expect(r.plan.queries.length).toBe(1);
  });
});
