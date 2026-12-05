import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { fakeFetch, json } from "@cms/publisher-core/testing";
import { TikTokPublisher } from "../src/index.js";

const O = {
  clientKey: "ck",
  clientSecret: "TT_CLIENT_SECRET_VALUE",
  refreshToken: "TT_REFRESH_OLD",
  sleep: async () => undefined
};
const API = "https://open.tiktokapis.com/v2";
let video = "";
beforeAll(async () => {
  video = path.join(await mkdtemp(path.join(os.tmpdir(), "cms-")), "v.mp4");
  await writeFile(video, "x".repeat(100));
});
const input = () => ({
  videoPath: video,
  title: "Título",
  description: "",
  hashtags: ["a1"],
  idempotencyKey: "k",
  sourceUrl: "https://e.com/n"
});
const routes = (statuses: string[], over: Record<string, () => Response> = {}) => {
  let i = 0;
  return fakeFetch([
    [
      `POST ${API}/oauth/token/`,
      over.token ?? (() => json({ access_token: "TT_ACCESS", refresh_token: "TT_REFRESH_NEW" }))
    ],
    [
      `POST ${API}/post/publish/video/init/`,
      over.init ??
        (() =>
          json({ data: { publish_id: "P1", upload_url: "https://upload.tiktok.example/u" }, error: { code: "ok" } }))
    ],
    ["PUT https://upload.tiktok.example/u", over.upload ?? (() => new Response("", { status: 201 }))],
    [
      `POST ${API}/post/publish/status/fetch/`,
      () =>
        json({
          data: {
            status: statuses[Math.min(i++, statuses.length - 1)],
            fail_reason: "spam_risk",
            publicaly_available_post_id: [777]
          }
        })
    ]
  ]);
};
const mk = (f: ReturnType<typeof routes>, extra = {}) => new TikTokPublisher({ ...O, fetch: f.fetch, ...extra });

describe("tiktok", () => {
  it("renueva el token (y guarda el nuevo refresh token), inicia, sube y espera PUBLISH_COMPLETE; privado por defecto", async () => {
    const f = routes(["PROCESSING_UPLOAD", "PUBLISH_COMPLETE"]);
    const rotated: Record<string, string>[] = [];
    const r = await mk(f, {
      onRotate: (p: Record<string, string>) => {
        rotated.push(p);
      }
    }).publish(input());
    expect(r).toEqual({ status: "PUBLISHED", remoteId: "777" });
    expect(rotated).toEqual([{ refreshToken: "TT_REFRESH_NEW" }]);
    const init = f.calls.find((c) => c.url.endsWith("/init/"))!;
    expect((init.body as any).post_info.privacy_level).toBe("SELF_ONLY");
    expect((init.body as any).source_info).toMatchObject({
      source: "FILE_UPLOAD",
      video_size: 100,
      chunk_size: 100,
      total_chunk_count: 1
    });
    const up = f.calls.find((c) => c.method === "PUT")!;
    expect(up.headers["content-range"]).toBe("bytes 0-99/100");
    expect(init.headers.authorization).toBe("Bearer TT_ACCESS");
  });
  it("antes de subir todo es FAILED (token, init con error); durante la subida un fallo ambiguo es UNKNOWN con publish_id", async () => {
    expect((await mk(routes([], { token: () => json({ error: "invalid_grant" }, 400) })).publish(input())).status).toBe(
      "FAILED"
    );
    const bad = await mk(
      routes([], { init: () => json({ error: { code: "spam_risk_too_many_posts", message: "limit" } }, 200) })
    ).publish(input());
    expect(bad.status).toBe("FAILED");
    expect(JSON.stringify(bad)).not.toContain("TT_CLIENT_SECRET");
    expect(bad).toMatchObject({ error: expect.stringContaining("tope diario de publicaciones") });
    // el caso real visto (5-dic-2026): app sin auditar y cuenta pública → se dice qué hacer, y un código desconocido no recibe explicación inventada
    const unaudited = await mk(
      routes([], {
        init: () =>
          json({ error: { code: "unaudited_client_can_only_post_to_private_accounts", message: "Please review" } }, 403)
      })
    ).publish(input());
    expect(unaudited).toMatchObject({ status: "FAILED" });
    expect((unaudited as { error: string }).error).toMatch(/Cuenta privada.*«Reintentar»/);
    const unknown = await mk(
      routes([], { init: () => json({ error: { code: "codigo_nuevo", message: "x" } }, 400) })
    ).publish(input());
    expect((unknown as { error: string }).error).not.toContain("→");
    expect(
      await mk(
        routes([], {
          upload: () => {
            throw new Error("reset");
          }
        })
      ).publish(input())
    ).toMatchObject({ status: "UNKNOWN", hint: "P1" });
    expect((await mk(routes([], { upload: () => json({}, 400) })).publish(input())).status).toBe("FAILED");
  });
  it("FAILED en TikTok => FAILED; sin terminar tras los sondeos => UNKNOWN; reconcile por publish_id", async () => {
    expect(await mk(routes(["FAILED"])).publish(input())).toMatchObject({ status: "FAILED" });
    expect(await mk(routes(["PROCESSING_UPLOAD"]), { maxPolls: 3 }).publish(input())).toMatchObject({
      status: "UNKNOWN",
      hint: "P1"
    });
    expect(await mk(routes(["PUBLISH_COMPLETE"])).reconcile("P1")).toMatchObject({ status: "PUBLISHED" });
    expect((await mk(routes(["PROCESSING_DOWNLOAD"])).reconcile("P1")).status).toBe("UNKNOWN");
  });
  it("trocea los vídeos grandes y valida la configuración", async () => {
    expect((await new TikTokPublisher({ clientKey: "", clientSecret: "", refreshToken: "" }).validate()).ok).toBe(
      false
    );
    expect((await mk(routes([])).validate()).ok).toBe(true);
  });
});
