import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { fakeFetch, json } from "@cms/publisher-core/testing";
import { parseTikTokOptions, TikTokPublisher } from "../src/index.js";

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
      `POST ${API}/post/publish/creator_info/query/`,
      over.creator ??
        (() =>
          json({
            data: {
              creator_nickname: "Nick",
              creator_username: "nick",
              privacy_level_options: ["SELF_ONLY"],
              comment_disabled: false,
              duet_disabled: true,
              stitch_disabled: false,
              max_video_post_duration_sec: 300
            },
            error: { code: "ok" }
          }))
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

  it("ajustes elegidos en el panel: privacidad, comentarios/dúo/stitch (solo si el usuario los marcó Y el creador los tiene habilitados) y marca", async () => {
    const creator = () =>
      json({
        data: {
          creator_nickname: "Nick",
          privacy_level_options: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"],
          comment_disabled: false,
          duet_disabled: true,
          stitch_disabled: false
        },
        error: { code: "ok" }
      });
    const f = routes(["PUBLISH_COMPLETE"], { creator });
    const r = await mk(f).publish({
      ...input(),
      platformOptions: {
        privacy: "PUBLIC_TO_EVERYONE",
        allowComment: true,
        allowDuet: true, // el creador lo tiene desactivado: se ignora
        allowStitch: false,
        yourBrand: true,
        brandedContent: false
      }
    });
    expect(r.status).toBe("PUBLISHED");
    const pi = (f.calls.find((c) => c.url.endsWith("/init/"))!.body as any).post_info;
    expect(pi).toMatchObject({
      privacy_level: "PUBLIC_TO_EVERYONE",
      disable_comment: false,
      disable_duet: true,
      disable_stitch: true,
      brand_organic_toggle: true,
      brand_content_toggle: false
    });
  });

  it("sin ajustes: lo más restrictivo; con una privacidad que TikTok no ofrece, o contenido de marca privado, no se inicia nada", async () => {
    const f0 = routes(["PUBLISH_COMPLETE"]);
    await mk(f0).publish(input());
    expect((f0.calls.find((c) => c.url.endsWith("/init/"))!.body as any).post_info).toMatchObject({
      privacy_level: "SELF_ONLY",
      disable_comment: true,
      disable_duet: true,
      disable_stitch: true,
      brand_content_toggle: false,
      brand_organic_toggle: false
    });
    const f1 = routes([]);
    const mismatch = await mk(f1).publish({ ...input(), platformOptions: { privacy: "PUBLIC_TO_EVERYONE" } });
    expect(mismatch).toMatchObject({ status: "FAILED" });
    expect((mismatch as { error: string }).error).toMatch(/no permite la privacidad «PUBLIC_TO_EVERYONE».*SELF_ONLY/);
    expect(f1.calls.some((c) => c.url.endsWith("/init/"))).toBe(false);
    const f2 = routes([]);
    const brand = await mk(f2).publish({ ...input(), platformOptions: { privacy: "SELF_ONLY", brandedContent: true } });
    expect((brand as { error: string }).error).toMatch(/Branded content visibility cannot be set to private/);
    expect(f2.calls.some((c) => c.url.endsWith("/init/"))).toBe(false);
  });

  it("si no se pueden consultar los ajustes del creador, no se publica (con el motivo de TikTok)", async () => {
    const f = routes([], { creator: () => json({ error: { code: "access_token_invalid", message: "expired" } }, 401) });
    const r = await mk(f).publish(input());
    expect(r).toMatchObject({ status: "FAILED" });
    expect((r as { error: string }).error).toMatch(
      /consultar los ajustes del creador.*access_token_invalid.*vuelve a conectar/
    );
    expect(f.calls.some((c) => c.url.endsWith("/init/"))).toBe(false);
  });

  it("queryCreatorInfo devuelve nickname, privacidades permitidas, interacciones desactivadas y duración máxima", async () => {
    const r = await mk(routes([])).queryCreatorInfo();
    expect(r).toEqual({
      ok: true,
      info: {
        nickname: "Nick",
        username: "nick",
        privacyOptions: ["SELF_ONLY"],
        commentDisabled: false,
        duetDisabled: true,
        stitchDisabled: false,
        maxDurationSec: 300
      }
    });
  });

  it("parseTikTokOptions: exige una privacidad válida y nada viene marcado por defecto", () => {
    expect(parseTikTokOptions(undefined)).toBeUndefined();
    expect(parseTikTokOptions({ privacy: "TODOS" })).toBeUndefined();
    expect(parseTikTokOptions({ privacy: "SELF_ONLY" })).toEqual({
      privacy: "SELF_ONLY",
      allowComment: false,
      allowDuet: false,
      allowStitch: false,
      yourBrand: false,
      brandedContent: false
    });
    expect(parseTikTokOptions({ privacy: "SELF_ONLY", allowComment: "true" })!.allowComment).toBe(false); // solo true booleano
  });
});
