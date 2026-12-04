import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { fakeFetch, json } from "@cms/publisher-core/testing";
import { YouTubePublisher } from "../src/index.js";

const CREDS = { clientId: "cid", clientSecret: "SECRET_CLIENT_XYZ", refreshToken: "REFRESH_TOKEN_ABC" };
const SESSION = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=SESS";
let video = "";
beforeAll(async () => {
  video = path.join(await mkdtemp(path.join(os.tmpdir(), "cms-")), "v.mp4");
  await writeFile(video, "x".repeat(200));
});
const input = () => ({
  videoPath: video,
  title: "Título",
  description: "Desc",
  hashtags: ["noticias"],
  idempotencyKey: "k",
  sourceUrl: "https://e.com/n"
});
const token: [string, any] = [
  "POST https://oauth2.googleapis.com/token",
  () => json({ access_token: "ACCESS_TOKEN_123", expires_in: 3600 })
];
const init: [string, any] = [
  "POST https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
  () => new Response("", { status: 200, headers: { location: SESSION } })
];
const mk = (routes: any[]) => {
  const f = fakeFetch([token, ...routes]);
  return { f, p: new YouTubePublisher({ ...CREDS, fetch: f.fetch }) };
};

describe("youtube", () => {
  it("renueva el token, inicia la subida reanudable y publica (privado por defecto)", async () => {
    const { f, p } = mk([init, ["PUT " + SESSION, () => json({ id: "vid123" }, 200)]]);
    expect(await p.publish(input())).toEqual({
      status: "PUBLISHED",
      remoteId: "vid123",
      remoteUrl: "https://youtu.be/vid123"
    });
    const tok = f.calls[0]!;
    expect(String(tok.body)).toContain("grant_type=refresh_token");
    const ini = f.calls[1]!;
    expect(ini.headers.authorization).toBe("Bearer ACCESS_TOKEN_123");
    expect(ini.headers["x-upload-content-length"]).toBe("200");
    expect((ini.body as any).status).toMatchObject({ privacyStatus: "private", selfDeclaredMadeForKids: false });
    expect((ini.body as any).snippet.description).toContain("Fuente: https://e.com/n");
  });
  it("sube la miniatura elegida tras publicar; si falla, el vídeo sigue PUBLISHED con un aviso", async () => {
    const thumb = path.join(path.dirname(video), "t.jpg");
    await writeFile(thumb, "jpegbytes");
    const TS = "POST https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=vid123&uploadType=media";
    const ok = mk([init, ["PUT " + SESSION, () => json({ id: "vid123" })], [TS, () => json({ items: [] })]]);
    expect(await ok.p.publish({ ...input(), thumbnailPath: thumb })).toEqual({
      status: "PUBLISHED",
      remoteId: "vid123",
      remoteUrl: "https://youtu.be/vid123"
    });
    const call = ok.f.calls.at(-1)!;
    expect(call.headers["content-type"]).toBe("image/jpeg");
    expect(call.headers.authorization).toBe("Bearer ACCESS_TOKEN_123");
    const bad = mk([
      init,
      ["PUT " + SESSION, () => json({ id: "vid123" })],
      [TS, () => json({ error: { message: "forbidden" } }, 403)]
    ]);
    const r = await bad.p.publish({ ...input(), thumbnailPath: thumb });
    expect(r).toMatchObject({ status: "PUBLISHED", remoteId: "vid123" });
    expect((r as { note?: string }).note).toMatch(/miniatura no se pudo poner.*canal verificado/);
  });
  it("respeta unlisted/public cuando se configura", async () => {
    const f = fakeFetch([token, init, ["PUT " + SESSION, () => json({ id: "v" })]]);
    await new YouTubePublisher({ ...CREDS, privacy: "unlisted", fetch: f.fetch }).publish(input());
    expect((f.calls[1]!.body as any).status.privacyStatus).toBe("unlisted");
  });
  it("fallo antes de subir (init rechazado, sin token, sin archivo) => FAILED y sin secretos", async () => {
    const bad = mk([
      [
        "POST https://www.googleapis.com/upload",
        () => json({ error: { message: "quotaExceeded REFRESH_TOKEN_ABC" } }, 403)
      ]
    ]);
    const r = await bad.p.publish(input());
    expect(r.status).toBe("FAILED");
    expect(JSON.stringify(r)).not.toContain("REFRESH_TOKEN_ABC");
    const noTok = new YouTubePublisher({
      ...CREDS,
      fetch: fakeFetch([["POST https://oauth2.googleapis.com/token", () => json({ error: "invalid_grant" }, 400)]])
        .fetch
    });
    expect((await noTok.publish(input())).status).toBe("FAILED");
    expect((await mk([]).p.publish({ ...input(), videoPath: "/no/existe.mp4" })).status).toBe("FAILED");
  });
  it("fallo ambiguo DURANTE la subida => UNKNOWN con pista para reconciliar (nunca FAILED)", async () => {
    const net = mk([
      init,
      [
        "PUT " + SESSION,
        () => {
          throw new Error("socket hang up");
        }
      ]
    ]);
    const r = await net.p.publish(input());
    expect(r).toMatchObject({ status: "UNKNOWN", hint: `${SESSION}|200` });
    expect((await mk([init, ["PUT " + SESSION, () => json({}, 503)]]).p.publish(input())).status).toBe("UNKNOWN");
    expect(
      (await mk([init, ["PUT " + SESSION, () => json({ error: { message: "bad" } }, 400)]]).p.publish(input())).status
    ).toBe("FAILED");
  });
  it("reconcile: 200 => publicado; 308 => no publicado; 404 (sesión caducada) => UNKNOWN, nunca FAILED; otra cosa => sigue UNKNOWN", async () => {
    const hint = `${SESSION}|200`;
    const run = async (res: () => Response) => {
      const { f, p } = mk([["PUT " + SESSION, res]]);
      const r = await p.reconcile(hint);
      return { r, call: f.calls.at(-1)! };
    };
    const done = await run(() => json({ id: "vid9" }, 200));
    expect(done.r).toMatchObject({ status: "PUBLISHED", remoteId: "vid9" });
    expect(done.call.headers["content-range"]).toBe("bytes */200");
    expect((await run(() => new Response("", { status: 308, headers: { range: "bytes=0-99" } }))).r.status).toBe(
      "FAILED"
    );
    expect((await run(() => json({}, 404))).r.status).toBe("UNKNOWN");
    expect((await run(() => json({}, 503))).r.status).toBe("UNKNOWN");
    expect((await mk([]).p.reconcile("mal")).status).toBe("UNKNOWN");
  });
  it("validate, getAccountInfo con y sin permiso, estado y borrado", async () => {
    expect(
      (await new YouTubePublisher({ clientId: "", clientSecret: "", refreshToken: "" }).validate()).problems
    ).toHaveLength(1);
    expect((await new YouTubePublisher({ ...CREDS, privacy: "x" as never }).validate()).ok).toBe(false);
    const ok = mk([
      [
        "GET https://www.googleapis.com/youtube/v3/channels",
        () => json({ items: [{ id: "UC1", snippet: { title: "Mi canal" } }] })
      ]
    ]);
    expect(await ok.p.getAccountInfo()).toEqual({ id: "UC1", name: "Mi canal" });
    const noPerm = mk([["GET https://www.googleapis.com/youtube/v3/channels", () => json({ error: {} }, 403)]]);
    expect((await noPerm.p.getAccountInfo()).id).toBe("desconocido");
    const st = mk([
      ["GET https://www.googleapis.com/youtube/v3/videos", () => json({ items: [{ id: "v" }] })],
      ["DELETE https://www.googleapis.com/youtube/v3/videos", () => new Response(null, { status: 204 })]
    ]);
    expect(await st.p.getPublicationStatus("v")).toBe("PUBLISHED");
    expect(await st.p.deletePublication("v")).toBe(true);
  });
});
