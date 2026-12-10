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
  it("consultas cerradas por categoría, no del texto", () => {
    expect(clipQuery("sports", 0)).toBe("stadium lights");
    expect(clipQuery("categoria-rara", 1)).toBe("city skyline");
  });
  it("sin clave de Pixabay ni categoría de ciencia no hay candidatos", async () => {
    expect(await searchClips("sports", 0, { fetch: fakeFetch, lookup })).toEqual([]);
  });
  it("busca, descarga y convierte a GIF en bucle", async () => {
    const r = await fetchClip({ category: "sports", seed: "abc", dir, pixabayKey: "k", fetch: fakeFetch, lookup });
    expect(r?.credit).toContain("Pixabay");
    expect(r?.record.provider).toBe("pixabay");
    const head = readFileSync(r!.path).subarray(0, 6).toString("latin1");
    expect(head).toBe("GIF89a");
    expect(statSync(r!.path).size).toBeLessThan(12 * 1024 * 1024);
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
