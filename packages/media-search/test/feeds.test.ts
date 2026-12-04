import { describe, expect, it } from "vitest";
import { checkFeeds, feedGroups, httpsUrl, isSafeFeedUrl, listFeeds, loadCatalog, toOpml } from "../src/index.js";

describe("catálogo de feeds (awesome-rss-feeds, CC0)", () => {
  const cat = loadCatalog();
  it("es amplio, sin duplicados y con campos válidos", () => {
    expect(cat.license).toBe("CC0-1.0");
    expect(cat.feeds.length).toBeGreaterThan(700);
    expect(new Set(cat.feeds.map((f) => f.id)).size).toBe(cat.feeds.length);
    expect(new Set(cat.feeds.map((f) => f.url.replace(/\/$/, "").toLowerCase())).size).toBe(cat.feeds.length);
    for (const f of cat.feeds) {
      expect(f.title.length).toBeGreaterThan(0);
      expect(f.url).toMatch(/^https?:\/\//);
      expect(f.groups.length).toBeGreaterThan(0);
    }
  });
  it("filtra por país, idioma, categoría y texto (sin tildes ni mayúsculas)", () => {
    const es = listFeeds({ group: "Spain" });
    expect(es.length).toBeGreaterThan(5);
    expect(es.some((f) => /El País|EL PAÍS/i.test(f.title))).toBe(true);
    expect(listFeeds({ lang: "es", kind: "country" }).every((f) => f.country === "ES" || f.country === "MX")).toBe(
      true
    );
    expect(listFeeds({ q: "elpais" }).length).toBeGreaterThan(0);
    expect(listFeeds({ category: "economy" }).length).toBeGreaterThan(10);
    expect(listFeeds({ q: "el pais" }).length).toBeGreaterThan(0);
  });
  it("los temas poco aptos para noticias se ocultan por defecto", () => {
    expect(listFeeds({ group: "Memes" })).toEqual([]);
    expect(listFeeds({ group: "Memes", includeNonNews: true }).length).toBeGreaterThan(0);
    expect(feedGroups().some((g) => g.name === "Memes")).toBe(false);
    expect(feedGroups(true).some((g) => g.name === "Memes")).toBe(true);
    const groups = feedGroups();
    expect(groups.find((g) => g.name === "Spain")).toMatchObject({ kind: "country" });
    expect(groups.find((g) => g.name === "Science")).toMatchObject({ kind: "topic" });
  });
  it("exporta OPML válido y sube http a https", () => {
    const x = toOpml(listFeeds({ group: "Spain" }).slice(0, 3), 'Prueba "x" & <y>');
    expect(x).toContain("<opml");
    expect(x).toContain("&amp;");
    expect(x).not.toContain("http://");
    expect(httpsUrl("http://a.com/f")).toBe("https://a.com/f");
  });
  it("checkFeeds informa de los que responden, los que fallan y los que traen texto completo", async () => {
    const feeds = listFeeds({ group: "Spain" }).slice(0, 3);
    const ok = `<rss><channel><item><title>T</title><link>https://d.example/a</link><description>r</description><content:encoded>${"x".repeat(700)}</content:encoded></item></channel></rss>`;
    const f = (async (u: URL) =>
      String(u).includes(feeds[1]!.url.replace(/^http:/, "https:").split("/")[2]!)
        ? new Response("no", { status: 403 })
        : new Response(ok, { status: 200, headers: { "content-type": "application/xml" } })) as unknown as typeof fetch;
    const seen: string[] = [];
    const r = await checkFeeds(feeds, {
      fetch: f,
      lookup: async () => ["151.101.1.1"],
      concurrency: 2,
      onResult: (x) => seen.push(x.id)
    });
    expect(r).toHaveLength(3);
    expect(seen).toHaveLength(3);
    expect(r.some((x) => x.ok && x.fullText === 1)).toBe(true);
    expect(r.some((x) => !x.ok && /403/.test(x.error ?? ""))).toBe(true);
  });
});

describe("seguridad de las URL de feeds (SSRF)", () => {
  it("rechaza la red interna, IP literales, credenciales y puertos raros; acepta medios normales", () => {
    for (const bad of [
      "http://127.0.0.1/rss",
      "http://localhost:3100/v1/x",
      "https://host.docker.internal:3100/",
      "http://192.168.1.5/feed",
      "https://intranet/feed",
      "https://nas.local/rss",
      "https://user:pass@e.com/f",
      "https://e.com:8080/f",
      "ftp://e.com/f",
      "https://[::1]/f",
      "https://a.internal/f",
      "no-es-url"
    ])
      expect(isSafeFeedUrl(bad), bad).toBe(false);
    for (const ok of [
      "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada",
      "http://feeds.bbci.co.uk/news/world/rss.xml",
      "https://e.com:443/f"
    ])
      expect(isSafeFeedUrl(ok), ok).toBe(true);
  });
  it("todo el catálogo incluido es seguro", () => {
    expect(
      loadCatalog()
        .feeds.filter((f) => !isSafeFeedUrl(f.url))
        .map((f) => f.url)
    ).toEqual([]);
  });
});

describe("calidad de feeds (feeds:check)", () => {
  it("gradeFeed: A texto completo y activo, B activo con resumen, C pocas entradas/antiguo, X caído", async () => {
    const { gradeFeed } = await import("../src/feeds.js");
    expect(gradeFeed({ ok: true, items: 10, fullText: 8, newestDays: 2 })).toBe("A");
    expect(gradeFeed({ ok: true, items: 10, fullText: 0, newestDays: 40 })).toBe("B");
    expect(gradeFeed({ ok: true, items: 3, fullText: 3, newestDays: 1 })).toBe("C");
    expect(gradeFeed({ ok: true, items: 10, fullText: 10, newestDays: 400 })).toBe("C");
    expect(gradeFeed({ ok: false })).toBe("X");
  });
});

describe("validación robusta de feeds", () => {
  const lookup = async () => ["93.184.216.34"];
  const item = (n: number) =>
    `<item><title>Titular ${n}</title><link>https://m.example/${n}</link><pubDate>${new Date().toUTCString()}</pubDate></item>`;
  it("un feed enorme se lee parcialmente (en vez de fallar por tamaño) y la lectura tiene tope aunque el servidor no declare el tamaño", async () => {
    const { fetchFeed } = await import("../src/index.js");
    const xml = `<rss><channel>${Array.from({ length: 60_000 }, (_, i) => item(i)).join("")}</channel></rss>`; // > 3 MB
    expect(xml.length).toBeGreaterThan(3 * 1024 * 1024);
    const f = (async () =>
      new Response(xml, { headers: { "content-type": "application/rss+xml" } })) as unknown as typeof fetch;
    const hits = await fetchFeed("https://m.example/feed", { fetch: f, lookup, limit: 10 });
    expect(hits).toHaveLength(10);
  });
  it("429: espera y reintenta una vez; el mensaje de una página HTML orienta sobre el bloqueo", async () => {
    let n = 0;
    const f = (async () =>
      n++ === 0
        ? new Response("", { status: 429, headers: { "retry-after": "0" } })
        : new Response(
            `<rss><channel>${[1, 2, 3, 4, 5, 6].map(item).join("")}</channel></rss>`
          )) as unknown as typeof fetch;
    const r = await checkFeeds(
      [
        {
          id: "x",
          title: "X",
          url: "https://m.example/feed",
          kind: "country",
          groups: [],
          category: "general",
          newsy: true
        }
      ],
      { fetch: f, lookup }
    );
    expect(n).toBe(2);
    expect(r[0]!.ok).toBe(true);
    expect(r[0]!.grade).toBe("B");
    const html = (async () => new Response("<!doctype html><html><body>cf</body></html>")) as unknown as typeof fetch;
    const h = await checkFeeds(
      [
        {
          id: "y",
          title: "Y",
          url: "https://m.example/f2",
          kind: "country",
          groups: [],
          category: "general",
          newsy: true
        }
      ],
      { fetch: html, lookup }
    );
    expect(h[0]!.error).toMatch(/HTML/);
  });
});

describe("catálogo filtrado tras validar (solo utilizables)", () => {
  const lookup = async () => ["93.184.216.34"];
  it("tras feeds:check solo se ofrecen los A/B; el texto no tratable (deep) los baja a C; --unchecked incluye los sin validar", async () => {
    const { mkdtempSync } = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { saveHealth, isUsable, listFeeds, reloadCatalog, gradeFeed } = await import("../src/feeds.js");
    const dir = mkdtempSync(path.join(os.tmpdir(), "cms-health-"));
    process.env.CMS_CATALOG_DIR = dir;
    try {
      reloadCatalog();
      const [a, b] = listFeeds({ group: "Spain" });
      expect(a && b).toBeTruthy();
      saveHealth(
        [
          { id: a!.id, title: "", url: "", ok: true, items: 10, grade: "A", ms: 1 },
          { id: b!.id, title: "", url: "", ok: false, grade: "X", ms: 1 }
        ],
        dir
      );
      expect(isUsable(a!.id)).toBe(true);
      expect(isUsable(b!.id)).toBe(false); // tu validación manda sobre la incluida
      const ids = listFeeds({ group: "Spain", onlyUsable: true }).map((f) => f.id);
      expect(ids).toContain(a!.id);
      expect(ids).not.toContain(b!.id);
      expect(gradeFeed({ ok: true, items: 10, fullText: 0, newestDays: 1, text: "summary" })).toBe("C");
      expect(gradeFeed({ ok: true, items: 10, fullText: 0, newestDays: 1, text: "page" })).toBe("B");
      expect(isUsable("id-sin-validar")).toBe(false);
      expect(isUsable("id-sin-validar", true)).toBe(true);
    } finally {
      delete process.env.CMS_CATALOG_DIR;
      reloadCatalog();
    }
  });
  it("deep: un feed con resumen y web ilegible queda en C; con web legible, en B", async () => {
    const { checkFeeds } = await import("../src/feeds.js");
    const item = (n: number) =>
      `<item><title>T${n}</title><link>https://m.example/a${n}</link><description>resumen corto</description><pubDate>${new Date().toUTCString()}</pubDate></item>`;
    const feed = `<rss><channel>${[1, 2, 3, 4, 5, 6].map(item).join("")}</channel></rss>`;
    const page = `<html><body><article>${"<p>Texto de párrafo suficientemente largo para superar el mínimo de extracción. </p>".repeat(8)}</article></body></html>`;
    const mk = (ok: boolean) =>
      (async (u: URL | string) =>
        String(u).includes("/feed")
          ? new Response(feed)
          : ok
            ? new Response(page, { headers: { "content-type": "text/html" } })
            : new Response("no", { status: 403 })) as unknown as typeof fetch;
    const feedDef = (u: string) => ({
      id: u,
      title: u,
      url: `https://m.example/${u}`,
      kind: "country" as const,
      groups: [],
      category: "general",
      newsy: true
    });
    const good = await checkFeeds([feedDef("feed")], { fetch: mk(true), lookup, deep: true });
    expect(good[0]!.text).toBe("page");
    expect(good[0]!.grade).toBe("B");
    const bad = await checkFeeds([feedDef("feed")], { fetch: mk(false), lookup, deep: true });
    expect(bad[0]!.text).not.toBe("page");
    expect(bad[0]!.grade).toBe("C");
  });
});

describe("rendimiento del filtrado", () => {
  it("filtrar el catálogo por grupo para TODOS los grupos es rápido (la validación está cacheada)", async () => {
    const { feedGroups, listFeeds } = await import("../src/feeds.js");
    const t = Date.now();
    for (const g of feedGroups(false, true)) listFeeds({ group: g.name, onlyUsable: true });
    expect(Date.now() - t).toBeLessThan(1500);
  });
});
