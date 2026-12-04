import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertPublicUrl, downloadImage, fetchFeed, guardedLookup, isPrivateAddress, siteOf } from "../src/index.js";
import { createPinnedFetch, fetchFollowing } from "../src/shield.js";

const redirect = (to: string, status = 302) => new Response(null, { status, headers: { location: to } });
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title><item><title>Hola</title><link>https://ok.example/a</link></item></channel></rss>`;
// DNS simulado: todos los nombres «publicos» resuelven a 93.184.216.34; los demás, a lo que diga la tabla
const dns =
  (table: Record<string, string[]> = {}) =>
  async (h: string) =>
    table[h] ?? ["93.184.216.34"];

describe("escudo SSRF: direcciones no públicas", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "169.254.169.254", // metadatos de AWS/GCP/Azure
    "100.100.100.200", // metadatos de Alibaba (CGNAT)
    "172.17.0.1", // Docker
    "192.168.1.1",
    "0.0.0.0",
    "::1",
    "::",
    "fe80::1",
    "fd00:ec2::254", // metadatos de AWS por IPv6
    "::ffff:127.0.0.1",
    "::ffff:7f00:1", // IPv4 mapeada en hexadecimal: la forma que se colaba
    "0:0:0:0:0:ffff:7f00:1",
    "::ffff:a9fe:a9fe", // 169.254.169.254 mapeada
    "::127.0.0.1",
    "64:ff9b::7f00:1", // NAT64 hacia 127.0.0.1
    "2002:7f00:1::1", // 6to4 con 127.0.0.1 dentro
    "2002:a9fe:a9fe::1",
    "2001:0:4136:e378:8000:63bf:3fff:fdd2", // Teredo
    "ff02::1",
    "no-es-una-ip"
  ])("%s se rechaza", (ip) => expect(isPrivateAddress(ip)).toBe(true));

  it.each([
    "93.184.216.34",
    "8.8.8.8",
    "1.1.1.1",
    "2606:4700:4700::1111",
    "2a00:1450:4001:81b::200e",
    "::ffff:808:808"
  ])("%s se acepta", (ip) => expect(isPrivateAddress(ip)).toBe(false));
});

describe("escudo SSRF: open redirect", () => {
  const follow = (fetch: typeof globalThis.fetch, table?: Record<string, string[]>) =>
    fetchFollowing("https://news.example/feed", {
      fetch,
      check: (raw) => assertPublicUrl(raw, dns(table)),
      headers: {},
      timeoutMs: 5000
    });

  it.each([
    ["https://169.254.169.254/latest/meta-data/", /no pública/],
    ["https://[::ffff:7f00:1]/", /no pública/],
    ["https://127.0.0.1/admin", /no pública/],
    ["http://news.example/feed2", /no es https/],
    ["https://news.example:6379/", /Puerto no permitido/],
    ["https://user:pass@news.example/", /credenciales/],
    ["file:///etc/passwd", /no es https/],
    ["https://interno.example/", /no pública/]
  ])("una redirección a %s no se sigue", async (to, why) => {
    const fetch = (async (u: URL) =>
      u.hostname === "news.example" && !u.port
        ? redirect(to)
        : new Response("secreto")) as unknown as typeof globalThis.fetch;
    await expect(follow(fetch, { "interno.example": ["10.0.0.5"] })).rejects.toThrow(why);
  });

  it("una cadena de redirecciones demasiado larga o en bucle se corta", async () => {
    let n = 0;
    const chain = (async () => redirect(`https://news.example/${++n}`)) as unknown as typeof globalThis.fetch;
    await expect(follow(chain)).rejects.toThrow(/Demasiadas redirecciones/);
    const loop = (async () => redirect("https://news.example/feed")) as unknown as typeof globalThis.fetch;
    await expect(follow(loop)).rejects.toThrow(/Bucle/);
  });

  it("una redirección legítima se sigue y, si sale a otro sitio, se avisa", async () => {
    const f = (async (u: URL) =>
      u.pathname === "/feed"
        ? redirect("https://cdn.otro.example/f.xml")
        : new Response("ok")) as unknown as typeof globalThis.fetch;
    const r = await follow(f);
    expect(r.finalUrl).toBe("https://cdn.otro.example/f.xml");
    expect(r.chain).toEqual(["https://news.example/feed", "https://cdn.otro.example/f.xml"]);
    expect(r.crossSite).toBe("cdn.otro.example");
    const same = (async (u: URL) =>
      u.pathname === "/feed"
        ? redirect("https://www.news.example/f.xml")
        : new Response("ok")) as unknown as typeof globalThis.fetch;
    expect((await follow(same)).crossSite).toBeUndefined();
  });

  it("también protege la descarga de feeds y de imágenes", async () => {
    const evil = (async (u: URL) =>
      u.hostname === "news.example"
        ? redirect("https://169.254.169.254/x")
        : new Response("secreto")) as unknown as typeof globalThis.fetch;
    await expect(fetchFeed("https://news.example/rss", { fetch: evil, lookup: dns() })).rejects.toThrow(/no pública/);
    await expect(downloadImage("https://news.example/i.png", { fetch: evil, lookup: dns() })).rejects.toThrow(
      /no pública/
    );
    const seen: (string | undefined)[] = [];
    const ok = (async (u: URL) =>
      u.pathname === "/rss"
        ? redirect("https://otro.example/rss.xml")
        : new Response(RSS, { headers: { "content-type": "application/xml" } })) as unknown as typeof globalThis.fetch;
    const hits = await fetchFeed("https://news.example/rss", {
      fetch: ok,
      lookup: dns(),
      onFollow: (x) => seen.push(x.crossSite)
    });
    expect(hits[0]?.title).toBe("Hola");
    expect(seen).toEqual(["otro.example"]);
    const img = (async () =>
      new Response(PNG, { headers: { "content-type": "image/png" } })) as unknown as typeof globalThis.fetch;
    expect((await downloadImage("https://news.example/i.png", { fetch: img, lookup: dns() })).contentType).toBe(
      "image/png"
    );
  });

  it("el sitio se calcula con sufijos de dos niveles", () => {
    expect(siteOf("feeds.bbc.co.uk")).toBe("bbc.co.uk");
    expect(siteOf("www.elpais.com")).toBe("elpais.com");
  });
});

describe("escudo SSRF: validar al conectar (rebinding)", () => {
  const ask = (lookup: ReturnType<typeof guardedLookup>, all = false) =>
    new Promise<unknown>((resolve) =>
      lookup("x.example", { all }, (e: Error | null, a: unknown) => resolve(e ? e.message : a))
    );

  it("se rechaza el nombre entero si UNA sola respuesta es privada (mezcla pública + privada)", async () => {
    const mixed = guardedLookup(undefined, async () => ["93.184.216.34", "169.254.169.254"]);
    expect(await ask(mixed)).toMatch(/no pública/);
    expect(await ask(mixed, true)).toMatch(/no pública/);
    const empty = guardedLookup(undefined, async () => []);
    expect(await ask(empty)).toMatch(/no pública/);
  });

  it("acepta solo direcciones públicas y devuelve la misma que validó", async () => {
    const good = guardedLookup(undefined, async () => ["93.184.216.34"]);
    expect(await ask(good, true)).toEqual([{ address: "93.184.216.34", family: 4 }]);
  });

  it("la conexión real rechaza una IP privada aunque el nombre parezca público", async () => {
    // el servidor escucha en 127.0.0.1 (privada): el cliente por defecto debe negarse a conectar
    const pf = createPinnedFetch();
    await expect(pf("https://localhost/", { headers: {} })).rejects.toThrow(/no pública/);
  });

  const hasOpenssl = (() => {
    try {
      execSync("openssl version", { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();
  it.skipIf(!hasOpenssl)(
    "con una IP permitida conecta y devuelve estado, cabeceras y cuerpo; no sigue redirecciones",
    async () => {
      const dir = mkdtempSync(path.join(os.tmpdir(), "shield-"));
      execSync(
        `openssl req -x509 -newkey rsa:2048 -nodes -keyout ${dir}/k.pem -out ${dir}/c.pem -days 1 -subj /CN=localhost -addext subjectAltName=DNS:localhost`,
        { stdio: "ignore" }
      );
      const cert = readFileSync(`${dir}/c.pem`, "utf8");
      const server = https.createServer({ key: readFileSync(`${dir}/k.pem`), cert }, (req, res) => {
        if (req.url === "/r") {
          res.writeHead(302, { location: "https://169.254.169.254/" });
          return res.end();
        }
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("hola");
      });
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      const port = (server.address() as { port: number }).port;
      try {
        const pf = createPinnedFetch({ isAllowed: () => true, ca: cert });
        const ok = await pf(`https://localhost:${port}/`, { headers: {} });
        expect(ok.status).toBe(200);
        expect(await ok.text()).toBe("hola");
        const red = await pf(`https://localhost:${port}/r`, { headers: {} });
        expect(red.status).toBe(302);
        expect(red.headers.get("location")).toBe("https://169.254.169.254/");
      } finally {
        server.close();
      }
    }
  );
});
