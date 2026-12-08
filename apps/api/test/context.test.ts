import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import {
  assertTestDatabase,
  createPool,
  getDefaultChannelContext,
  getSetting,
  getArticleVisuals,
  migrate,
  resolveArticleContext
} from "@cms/database";
import { buildServer } from "../src/server.js";

/** Contexto predeterminado por cuenta («porquecae»): se guarda, solo una cuenta es la predeterminada y se valida. Filas propias, se borran al final. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };

describe.skipIf(!DB)("contexto predeterminado de la cuenta", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  const ids: string[] = [];
  const createdArticles: string[] = [];
  const call = (method: "GET" | "PUT" | "DELETE", url: string, payload?: unknown) =>
    app.inject({ method, url, headers: h, payload: payload as object });
  const mk = async (label: string) =>
    (
      await pool.query(
        "INSERT INTO social_accounts (platform, label, credentials_encrypted, enabled) VALUES ('youtube',$1,'\\x00',false) RETURNING id",
        [`${label}-${randomUUID()}`]
      )
    ).rows[0].id as string;

  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-ctx"
      }),
      pool
    );
    ids.push(await mk("porquecae"), await mk("otra"));
  });
  afterAll(async () => {
    for (const art of createdArticles) {
      await pool.query("DELETE FROM system_settings WHERE key = ANY($1)", [
        [`article_context:${art}`, `article_visuals:${art}`]
      ]);
      await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [art]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [art]);
      await pool.query("DELETE FROM articles WHERE id=$1", [art]);
    }
    for (const id of ids) {
      await pool.query("DELETE FROM system_settings WHERE key=$1", [`channel_context:${id}`]);
      await pool.query("DELETE FROM audit_logs WHERE target=$1", [id]);
      await pool.query("DELETE FROM social_accounts WHERE id=$1", [id]);
    }
    await app.close();
    await pool.end();
  });

  it("sin contexto devuelve los valores por defecto (40 s, no predeterminado)", async () => {
    expect((await call("GET", `/v1/admin/accounts/${ids[0]}/context`)).json()).toEqual({
      text: "",
      seconds: 40,
      default: false
    });
  });

  it("se guarda, aparece en la lista de cuentas y es el predeterminado de los vídeos nuevos", async () => {
    const ctx = { text: "Canal de bolsa: contrasta la cotización con las noticias.", seconds: 40, default: true };
    expect((await call("PUT", `/v1/admin/accounts/${ids[0]}/context`, ctx)).json()).toEqual({ ok: true });
    expect((await call("GET", `/v1/admin/accounts/${ids[0]}/context`)).json()).toEqual(ctx);
    const list = (await call("GET", "/v1/admin/accounts")).json().items;
    expect(list.find((a: { id: string }) => a.id === ids[0]).context).toEqual({
      seconds: 40,
      default: true,
      hasText: true
    });
    expect(list.find((a: { id: string }) => a.id === ids[1]).context).toBeNull();
    expect(await getDefaultChannelContext(pool)).toMatchObject({ accountId: ids[0], seconds: 40 });
  });

  it("solo una cuenta es la predeterminada: marcar otra se la quita a la anterior", async () => {
    await call("PUT", `/v1/admin/accounts/${ids[1]}/context`, { text: "Otro canal", seconds: 30, default: true });
    expect((await call("GET", `/v1/admin/accounts/${ids[0]}/context`)).json().default).toBe(false);
    expect((await getDefaultChannelContext(pool))?.accountId).toBe(ids[1]);
    await call("PUT", `/v1/admin/accounts/${ids[0]}/context`, { text: "Canal de bolsa", seconds: 40, default: true });
    expect((await getDefaultChannelContext(pool))?.accountId).toBe(ids[0]);
  });

  it("valida: duración 20-90 s, texto ≤ 1500, vacío no puede ser predeterminado, claves desconocidas, id y clave de la API", async () => {
    const u = `/v1/admin/accounts/${ids[0]}/context`;
    for (const bad of [
      { text: "x", seconds: 10, default: false },
      { text: "x", seconds: 120, default: false },
      { text: "x".repeat(1501), seconds: 40, default: false },
      { text: "x", seconds: 40.5, default: false },
      { text: "x", seconds: 40, default: false, extra: 1 },
      { text: "x", seconds: 40 }
    ])
      expect((await call("PUT", u, bad)).statusCode).toBe(400);
    expect((await call("PUT", u, { text: "   ", seconds: 40, default: true })).json().error).toBe("context_empty");
    expect(
      (await call("PUT", "/v1/admin/accounts/no-es-un-id/context", { text: "x", seconds: 40, default: false }))
        .statusCode
    ).toBe(400);
    expect(
      (await call("PUT", `/v1/admin/accounts/${randomUUID()}/context`, { text: "x", seconds: 40, default: false }))
        .statusCode
    ).toBe(404);
    expect((await app.inject({ method: "GET", url: u })).statusCode).toBe(401);
  });

  it("al crear un vídeo se elige el contexto: una cuenta con contexto, «none» o el predeterminado; el worker lo resuelve", async () => {
    await call("PUT", `/v1/admin/accounts/${ids[0]}/context`, { text: "Canal de bolsa", seconds: 40, default: true });
    await call("PUT", `/v1/admin/accounts/${ids[1]}/context`, { text: "Otro canal", seconds: 30, default: false });
    const text = (extra: object) =>
      call("POST" as never, "/v1/admin/sources/text", {
        title: `Prueba ${Math.random()}`,
        content: "Texto de prueba. ".repeat(12),
        ...extra
      });
    const mk = async (extra: object) => {
      const r = await text(extra);
      expect([200, 202]).toContain(r.statusCode);
      createdArticles.push(r.json().id);
      return r.json().id as string;
    };
    // sin elegir: el predeterminado
    expect(await resolveArticleContext(pool, await mk({}))).toMatchObject({
      accountId: ids[0],
      origin: "predeterminado",
      seconds: 40
    });
    // elegida otra cuenta
    const b = await mk({ context: ids[1] });
    expect(await getSetting(pool, `article_context:${b}`)).toBe(ids[1]);
    expect(await resolveArticleContext(pool, b)).toMatchObject({ accountId: ids[1], origin: "elegido", seconds: 30 });
    // sin contexto
    expect(await resolveArticleContext(pool, await mk({ context: "none" }))).toBeUndefined();
    // una cuenta sin contexto o un valor inventado se rechazan o se ignoran
    expect((await text({ context: "00000000-0000-4000-8000-000000000000" })).statusCode).toBe(400);
    const c = await mk({ context: "no-es-un-id" });
    expect(await getSetting(pool, `article_context:${c}`)).toBeUndefined(); // se ignora: queda el predeterminado
  });

  it("las casillas de fondos de la creación se guardan con el vídeo (parallax solo si hay imágenes); un valor inválido se ignora", async () => {
    const mk = async (visuals: unknown) => {
      const r = await call("POST" as never, "/v1/admin/sources/text", {
        title: `Fondos ${Math.random()}`,
        content: "Texto de prueba. ".repeat(12),
        visuals
      });
      expect(r.statusCode).toBe(202);
      createdArticles.push(r.json().id);
      return getArticleVisuals(pool, r.json().id);
    };
    expect(await mk({ images: false, parallax: true })).toEqual({ images: false, parallax: false });
    expect(await mk({ images: true, parallax: true })).toEqual({ images: true, parallax: true });
    expect(await mk({ images: "no" })).toBeUndefined();
    expect(await mk(undefined)).toBeUndefined();
  });

  it("quitar el contexto lo borra y deja de ser predeterminado; todo queda auditado", async () => {
    expect((await call("DELETE", `/v1/admin/accounts/${ids[0]}/context`)).json()).toEqual({ ok: true });
    expect((await call("GET", `/v1/admin/accounts/${ids[0]}/context`)).json().text).toBe("");
    expect((await getDefaultChannelContext(pool))?.accountId).not.toBe(ids[0]);
    expect(
      (await pool.query("SELECT 1 FROM audit_logs WHERE action='account.context' AND target=$1", [ids[0]])).rowCount
    ).toBeGreaterThan(0);
  });
});
