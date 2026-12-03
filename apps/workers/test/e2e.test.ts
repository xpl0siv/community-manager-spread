import { execFileSync } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyzeArticle } from "@cms/ai";
import { loadConfig } from "@cms/config";
import { addAccount, assertTestDatabase, createPool, dispatchOutbox, migrate, receiveArticle, decideReview } from "@cms/database";
import type { Publisher, PublishResult } from "@cms/publisher-core";
import { probeMedia, renderProject } from "@cms/renderer";
import { encrypt, generateKey, parseKey } from "@cms/secrets";
import { editorialHandler, publishHandler, renderHandler, type Deps } from "../src/handlers.js";

const DB = process.env.TEST_DATABASE_URL;
const REAL_RENDER = process.env.RUN_RENDER_TESTS === "1";
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const ffmpeg = (...a: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a]);

const ARTICLE = { sourceId: "rss1", externalId: "g1", url: "https://e.com/n", title: "Carril bici", language: "es",
  content: "El pleno aprobó un carril bici de 4,5 kilómetros. Según el concejal, las obras empezarán en septiembre." };
const ANALYSIS = { title: "Nuevo carril bici", description: "Resumen", hashtags: ["movilidad"], topic: "local", language: "es", relevance: 0.6, urgency: 0.2,
  facts: [{ statement: "Carril", sourceUrl: ARTICLE.url, excerpt: "carril bici de 4,5 kilómetros" }], summary: "s",
  script: "El pleno aprobó un carril bici de 4,5 kilómetros. Según el concejal, las obras empezarán en septiembre.", needsHumanReview: false, reviewReasons: [] };

describe.skipIf(!DB)("pipeline e2e (postgres real)", { timeout: REAL_RENDER ? 240_000 : 30_000 }, () => {
  const key = generateKey();
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let deps: Deps; let publishCalls: number; let nextResult: () => PublishResult | Promise<PublishResult>;
  const logs: object[] = [];

  beforeAll(async () => {
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
    const dataRoot = await mkdtemp(path.join(os.tmpdir(), "cms-e2e-"));
    const config = loadConfig({ APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: DB!, REDIS_URL: "x", DATA_ROOT: dataRoot, OLLAMA_MODEL: "m", CREDENTIALS_ENCRYPTION_KEY: key });
    publishCalls = 0; nextResult = () => ({ status: "PUBLISHED", remoteId: "chat:1" });
    const fakePublisher: Publisher = {
      platform: "telegram", validate: async () => ({ ok: true, problems: [] }), connect: async () => undefined,
      getAccountInfo: async () => ({ id: "1", name: "n" }), getPublicationStatus: async () => "UNKNOWN",
      publish: async () => { publishCalls++; return nextResult(); }
    };
    const log = { info: (o: object) => logs.push(o), warn: (o: object) => logs.push(o), error: (o: object) => logs.push(o) };
    deps = {
      pool, config, log, encryptionKey: parseKey(key),
      analyze: (a, o) => analyzeArticle(a, { ...o, fetch: (async () => new Response(JSON.stringify({ message: { content: JSON.stringify(ANALYSIS) } }))) as typeof fetch }),
      tts: async ({ outPath }) => { ffmpeg("-f", "lavfi", "-i", "sine=frequency=300:d=3", outPath); },
      render: REAL_RENDER ? renderProject : async ({ output }) => {
        ffmpeg("-f", "lavfi", "-i", "color=c=blue:s=1080x1920:d=4", "-f", "lavfi", "-i", "sine=d=4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", output);
        return { stdout: "" };
      },
      probe: probeMedia,
      publisherFor: () => fakePublisher
    };
    await addAccount(pool, { platform: "telegram", label: "t", credentials: encrypt(parseKey(key), JSON.stringify({ botToken: "x" })), config: { chatId: "@c" }, enabled: true });
  });
  afterAll(async () => { await pool.end(); });

  const drain = async (queue: string, handler: (d: Deps, p: any) => Promise<void>) => {
    const rows: { queue: string; payload: unknown }[] = [];
    await dispatchOutbox(pool, async (r) => { rows.push(r); });
    for (const r of rows) if (r.queue === queue) await handler(deps, r.payload);
    // reencola las filas de otras colas (no despachadas aquí) para el siguiente drain
    for (const r of rows) if (r.queue !== queue) await pool.query("INSERT INTO outbox (queue, payload) VALUES ($1,$2)", [r.queue, JSON.stringify(r.payload)]);
    return rows.filter((r) => r.queue === queue).length;
  };
  const status = async (id: string) => (await pool.query("SELECT status, error FROM articles WHERE id=$1", [id])).rows[0];
  let id = "";

  it("review_all: noticia → análisis → espera aprobación (sin render)", async () => {
    id = (await receiveArticle(pool, ARTICLE)).id;
    expect(await drain("editorial", editorialHandler)).toBe(1);
    expect((await status(id)).status).toBe("AWAITING_REVIEW");
    expect((await pool.query("SELECT count(*)::int n FROM outbox WHERE queue='render' AND dispatched_at IS NULL")).rows[0].n).toBe(0);
  });
  it("editorial es idempotente ante redelivery", async () => {
    await editorialHandler(deps, { articleId: id });
    expect((await pool.query("SELECT count(*)::int n FROM editorial_reviews WHERE article_id=$1", [id])).rows[0].n).toBe(1);
  });
  it("aprobación humana → render validado → trabajo de publicación", async () => {
    expect(await decideReview(pool, id, "approve", "tester")).toBe(true);
    expect(await drain("render", renderHandler)).toBe(1);
    expect((await status(id)).status).toBe("RENDERED");
    const m = (await pool.query("SELECT kind, validated, sha256 FROM media_assets WHERE article_id=$1 ORDER BY kind", [id])).rows;
    expect(m.map((x) => x.kind)).toEqual(["audio", "video"]);
    expect(m.every((x) => x.validated && x.sha256.length === 64)).toBe(true);
    expect((await pool.query("SELECT count(*)::int n FROM publication_jobs")).rows[0].n).toBe(1);
  });
  it("publica una vez y es idempotente ante redelivery", async () => {
    expect(await drain("publish", publishHandler)).toBe(1);
    const job = (await pool.query("SELECT id, status FROM publication_jobs")).rows[0];
    expect(job.status).toBe("PUBLISHED");
    await publishHandler(deps, { jobId: job.id });
    expect(publishCalls).toBe(1);
    expect((await pool.query("SELECT remote_id FROM publications")).rows).toEqual([{ remote_id: "chat:1" }]);
  });
  it("error ambiguo => UNKNOWN y no se reintenta solo", async () => {
    nextResult = () => ({ status: "UNKNOWN", error: "timeout" });
    const a = (await receiveArticle(pool, { ...ARTICLE, externalId: "g2" })).id;
    await drain("editorial", editorialHandler); await decideReview(pool, a, "approve", "t"); await drain("render", renderHandler);
    await drain("publish", publishHandler);
    const job = (await pool.query("SELECT id, status FROM publication_jobs WHERE status<>'PUBLISHED'")).rows[0];
    expect(job.status).toBe("UNKNOWN");
    const before = publishCalls;
    await publishHandler(deps, { jobId: job.id }); await publishHandler(deps, { jobId: job.id });
    expect(publishCalls).toBe(before);
  });
  it("caída durante la publicación (PROCESSING en redelivery) => UNKNOWN, sin republicar", async () => {
    const a = (await receiveArticle(pool, { ...ARTICLE, externalId: "g3" })).id;
    await drain("editorial", editorialHandler); await decideReview(pool, a, "approve", "t"); await drain("render", renderHandler);
    const jid = (await pool.query("SELECT j.id FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1", [a])).rows[0].id;
    await pool.query("UPDATE publication_jobs SET status='PROCESSING' WHERE id=$1", [jid]);
    const before = publishCalls;
    await publishHandler(deps, { jobId: jid });
    expect((await pool.query("SELECT status FROM publication_jobs WHERE id=$1", [jid])).rows[0].status).toBe("UNKNOWN");
    expect(publishCalls).toBe(before);
  });
  it("excepción inesperada del publicador => UNKNOWN (no FAILED)", async () => {
    nextResult = () => { throw new Error("boom"); };
    const a = (await receiveArticle(pool, { ...ARTICLE, externalId: "g4" })).id;
    await drain("editorial", editorialHandler); await decideReview(pool, a, "approve", "t"); await drain("render", renderHandler);
    await drain("publish", publishHandler);
    expect((await pool.query("SELECT status FROM publication_jobs ORDER BY updated_at DESC LIMIT 1")).rows[0].status).toBe("UNKNOWN");
  });
  it("hecho inventado por la IA => FAILED sin reintento ciego", async () => {
    const bad = { ...ANALYSIS, facts: [{ statement: "x", sourceUrl: ARTICLE.url, excerpt: "no existe en la fuente" }] };
    const d2 = { ...deps, analyze: (a: any, o: any) => analyzeArticle(a, { ...o, fetch: (async () => new Response(JSON.stringify({ message: { content: JSON.stringify(bad) } }))) as typeof fetch }) };
    const a = (await receiveArticle(pool, { ...ARTICLE, externalId: "g5" })).id;
    await expect(editorialHandler(d2, { articleId: a })).rejects.toThrow(/verificable/);
    expect((await status(a)).status).toBe("FAILED");
  });
  it("las credenciales nunca aparecen en los logs", () => { expect(JSON.stringify(logs)).not.toContain('"botToken"'); });
});
