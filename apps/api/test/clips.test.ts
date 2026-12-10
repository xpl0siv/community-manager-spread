import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { createPool } from "@cms/database";
import { buildServer } from "../src/server.js";

/** Biblioteca de clips autorizados: origen y licencia obligatorios, tipo comprobado por contenido, ficha y borrado. Sin base de datos real. */
const root = mkdtempSync(path.join(os.tmpdir(), "clipslib-"));
const src = path.join(root, "t.mp4");
execFileSync("ffmpeg", [
  "-v",
  "error",
  "-y",
  "-f",
  "lavfi",
  "-i",
  "testsrc=size=480x270:rate=24:duration=3",
  "-pix_fmt",
  "yuv420p",
  src
]);
const mp4 = readFileSync(src);
const h = { "x-api-key": "k".repeat(32) };
const env = {
  APP_ENV: "test",
  API_KEY: "k".repeat(32),
  DATABASE_URL: "x",
  REDIS_URL: "y",
  DATA_ROOT: path.join(root, "data")
};
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("clips autorizados (API)", () => {
  let app: ReturnType<typeof buildServer>;
  beforeEach(() => {
    app = buildServer(loadConfig(env), createPool("postgresql://x:y@127.0.0.1:1/z"));
  });
  afterEach(async () => {
    await app.close();
  });
  const up = (q: string, payload: Buffer | string = mp4, type = "video/mp4") =>
    app.inject({ method: "POST", url: `/v1/admin/clips?${q}`, headers: { ...h, "content-type": type }, payload });

  it("exige autenticación", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/admin/clips" })).statusCode).toBe(401);
  });
  it("sin origen o sin licencia se rechaza", async () => {
    expect((await up("license=propio")).json().error).toBe("origin_required");
    expect((await up("origin=Mi%20canal")).json().error).toBe("license_required");
    expect((await up("origin=Mi%20canal&license=robado")).json().error).toBe("license_required");
  });
  it("solo vídeo real: un HTML con tipo video/mp4 no entra", async () => {
    const r = await up("origin=Mi%20canal&license=propio", "<html><script>x</script></html>");
    expect(r.statusCode).toBe(415);
  });
  it("sube, lista y borra", async () => {
    const r = await up("origin=Mi%20canal&license=propio&category=sports&via=telegram");
    expect(r.statusCode).toBe(201);
    const c = r.json();
    expect(c).toMatchObject({ origin: "Mi canal", license: "propio", category: "sports", via: "telegram" });
    const list = (await app.inject({ method: "GET", url: "/v1/admin/clips", headers: h })).json();
    expect(list.clips.map((x: { id: string }) => x.id)).toContain(c.id);
    expect((await app.inject({ method: "DELETE", url: `/v1/admin/clips/${c.id}`, headers: h })).statusCode).toBe(200);
    expect((await app.inject({ method: "DELETE", url: `/v1/admin/clips/${c.id}`, headers: h })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/v1/admin/clips/..%2F..%2Fx`, headers: h })).statusCode).toBe(
      404
    );
  });
});
