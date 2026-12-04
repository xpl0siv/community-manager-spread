import { describe, expect, it } from "vitest";
import { fakeFetch, json } from "@cms/publisher-core/testing";
import { InstagramPublisher } from "../src/index.js";

const O = { igUserId: "1789", accessToken: "IG_TOKEN_SECRET_VALUE_123456", sleep: async () => undefined };
const input = (over = {}) => ({
  videoPath: "/x.mp4",
  title: "T",
  description: "D",
  hashtags: [],
  idempotencyKey: "k",
  sourceUrl: "https://e.com/n",
  publicUrl: "https://cdn.example.com/v.mp4",
  ...over
});
const base = "https://graph.facebook.com/v21.0";
const flow = (status: () => Response, commit: () => Response) =>
  fakeFetch([
    [`POST ${base}/1789/media_publish`, commit],
    [`POST ${base}/1789/media`, () => json({ id: "C1" })],
    [`GET ${base}/C1`, status]
  ]);

describe("instagram", () => {
  it("exige URL pública HTTPS (no publica si falta) y la declara", async () => {
    const f = fakeFetch([]);
    const p = new InstagramPublisher({ ...O, fetch: f.fetch });
    expect(p.needsPublicUrl).toBe(true);
    expect((await p.publish(input({ publicUrl: undefined }))).status).toBe("FAILED");
    expect((await p.publish(input({ publicUrl: "http://x/v.mp4" }))).status).toBe("FAILED");
    expect(f.calls).toHaveLength(0);
  });
  it("crea el contenedor REELS, espera FINISHED y publica", async () => {
    let n = 0;
    const f = flow(
      () => json({ status_code: ++n < 3 ? "IN_PROGRESS" : "FINISHED" }),
      () => json({ id: "M9" })
    );
    const r = await new InstagramPublisher({ ...O, fetch: f.fetch }).publish(input());
    expect(r).toEqual({ status: "PUBLISHED", remoteId: "M9" });
    const create = f.calls.find((c) => c.url.endsWith("/1789/media"))!;
    expect(String(create.body)).toContain("media_type=REELS");
    expect(String(create.body)).toContain("video_url=https%3A%2F%2Fcdn.example.com%2Fv.mp4");
    expect(create.headers.authorization).toBe("Bearer IG_TOKEN_SECRET_VALUE_123456");
    expect(f.calls.filter((c) => c.method === "GET")).toHaveLength(3);
  });
  it("antes de publicar todo fallo es FAILED (ERROR, contenedor rechazado, tiempo agotado)", async () => {
    expect(
      (
        await new InstagramPublisher({
          ...O,
          fetch: flow(
            () => json({ status_code: "ERROR" }),
            () => json({})
          ).fetch
        }).publish(input())
      ).status
    ).toBe("FAILED");
    const bad = fakeFetch([
      [`POST ${base}/1789/media`, () => json({ error: { message: "bad IG_TOKEN_SECRET_VALUE_123456" } }, 400)]
    ]);
    const r = await new InstagramPublisher({ ...O, fetch: bad.fetch }).publish(input());
    expect(r.status).toBe("FAILED");
    expect(JSON.stringify(r)).not.toContain("SECRET");
    expect(
      (
        await new InstagramPublisher({
          ...O,
          maxPolls: 2,
          fetch: flow(
            () => json({ status_code: "IN_PROGRESS" }),
            () => json({})
          ).fetch
        }).publish(input())
      ).status
    ).toBe("FAILED");
  });
  it("fallo ambiguo AL PUBLICAR => UNKNOWN con el contenedor como pista; reconcile lo resuelve", async () => {
    const f = flow(
      () => json({ status_code: "FINISHED" }),
      () => json({}, 500)
    );
    const r = await new InstagramPublisher({ ...O, fetch: f.fetch }).publish(input());
    expect(r).toMatchObject({ status: "UNKNOWN", hint: "C1" });
    const rec = (code: string, commit = () => json({ id: "M2" })) =>
      new InstagramPublisher({ ...O, fetch: flow(() => json({ status_code: code }), commit).fetch }).reconcile("C1");
    expect(await rec("PUBLISHED")).toEqual({ status: "PUBLISHED", remoteId: "C1" });
    expect(await rec("FINISHED")).toEqual({ status: "PUBLISHED", remoteId: "M2" });
    expect((await rec("EXPIRED")).status).toBe("FAILED");
    expect((await rec("IN_PROGRESS")).status).toBe("UNKNOWN");
  });
  it("validate", async () => {
    expect((await new InstagramPublisher({ igUserId: "x", accessToken: "c" }).validate()).problems).toHaveLength(2);
  });
});
