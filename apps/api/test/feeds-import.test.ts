import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, getFeedSubscriptions, migrate } from "@cms/database";
import { feedHealth, importId, reloadCatalog } from "@cms/media-search";
import { feedImportDeps } from "../src/admin-feeds-import.js";
import { buildServer } from "../src/server.js";

/** Importar listas de feeds (OPML o URLs) con comprobación segura y de calidad, contra servidores SIMULADOS. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };

const recent = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toUTCString();
const item = (n: number, days: number, long: boolean) =>
  `<item><title>Noticia ${n}</title><link>https://m.example/n${n}</link><pubDate>${recent(days)}</pubDate><description>Resumen ${n}</description>${long ? `<content:encoded>${"texto ".repeat(150)}</content:encoded>` : ""}</item>`;
const rss = (items: string) =>
  `<?xml version="1.0"?><rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>x</title>${items}</channel></rss>`;
const GOOD = rss([1, 2, 3, 4, 5, 6].map((n) => item(n, n, true)).join("")); // texto completo, activo → A
const OK = rss([1, 2, 3, 4, 5, 6].map((n) => item(n, n, false)).join("")); // solo resumen, activo → B
const OLD = rss([1, 2].map((n) => item(n, 400 + n, false)).join("")); // pocas entradas y antiguo → C

describe.skipIf(!DB)("importar feeds (OPML / lista)", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  const requested: string[] = [];
  const prevDir = process.env.CMS_CATALOG_DIR;
  let dir = "";

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "imp-api-"));
    process.env.CMS_CATALOG_DIR = dir;
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
    reloadCatalog();
    app = buildServer(
      loadConfig({ APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: "x", REDIS_URL: "y", DATA_ROOT: dir }),
      pool
    );
    feedImportDeps.lookup = async () => ["151.101.1.1"];
    feedImportDeps.fetch = (async (u: URL | string) => {
      const url = String(u);
      requested.push(url);
      if (url.includes("salta.example"))
        return new Response(null, { status: 302, headers: { location: "https://cdn.destino.example/rss.xml" } });
      if (url.includes("interno.example"))
        return new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest/meta-data/" } });
      if (url.includes("destino.example"))
        return new Response(GOOD, { status: 200, headers: { "content-type": "application/rss+xml" } });
      if (url.includes("bueno.example"))
        return new Response(GOOD, { status: 200, headers: { "content-type": "application/rss+xml" } });
      if (url.includes("resumen.example"))
        return new Response(OK, { status: 200, headers: { "content-type": "application/rss+xml" } });
      if (url.includes("viejo.example"))
        return new Response(OLD, { status: 200, headers: { "content-type": "application/rss+xml" } });
      if (url.includes("html.example"))
        return new Response("<html><body>no soy un feed</body></html>", {
          status: 200,
          headers: { "content-type": "text/html" }
        });
      return new Response("prohibido", { status: 403 });
    }) as unknown as typeof fetch;
  });
  afterAll(async () => {
    feedImportDeps.fetch = undefined;
    feedImportDeps.lookup = undefined;
    if (prevDir === undefined) delete process.env.CMS_CATALOG_DIR;
    else process.env.CMS_CATALOG_DIR = prevDir;
    reloadCatalog();
    await app.close();
    await pool.end();
  });

  const call = (url: string, payload: unknown) =>
    app.inject({ method: "POST", url, headers: h, payload: payload as object });
  const LIST = [
    "https://bueno.example/rss",
    "https://resumen.example/rss",
    "https://viejo.example/rss",
    "https://html.example/pagina",
    "https://roto.example/rss",
    "https://bueno.example/rss", // repetido
    "http://192.168.1.5/rss", // red interna
    "http://localhost:3100/v1/articles", // nuestra propia API
    "https://usuario:clave@bueno.example/rss" // credenciales
  ].join("\n");

  it("exige la clave de la API y valida el cuerpo", async () => {
    expect(
      (await app.inject({ method: "POST", url: "/v1/admin/feeds/import/preview", payload: { text: "x" } })).statusCode
    ).toBe(401);
    expect((await call("/v1/admin/feeds/import/preview", {})).statusCode).toBe(400);
    expect((await call("/v1/admin/feeds/import/preview", { text: "a".repeat(1_000_001) })).statusCode).toBe(413);
    expect((await call("/v1/admin/feeds/import/check", { entries: [] })).statusCode).toBe(400);
    expect(
      (
        await call("/v1/admin/feeds/import/check", {
          entries: Array.from({ length: 21 }, () => ({ url: "https://a.example/x" }))
        })
      ).statusCode
    ).toBe(400);
  });

  it("vista previa SIN red: nuevos, repetidos y URL no permitidas (red interna, localhost, credenciales)", async () => {
    const before = requested.length;
    const r = (await call("/v1/admin/feeds/import/preview", { text: LIST })).json();
    expect(requested.length).toBe(before); // la vista previa no toca la red
    expect(r.counts).toEqual({ new: 5, exists: 0, duplicate: 1, unsafe: 3 });
    expect(r.items.filter((i: { status: string }) => i.status === "unsafe").map((i: { url: string }) => i.url)).toEqual(
      ["http://192.168.1.5/rss", "http://localhost:3100/v1/articles", "https://usuario:clave@bueno.example/rss"]
    );
  });

  it("no comprueba URL no permitidas: el servidor las rechaza aunque el navegador las envíe", async () => {
    const before = requested.length;
    const r = await call("/v1/admin/feeds/import/check", {
      entries: [{ url: "https://bueno.example/rss" }, { url: "http://192.168.1.5/rss" }]
    });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe("unsafe_feed_url");
    expect(requested.length).toBe(before);
  });

  it("comprueba la calidad en el servidor: A (texto completo), B (resumen), C (antiguo), X (no es un feed / 403)", async () => {
    const entries = [
      "https://bueno.example/rss",
      "https://resumen.example/rss",
      "https://viejo.example/rss",
      "https://html.example/pagina",
      "https://roto.example/rss"
    ].map((url) => ({ url }));
    const r = (await call("/v1/admin/feeds/import/check", { entries })).json();
    const grade = Object.fromEntries(
      r.results.map((x: { url: string; grade: string }) => [new URL(x.url).hostname.split(".")[0], x.grade])
    );
    expect(grade).toEqual({ bueno: "A", resumen: "B", viejo: "C", html: "X", roto: "X" });
    expect(requested.every((u) => u.startsWith("https://"))).toBe(true);
    // la comprobación no guarda nada todavía
    expect(feedHealth().grades.has(importId("https://bueno.example/rss"))).toBe(false);
  });

  it("guardar: solo lo comprobado por el servidor; por defecto A y B; sin comprobar no se acepta", async () => {
    expect(
      (await call("/v1/admin/feeds/import/commit", { urls: ["https://nunca-comprobado.example/rss"] })).statusCode
    ).toBe(400);
    const r = (
      await call("/v1/admin/feeds/import/commit", {
        urls: [
          "https://bueno.example/rss",
          "https://resumen.example/rss",
          "https://viejo.example/rss",
          "https://html.example/pagina"
        ],
        subscribe: true
      })
    ).json();
    expect(r).toEqual({ imported: 2, skipped: 2, subscribed: 2, redirected: 0 });
    const saved = JSON.parse(await readFile(path.join(dir, "importados.local.json"), "utf8")) as {
      feeds: { url: string; source: string }[];
    };
    expect(saved.feeds.map((f) => f.url).sort()).toEqual(["https://bueno.example/rss", "https://resumen.example/rss"]);
    expect(feedHealth().grades.get(importId("https://bueno.example/rss"))).toBe("A");
    expect((await getFeedSubscriptions(pool)).ids).toEqual(
      expect.arrayContaining([importId("https://bueno.example/rss"), importId("https://resumen.example/rss")])
    );
    expect((await pool.query("SELECT detail FROM audit_logs WHERE action='feeds.import'")).rows[0].detail).toEqual({
      imported: 2,
      skipped: 2,
      subscribed: 2,
      redirected: 0
    });
  });

  it("escudo: un feed que redirige a otro sitio se avisa y se guarda sin suscribirlo a n8n; uno que redirige a la red interna es X", async () => {
    const r = (
      await call("/v1/admin/feeds/import/check", {
        entries: [{ url: "https://salta.example/rss" }, { url: "https://interno.example/rss" }]
      })
    ).json();
    const by = Object.fromEntries(r.results.map((x: { url: string }) => [new URL(x.url).hostname.split(".")[0], x]));
    expect(by.salta).toMatchObject({ grade: "A", redirect: "cdn.destino.example" });
    expect(by.interno.grade).toBe("X");
    expect(by.interno.error).toMatch(/no pública/);
    expect(requested.some((u) => u.includes("169.254.169.254"))).toBe(false); // nunca se llegó a pedir
    const before = (await getFeedSubscriptions(pool)).ids.length;
    const c = (
      await call("/v1/admin/feeds/import/commit", { urls: ["https://salta.example/rss"], subscribe: true })
    ).json();
    expect(c).toEqual({ imported: 1, skipped: 0, subscribed: 0, redirected: 1 });
    expect((await getFeedSubscriptions(pool)).ids).toHaveLength(before);
    expect(feedHealth().grades.get(importId("https://salta.example/rss"))).toBe("A");
  });

  it("lo ya importado sale como «exists»; con includeC se guarda también la nota C", async () => {
    const preview = (
      await call("/v1/admin/feeds/import/preview", { text: "https://bueno.example/rss\nhttps://viejo.example/rss" })
    ).json();
    expect(preview.counts).toMatchObject({ exists: 1, new: 1 });
    await call("/v1/admin/feeds/import/check", { entries: [{ url: "https://viejo.example/rss" }] });
    const r = (
      await call("/v1/admin/feeds/import/commit", { urls: ["https://viejo.example/rss"], includeC: true })
    ).json();
    expect(r.imported).toBe(1);
    expect(feedHealth().grades.get(importId("https://viejo.example/rss"))).toBe("C");
  });
});
