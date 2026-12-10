import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { clipQuery, clipToGif, downloadClip, fetchClip, searchClips, type ClipCandidate } from "../src/clips.js";

const dir = mkdtempSync(path.join(os.tmpdir(), "clips-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const lookup = async () => ["93.184.216.34"];
const mp4 = path.join(dir, "src.mp4");
execFileSync("ffmpeg", [
  "-v",
  "error",
  "-y",
  "-f",
  "lavfi",
  "-i",
  "testsrc=size=640x360:rate=24:duration=6",
  "-pix_fmt",
  "yuv420p",
  mp4
]);
const mp4Bytes = readFileSync(mp4);

const pixabayJson = {
  hits: [
    {
      id: 1,
      pageURL: "https://pixabay.com/videos/x-1/",
      user: "autor",
      duration: 10,
      videos: { tiny: { url: "https://cdn.pixabay.com/video/a.mp4", width: 640, height: 360, size: 1000 } }
    }
  ]
};
const fakeFetch = (async (u: URL | string) => {
  const url = String(u);
  if (url.startsWith("https://pixabay.com/api/videos/")) return Response.json(pixabayJson);
  if (url.startsWith("https://cdn.pixabay.com/"))
    return new Response(mp4Bytes, { headers: { "content-length": String(mp4Bytes.length) } });
  return new Response("no", { status: 404 });
}) as typeof fetch;

describe("clips", () => {
  it("solo usa la versión «tiny» de Pixabay: ignora small/medium/large y descarta los que no la tienen", async () => {
    const f = (async () =>
      Response.json({
        hits: [
          {
            id: 1,
            duration: 10,
            videos: {
              tiny: { url: "https://cdn.pixabay.com/t.mp4", width: 640, height: 360, size: 1 },
              small: { url: "https://cdn.pixabay.com/s.mp4", width: 1920, height: 1080, size: 9 }
            }
          },
          {
            id: 2,
            duration: 10,
            videos: { small: { url: "https://cdn.pixabay.com/s2.mp4", width: 1920, height: 1080, size: 9 } }
          }
        ]
      })) as unknown as typeof fetch;
    const { searchPixabayVideos } = await import("../src/clips.js");
    const r = await searchPixabayVideos("city", { fetch: f, pixabayKey: "k" });
    expect(r.map((c) => c.url)).toEqual(["https://cdn.pixabay.com/t.mp4"]);
  });
  it("consultas cerradas por categoría, no del texto", () => {
    expect(clipQuery("sports", 0)).toBe("stadium lights");
    expect(clipQuery("categoria-rara", 1)).toBe("city skyline");
  });
  it("sin clave de Pixabay ni categoría de ciencia no hay candidatos", async () => {
    expect(await searchClips("sports", 0, { fetch: fakeFetch, lookup })).toEqual([]);
  });
  it("busca, descarga y convierte a MP4 cuadrado sin audio", async () => {
    const r = await fetchClip({ category: "sports", seed: "abc", dir, pixabayKey: "k", fetch: fakeFetch, lookup });
    expect(r?.credit).toContain("Pixabay");
    expect(r?.record.provider).toBe("pixabay");
    expect(r!.path).toMatch(/\.mp4$/);
    expect(readFileSync(r!.path).subarray(4, 8).toString("latin1")).toBe("ftyp");
    expect(statSync(r!.path).size).toBeLessThan(20 * 1024 * 1024);
  });
  it("rechaza hosts ajenos, archivos que no son MP4 y tamaños excesivos", async () => {
    const base: ClipCandidate = {
      provider: "pixabay",
      id: "1",
      url: "https://evil.example/a.mp4",
      pageUrl: "",
      width: 1,
      height: 1,
      duration: 8
    };
    await expect(downloadClip(base, path.join(dir, "x"), { fetch: fakeFetch, lookup })).rejects.toThrow(/proveedor/);
    const bad = { ...base, url: "https://cdn.pixabay.com/video/a.mp4" };
    const notMp4 = (async () => new Response("<html>")) as typeof fetch;
    await expect(downloadClip(bad, path.join(dir, "y"), { fetch: notMp4, lookup })).rejects.toThrow(/MP4/);
    await expect(downloadClip(bad, path.join(dir, "z"), { fetch: fakeFetch, lookup, maxBytes: 100 })).rejects.toThrow(
      /grande/
    );
    await expect(
      downloadClip({ ...bad, url: "http://cdn.pixabay.com/a.mp4" }, path.join(dir, "w"), { fetch: fakeFetch, lookup })
    ).rejects.toThrow();
  });
  it("clipToGif recorta a cuadrado y limita la duración", async () => {
    const g = path.join(dir, "o.gif");
    await clipToGif(mp4, g, { seconds: 2, size: 200 });
    const out = execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=width,height:format=duration",
      "-of",
      "csv=p=0",
      g
    ]).toString();
    expect(out).toContain("200,200");
  });
});

describe("biblioteca de clips autorizados", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "cliplib-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  it("prefiere la categoría exacta, cae en «any», cita el origen y no admite basura", async () => {
    const { addLibraryClip, pickLibraryClip, listLibrary, ClipLibraryError } = await import("../src/cliplib.js");
    const data = readFileSync(mp4);
    await expect(addLibraryClip(root, data, { origin: "x", license: "propio", via: "panel" })).rejects.toBeInstanceOf(
      ClipLibraryError
    );
    await expect(
      addLibraryClip(root, data, { origin: "Mi canal", license: "otra", via: "panel" })
    ).rejects.toMatchObject({ code: "license_required" });
    await expect(
      addLibraryClip(root, Buffer.from("no soy un vídeo".repeat(5)), {
        origin: "Mi canal",
        license: "propio",
        via: "panel"
      })
    ).rejects.toMatchObject({ code: "unsupported" });
    const any = await addLibraryClip(root, data, { origin: "Mi canal", license: "propio", via: "panel" });
    expect(any.category).toBe("any");
    expect((await pickLibraryClip(root, "science", "s"))?.credit).toBe("Vídeo: Mi canal");
    const other = Buffer.concat([data, Buffer.alloc(8)]);
    const sp = await addLibraryClip(root, other, {
      origin: "Ana (CC BY)",
      license: "cc-by",
      category: "sports",
      via: "telegram"
    });
    expect((await pickLibraryClip(root, "sports", "s"))?.record).toMatchObject({
      provider: "biblioteca",
      license: "cc-by"
    });
    expect((await listLibrary(root)).map((c) => c.id).sort()).toEqual([any.id, sp.id].sort());
  });
});
