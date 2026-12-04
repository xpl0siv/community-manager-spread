import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { fakeFetch, json } from "@cms/publisher-core/testing";
import { FacebookPublisher } from "../src/index.js";

const O = { pageId: "123456", pageAccessToken: "PAGE_TOKEN_SECRET_VALUE_1234" };
let video = "";
beforeAll(async () => {
  video = path.join(await mkdtemp(path.join(os.tmpdir(), "cms-")), "v.mp4");
  await writeFile(video, "x".repeat(50));
});
const input = () => ({
  videoPath: video,
  title: "T",
  description: "D",
  hashtags: ["a1"],
  idempotencyKey: "k",
  sourceUrl: "https://e.com/n"
});
const mk = (r: () => Response) => {
  const f = fakeFetch([["POST https://graph-video.facebook.com/", r]]);
  return { f, p: new FacebookPublisher({ ...O, fetch: f.fetch }) };
};

describe("facebook", () => {
  it("sube el vídeo a la página con el token en cabecera (nunca en la URL)", async () => {
    const { f, p } = mk(() => json({ id: "999" }));
    expect(await p.publish(input())).toEqual({
      status: "PUBLISHED",
      remoteId: "999",
      remoteUrl: "https://www.facebook.com/123456/videos/999"
    });
    const c = f.calls[0]!;
    expect(c.url).toBe("https://graph-video.facebook.com/v21.0/123456/videos");
    expect(c.url).not.toContain("PAGE_TOKEN");
    expect(c.headers.authorization).toBe("Bearer PAGE_TOKEN_SECRET_VALUE_1234");
    const form = c.body as FormData;
    expect(form.get("published")).toBe("true");
    expect(String(form.get("description"))).toContain("Fuente: https://e.com/n");
    expect(form.get("source")).toBeInstanceOf(Blob);
  });
  it("4xx => FAILED sin secretos; 5xx y red => UNKNOWN; archivo ausente => FAILED sin llamar", async () => {
    const r = await mk(() => json({ error: { message: "Invalid token PAGE_TOKEN_SECRET_VALUE_1234" } }, 400)).p.publish(
      input()
    );
    expect(r.status).toBe("FAILED");
    expect(JSON.stringify(r)).not.toContain("PAGE_TOKEN_SECRET");
    expect((await mk(() => json({}, 502)).p.publish(input())).status).toBe("UNKNOWN");
    expect(
      await mk(() => {
        throw new Error(`reset ${O.pageAccessToken}`);
      }).p.publish(input())
    ).toMatchObject({ status: "UNKNOWN" });
    const none = mk(() => json({ id: "1" }));
    expect((await none.p.publish({ ...input(), videoPath: "/no/existe" })).status).toBe("FAILED");
    expect(none.f.calls).toHaveLength(0);
  });
  it("validate, cuenta, estado y borrado", async () => {
    expect(
      (await new FacebookPublisher({ pageId: "x", pageAccessToken: "c", graphVersion: "21" }).validate()).problems
    ).toHaveLength(3);
    const f = fakeFetch([
      ["GET https://graph.facebook.com/v21.0/123456", () => json({ id: "123456", name: "Mi página" })],
      ["GET https://graph.facebook.com/v21.0/999", () => json({ id: "999" })],
      ["DELETE https://graph.facebook.com/v21.0/999", () => json({ success: true })]
    ]);
    const p = new FacebookPublisher({ ...O, fetch: f.fetch });
    expect(await p.getAccountInfo()).toEqual({ id: "123456", name: "Mi página" });
    expect(await p.getPublicationStatus("999")).toBe("PUBLISHED");
    expect(await p.deletePublication("999")).toBe(true);
  });
});
