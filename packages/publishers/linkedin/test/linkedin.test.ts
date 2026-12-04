import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { fakeFetch, json } from "@cms/publisher-core/testing";
import { LinkedInPublisher } from "../src/index.js";

const O = { accessToken: "LI_ACCESS_TOKEN_SECRET_123", authorUrn: "urn:li:person:abc123" };
let video = "";
beforeAll(async () => {
  video = path.join(await mkdtemp(path.join(os.tmpdir(), "cms-")), "v.mp4");
  await writeFile(video, "x".repeat(10));
});
const input = () => ({
  videoPath: video,
  title: "T",
  description: "D",
  hashtags: ["a1"],
  idempotencyKey: "k",
  sourceUrl: "https://e.com/n"
});
const flow = (over: Record<string, () => Response> = {}) =>
  fakeFetch([
    [
      "POST https://api.linkedin.com/rest/videos?action=initializeUpload",
      over.init ??
        (() =>
          json({
            value: {
              video: "urn:li:video:V1",
              uploadToken: "tok",
              uploadInstructions: [{ uploadUrl: "https://upload.li.example/1", firstByte: 0, lastByte: 9 }]
            }
          }))
    ],
    [
      "PUT https://upload.li.example/1",
      over.put ?? (() => new Response("", { status: 200, headers: { etag: '"E1"' } }))
    ],
    ["POST https://api.linkedin.com/rest/videos?action=finalizeUpload", over.fin ?? (() => json({}))],
    [
      "POST https://api.linkedin.com/rest/posts",
      over.post ?? (() => new Response("", { status: 201, headers: { "x-restli-id": "urn:li:share:S1" } }))
    ]
  ]);
const run = (f: ReturnType<typeof flow>) => new LinkedInPublisher({ ...O, fetch: f.fetch }).publish(input());

describe("linkedin", () => {
  it("registra, sube, finaliza y publica con las cabeceras de versión", async () => {
    const f = flow();
    expect(await run(f)).toEqual({
      status: "PUBLISHED",
      remoteId: "urn:li:share:S1",
      remoteUrl: "https://www.linkedin.com/feed/update/urn:li:share:S1"
    });
    const init = f.calls[0]!;
    expect(init.headers["linkedin-version"]).toBe("202411");
    expect(init.headers["x-restli-protocol-version"]).toBe("2.0.0");
    expect((init.body as any).initializeUploadRequest).toMatchObject({ owner: O.authorUrn, fileSizeBytes: 10 });
    expect((f.calls[2]!.body as any).finalizeUploadRequest).toMatchObject({
      video: "urn:li:video:V1",
      uploadedPartIds: ["E1"]
    });
    const post = f.calls[3]!.body as any;
    expect(post).toMatchObject({
      author: O.authorUrn,
      lifecycleState: "PUBLISHED",
      content: { media: { id: "urn:li:video:V1" } }
    });
    expect(post.commentary).toContain("Fuente: https://e.com/n");
  });
  it("antes de crear la publicación todo es FAILED; al crearla, ambiguo => UNKNOWN; 4xx => FAILED sin secretos", async () => {
    expect((await run(flow({ init: () => json({ message: "x" }, 403) }))).status).toBe("FAILED");
    expect((await run(flow({ put: () => new Response("", { status: 200 }) }))).status).toBe("FAILED"); // sin ETag
    expect((await run(flow({ fin: () => json({}, 500) }))).status).toBe("FAILED");
    expect((await run(flow({ post: () => json({}, 503) }))).status).toBe("UNKNOWN");
    expect(
      (
        await run(
          flow({
            post: () => {
              throw new Error("reset");
            }
          })
        )
      ).status
    ).toBe("UNKNOWN");
    const r = await run(flow({ post: () => json({ message: "denied LI_ACCESS_TOKEN_SECRET_123" }, 422) }));
    expect(r.status).toBe("FAILED");
    expect(JSON.stringify(r)).not.toContain("LI_ACCESS_TOKEN_SECRET");
  });
  it("validate exige un URN válido", async () => {
    expect((await new LinkedInPublisher({ accessToken: "c", authorUrn: "persona" }).validate()).problems).toHaveLength(
      2
    );
    expect((await new LinkedInPublisher({ ...O, version: "2024" }).validate()).ok).toBe(false);
    expect((await new LinkedInPublisher(O).validate()).ok).toBe(true);
  });
});
