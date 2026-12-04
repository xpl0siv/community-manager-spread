import { describe, expect, it } from "vitest";
import { candidateNames, contrastOffice, resolvePerson, type PersonCard } from "../src/index.js";

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const NOW = new Date("2026-12-04T20:00:00Z");
const item = (id: string) => ({ mainsnak: { datavalue: { value: { id } } } });
const office = (id: string, from: string, to?: string) => ({
  ...item(id),
  qualifiers: {
    P580: [{ datavalue: { value: { time: `+${from}-01-01T00:00:00Z` } } }],
    ...(to ? { P582: [{ datavalue: { value: { time: `+${to}-01-01T00:00:00Z` } } }] } : {})
  }
});

const entities = {
  entities: {
    Q57367: {
      id: "Q57367",
      labels: { es: { value: "Pedro Sánchez" } },
      descriptions: { es: { value: "político español" } },
      sitelinks: { eswiki: {}, enwiki: {}, frwiki: {} },
      claims: {
        P31: [item("Q5")],
        P39: [office("Q1", "2018"), office("Q2", "2004", "2016")],
        P102: [item("Q3")],
        P569: [{ mainsnak: { datavalue: { value: { time: "+1972-02-29T00:00:00Z" } } } }]
      }
    },
    Q999: { id: "Q999", labels: { es: { value: "Pedro Sánchez" } }, claims: { P31: [item("Q5")] }, sitelinks: {} }
  }
};
const labels = {
  entities: {
    Q1: { labels: { es: { value: "presidente del Gobierno de España" } } },
    Q2: { labels: { es: { value: "diputado del Congreso" } } },
    Q3: { labels: { es: { value: "Partido Socialista Obrero Español" } } }
  }
};
const fetchOk = (async (url: string) =>
  url.includes("wbsearchentities")
    ? json({ search: [{ id: "Q999" }, { id: "Q57367" }] })
    : url.includes("props=claims")
      ? json(entities)
      : json(labels)) as unknown as typeof fetch;

describe("política: ficha de persona", () => {
  it("extrae nombres propios, el titular primero", () => {
    expect(candidateNames("Sánchez anuncia medidas", "El presidente Pedro Sánchez habló en Madrid.")).toEqual(
      ["Sánchez", "Pedro Sánchez", "Madrid"].filter((n) => n.includes(" "))
    );
  });

  it("confirma la persona con cargos en Wikidata y toma el cargo actual y el partido", async () => {
    const r = await resolvePerson("Sánchez anuncia medidas", "El presidente Pedro Sánchez ha hablado hoy.", {
      fetch: fetchOk,
      now: () => NOW
    });
    expect(r?.card).toMatchObject({
      qid: "Q57367",
      name: "Pedro Sánchez",
      office: { label: "presidente del Gobierno de España", sinceYear: 2018, current: true },
      party: "Partido Socialista Obrero Español",
      born: 1972,
      source: "Wikidata"
    });
    expect(r?.contrast).toEqual({ ok: true, said: "presidente" });
  });

  it("detecta un cargo que Wikidata no recoge", () => {
    const card = { name: "Pedro Sánchez", allOffices: ["diputado del Congreso"] } as PersonCard;
    expect(contrastOffice("El ministro Pedro Sánchez dijo hoy", card)).toEqual({ ok: false, said: "ministro" });
    expect(contrastOffice("El exministro Pedro Sánchez dijo hoy", card)).toBeUndefined();
  });

  it("si la API falla no hay ficha y se avisa", async () => {
    const logs: string[] = [];
    const bad = (async () => new Response("x", { status: 429 })) as unknown as typeof fetch;
    const r = await resolvePerson("Pedro Sánchez habla", "", { fetch: bad, log: (m) => logs.push(m) });
    expect(r).toBeUndefined();
    expect(logs[0]).toMatch(/HTTP 429/);
  });
});
