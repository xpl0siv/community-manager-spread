import { describe, expect, it } from "vitest";
import { factCandidates, resolveFact, shortSummary } from "../src/index.js";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const page = (over: object = {}) => ({
  type: "standard",
  title: "Banco Central Europeo",
  description: "banco central de la eurozona",
  extract:
    "El Banco Central Europeo es la institución que gestiona el euro y la política monetaria de la eurozona. Fue creado en 1998 y tiene su sede en Fráncfort.",
  content_urls: { desktop: { page: "https://es.wikipedia.org/wiki/Banco_Central_Europeo" } },
  ...over
});
const mk = (p: object | null, calls: string[] = []) =>
  (async (url: string) => {
    calls.push(url);
    return p ? json(p) : json({}, 404);
  }) as unknown as typeof fetch;

describe("otras: dato contrastado (Wikipedia)", () => {
  it("propone nombres de varias palabras y siglas, los más largos primero", () => {
    expect(factCandidates("El BCE mantiene los tipos", "Lo anunció el Banco Central Europeo ayer.")).toEqual([
      "Banco Central Europeo",
      "BCE"
    ]);
  });

  it("corta el resumen solo en final de frase", () => {
    const s = shortSummary(page().extract)!;
    expect(s).toMatch(/eurozona\. Fue creado en 1998 y tiene su sede en Fráncfort\.$/);
    expect(shortSummary("Corto.")).toBeUndefined();
    expect(shortSummary(`${"Una frase larguísima ".repeat(20)}.`)).toBeUndefined();
  });

  it("devuelve la tarjeta con el resumen literal y su enlace", async () => {
    const r = await resolveFact("El BCE mantiene los tipos", "Lo anunció el Banco Central Europeo.", {
      fetch: mk(page())
    });
    expect(r).toMatchObject({
      title: "Banco Central Europeo",
      source: "Wikipedia",
      url: "https://es.wikipedia.org/wiki/Banco_Central_Europeo"
    });
    expect(r?.summary).toContain("gestiona el euro");
  });

  it("descarta páginas ambiguas y personas", async () => {
    const o = { now: () => new Date("2026-12-04T00:00:00Z") };
    expect(
      await resolveFact("Banco Central Europeo", "", { ...o, fetch: mk(page({ type: "disambiguation" })) })
    ).toBeUndefined();
    const persona = page({
      title: "Juan Pérez",
      description: "futbolista español",
      extract: "Juan Pérez (Madrid, 5 de marzo de 1990) es un futbolista español que juega de delantero en el club."
    });
    expect(await resolveFact("Juan Pérez ficha", "", { ...o, fetch: mk(persona) })).toBeUndefined();
  });

  it("sin página o con la API caída no hay tarjeta (y se avisa)", async () => {
    expect(await resolveFact("Banco Central Europeo", "", { fetch: mk(null) })).toBeUndefined();
    const logs: string[] = [];
    const bad = (async () => new Response("x", { status: 429 })) as unknown as typeof fetch;
    expect(await resolveFact("Banco Central Europeo", "", { fetch: bad, log: (m) => logs.push(m) })).toBeUndefined();
    expect(logs[0]).toMatch(/HTTP 429/);
  });
});
