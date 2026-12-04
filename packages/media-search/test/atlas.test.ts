import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { atlasToCatalog, importAtlas, listFeeds, loadCatalog, parseAtlasXml, reloadCatalog } from "../src/index.js";

const XML = `<?xml version='1.0' encoding='iso-8859-1'?>
<base title="English - Atlas des flux" nombre_entree="3"><flux><nom>The Local Spain</nom><adr><![CDATA[https://feeds.thelocal.com/rss/es]]></adr><sit><![CDATA[https://www.thelocal.es/]]></sit><cat>general</cat><cas>presse</cas><pay>Espagne</pay><con>Europe</con></flux>
<flux><nom>Tennis Blog &amp; Co</nom><adr><![CDATA[http://tennis.example/feed]]></adr><cat>sport</cat><cas>tennis</cas><tag>atp</tag></flux>
<flux><nom>Cómics</nom><adr><![CDATA[https://comics.example/rss]]></adr><cat>culture</cat><cas>bd</cas></flux>
<flux><nom>Duplicado</nom><adr><![CDATA[https://www.feeds.thelocal.com/rss/es/]]></adr><cat>general</cat></flux>
<flux><nom>Sin URL</nom><cat>general</cat></flux></base>`;

describe("Atlas Feed (importación opcional)", () => {
  it("parsea el XML, convierte categorías/países y descarta duplicados e inválidos", () => {
    const recs = parseAtlasXml(XML);
    expect(recs).toHaveLength(5);
    const { feeds, groupKinds } = atlasToCatalog(recs);
    expect(feeds).toHaveLength(3); // el duplicado (www + barra final) y el que no tiene URL se descartan
    const spain = feeds.find((f) => f.title === "The Local Spain")!;
    expect(spain).toMatchObject({
      kind: "country",
      groups: ["Spain"],
      country: "ES",
      lang: "es",
      category: "general",
      source: "atlas",
      newsy: true
    });
    const tennis = feeds.find((f) => f.title.startsWith("Tennis"))!;
    expect(tennis).toMatchObject({ kind: "topic", category: "sports", newsy: true });
    expect(tennis.title).toBe("Tennis Blog & Co");
    expect(tennis.tags).toContain("atp");
    expect(feeds.find((f) => f.title === "Cómics")).toMatchObject({ newsy: false });
    expect(groupKinds["Spain"]).toBe("country");
  });
  it("importAtlas descarga solo de atlasfeed.saynete.com, en orden y con pausa configurable; ignora archivos vacíos", async () => {
    const urls: string[] = [];
    const f = (async (u: URL) => {
      urls.push(String(u));
      return new Response(urls.length === 3 ? "" : Buffer.from(XML, "latin1"), {
        status: 200,
        headers: { "content-type": "application/xml" }
      });
    }) as unknown as typeof fetch;
    const r = await importAtlas({ fetch: f, lookup: async () => ["1.2.3.4"], pauseMs: 0 });
    expect(urls).toHaveLength(3);
    expect(urls.every((u) => u.startsWith("https://atlasfeed.saynete.com/"))).toBe(true);
    expect(r.files).toBe(2);
    expect(r.feeds.length).toBe(3);
  });
  describe("catálogos extra del usuario", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "cms-cat-"));
    afterAll(() => {
      delete process.env.CMS_CATALOG_DIR;
      reloadCatalog();
    });
    it("se fusionan con el base sin duplicar y no se redistribuyen", () => {
      const base = loadCatalog().feeds.length;
      const feeds = atlasToCatalog(parseAtlasXml(XML)).feeds;
      const elPais = loadCatalog().feeds.find((f) => /elpais/.test(f.url))!;
      feeds.push({
        ...feeds[0]!,
        id: "x1",
        title: "El País (Atlas)",
        url: elPais.url,
        groups: ["Atlas: Presse"],
        tags: ["atlas-tag"]
      });
      writeFileSync(
        path.join(dir, "atlas.json"),
        JSON.stringify({ license: "test", groupKinds: { Spain: "country" }, feeds })
      );
      process.env.CMS_CATALOG_DIR = dir;
      const c = reloadCatalog();
      expect(c.feeds.length).toBe(base + 2); // 2 nuevos; «The Local» y «El País» ya estaban en el base y se fusionaron
      expect(c.extras).toEqual([expect.objectContaining({ name: "atlas", count: 4, license: "test" })]);
      expect(c.feeds.find((f) => f.id === elPais.id)!.groups).toContain("Atlas: Presse");
      expect(listFeeds({ q: "atlas-tag" }).length).toBe(1);
    });
  });
});
