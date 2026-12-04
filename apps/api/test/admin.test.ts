import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { addAccount, assertTestDatabase, createPool, migrate } from "@cms/database";
import { encrypt, generateKey, parseKey } from "@cms/secrets";
import { parseRange } from "../src/admin.js";
import { buildServer } from "../src/server.js";

const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const ID = "11111111-1111-4111-8111-111111111111";

describe("parseRange", () => {
  it("interpreta rangos válidos y rechaza el resto", () => {
    expect(parseRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=0-999", 100)).toEqual({ start: 0, end: 99 });
    for (const bad of ["bytes=100-", "bytes=5-2", "bytes=-", "bytes=-0", "items=0-1", "bytes=0-1,4-5", "bytes=a-b"]) expect(parseRange(bad, 100)).toBeUndefined();
  });
});

describe.skipIf(!DB)("panel de administración", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>; let root = "";
  const key = generateKey();
  beforeAll(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "cms-admin-"));
    await mkdir(path.join(root, "renders"));
    await writeFile(path.join(root, "renders", `${ID}.mp4`), Buffer.from("0123456789".repeat(10)));
    await writeFile(path.join(root, "secreto.txt"), "no debe salir");
    app = buildServer(loadConfig({ APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: "x", REDIS_URL: "y", DATA_ROOT: root }), pool);
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
    await addAccount(pool, { platform: "youtube", label: "yt", credentials: encrypt(parseKey(key), JSON.stringify({ refreshToken: "SUPERSECRETO" })), config: {}, enabled: false });
  });
  afterAll(async () => { await app.close(); await pool.end(); });

  it("sirve el HTML/JS/CSS sin clave, con CSP estricta y sin scripts en línea", async () => {
    const r = await app.inject("/admin");
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(r.headers["content-security-policy"]).not.toContain("unsafe-inline");
    expect(r.body).not.toMatch(/<script>[^<]/);
    expect((await app.inject("/admin/app.js")).headers["content-type"]).toContain("javascript");
    expect((await app.inject("/admin/otra.js")).statusCode).toBe(401);
  });
  it("la analítica 360° devuelve embudo, plataformas, serie diaria y atención, sin secretos", async () => {
    const r = await app.inject({ url: "/v1/admin/analytics?days=7", headers: h });
    const j = r.json();
    expect(j.daily).toHaveLength(7);
    expect(j.funnel.received).toBeGreaterThanOrEqual(0);
    expect(j.platforms.find((p: { platform: string }) => p.platform === "youtube")).toBeTruthy();
    expect(Object.keys(j.attention)).toEqual(expect.arrayContaining(["scriptsWaiting", "videosWaiting", "unknown", "stuck"]));
    expect(r.body).not.toContain("SUPERSECRETO");
    expect((await app.inject({ url: "/v1/admin/analytics?days=999999", headers: h })).json().daily.length).toBeLessThanOrEqual(90);
  });
  it("gestor de feeds: búsqueda, filtros, orden y paginación en el servidor; suscripción en bloque validada y con tope", async () => {
    const get = async (qs: string) => (await app.inject({ url: `/v1/admin/feeds?${qs}`, headers: h })).json();
    const base = await get("grade=all&size=100");
    expect(base.facets.all).toBeGreaterThan(700); expect(base.items).toHaveLength(100); expect(base.pages).toBeGreaterThan(5);
    const usable = await get("grade=usable&size=100");
    expect(usable.items.every((r: { grade: string }) => r.grade === "A" || r.grade === "B")).toBe(true);
    const spain = await get("q=spain&grade=all&sort=title&dir=asc");
    expect(spain.total).toBeGreaterThan(0);
    const titles = spain.items.map((r: { title: string }) => r.title.toLowerCase()); expect(titles).toEqual([...titles].sort((a: string, b: string) => a.localeCompare(b)));
    const byItems = await get("grade=A&sort=items&dir=desc&size=10"); const it = byItems.items.map((r: { items: number }) => r.items); expect(it).toEqual([...it].sort((a: number, b: number) => b - a));
    const ids = usable.items.slice(0, 3).map((r: { id: string }) => r.id);
    const add = await app.inject({ method: "POST", url: "/v1/admin/feeds/subscribe", headers: h, payload: { ids, action: "add", maxItems: 2 } });
    expect(add.json()).toMatchObject({ subscribed: 3, maxItems: 2, limit: 200 });
    expect((await get("subscribed=1&grade=all")).total).toBe(3);
    expect((await app.inject({ method: "POST", url: "/v1/admin/feeds/subscribe", headers: h, payload: { ids: [ids[0]], action: "remove" } })).json().subscribed).toBe(2);
    for (const bad of [{ ids: ["../etc"], action: "add" }, { ids, action: "borrar" }, { ids, action: "add", maxItems: 99 }, { ids: "x", action: "add" }]) expect((await app.inject({ method: "POST", url: "/v1/admin/feeds/subscribe", headers: h, payload: bad })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/v1/admin/feeds/check", headers: h, payload: { ids: [] } })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/v1/admin/feeds/subscribe", payload: { ids, action: "add" } })).statusCode).toBe(401);
  });
  it("el JS del panel no usa innerHTML ni eval", async () => {
    const js = (await app.inject("/admin/app.js")).body;
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function|document\.write/);
  });
  it("los endpoints de datos exigen API key", async () => {
    for (const u of ["/v1/admin/overview", "/v1/admin/accounts", "/v1/admin/audit", "/v1/admin/stats", "/v1/admin/calendar", "/v1/admin/articles", "/v1/admin/analytics", "/v1/admin/feeds"]) {
      expect((await app.inject(u)).statusCode).toBe(401);
      expect((await app.inject({ url: u, headers: h })).statusCode).toBe(200);
    }
  });
  it("las cuentas no exponen credenciales y se activan/desactivan con auditoría", async () => {
    const list = await app.inject({ url: "/v1/admin/accounts", headers: h });
    expect(list.body).not.toContain("SUPERSECRETO");
    expect(list.body).not.toContain("credentials");
    const id = list.json().items[0].id;
    expect((await app.inject({ method: "POST", url: `/v1/admin/accounts/${id}/enabled`, headers: h, payload: { enabled: "si" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: `/v1/admin/accounts/${id}/enabled`, headers: h, payload: { enabled: true } })).json()).toEqual({ enabled: true });
    expect((await app.inject({ url: "/v1/admin/audit", headers: h })).json().items[0]).toMatchObject({ action: "account.enabled", target: id });
  });
  it("vídeo: enlace firmado, caducable, con Range y confinado a DATA_ROOT", async () => {
    expect((await app.inject({ method: "POST", url: `/v1/admin/articles/${ID}/video-link` })).statusCode).toBe(401);
    const { url } = (await app.inject({ method: "POST", url: `/v1/admin/articles/${ID}/video-link`, headers: h })).json();
    const full = await app.inject(url);
    expect(full.statusCode).toBe(200); expect(full.headers["content-length"]).toBe("100"); expect(full.headers["content-type"]).toBe("video/mp4");
    const part = await app.inject({ url, headers: { range: "bytes=10-19" } });
    expect(part.statusCode).toBe(206); expect(part.headers["content-range"]).toBe("bytes 10-19/100"); expect(part.body).toBe("0123456789");
    expect((await app.inject({ url, headers: { range: "bytes=500-" } })).statusCode).toBe(416);
    expect((await app.inject(url.replace(/sig=.{4}/, "sig=0000"))).statusCode).toBe(403);
    expect((await app.inject(`/media/${ID}.mp4`)).statusCode).toBe(403);
    const expired = `/media/${ID}.mp4?exp=1&sig=${"0".repeat(64)}`;
    expect((await app.inject(expired)).statusCode).toBe(403);
    for (const name of ["..%2Fsecreto.txt", "secreto.txt", `${ID}.mp4%00.txt`, "..%2F..%2Fetc%2Fpasswd"]) expect((await app.inject(`/media/${name}?exp=9999999999&sig=${"0".repeat(64)}`)).statusCode).toBe(403);
    // una firma válida para otro id no sirve
    const other = "22222222-2222-4222-8222-222222222222";
    expect((await app.inject(url.replace(ID, other))).statusCode).toBe(403);
    // id firmado correctamente pero sin archivo => 404, nunca una ruta del disco
    const { url: u2 } = (await app.inject({ method: "POST", url: `/v1/admin/articles/${other}/video-link`, headers: h })).json();
    expect((await app.inject(u2)).statusCode).toBe(404);
  });
});
