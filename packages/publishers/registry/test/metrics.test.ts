import { describe, expect, it } from "vitest";
import { fakeFetch, json } from "@cms/publisher-core/testing";
import { curveFromBuckets, metricNum } from "@cms/publisher-core";
import { YouTubePublisher } from "@cms/publisher-youtube";
import { FacebookPublisher } from "@cms/publisher-facebook";
import { InstagramPublisher } from "@cms/publisher-instagram";
import { TikTokPublisher } from "@cms/publisher-tiktok";

// Respuestas simuladas con la forma documentada de cada API (V-276): ninguna llamada real.
describe("getMetrics: métricas de audiencia por red", () => {
  it("curveFromBuckets acepta % u objetos con claves numéricas y rechaza datos incompletos", () => {
    expect(curveFromBuckets({ "1": 80, "0": 100 })).toEqual([
      { at: 0, ratio: 1 },
      { at: 0.5, ratio: 0.8 }
    ]);
    expect(curveFromBuckets([1, 0.5])?.[1]).toEqual({ at: 0.5, ratio: 0.5 });
    expect(curveFromBuckets([1, null])).toBeUndefined();
    expect(metricNum("12")).toBe(12);
    expect(metricNum("x")).toBeUndefined();
  });

  it("YouTube: totales + curva audienceWatchRatio de un solo vídeo, token en cabecera", async () => {
    const f = fakeFetch([
      ["POST https://oauth2.googleapis.com/token", () => json({ access_token: "ACC_123", expires_in: 3600 })],
      [
        /GET https:\/\/youtubeanalytics\.googleapis\.com\/v2\/reports\?.*dimensions=elapsedVideoTimeRatio/,
        () =>
          json({
            columnHeaders: [{ name: "elapsedVideoTimeRatio" }, { name: "audienceWatchRatio" }],
            rows: [
              [0.5, 0.6],
              [0.01, 1.1]
            ]
          })
      ],
      [
        /GET https:\/\/youtubeanalytics\.googleapis\.com\/v2\/reports\?/,
        () =>
          json({
            columnHeaders: ["views", "averageViewDuration", "likes", "comments", "shares"].map((name) => ({ name })),
            rows: [[120, 21, 7, 2, 1]]
          })
      ]
    ]);
    const p = new YouTubePublisher({ clientId: "c", clientSecret: "S", refreshToken: "R", fetch: f.fetch });
    const m = await p.getMetrics("VID123", new Date("2026-12-01T10:00:00Z"));
    expect(m).toMatchObject({ views: 120, avgViewSec: 21, likes: 7, comments: 2, shares: 1 });
    expect(m.retention).toEqual([
      { at: 0.01, ratio: 1.1 },
      { at: 0.5, ratio: 0.6 }
    ]);
    const q = f.calls.filter((c) => c.url.includes("youtubeanalytics"));
    expect(q.every((c) => c.url.includes("filters=video%3D%3DVID123") && c.url.includes("startDate=2026-12-01"))).toBe(
      true
    );
    expect(q[0]!.headers.authorization).toBe("Bearer ACC_123");
  });

  it("YouTube: un 403 se explica como permiso que falta (sin datos inventados)", async () => {
    const f = fakeFetch([
      ["POST https://oauth2.googleapis.com/token", () => json({ access_token: "A", expires_in: 3600 })],
      [/youtubeanalytics/, () => json({ error: { message: "insufficient" } }, 403)]
    ]);
    const p = new YouTubePublisher({ clientId: "c", clientSecret: "S", refreshToken: "R", fetch: f.fetch });
    await expect(p.getMetrics("V")).rejects.toThrow(/yt-analytics\.readonly/);
  });

  it("Facebook: tiempo medio en ms → s y curva de 40 tramos en %", async () => {
    const graph = Object.fromEntries(Array.from({ length: 40 }, (_, k) => [String(k), 100 - k * 2]));
    const f = fakeFetch([
      [
        /GET https:\/\/graph\.facebook\.com\/v21\.0\/777\/video_insights\?/,
        () =>
          json({
            data: [
              { name: "total_video_views", values: [{ value: 300 }] },
              { name: "total_video_avg_time_watched", values: [{ value: 8500 }] },
              { name: "total_video_retention_graph", values: [{ value: graph }] }
            ]
          })
      ]
    ]);
    const p = new FacebookPublisher({ pageId: "1", pageAccessToken: "PAGE_TOKEN_SECRET_VALUE_1234", fetch: f.fetch });
    const m = await p.getMetrics("777");
    expect(m.views).toBe(300);
    expect(m.avgViewSec).toBe(8.5);
    expect(m.retention).toHaveLength(40);
    expect(m.retention![1]).toEqual({ at: 1 / 40, ratio: 0.98 });
    expect(m.unavailable).not.toContain("retention");
  });

  it("Instagram: sin curva (la API no la da) y tiempo medio en ms", async () => {
    const f = fakeFetch([
      [
        /GET https:\/\/graph\.facebook\.com\/v21\.0\/IGM\/insights\?/,
        () =>
          json({
            data: [
              { name: "views", values: [{ value: 900 }] },
              { name: "reach", values: [{ value: 700 }] },
              { name: "saved", values: [{ value: 5 }] },
              { name: "ig_reels_avg_watch_time", values: [{ value: 6400 }] }
            ]
          })
      ]
    ]);
    const p = new InstagramPublisher({ igUserId: "1", accessToken: "IG_TOKEN_SECRET_VALUE_123456", fetch: f.fetch });
    const m = await p.getMetrics("IGM");
    expect(m).toMatchObject({ views: 900, reach: 700, saves: 5, avgViewSec: 6.4 });
    expect(m.retention).toBeUndefined();
    expect(m.unavailable).toContain("retention");
  });

  it("TikTok: solo contadores; tiempo visto y retención marcados como no disponibles", async () => {
    const f = fakeFetch([
      [
        "POST https://open.tiktokapis.com/v2/oauth/token/",
        () => json({ access_token: "T", refresh_token: "R2", expires_in: 3600 })
      ],
      [
        "POST https://open.tiktokapis.com/v2/video/query/",
        () =>
          json({ data: { videos: [{ id: "55", view_count: 1000, like_count: 50, comment_count: 3, share_count: 4 }] } })
      ]
    ]);
    const p = new TikTokPublisher({ clientKey: "k", clientSecret: "S", refreshToken: "R", fetch: f.fetch });
    const m = await p.getMetrics("55");
    expect(m).toMatchObject({ views: 1000, likes: 50, comments: 3, shares: 4 });
    expect(m.unavailable).toEqual(expect.arrayContaining(["avgViewSec", "retention"]));
    expect(f.calls.at(-1)!.body).toEqual({ filters: { video_ids: ["55"] } });
  });
});
