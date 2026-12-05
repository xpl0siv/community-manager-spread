import { afterEach, beforeAll, afterAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { createPool } from "@cms/database";
import { egress, NEUTRAL_USER_AGENT, setFetchOverrideForTests, USER_AGENT } from "@cms/media-search";
import { _thumbs, thumbTuning } from "../src/admin-videos.js";
import { buildServer } from "../src/server.js";

/**
 * Vistas previas de candidatos de imágenes (Openverse/Flickr/Pixabay): reintentos, respaldo a la imagen original, identificación por
 * servidor, sin pausar servidores por rechazos y con tope de descargas simultáneas. Servidores SIMULADOS; no usa base de datos.
 */
const JPG = Uint8Array.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]);
const ok = () => new Response(JPG, { headers: { "content-type": "image/jpeg" } });
const THUMB = "https://api.openverse.org/v1/images/abc/thumb/";
const ORIG = "https://live.staticflickr.com/65535/foto_b.jpg";

describe("vistas previas de imágenes candidatas", () => {
  // la conexión a la BD es perezosa y estas rutas no la usan
  const pool = createPool("postgresql://x:x@127.0.0.1:1/x_test");
  let app: ReturnType<typeof buildServer>;
  let n = 0;
  const token = (c: object = { url: ORIG, thumbUrl: THUMB, license: "by", provider: "flickr" }) => {
    const t = `${(++n).toString(16).padStart(32, "0")}`;
    _thumbs.set(t, { cand: c as never, at: Date.now() });
    return t;
  };
  const get = (t: string) => app.inject(`/media/thumb/${t}`);

  beforeAll(() => {
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-thumbs"
      }),
      pool
    );
    thumbTuning.retryWaitMs = 5;
    thumbTuning.lookup = async () => ["93.184.216.34"];
  });
  afterEach(() => {
    setFetchOverrideForTests();
    egress.reset();
  });
  afterAll(async () => {
    thumbTuning.lookup = undefined;
    thumbTuning.retryWaitMs = 1500;
    await app.close();
    await pool.end();
  });

  it("si la miniatura falla (p. ej. Openverse no la tiene de Flickr) se usa la imagen original", async () => {
    const calls: string[] = [];
    setFetchOverrideForTests((async (u: URL) => {
      calls.push(u.hostname);
      return u.hostname === "api.openverse.org" ? new Response("x", { status: 424 }) : ok();
    }) as unknown as typeof fetch);
    const r = await get(token());
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/jpeg");
    expect(calls).toEqual(["api.openverse.org", "live.staticflickr.com"]); // 424 no es pasajero: sin reintento, directo al original
  });

  it("un 429 o un 5xx se reintenta una vez antes de rendirse", async () => {
    let tries = 0;
    setFetchOverrideForTests((async () =>
      ++tries === 1 ? new Response("x", { status: 429 }) : ok()) as unknown as typeof fetch);
    expect((await get(token())).statusCode).toBe(200);
    expect(tries).toBe(2);
  });

  it("Openverse recibe la identificación del proyecto; el resto de servidores, la neutra", async () => {
    const seen: Record<string, string> = {};
    setFetchOverrideForTests((async (u: URL, init: { headers: Record<string, string> }) => {
      seen[u.hostname] = init.headers["user-agent"]!;
      return u.hostname === "api.openverse.org" ? new Response("x", { status: 424 }) : ok();
    }) as unknown as typeof fetch);
    await get(token());
    expect(seen["api.openverse.org"]).toBe(USER_AGENT);
    expect(seen["live.staticflickr.com"]).toBe(NEUTRAL_USER_AGENT);
  });

  it("si todo falla: 502 con el motivo de cada intento, y durante unos segundos no se vuelve a insistir", async () => {
    let calls = 0;
    setFetchOverrideForTests((async () => {
      calls++;
      return new Response("x", { status: 403 });
    }) as unknown as typeof fetch);
    const t = token();
    const r = await get(t);
    expect(r.statusCode).toBe(502);
    expect(r.json()).toMatchObject({ error: "preview_unavailable" });
    expect(r.json().reason).toMatch(/miniatura: HTTP 403 · original: HTTP 403/);
    const before = calls;
    expect((await get(t)).statusCode).toBe(502);
    expect(calls).toBe(before);
  });

  it("los rechazos de una API de miniaturas no ponen el servidor en pausa para el resto de imágenes", async () => {
    let limited = true;
    setFetchOverrideForTests((async () =>
      limited ? new Response("x", { status: 429 }) : ok()) as unknown as typeof fetch);
    for (let i = 0; i < 3; i++)
      expect((await get(token({ url: ORIG, thumbUrl: THUMB, license: "by" }))).statusCode).toBe(502);
    limited = false;
    expect((await get(token({ url: ORIG, thumbUrl: THUMB, license: "by" }))).statusCode).toBe(200); // antes: «servidor en pausa» 10 min
  });

  it("como mucho 3 descargas a la vez aunque el navegador pida muchas", async () => {
    let live = 0,
      peak = 0;
    setFetchOverrideForTests((async () => {
      live++;
      peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 25));
      live--;
      return ok();
    }) as unknown as typeof fetch);
    const rs = await Promise.all(Array.from({ length: 10 }, () => get(token({ url: ORIG, license: "by" }))));
    expect(rs.every((r) => r.statusCode === 200)).toBe(true);
    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBeGreaterThan(1);
  });
});
