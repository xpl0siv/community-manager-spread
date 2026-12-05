import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { addAccount, assertTestDatabase, createPool, migrate, receiveArticle, setArticleStatus } from "@cms/database";
import { encrypt, generateKey, parseKey } from "@cms/secrets";
import { buildServer } from "../src/server.js";

/**
 * «Revisión → Aprobar y publicar» también pasa por la pantalla de TikTok: con TikTok entre las cuentas se exigen los ajustes elegidos a mano y
 * el consentimiento; sin ellos NO se aprueba ni se encola nada. No hace DROP SCHEMA: crea filas propias y las borra al final.
 */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const OPTS = {
  privacy: "SELF_ONLY",
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  yourBrand: false,
  brandedContent: false
};

describe.skipIf(!DB)("TikTok también al aprobar en Revisión", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const encKey = generateKey();
  let app: ReturnType<typeof buildServer>;
  let article = "",
    asset = "",
    tt = "",
    yt = "";
  const decide = (payload: unknown) =>
    app.inject({
      method: "POST",
      url: `/v1/articles/${article}/video-decision`,
      headers: h,
      payload: payload as object
    });
  const state = async () =>
    (await pool.query("SELECT status FROM articles WHERE id=$1", [article])).rows[0].status as string;
  const jobs = async () =>
    (await pool.query("SELECT id, account_id, status, options FROM publication_jobs WHERE media_asset_id=$1", [asset]))
      .rows;

  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-ttreview",
        CREDENTIALS_ENCRYPTION_KEY: encKey
      }),
      pool
    );
    const k = parseKey(encKey);
    tt = await addAccount(pool, {
      platform: "tiktok",
      label: `ttr-${randomUUID()}`,
      credentials: encrypt(k, JSON.stringify({ clientKey: "ck", clientSecret: "cs", refreshToken: "r" })),
      config: {},
      enabled: true
    });
    yt = await addAccount(pool, {
      platform: "youtube",
      label: `ytr-${randomUUID()}`,
      credentials: encrypt(k, JSON.stringify({ clientId: "a", clientSecret: "b", refreshToken: "c" })),
      config: {},
      enabled: true
    });
    article = (
      await receiveArticle(pool, {
        sourceId: "tt-review",
        externalId: randomUUID(),
        url: "https://e.example/ttr",
        title: "Revisión con TikTok",
        content: "Texto. ".repeat(40)
      })
    ).id;
    await setArticleStatus(pool, article, "AWAITING_VIDEO_REVIEW");
    asset = (
      await pool.query(
        "INSERT INTO media_assets (article_id, kind, path, validated) VALUES ($1,'video','/tmp/x.mp4',true) RETURNING id",
        [article]
      )
    ).rows[0].id;
    for (const acc of [tt, yt])
      await pool.query("INSERT INTO publication_jobs (media_asset_id, account_id, idempotency_key) VALUES ($1,$2,$3)", [
        asset,
        acc,
        `ttr-${randomUUID()}`
      ]);
  });
  afterAll(async () => {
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

  it("aprobar con TikTok sin consentimiento o sin privacidad elegida se rechaza y no cambia nada", async () => {
    const base = { decision: "approve", decidedBy: "admin-panel" };
    for (const body of [
      { ...base, accountIds: [tt] }, // sin nada
      { ...base, accountIds: [tt], options: { [tt]: OPTS } }, // sin consentimiento
      { ...base, accountIds: [tt], consent: true }, // sin privacidad a mano
      { ...base, accountIds: [tt], consent: true, options: { [tt]: { ...OPTS, privacy: "" } } },
      { ...base, consent: undefined } // sin lista de cuentas = todas las pendientes (incluye TikTok)
    ]) {
      const r = await decide(body);
      expect(r.statusCode).toBe(400);
      expect(r.json().error).toBe("tiktok_options_required");
    }
    expect(await state()).toBe("AWAITING_VIDEO_REVIEW");
    expect((await jobs()).every((j) => j.status === "PENDING" && j.options === null)).toBe(true);
    expect(
      (
        await pool.query("SELECT 1 FROM outbox WHERE payload->>'jobId' = ANY($1::text[])", [
          (await jobs()).map((j) => j.id)
        ])
      ).rowCount
    ).toBe(0);
  });

  it("con los ajustes y el consentimiento se aprueba y los ajustes viajan con el envío de TikTok (solo los campos válidos)", async () => {
    const r = await decide({
      decision: "approve",
      decidedBy: "admin-panel",
      accountIds: [tt, yt],
      consent: true,
      options: { [tt]: { ...OPTS, allowComment: true, extra: "se descarta" } }
    });
    expect(r.statusCode).toBe(200);
    expect(await state()).toBe("RENDERED");
    const byAccount = Object.fromEntries((await jobs()).map((j) => [j.account_id, j]));
    expect(byAccount[tt].options).toEqual({ ...OPTS, allowComment: true });
    expect(byAccount[yt].options).toBeNull(); // las demás redes no cambian
  });
});
