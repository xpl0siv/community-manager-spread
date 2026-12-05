import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate, receiveArticle, setArticleStatus } from "@cms/database";
import { buildServer } from "../src/server.js";

/**
 * «Marcar como visto»: los fallos revisados dejan de contar en Panorama 360° y en el contador, siguen en su lista y reaparecen si cambian de
 * estado. No hace DROP SCHEMA: crea filas con identificadores propios y al final borra solo las suyas.
 */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };

describe.skipIf(!DB)("marcar como visto", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  let articleId = "";
  let accountId = "";
  let assetId = "";
  let jobId = "";
  const get = (url: string) => app.inject({ method: "GET", url, headers: h });
  const ack = (payload: unknown) =>
    app.inject({ method: "POST", url: "/v1/admin/acknowledge", headers: h, payload: payload as object });
  const attention = async () => (await get("/v1/admin/analytics?days=14")).json().attention;

  beforeAll(async () => {
    await migrate(pool, migrations); // idempotente
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-ack"
      }),
      pool
    );
    articleId = (
      await receiveArticle(pool, {
        sourceId: "ack-test",
        externalId: randomUUID(),
        url: "https://e.example/ack",
        title: "Noticia que falló",
        content: "Texto. ".repeat(40)
      })
    ).id;
    await setArticleStatus(pool, articleId, "FAILED", "No se pudo contactar con Ollama (tras 3 intentos)");
    accountId = (
      await pool.query(
        "INSERT INTO social_accounts (platform, label, credentials_encrypted, enabled) VALUES ('youtube','ack-test','\\x00',false) RETURNING id"
      )
    ).rows[0].id;
    assetId = (
      await pool.query(
        "INSERT INTO media_assets (article_id, kind, path, validated) VALUES ($1,'video','/tmp/x.mp4',true) RETURNING id",
        [articleId]
      )
    ).rows[0].id;
    jobId = (
      await pool.query(
        "INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key, status, last_error) VALUES ($1,$2,$3,'FAILED','cuota') RETURNING id",
        [assetId, accountId, `ack-${randomUUID()}`]
      )
    ).rows[0].id;
  });
  afterAll(async () => {
    await pool.query("DELETE FROM publication_jobs WHERE id=$1", [jobId]);
    await pool.query("DELETE FROM media_assets WHERE id=$1", [assetId]);
    await pool.query("DELETE FROM social_accounts WHERE id=$1", [accountId]);
    await pool.query("DELETE FROM article_sources WHERE article_id=$1", [articleId]);
    await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [articleId]);
    await pool.query("DELETE FROM articles WHERE id=$1", [articleId]);
    await app.close();
    await pool.end();
  });

  it("al principio el fallo cuenta como pendiente en Panorama y en el contador", async () => {
    const a = await attention();
    expect(a.failedArticles).toBeGreaterThanOrEqual(1);
    expect(a.failedPublications).toBeGreaterThanOrEqual(1);
    expect((await get("/v1/admin/queue")).json().publications.articlesFailed).toBeGreaterThanOrEqual(1);
    expect((await get("/v1/admin/failures")).json().items.find((x: { id: string }) => x.id === articleId).acked).toBe(
      false
    );
  });

  it("marcar una noticia fallida como vista la saca de Panorama pero sigue en su lista", async () => {
    const before = await attention();
    const r = await ack({ kind: "articles", ids: [articleId] });
    expect(r.json()).toEqual({ changed: 1 });
    const after = await attention();
    expect(after.failedArticles).toBe(before.failedArticles - 1);
    expect(after.acknowledged).toBe(before.acknowledged + 1);
    const list = (await get("/v1/admin/articles?limit=200"))
      .json()
      .items.find((x: { id: string }) => x.id === articleId);
    expect(list).toMatchObject({ status: "FAILED", acked: true });
    expect((await get("/v1/admin/failures")).json().items.find((x: { id: string }) => x.id === articleId).acked).toBe(
      true
    );
    expect((await ack({ kind: "articles", ids: [articleId] })).json()).toEqual({ changed: 0 }); // idempotente
  });

  it("quitar «visto» lo devuelve a pendiente", async () => {
    const before = await attention();
    expect((await ack({ kind: "articles", ids: [articleId], undo: true })).json()).toEqual({ changed: 1 });
    expect((await attention()).failedArticles).toBe(before.failedArticles + 1);
  });

  it("si cambia de estado y vuelve a fallar, el aviso reaparece (disparador de la BD)", async () => {
    await ack({ kind: "articles", ids: [articleId] });
    await setArticleStatus(pool, articleId, "RECEIVED"); // p. ej. se reintentó
    await setArticleStatus(pool, articleId, "FAILED", "otra vez");
    const list = (await get("/v1/admin/articles?limit=200"))
      .json()
      .items.find((x: { id: string }) => x.id === articleId);
    expect(list.acked).toBe(false);
  });

  it("las publicaciones fallidas se marcan igual", async () => {
    const before = await attention();
    expect((await ack({ kind: "publications", ids: [jobId] })).json()).toEqual({ changed: 1 });
    expect((await attention()).failedPublications).toBe(before.failedPublications - 1);
    expect((await get("/v1/publications")).json().items.find((x: { id: string }) => x.id === jobId).acked).toBe(true);
    // un cambio de estado de la publicación también la devuelve a pendiente
    await pool.query("UPDATE publication_jobs SET status='PENDING' WHERE id=$1", [jobId]);
    await pool.query("UPDATE publication_jobs SET status='FAILED' WHERE id=$1", [jobId]);
    expect((await get("/v1/publications")).json().items.find((x: { id: string }) => x.id === jobId).acked).toBe(false);
  });

  it("solo se marcan los fallidos y con datos válidos; todo queda auditado y exige la clave", async () => {
    await setArticleStatus(pool, articleId, "AWAITING_REVIEW");
    expect((await ack({ kind: "articles", ids: [articleId] })).json()).toEqual({ changed: 0 }); // no está fallida
    expect((await ack({ kind: "otra", ids: [] })).statusCode).toBe(400);
    expect((await ack({ kind: "articles" })).statusCode).toBe(400);
    expect((await ack({ kind: "articles", ids: ["no-es-un-id"] })).statusCode).toBe(400);
    expect((await ack({ kind: "articles", ids: Array.from({ length: 201 }, () => randomUUID()) })).statusCode).toBe(
      400
    );
    expect(
      (await app.inject({ method: "POST", url: "/v1/admin/acknowledge", payload: { kind: "articles", all: true } }))
        .statusCode
    ).toBe(401);
    expect(
      (await pool.query("SELECT 1 FROM audit_logs WHERE action='attention.ack' AND target='articles'")).rowCount
    ).toBeGreaterThan(0);
  });

  it("«todas»: marca todos los fallos pendientes de ese tipo", async () => {
    await setArticleStatus(pool, articleId, "FAILED", "x");
    const r = (await ack({ kind: "articles", all: true })).json();
    expect(r.changed).toBeGreaterThanOrEqual(1);
    expect((await attention()).failedArticles).toBe(0);
  });
});
