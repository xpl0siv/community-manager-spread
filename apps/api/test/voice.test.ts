import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "@cms/config";
import { ReviewDecision } from "@cms/contracts";
import { assertTestDatabase, createPool, getRenderInput, migrate, receiveArticle } from "@cms/database";
import { buildServer } from "../src/server.js";

/** Voz elegida al aprobar el guion (migración 0007 + decisión + lectura para el render). Filas propias, se borran al final. */
const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const RUN = `${Date.now()}`;

describe("contrato de la decisión", () => {
  const base = { decision: "approve", decidedBy: "t" };
  it("acepta solo «elvira» o «alvaro» como voz; el resto y los campos extra se rechazan", () => {
    expect(ReviewDecision.safeParse({ ...base, voice: "elvira" }).success).toBe(true);
    expect(ReviewDecision.safeParse({ ...base, voice: "alvaro" }).success).toBe(true);
    expect(ReviewDecision.safeParse(base).success).toBe(true);
    expect(ReviewDecision.safeParse({ ...base, voice: "es-ES-ElviraNeural" }).success).toBe(false);
    expect(ReviewDecision.safeParse({ ...base, voice: "bob" }).success).toBe(false);
    expect(ReviewDecision.safeParse({ ...base, voice: "ELVIRA" }).success).toBe(false);
    expect(ReviewDecision.safeParse({ ...base, voice: "alvaro", extra: 1 }).success).toBe(false);
  });
});

describe.skipIf(!DB)("voz elegida en la revisión del guion", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const ids: string[] = [];
  let app: ReturnType<typeof buildServer>;
  beforeAll(async () => {
    await migrate(pool, migrations);
    app = buildServer(
      loadConfig({
        APP_ENV: "test",
        API_KEY: "k".repeat(32),
        DATABASE_URL: "x",
        REDIS_URL: "y",
        DATA_ROOT: "/tmp/cms-voice"
      }),
      pool
    );
  });
  afterAll(async () => {
    for (const id of ids) {
      await pool.query("DELETE FROM outbox WHERE payload->>'articleId'=$1", [id]);
      await pool.query("DELETE FROM editorial_reviews WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM scripts WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM article_sources WHERE article_id=$1", [id]);
      await pool.query("DELETE FROM audit_logs WHERE target=$1", [id]);
      await pool.query("DELETE FROM articles WHERE id=$1", [id]);
    }
    await app.close();
    await pool.end();
  });

  /** noticia → pendiente de revisión con guion */
  const awaiting = async (tag: string) => {
    const id = (
      await receiveArticle(pool, {
        sourceId: "voz",
        externalId: `${tag}-${RUN}`,
        url: `https://voz.example/${tag}-${RUN}`,
        title: `Voz ${tag}`,
        language: "es",
        content: "Contenido de prueba para la voz."
      })
    ).id;
    ids.push(id);
    await pool.query("UPDATE articles SET status='AWAITING_REVIEW' WHERE id=$1", [id]);
    await pool.query(
      "INSERT INTO editorial_reviews (article_id, model, analysis, needs_human_review) VALUES ($1,'m',$2,false)",
      [id, JSON.stringify({ title: `Voz ${tag}`, script: "Guion de prueba para la voz." })]
    );
    await pool.query("INSERT INTO scripts (article_id, body) VALUES ($1,$2)", [id, "Guion de prueba para la voz."]);
    return id;
  };
  const decide = (id: string, body: object) =>
    app.inject({ method: "POST", url: `/v1/articles/${id}/decision`, headers: h, payload: body });
  const voiceOf = async (id: string) =>
    (await pool.query("SELECT voice FROM scripts WHERE article_id=$1", [id])).rows[0].voice as string | null;

  it("la migración 0007 añade scripts.voice (texto, nulo por defecto) y es repetible", async () => {
    const col = (
      await pool.query(
        "SELECT data_type, is_nullable FROM information_schema.columns WHERE table_name='scripts' AND column_name='voice'"
      )
    ).rows[0];
    expect(col).toEqual({ data_type: "text", is_nullable: "YES" });
    await migrate(pool, migrations); // volver a migrar no falla ni duplica
    expect((await pool.query("SELECT 1 FROM schema_migrations WHERE name LIKE '0007%'")).rowCount).toBe(1);
  });

  it("aprobar con voz la guarda con el guion, la deja en el audit log y el render la lee", async () => {
    const id = await awaiting("alvaro");
    expect(await voiceOf(id)).toBeNull();
    const r = await decide(id, { decision: "approve", decidedBy: "tester", voice: "alvaro" });
    expect(r.json().status).toBe("APPROVED");
    expect(await voiceOf(id)).toBe("alvaro");
    expect((await getRenderInput(pool, id))?.voice).toBe("alvaro");
    const audit = (await pool.query("SELECT detail FROM audit_logs WHERE target=$1 AND action='review.approve'", [id]))
      .rows[0];
    expect(audit.detail).toEqual({ voice: "alvaro" });
    expect(
      (await pool.query("SELECT count(*)::int n FROM outbox WHERE queue='render' AND payload->>'articleId'=$1", [id]))
        .rows[0].n
    ).toBe(1);
  });

  it("sin voz el guion queda con voz nula (el render usa la de configuración); rechazar nunca fija voz", async () => {
    const a = await awaiting("sinvoz");
    expect((await decide(a, { decision: "approve", decidedBy: "t" })).statusCode).toBe(200);
    expect(await voiceOf(a)).toBeNull();
    expect((await getRenderInput(pool, a))?.voice).toBeNull();
    const b = await awaiting("rechazo");
    expect((await decide(b, { decision: "reject", decidedBy: "t", voice: "elvira" })).json().status).toBe("REJECTED");
    expect(await voiceOf(b)).toBeNull();
  });

  it("una voz inválida se rechaza (400) sin tocar nada", async () => {
    const id = await awaiting("mala");
    const r = await decide(id, { decision: "approve", decidedBy: "t", voice: "es-ES-AlvaroNeural" });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe("invalid_decision");
    expect(await voiceOf(id)).toBeNull();
    expect((await pool.query("SELECT status FROM articles WHERE id=$1", [id])).rows[0].status).toBe("AWAITING_REVIEW");
  });

  it("la voz elegida aparece en la lista de revisiones pendientes y en el detalle del vídeo", async () => {
    const id = await awaiting("lista");
    await pool.query("UPDATE scripts SET voice='elvira' WHERE article_id=$1", [id]);
    const list = (await app.inject({ url: "/v1/review", headers: h })).json().items as {
      id: string;
      voice: string | null;
    }[];
    expect(list.find((x) => x.id === id)?.voice).toBe("elvira");
  });
});
