import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { fakeFetch, json } from "@cms/publisher-core/testing";
import { XPublisher } from "../src/index.js";

const O = {
  clientId: "cid",
  clientSecret: "X_CLIENT_SECRET_VALUE",
  refreshToken: "X_REFRESH_OLD",
  sleep: async () => undefined
};
const API = "https://api.x.com";
let video = "";
beforeAll(async () => {
  video = path.join(await mkdtemp(path.join(os.tmpdir(), "cms-")), "v.mp4");
  await writeFile(video, "x".repeat(100));
});
const input = () => ({
  videoPath: video,
  title: "Título de prueba",
  description: "",
  hashtags: ["a1", "b2", "c3"],
  idempotencyKey: "k",
  sourceUrl: "https://e.com/n"
});
const flow = (over: Record<string, () => Response> = {}) =>
  fakeFetch([
    [
      `POST ${API}/2/oauth2/token`,
      over.token ?? (() => json({ access_token: "X_ACCESS", refresh_token: "X_REFRESH_NEW" }))
    ],
    [`POST ${API}/2/media/upload/initialize`, over.init ?? (() => json({ data: { id: "M1" } }))],
    [`POST ${API}/2/media/upload/M1/append`, over.append ?? (() => new Response(null, { status: 204 }))],
    [
      `POST ${API}/2/media/upload/M1/finalize`,
      over.fin ?? (() => json({ data: { processing_info: { state: "in_progress", check_after_secs: 1 } } }))
    ],
    [
      `GET ${API}/2/media/upload?command=STATUS`,
      over.status ?? (() => json({ data: { processing_info: { state: "succeeded" } } }))
    ],
    [`POST ${API}/2/tweets`, over.tweet ?? (() => json({ data: { id: "T1" } }, 201))]
  ]);
const mk = (f: ReturnType<typeof flow>, extra = {}) => new XPublisher({ ...O, fetch: f.fetch, ...extra });

describe("x", () => {
  it("renueva el token con Basic y guarda el nuevo refresh token; sube por trozos, espera el procesado y tuitea", async () => {
    const f = flow();
    const rot: Record<string, string>[] = [];
    const r = await mk(f, {
      onRotate: (p: Record<string, string>) => {
        rot.push(p);
      }
    }).publish(input());
    expect(r).toEqual({ status: "PUBLISHED", remoteId: "T1", remoteUrl: "https://x.com/i/status/T1" });
    expect(rot).toEqual([{ refreshToken: "X_REFRESH_NEW" }]);
    const tok = f.calls[0]!;
    expect(tok.headers.authorization).toBe(`Basic ${Buffer.from("cid:X_CLIENT_SECRET_VALUE").toString("base64")}`);
    expect(f.calls[1]!.body as any).toMatchObject({
      media_type: "video/mp4",
      media_category: "tweet_video",
      total_bytes: 100
    });
    const tw = f.calls.at(-1)!.body as any;
    expect(tw.media.media_ids).toEqual(["M1"]);
    expect(tw.text.length).toBeLessThanOrEqual(280);
    expect(tw.text).toContain("https://e.com/n");
  });
  it("antes de tuitear todo es FAILED; al tuitear, ambiguo => UNKNOWN; 4xx => FAILED sin secretos", async () => {
    expect((await mk(flow({ token: () => json({ error: "invalid_request" }, 400) })).publish(input())).status).toBe(
      "FAILED"
    );
    expect((await mk(flow({ init: () => json({ detail: "forbidden" }, 403) })).publish(input())).status).toBe("FAILED");
    expect((await mk(flow({ append: () => json({}, 500) })).publish(input())).status).toBe("FAILED");
    expect(
      (await mk(flow({ status: () => json({ data: { processing_info: { state: "failed" } } }) })).publish(input()))
        .status
    ).toBe("FAILED");
    expect((await mk(flow({ tweet: () => json({}, 503) })).publish(input())).status).toBe("UNKNOWN");
    expect(
      (
        await mk(
          flow({
            tweet: () => {
              throw new Error("reset");
            }
          })
        ).publish(input())
      ).status
    ).toBe("UNKNOWN");
    const r = await mk(flow({ tweet: () => json({ detail: "dup X_REFRESH_NEW X_CLIENT_SECRET_VALUE" }, 403) })).publish(
      input()
    );
    expect(r.status).toBe("FAILED");
    expect(JSON.stringify(r)).not.toMatch(/X_CLIENT_SECRET|X_REFRESH/);
  });
  it("cuenta, estado, borrado y validación", async () => {
    const f = fakeFetch([
      [`POST ${API}/2/oauth2/token`, () => json({ access_token: "A" })],
      [`GET ${API}/2/users/me`, () => json({ data: { id: "1", username: "usuario" } })],
      [`GET ${API}/2/tweets/T1`, () => json({ data: { id: "T1" } })],
      [`DELETE ${API}/2/tweets/T1`, () => json({ data: { deleted: true } })]
    ]);
    const p = mk({ fetch: f.fetch } as never, {});
    const q = new XPublisher({ ...O, fetch: f.fetch });
    expect(await q.getAccountInfo()).toEqual({ id: "1", name: "usuario" });
    expect(await q.getPublicationStatus("T1")).toBe("PUBLISHED");
    expect(await q.deletePublication("T1")).toBe(true);
    expect((await new XPublisher({ clientId: "", refreshToken: "" }).validate()).ok).toBe(false);
    void p;
  });
});
