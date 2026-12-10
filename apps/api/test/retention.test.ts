import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate, receiveArticle, saveMetrics } from "@cms/database";
import { buildServer } from "../src/server.js";

/** /v1/admin/retention con una publicación medida (curva SINTÉTICA de prueba) y su línea de tiempo. Solo borra sus propias filas. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };

describe.skipIf(!DB)("retención real en el panel", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  const ids = { article: "", account: "", asset: "", job: "", pub: "", pub2: "" };

  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-ret"
      }),
      pool
    );
    ids.article = (
      await receiveArticle(pool, {
        sourceId: "ret-test",
        externalId: randomUUID(),
        url: "https://e.example/ret",
        title: "Vídeo medido",
        content: "Texto. ".repeat(40)
      })
    ).id;
    ids.account = (
      await pool.query(
        "INSERT INTO social_accounts (platform, label, credentials_encrypted, enabled) VALUES ('youtube','ret-test','\\x00',false) RETURNING id"
      )
    ).rows[0].id;
    const timeline = {
      scenes: [
        { layout: "hero", start: 0, end: 4 },
        { layout: "stat", start: 4, end: 8 },
        { layout: "cta", start: 8, end: 10 }
      ],
      captions: [
        { start: 0, duration: 4, text: "Gancho" },
        { start: 4, duration: 4, text: "Cifra" }
      ]
    };
    ids.asset = (
      await pool.query(
        "INSERT INTO media_assets (article_id, kind, path, validated, duration_ms, timeline) VALUES ($1,'video','/tmp/x.mp4',true,10000,$2) RETURNING id",
        [ids.article, JSON.stringify(timeline)]
      )
    ).rows[0].id;
    ids.job = (
      await pool.query(
        "INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key, status) VALUES ($1,$2,$3,'PUBLISHED') RETURNING id",
        [ids.asset, ids.account, `ret-${randomUUID()}`]
      )
    ).rows[0].id;
    ids.pub = (
      await pool.query(
        "INSERT INTO publications (job_id, remote_id, remote_url, published_at) VALUES ($1,'VID','https://youtu.be/VID',now()) RETURNING id",
        [ids.job]
      )
    ).rows[0].id;
    await saveMetrics(pool, ids.pub, { error: "antigua" });
    await saveMetrics(pool, ids.pub, {
      views: 50,
      avgViewSec: 6,
      retention: [
        { at: 0, ratio: 1 },
        { at: 0.4, ratio: 0.9 },
        { at: 0.8, ratio: 0.3 },
        { at: 1, ratio: 0.25 }
      ],
      unavailable: ["saves"]
    });
  });
  afterAll(async () => {
    await pool.query("DELETE FROM publication_metrics WHERE publication_id=$1", [ids.pub]);
    await pool.query("DELETE FROM publications WHERE id=$1", [ids.pub]);
    await pool.query("DELETE FROM publication_jobs WHERE id=$1", [ids.job]);
    await pool.query("DELETE FROM media_assets WHERE id=$1", [ids.asset]);
    await pool.query("DELETE FROM social_accounts WHERE id=$1", [ids.account]);
    await pool.query("DELETE FROM article_sources WHERE article_id=$1", [ids.article]);
    await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [ids.article]);
    await pool.query("DELETE FROM articles WHERE id=$1", [ids.article]);
    await app.close();
    await pool.end();
  });

  it("devuelve la última medición con su curva cruzada con las escenas", async () => {
    const r = await app.inject({ method: "GET", url: "/v1/admin/retention?days=7", headers: h });
    expect(r.statusCode).toBe(200);
    const it0 = r.json().items.find((x: { publicationId: string }) => x.publicationId === ids.pub);
    expect(it0).toMatchObject({
      platform: "youtube",
      views: 50,
      avgViewSec: 6,
      durationSec: 10,
      url: "https://youtu.be/VID"
    });
    expect(it0.error).toBeUndefined(); // la medición con error es anterior
    expect(it0.report.scenes.map((s: { layout: string }) => s.layout)).toEqual(["hero", "stat", "cta"]);
    expect(it0.report.leaks[0].layout).toBe("stat");
    expect(r.json().insights.videos).toBeGreaterThanOrEqual(1);
  });
  it("exige la clave del panel", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/admin/retention" })).statusCode).toBe(401);
  });
});
