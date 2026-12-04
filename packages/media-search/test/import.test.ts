import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  folderCategory,
  importId,
  listFeeds,
  loadCatalog,
  parseFeedList,
  saveImported,
  toCatalogFeed
} from "../src/index.js";

const OPML = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0"><head><title>Mis feeds</title></head><body>
  <outline text="Tecnología">
    <outline type="rss" text="Xataka &amp; Co" xmlUrl="https://www.xataka.com/feed"/>
    <outline type="rss" title="Hacker News" xmlUrl='https://news.ycombinator.com/rss'/>
  </outline>
  <outline text="Economía y finanzas"><outline type="rss" text="Cinco Días" xmlUrl="https://cincodias.elpais.com/rss"/></outline>
  <outline type="rss" text="Sin carpeta" xmlUrl="feed://example.org/rss.xml"/>
  <outline text="Vacía"/>
</body></opml>`;

describe("lectura de listas de feeds (sin red)", () => {
  it("OPML: carpetas, entidades, comillas simples, feed:// y outlines sin URL", () => {
    const r = parseFeedList(OPML);
    expect(r.kind).toBe("opml");
    expect(r.entries).toEqual([
      { url: "https://www.xataka.com/feed", title: "Xataka & Co", folder: "Tecnología" },
      { url: "https://news.ycombinator.com/rss", title: "Hacker News", folder: "Tecnología" },
      { url: "https://cincodias.elpais.com/rss", title: "Cinco Días", folder: "Economía y finanzas" },
      { url: "https://example.org/rss.xml", title: "Sin carpeta", folder: undefined }
    ]);
  });

  it("lista de texto: una URL por línea, con ruido, comas y paréntesis alrededor", () => {
    const r = parseFeedList(
      "Mis feeds:\nhttps://a.example/rss\n  (https://b.example/feed.xml),\nfeed://c.example/atom\nsin url aquí\n"
    );
    expect(r.kind).toBe("list");
    expect(r.entries.map((e) => e.url)).toEqual([
      "https://a.example/rss",
      "https://b.example/feed.xml",
      "https://c.example/atom"
    ]);
  });

  it("limita el número de entradas y avisa", () => {
    const text = Array.from({ length: 12 }, (_, k) => `https://m${k}.example/rss`).join("\n");
    const r = parseFeedList(text, 5);
    expect(r.entries).toHaveLength(5);
    expect(r.truncated).toBe(true);
  });

  it("no ejecuta ni resuelve nada: una entidad externa es solo texto", () => {
    const evil = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><opml version="2.0"><body><outline text="&xxe;" xmlUrl="https://ok.example/rss"/></body></opml>`;
    const r = parseFeedList(evil);
    expect(r.entries).toHaveLength(1);
    expect(JSON.stringify(r)).not.toContain("root:");
  });

  it("ids estables (misma URL → mismo id aunque cambie www o la barra final) y carpeta → categoría", () => {
    expect(importId("https://www.xataka.com/feed/")).toBe(importId("https://xataka.com/feed"));
    expect(importId("https://a.example/x")).not.toBe(importId("https://a.example/y"));
    expect(folderCategory("Economía y finanzas")).toBe("economy");
    expect(folderCategory("Tecnología")).toBe("technology");
    expect(folderCategory("Deportes")).toBe("sports");
    expect(folderCategory("Mis cosas")).toBe("general");
    expect(toCatalogFeed({ url: "https://www.xataka.com/feed", folder: "Tecnología" })).toMatchObject({
      title: "xataka.com",
      category: "technology",
      source: "importado",
      groups: ["Importados", "Tecnología"]
    });
  });
});

describe("guardar los importados", () => {
  const prev = process.env.CMS_CATALOG_DIR;
  afterEach(() => {
    if (prev === undefined) delete process.env.CMS_CATALOG_DIR;
    else process.env.CMS_CATALOG_DIR = prev;
  });
  it("se fusionan con lo anterior y aparecen en el catálogo (grupo «Importados»)", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "imp-"));
    process.env.CMS_CATALOG_DIR = dir;
    const a = toCatalogFeed({ url: "https://importado-a.example/rss", title: "A", folder: "Tecnología" });
    const b = toCatalogFeed({ url: "https://importado-b.example/rss", title: "B" });
    saveImported([a], dir);
    const file = saveImported([b, { ...a, title: "A renombrado" }], dir);
    const saved = JSON.parse(await readFile(file, "utf8")) as { feeds: { id: string; title: string }[] };
    expect(saved.feeds.map((f) => f.title).sort()).toEqual(["A renombrado", "B"]);
    expect(loadCatalog().feeds.filter((f) => f.source === "importado")).toHaveLength(2);
    expect(
      listFeeds({ group: "Importados", includeNonNews: true })
        .map((f) => f.title)
        .sort()
    ).toEqual(["A renombrado", "B"]);
  });
});
