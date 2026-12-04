import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertPublicUrl,
  downloadImage,
  egress,
  egressConfig,
  EgressGuard,
  fetchFeed,
  fetchFollowing,
  NEUTRAL_USER_AGENT,
  USER_AGENT
} from "../src/index.js";
import { createPinnedFetch } from "../src/shield.js";

const dns = async () => ["93.184.216.34"];
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title><item><title>Hola</title><link>https://ok.example/a</link></item></channel></rss>`;
const keep = { ...process.env };
afterEach(() => {
  for (const k of ["EGRESS_PROXY_URL", "OUTBOUND_USER_AGENT", "EGRESS_MAX_PER_HOUR", "EGRESS_MAX_NEW_HOSTS_PER_HOUR"])
    if (keep[k] === undefined) delete process.env[k];
    else process.env[k] = keep[k];
  egress.reset();
});

describe("salida: configuración", () => {
  it("por defecto no hay proxy, el UA es neutro y los límites son holgados", () => {
    const c = egressConfig({});
    expect(c.proxy).toBeUndefined();
    expect(c.userAgent).toBe(NEUTRAL_USER_AGENT);
    expect(c.userAgent).not.toMatch(/github|community-manager|xpl0siv/i);
    expect(c.maxPerHour).toBe(1500);
    expect(c.maxNewHostsPerHour).toBe(400);
  });
  it("lee el proxy y los límites; un proxy inválido falla (no se ignora en silencio)", () => {
    const c = egressConfig({
      EGRESS_PROXY_URL: "http://u:p@vpn:8888",
      OUTBOUND_USER_AGENT: "MiLector/2",
      EGRESS_MAX_PER_HOUR: "50",
      EGRESS_MAX_NEW_HOSTS_PER_HOUR: "x"
    });
    expect(c.proxy?.hostname).toBe("vpn");
    expect(c.userAgent).toBe("MiLector/2");
    expect(c.maxPerHour).toBe(50);
    expect(c.maxNewHostsPerHour).toBe(400);
    expect(() => egressConfig({ EGRESS_PROXY_URL: "socks5://vpn:1080" })).toThrow(/http:\/\//);
    expect(() => egressConfig({ EGRESS_PROXY_URL: "no es url" })).toThrow(/no es una URL/);
  });
  it("las URLs ajenas llevan el UA neutro y las APIs con política de contacto, el suyo", async () => {
    const seen: string[] = [];
    const f = (async (_u: URL, init: { headers: Record<string, string> }) => {
      seen.push(init.headers["user-agent"]!);
      return new Response(RSS, { headers: { "content-type": "application/xml" } });
    }) as unknown as typeof fetch;
    await fetchFeed("https://news.example/rss", { fetch: f, lookup: dns });
    const img = (async (_u: URL, init: { headers: Record<string, string> }) => {
      seen.push(init.headers["user-agent"]!);
      return new Response(PNG, { headers: { "content-type": "image/png" } });
    }) as unknown as typeof fetch;
    await downloadImage("https://news.example/i.png", { fetch: img, lookup: dns });
    process.env.OUTBOUND_USER_AGENT = "MiLector/2";
    await fetchFeed("https://news.example/rss2", { fetch: f, lookup: dns });
    expect(seen).toEqual([NEUTRAL_USER_AGENT, NEUTRAL_USER_AGENT, "MiLector/2"]);
    expect(USER_AGENT).toMatch(/community-manager-spread/); // las APIs públicas que piden contacto lo conservan
  });
});

describe("salida: límites", () => {
  const cfg = (over: Partial<ReturnType<typeof egressConfig>> = {}) => ({ ...egressConfig({}), ...over });
  it("corta al pasar de las peticiones por hora y vuelve a la hora siguiente", () => {
    const g = new EgressGuard();
    for (let i = 0; i < 3; i++) g.before("a.example", cfg({ maxPerHour: 3 }), 1000 + i);
    expect(() => g.before("a.example", cfg({ maxPerHour: 3 }), 2000)).toThrow(/por hora/);
    expect(() => g.before("a.example", cfg({ maxPerHour: 3 }), 1000 + 3_600_001 + 2)).not.toThrow();
  });
  it("limita los hosts nuevos por hora, no las peticiones a hosts ya vistos", () => {
    const g = new EgressGuard();
    const c = cfg({ maxNewHostsPerHour: 2 });
    g.before("a.example", c, 1);
    g.before("b.example", c, 2);
    g.before("a.example", c, 3);
    expect(() => g.before("c.example", c, 4)).toThrow(/servidores distintos/);
  });
  it("el primer 403/429 se tolera (hay un reintento); el segundo seguido pausa el host y la pausa se duplica; un éxito lo perdona", () => {
    const g = new EgressGuard();
    const c = cfg();
    g.before("x.example", c, 0);
    g.after("x.example", 429, 0);
    expect(() => g.before("x.example", c, 1)).not.toThrow(); // el reintento de cortesía
    g.after("x.example", 429, 1);
    expect(() => g.before("x.example", c, 5 * 60_000)).toThrow(/en pausa .* 6 min/);
    expect(() => g.before("x.example", c, 10 * 60_000 + 2)).not.toThrow();
    g.after("x.example", 403, 10 * 60_000 + 2);
    expect(() => g.before("x.example", c, 10 * 60_000 + 2 + 19 * 60_000)).toThrow(/en pausa/); // 20 min la segunda vez
    g.reset();
    g.after("y.example", 429, 0);
    g.after("y.example", 200, 1);
    expect(() => g.before("y.example", c, 2)).not.toThrow();
  });
  it("se aplica a cada salto de la descarga: el 429 de un feed pausa ese servidor", async () => {
    const f = (async () => new Response("slow down", { status: 429 })) as unknown as typeof fetch;
    const run = () =>
      fetchFollowing("https://limit.example/rss", {
        fetch: f,
        check: (r) => assertPublicUrl(r, dns),
        headers: {},
        timeoutMs: 1000
      });
    expect((await run()).res.status).toBe(429);
    expect((await run()).res.status).toBe(429); // reintento de cortesía
    await expect(run()).rejects.toThrow(/en pausa/);
    process.env.EGRESS_MAX_PER_HOUR = "1";
    egress.reset();
    await run().catch(() => undefined);
    await expect(
      fetchFollowing("https://otro.example/rss", {
        fetch: f,
        check: (r) => assertPublicUrl(r, dns),
        headers: {},
        timeoutMs: 1000
      })
    ).rejects.toThrow(/por hora/);
  });
});

describe("salida: proxy con la IP fijada", () => {
  const hasOpenssl = (() => {
    try {
      execSync("openssl version", { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();

  it.skipIf(!hasOpenssl)(
    "el túnel pide al proxy la IP validada (no el nombre), verifica el certificado por el nombre y no cae a conexión directa",
    async () => {
      const dir = mkdtempSync(path.join(os.tmpdir(), "egress-"));
      execSync(
        `openssl req -x509 -newkey rsa:2048 -nodes -keyout ${dir}/k.pem -out ${dir}/c.pem -days 1 -subj /CN=feeds.example -addext subjectAltName=DNS:feeds.example`,
        { stdio: "ignore" }
      );
      const cert = readFileSync(`${dir}/c.pem`, "utf8");
      let direct = 0;
      const origin = https.createServer({ key: readFileSync(`${dir}/k.pem`), cert }, (req, res) => {
        direct++;
        res.writeHead(200, { "content-type": "application/xml", "x-host": String(req.headers.host) });
        res.end(RSS);
      });
      await new Promise<void>((r) => origin.listen(0, "127.0.0.1", r));
      const originPort = (origin.address() as net.AddressInfo).port;
      // proxy HTTP mínimo: acepta CONNECT, apunta lo que le piden y conecta con el origen local
      const asked: { target: string; auth?: string }[] = [];
      const proxy = http.createServer((_q, s) => s.end());
      proxy.on("connect", (req, client: net.Socket) => {
        asked.push({ target: String(req.url), auth: req.headers["proxy-authorization"] as string | undefined });
        const up = net.connect(originPort, "127.0.0.1", () => {
          client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
          up.pipe(client);
          client.pipe(up);
        });
        up.on("error", () => client.destroy());
        client.on("error", () => up.destroy());
      });
      await new Promise<void>((r) => proxy.listen(0, "127.0.0.1", r));
      const pport = (proxy.address() as net.AddressInfo).port;
      try {
        const pf = createPinnedFetch({
          ca: cert,
          proxy: new URL(`http://usuario:clave@127.0.0.1:${pport}`),
          resolve: async () => ["93.184.216.34"],
          isAllowed: () => true
        });
        const r = await pf("https://feeds.example/rss", { headers: {} });
        expect(r.status).toBe(200);
        expect(await r.text()).toContain("<rss");
        expect(asked).toHaveLength(1);
        expect(asked[0]!.target).toBe("93.184.216.34:443"); // la IP resuelta y validada, no «feeds.example»
        expect(asked[0]!.auth).toBe(`Basic ${Buffer.from("usuario:clave").toString("base64")}`);
        expect(r.headers.get("x-host")).toBe("feeds.example");
        // una dirección privada se rechaza ANTES de molestar al proxy
        const priv = createPinnedFetch({
          proxy: new URL(`http://127.0.0.1:${pport}`),
          resolve: async () => ["10.0.0.5"]
        });
        await expect(priv("https://feeds.example/rss", { headers: {} })).rejects.toThrow(/no pública/);
        expect(asked).toHaveLength(1);
        // un certificado que no es del nombre pedido se rechaza
        const wrong = createPinnedFetch({
          ca: cert,
          proxy: new URL(`http://127.0.0.1:${pport}`),
          resolve: async () => ["93.184.216.34"],
          isAllowed: () => true
        });
        await expect(wrong("https://otro.example/rss", { headers: {} })).rejects.toThrow();
        // con el proxy caído NO se cae a conexión directa
        proxy.close();
        const dead = createPinnedFetch({
          ca: cert,
          proxy: new URL(`http://127.0.0.1:${pport}`),
          resolve: async () => ["93.184.216.34"],
          isAllowed: () => true
        });
        await expect(dead("https://feeds.example/rss", { headers: {} })).rejects.toThrow(/proxy de salida/);
        expect(direct).toBe(1); // solo la petición hecha por el túnel llegó al origen
      } finally {
        proxy.close();
        origin.close();
      }
    }
  );

  it("un proxy que rechaza el CONNECT da un error claro", async () => {
    const proxy = http.createServer((_q, s) => s.end());
    proxy.on("connect", (_req, client: net.Socket) => client.end("HTTP/1.1 403 Forbidden\r\n\r\n"));
    await new Promise<void>((r) => proxy.listen(0, "127.0.0.1", r));
    try {
      const pf = createPinnedFetch({
        proxy: new URL(`http://127.0.0.1:${(proxy.address() as net.AddressInfo).port}`),
        resolve: async () => ["93.184.216.34"]
      });
      await expect(pf("https://feeds.example/rss", { headers: {} })).rejects.toThrow(
        /rechazó la conexión \(HTTP 403\)/
      );
    } finally {
      proxy.close();
    }
  });
});
