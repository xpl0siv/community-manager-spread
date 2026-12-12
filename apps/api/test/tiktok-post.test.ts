import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { addAccount, assertTestDatabase, createPool, migrate, receiveArticle, setArticleStatus } from "@cms/database";
import { decrypt, encrypt, generateKey, parseKey } from "@cms/secrets";
import { tiktokDeps } from "../src/admin-tiktok.js";
import { buildServer } from "../src/server.js";

/**
 * Pantalla de publicación de TikTok (Content Sharing Guidelines): consulta del creador y validación de lo elegido a mano.
 * TikTok SIMULADO. No hace DROP SCHEMA: crea filas propias y las borra al final.
 */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const API = "https://open.tiktokapis.com/v2";

describe.skipIf(!DB)("TikTok: ajustes elegidos a mano", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const encKey = generateKey();
  let app: ReturnType<typeof buildServer>;
  let article = "",
    asset = "",
    tt = "",
    yt = "";
  const ttLabel = `tt-${randomUUID()}`,
    ytLabel = `yt-${randomUUID()}`;
  const urls: string[] = [];
  const post = (payload: unknown) =>
    app.inject({ method: "POST", url: `/v1/admin/videos/${article}/publish`, headers: h, payload: payload as object });
  const OPTS = {
    privacy: "SELF_ONLY",
    allowComment: true,
    allowDuet: false,
    allowStitch: false,
    yourBrand: false,
    brandedContent: false
  };

  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-ttpost",
        CREDENTIALS_ENCRYPTION_KEY: encKey
      }),
      pool
    );
    const k = parseKey(encKey);
    tt = await addAccount(pool, {
      platform: "tiktok",
      label: ttLabel,
      credentials: encrypt(k, JSON.stringify({ clientKey: "ck", clientSecret: "cs", refreshToken: "r0" })),
      config: {},
      enabled: true
    });
    yt = await addAccount(pool, {
      platform: "youtube",
      label: ytLabel,
      credentials: encrypt(k, JSON.stringify({ clientId: "a", clientSecret: "b", refreshToken: "c" })),
      config: {},
      enabled: true
    });
    article = (
      await receiveArticle(pool, {
        sourceId: "tt-post",
        externalId: randomUUID(),
        url: "https://e.example/tt",
        title: "Para TikTok",
        content: "Texto. ".repeat(40)
      })
    ).id;
    await setArticleStatus(pool, article, "RENDERED");
    asset = (
      await pool.query(
        "INSERT INTO media_assets (article_id, kind, path, validated) VALUES ($1,'video','/tmp/x.mp4',true) RETURNING id",
        [article]
      )
    ).rows[0].id;
    tiktokDeps.fetch = (async (u: string | URL) => {
      const url = String(u);
      urls.push(url);
      if (url === `${API}/oauth/token/`) return json({ access_token: "AT", refresh_token: "r1" });
      if (url === `${API}/post/publish/creator_info/query/`)
        return json({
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
        });
      return json({}, 404);
    }) as unknown as typeof fetch;
  });
  afterAll(async () => {
    tiktokDeps.fetch = undefined;
    await pool.query(
      "DELETE FROM outbox WHERE payload->>'jobId' IN (SELECT id::text FROM publication_jobs WHERE media_asset_id=$1)",
      [asset]
    );
    await pool.query("DELETE FROM publication_jobs WHERE media_asset_id=$1", [asset]);
    await pool.query("DELETE FROM media_assets WHERE id=$1", [asset]);
    await pool.query("DELETE FROM social_accounts WHERE id = ANY($1::uuid[])", [[tt, yt]]);
    await pool.query("DELETE FROM audit_logs WHERE target=$1", [article]);
    await pool.query("DELETE FROM article_sources WHERE article_id=$1", [article]);
    await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [article]);
    await pool.query("DELETE FROM articles WHERE id=$1", [article]);
    await app.close();
    await pool.end();
  });

  it("consulta los ajustes vigentes del creador (nickname, privacidades, interacciones desactivadas, duración) y los guarda 30 s", async () => {
    const r = await app.inject({ url: `/v1/admin/accounts/${tt}/tiktok/creator`, headers: h });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({
      nickname: "Nick",
      username: "nick",
      privacyOptions: ["SELF_ONLY"],
      commentDisabled: false,
      duetDisabled: true,
      stitchDisabled: false,
      maxDurationSec: 300,
      cached: false
    });
    const before = urls.length;
    expect((await app.inject({ url: `/v1/admin/accounts/${tt}/tiktok/creator`, headers: h })).json().cached).toBe(true);
    expect(urls.length).toBe(before); // sin nueva petición a TikTok
    // el refresh token rotado se guardó cifrado
    const row = (await pool.query("SELECT credentials_encrypted FROM social_accounts WHERE id=$1", [tt])).rows[0];
    expect(JSON.stringify(row.credentials_encrypted)).not.toContain("r1");
  });

  it("una cuenta que no es de TikTok o un id inválido no se consulta; sin clave 401", async () => {
    expect((await app.inject({ url: `/v1/admin/accounts/${yt}/tiktok/creator`, headers: h })).statusCode).toBe(404);
    expect((await app.inject({ url: `/v1/admin/accounts/no-es-un-id/tiktok/creator`, headers: h })).statusCode).toBe(
      400
    );
    expect((await app.inject({ url: `/v1/admin/accounts/${tt}/tiktok/creator` })).statusCode).toBe(401);
  });

  it("publicar en TikTok exige consentimiento y privacidad elegida a mano (sin valor por defecto); no se encola nada", async () => {
    const noConsent = await post({ accountIds: [tt], options: { [tt]: OPTS } });
    expect(noConsent.statusCode).toBe(400);
    expect(noConsent.json().message).toMatch(/consentimiento expreso/);
    const noOpts = await post({ accountIds: [tt], consent: true });
    expect(noOpts.statusCode).toBe(400);
    expect(noOpts.json().message).toMatch(/privacidad de TikTok a mano/);
    const bad = await post({ accountIds: [tt], consent: true, options: { [tt]: { ...OPTS, privacy: "TODOS" } } });
    expect(bad.statusCode).toBe(400);
    const brand = await post({ accountIds: [tt], consent: true, options: { [tt]: { ...OPTS, brandedContent: true } } });
    expect(brand.json().message).toMatch(/contenido de marca con visibilidad privada/);
    expect((await pool.query("SELECT 1 FROM publication_jobs WHERE media_asset_id=$1", [asset])).rowCount).toBe(0);
  });

  it("con todo elegido a mano se encola y los ajustes se guardan con el trabajo (solo los campos válidos)", async () => {
    const r = await post({
      accountIds: [tt],
      consent: true,
      options: { [tt]: { ...OPTS, extra: "se descarta", allowComment: true } }
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().queued).toEqual([tt]);
    const job = (
      await pool.query("SELECT options FROM publication_jobs WHERE media_asset_id=$1 AND account_id=$2", [asset, tt])
    ).rows[0];
    expect(job.options).toEqual({
      privacy: "SELF_ONLY",
      allowComment: true,
      allowDuet: false,
      allowStitch: false,
      yourBrand: false,
      brandedContent: false
    });
  });

  it("las demás redes no cambian: YouTube se publica sin ajustes de TikTok", async () => {
    const r = await post({ accountIds: [yt] });
    expect(r.statusCode).toBe(200);
    expect(r.json().queued).toEqual([yt]);
  });

  it("desconectar la cuenta de TikTok borra sus credenciales, la desactiva y olvida los ajustes del creador guardados", async () => {
    const creator = () => app.inject({ url: `/v1/admin/accounts/${tt}/tiktok/creator`, headers: h });
    expect((await creator()).json().cached).toBe(true); // venía de la consulta anterior
    const r = await app.inject({ method: "POST", url: `/v1/admin/accounts/${tt}/disconnect`, headers: h, payload: {} });
    expect(r.json()).toEqual({ disconnected: true });
    const row = (await pool.query("SELECT credentials_encrypted, enabled FROM social_accounts WHERE id=$1", [tt]))
      .rows[0];
    expect(row.enabled).toBe(false);
    expect(JSON.parse(decrypt(parseKey(encKey), row.credentials_encrypted))).toEqual({}); // sin token, clave ni secreto
    expect((await creator()).json().cached).toBe(false); // ya no se sirve nada de la sesión anterior
  });
});
