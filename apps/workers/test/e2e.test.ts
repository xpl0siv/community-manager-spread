import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyzeArticle, literalContent } from "@cms/ai";
import { loadConfig } from "@cms/config";
import { INSTRUMENTS } from "@cms/market";
import {
  addAccount,
  assertTestDatabase,
  createPool,
  decideReview,
  decideVideo,
  getArticleSource,
  dispatchOutbox,
  getVideoEditRow,
  migrate,
  receiveArticle,
  requestReconcile,
  requestRegenerate,
  saveVideoEdits,
  setChannelContext,
  setArticleVisuals,
  getSetting,
  setSetting,
  latestMetrics
} from "@cms/database";
import { EditorialAnalysis } from "@cms/contracts";
import { existsSync } from "node:fs";
import type { Publisher, PublishResult } from "@cms/publisher-core";
import { lintProject, probeMedia, renderProject, tutorialContent } from "@cms/renderer";
import { decrypt, encrypt, generateKey, parseKey } from "@cms/secrets";
import { collectMetrics, editorialHandler, publishHandler, renderHandler, type Deps } from "../src/handlers.js";

const DB = process.env.TEST_DATABASE_URL;
const REAL_RENDER = process.env.RUN_RENDER_TESTS === "1";
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const ffmpeg = (...a: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a]);

const ARTICLE = {
  sourceId: "rss1",
  externalId: "g1",
  url: "https://e.com/n",
  title: "Carril bici",
  language: "es",
  content:
    "El pleno aprobó un carril bici de 4,5 kilómetros en Valencia. Según el concejal, las obras empezarán en septiembre."
};
const ANALYSIS = {
  category: "local",
  location: { name: "Valencia", excerpt: "kilómetros en Valencia" },
  dataPoints: [{ label: "Longitud", value: 4.5, unit: "km", excerpt: "carril bici de 4,5 kilómetros" }],
  imageQueries: ["bicycle lane"],
  scenes: [
    { anchor: "El pleno aprobó", layout: "hero", icons: ["bicycle"], keyword: "carril bici" },
    { anchor: "4,5 kilómetros", layout: "stat", value: 4.5, unit: "km", label: "carril bici" },
    { anchor: "Según el concejal", layout: "duo", icons: ["city hall", "calendar"] }
  ],
  direction: { palette: "teal", mood: "calm", background: "waves", transition: "fade" },
  title: "Nuevo carril bici",
  description: "Resumen",
  hashtags: ["movilidad"],
  topic: "local",
  language: "es",
  relevance: 0.6,
  urgency: 0.2,
  facts: [{ statement: "Carril", sourceUrl: ARTICLE.url, excerpt: "carril bici de 4,5 kilómetros" }],
  summary: "s",
  script: "El pleno aprobó un carril bici de 4,5 kilómetros. Según el concejal, las obras empezarán en septiembre.",
  needsHumanReview: false,
  reviewReasons: []
};

describe.skipIf(!DB)("pipeline e2e (postgres real)", { timeout: REAL_RENDER ? 240_000 : 30_000 }, () => {
  const key = generateKey();
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  const imageQueries: string[] = [];
  const jpeg = () => {
    const f = path.join(os.tmpdir(), `cms-e2e-${process.pid}.jpg`);
    ffmpeg("-f", "lavfi", "-i", "gradients=s=1600x2400:d=1", "-frames:v", "1", f);
    return readFileSync(f);
  };
  let deps: Deps;
  let publishCalls: number;
  let nextResult: () => PublishResult | Promise<PublishResult>;
  const logs: object[] = [];

  beforeAll(async () => {
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
    const dataRoot = await mkdtemp(path.join(os.tmpdir(), "cms-e2e-"));
    const config = loadConfig({
      APP_ENV: "test",
      API_KEY: "k".repeat(32),
      DATABASE_URL: DB!,
      REDIS_URL: "x",
      DATA_ROOT: dataRoot,
      OLLAMA_MODEL: "m",
      AI_MODE: "full",
      CREDENTIALS_ENCRYPTION_KEY: key
    });
    publishCalls = 0;
    nextResult = () => ({ status: "PUBLISHED", remoteId: "chat:1" });
    const fakePublisher: Publisher = {
      platform: "telegram",
      validate: async () => ({ ok: true, problems: [] }),
      connect: async () => undefined,
      getAccountInfo: async () => ({ id: "1", name: "n" }),
      getPublicationStatus: async () => "UNKNOWN",
      publish: async () => {
        publishCalls++;
        return nextResult();
      }
    };
    const log = {
      info: (o: object) => logs.push(o),
      warn: (o: object) => logs.push(o),
      error: (o: object) => logs.push(o)
    };
    deps = {
      pool,
      config,
      log,
      encryptionKey: parseKey(key),
      analyze: (a, o) =>
        analyzeArticle(a, {
          ...o,
          fetch: (async () =>
            new Response(JSON.stringify({ message: { content: JSON.stringify(ANALYSIS) } }))) as typeof fetch
        }),
      tts: async ({ outPath }) => {
        ffmpeg("-f", "lavfi", "-i", "sine=frequency=300:d=3", outPath);
        return {
          cues: [
            { start: 0.1, end: 1.6, text: "El pleno aprobó un carril bici de 4,5 kilómetros en Valencia." },
            { start: 1.9, end: 3, text: "Según el concejal, las obras empezarán en septiembre." }
          ],
          source: "sentences" as const
        };
      },
      fetchImages: async (queries) => {
        imageQueries.push(...queries);
        return [
          {
            query: queries[0]!,
            data: jpeg(),
            contentType: "image/jpeg",
            candidate: {
              url: "https://img.example/a.jpg",
              license: "cc0",
              creator: "Ana",
              provider: "flickr",
              landingUrl: "https://flickr.example/a"
            }
          }
        ];
      },
      render: REAL_RENDER
        ? renderProject
        : async ({ output }) => {
            ffmpeg(
              "-f",
              "lavfi",
              "-i",
              "color=c=blue:s=1080x1920:d=4",
              "-f",
              "lavfi",
              "-i",
              "sine=d=4",
              "-c:v",
              "libx264",
              "-pix_fmt",
              "yuv420p",
              "-c:a",
              "aac",
              "-shortest",
              output
            );
            return { stdout: "", stderr: "" };
          },
      probe: probeMedia,
      lint: lintProject,
      publisherFor: () => fakePublisher
    };
    await addAccount(pool, {
      platform: "telegram",
      label: "t",
      credentials: encrypt(parseKey(key), JSON.stringify({ botToken: "x" })),
      config: { chatId: "@c" },
      enabled: true
    });
  });
  afterAll(async () => {
    await pool.end();
  });

  const drain = async (queue: string, handler: (d: Deps, p: any) => Promise<void>) => {
    const rows: { queue: string; payload: unknown }[] = [];
    await dispatchOutbox(pool, async (r) => {
      rows.push(r);
    });
    for (const r of rows) if (r.queue === queue) await handler(deps, r.payload);
    // reencola las filas de otras colas (no despachadas aquí) para el siguiente drain
    for (const r of rows)
      if (r.queue !== queue)
        await pool.query("INSERT INTO outbox (queue, payload) VALUES ($1,$2)", [r.queue, JSON.stringify(r.payload)]);
    return rows.filter((r) => r.queue === queue).length;
  };
  /** noticia → análisis → aprobación de guion → render → aprobación de vídeo (deja la publicación encolada) */
  const toPublish = async (externalId: string, d: Deps = deps) => {
    const id = (await receiveArticle(pool, { ...ARTICLE, externalId })).id;
    await drain("editorial", (x, p) => editorialHandler(d, p));
    await decideReview(pool, id, "approve", "t");
    await drain("render", (x, p) => renderHandler(d, p));
    await decideVideo(pool, id, "approve", "t");
    return id;
  };
  const status = async (id: string) =>
    (await pool.query("SELECT status, error FROM articles WHERE id=$1", [id])).rows[0];
  let id = "";

  it("review_all: noticia → análisis → espera aprobación (sin render)", async () => {
    id = (await receiveArticle(pool, ARTICLE)).id;
    expect(await drain("editorial", editorialHandler)).toBe(1);
    expect((await status(id)).status).toBe("AWAITING_REVIEW");
    expect(
      (await pool.query("SELECT count(*)::int n FROM outbox WHERE queue='render' AND dispatched_at IS NULL")).rows[0].n
    ).toBe(0);
  });
  it("editorial es idempotente ante redelivery", async () => {
    await editorialHandler(deps, { articleId: id });
    expect(
      (await pool.query("SELECT count(*)::int n FROM editorial_reviews WHERE article_id=$1", [id])).rows[0].n
    ).toBe(1);
  });
  it("aprobación del guion → render validado → espera la aprobación del VÍDEO (nada se publica aún)", async () => {
    expect(await decideReview(pool, id, "approve", "tester")).toBe(true);
    expect(await drain("render", renderHandler)).toBe(1);
    expect((await status(id)).status).toBe("AWAITING_VIDEO_REVIEW");
    const m = (
      await pool.query("SELECT kind, validated, sha256 FROM media_assets WHERE article_id=$1 ORDER BY kind", [id])
    ).rows;
    expect(m.map((x) => x.kind)).toEqual(["audio", "video"]);
    expect(m.every((x) => x.validated && x.sha256.length === 64)).toBe(true);
    expect((await pool.query("SELECT status FROM publication_jobs")).rows).toEqual([{ status: "PENDING" }]);
    expect(
      (await pool.query("SELECT count(*)::int n FROM outbox WHERE queue='publish' AND dispatched_at IS NULL")).rows[0].n
    ).toBe(0);
    expect(await drain("publish", publishHandler)).toBe(0);
    expect(publishCalls).toBe(0);
  });
  it("el render usa las escenas verificadas y el log lo refleja", () => {
    const l = logs.find((x: any) => Array.isArray(x.sceneLayouts)) as any;
    expect(l).toMatchObject({
      scenes: 2,
      sceneLayouts: ["hero", "stat"],
      scenesInferred: false,
      ttsTimings: "sentences",
      palette: "teal",
      mood: "calm",
      backdrop: "waves",
      transition: "fade",
      lintErrors: 0,
      lintFallback: false
    });
  });
  it("registra plantilla, créditos de las imágenes y usa las consultas verificadas de la IA", async () => {
    expect(imageQueries).toEqual(["bicycle lane"]);
    expect(
      (await pool.query("SELECT template, template_version FROM scripts WHERE article_id=$1", [id])).rows[0]
    ).toEqual({ template: "news-vertical", template_version: "0.4.0" });
    expect(
      (await pool.query("SELECT license, creator, source_url FROM article_visuals WHERE article_id=$1", [id])).rows
    ).toEqual([{ license: "cc0", creator: "Ana", source_url: "https://img.example/a.jpg" }]);
  });
  it("aprobar el vídeo encola la publicación; el vídeo pendiente aparece en la lista", async () => {
    expect(
      (await pool.query("SELECT count(*)::int n FROM articles WHERE status='AWAITING_VIDEO_REVIEW'")).rows[0].n
    ).toBe(1);
    expect(await decideVideo(pool, id, "approve", "tester")).toBe(true);
    expect(await decideVideo(pool, id, "approve", "tester")).toBe(false); // no se puede aprobar dos veces
    expect((await status(id)).status).toBe("RENDERED");
    expect((await pool.query("SELECT count(*)::int n FROM outbox WHERE queue='publish'")).rows[0].n).toBe(1);
  });
  it("publica una vez y es idempotente ante redelivery", async () => {
    expect(await drain("publish", publishHandler)).toBe(1);
    const job = (await pool.query("SELECT id, status FROM publication_jobs")).rows[0];
    expect(job.status).toBe("PUBLISHED");
    await publishHandler(deps, { jobId: job.id });
    expect(publishCalls).toBe(1);
    expect((await pool.query("SELECT remote_id FROM publications")).rows).toEqual([{ remote_id: "chat:1" }]);
  });
  it("rechazar el vídeo cancela las publicaciones y no publica nada", async () => {
    const a = (await receiveArticle(pool, { ...ARTICLE, externalId: "g-reject" })).id;
    await drain("editorial", editorialHandler);
    await decideReview(pool, a, "approve", "t");
    await drain("render", renderHandler);
    expect(await decideVideo(pool, a, "reject", "t")).toBe(true);
    expect((await status(a)).status).toBe("REJECTED");
    expect(
      (
        await pool.query(
          "SELECT j.status FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1",
          [a]
        )
      ).rows
    ).toEqual([{ status: "CANCELLED" }]);
    const before = publishCalls;
    expect(await drain("publish", publishHandler)).toBe(0);
    expect(publishCalls).toBe(before);
  });
  it("review_flagged con noticia no marcada: sin aprobaciones, pasa directa a publicar", async () => {
    const d2: Deps = { ...deps, config: { ...deps.config, EDITORIAL_MODE: "review_flagged" } };
    nextResult = () => ({ status: "PUBLISHED", remoteId: "chat:2" });
    const a = (await receiveArticle(pool, { ...ARTICLE, externalId: "g-flagged" })).id;
    await drain("editorial", (_d, p) => editorialHandler(d2, p));
    expect((await status(a)).status).toBe("APPROVED");
    await drain("render", (_d, p) => renderHandler(d2, p));
    expect((await status(a)).status).toBe("RENDERED");
    const before = publishCalls;
    await drain("publish", publishHandler);
    expect(publishCalls).toBe(before + 1);
  });
  it("si el linter de HyperFrames detecta errores en lo que propone el modelo, se usa el respaldo inferido del guion", async () => {
    let calls = 0;
    const lintBad: Deps = {
      ...deps,
      lint: async () =>
        calls++ === 0
          ? {
              errors: 2,
              warnings: 0,
              findings: [{ code: "gsap_non_transform_motion", severity: "error" as const, message: "x" }]
            }
          : { errors: 0, warnings: 0, findings: [] }
    };
    const before = logs.length;
    const a = await toPublish("g-lintfb", lintBad);
    expect((await status(a)).status).toBe("RENDERED");
    const l = logs.slice(before).find((x: any) => Array.isArray(x.sceneLayouts)) as any;
    expect(l).toMatchObject({ lintFallback: true, scenesInferred: true });
    expect(calls).toBe(1);
    await drain("publish", publishHandler);
  });
  it("si la búsqueda de imágenes falla o IMAGES_ENABLED=false, el vídeo se genera igualmente", async () => {
    const boom: Deps = {
      ...deps,
      fetchImages: async () => {
        throw new Error("sin red");
      }
    };
    const a = await toPublish("g-noimg", boom);
    await drain("publish", publishHandler);
    expect((await status(a)).status).toBe("RENDERED");
    expect((await pool.query("SELECT count(*)::int n FROM article_visuals WHERE article_id=$1", [a])).rows[0].n).toBe(
      0
    );
    const off: Deps = { ...deps, config: { ...deps.config, IMAGES_ENABLED: false } };
    const before = imageQueries.length;
    const b = await toPublish("g-imgoff", off);
    await drain("publish", publishHandler);
    expect((await status(b)).status).toBe("RENDERED");
    expect(imageQueries.length).toBe(before);
  });
  it("error ambiguo => UNKNOWN y no se reintenta solo", async () => {
    nextResult = () => ({ status: "UNKNOWN", error: "timeout" });
    await toPublish("g2");
    await drain("publish", publishHandler);
    const job = (await pool.query("SELECT id, status FROM publication_jobs WHERE status='UNKNOWN'")).rows[0];
    expect(job?.status).toBe("UNKNOWN");
    const before = publishCalls;
    await publishHandler(deps, { jobId: job.id });
    await publishHandler(deps, { jobId: job.id });
    expect(publishCalls).toBe(before);
  });
  it("caída durante la publicación (PROCESSING en redelivery) => UNKNOWN, sin republicar", async () => {
    const a = await toPublish("g3");
    const jid = (
      await pool.query(
        "SELECT j.id FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1",
        [a]
      )
    ).rows[0].id;
    await pool.query("UPDATE publication_jobs SET status='PROCESSING' WHERE id=$1", [jid]);
    const before = publishCalls;
    await publishHandler(deps, { jobId: jid });
    expect((await pool.query("SELECT status FROM publication_jobs WHERE id=$1", [jid])).rows[0].status).toBe("UNKNOWN");
    expect(publishCalls).toBe(before);
  });
  it("excepción inesperada del publicador => UNKNOWN (no FAILED)", async () => {
    nextResult = () => {
      throw new Error("boom");
    };
    await toPublish("g4");
    await drain("publish", publishHandler);
    expect(
      (await pool.query("SELECT status FROM publication_jobs ORDER BY updated_at DESC LIMIT 1")).rows[0].status
    ).toBe("UNKNOWN");
  });
  it("hecho inventado por la IA => FAILED sin reintento ciego", async () => {
    const bad = { ...ANALYSIS, facts: [{ statement: "x", sourceUrl: ARTICLE.url, excerpt: "no existe en la fuente" }] };
    const d2 = {
      ...deps,
      analyze: (a: any, o: any) =>
        analyzeArticle(a, {
          ...o,
          fetch: (async () =>
            new Response(JSON.stringify({ message: { content: JSON.stringify(bad) } }))) as typeof fetch
        })
    };
    const a = (await receiveArticle(pool, { ...ARTICLE, externalId: "g5" })).id;
    await expect(editorialHandler(d2, { articleId: a })).rejects.toThrow(/verificable/);
    expect((await status(a)).status).toBe("FAILED");
  });
  const jobOf = async (a: string) =>
    (
      await pool.query(
        "SELECT j.id, j.status, j.remote_hint, j.last_error FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1",
        [a]
      )
    ).rows[0];
  it("UNKNOWN guarda la pista; reconcile lo resuelve a PUBLISHED o FAILED y nunca republica", async () => {
    let reconciled: PublishResult = { status: "UNKNOWN", error: "aún no" };
    const pub = {
      ...(deps.publisherFor("telegram", {}, {}) as Publisher),
      publish: async () => {
        publishCalls++;
        return { status: "UNKNOWN", error: "timeout", hint: "sesion|123" } as PublishResult;
      },
      reconcile: async (h: string) => {
        expect(h).toBe("sesion|123");
        return reconciled;
      }
    };
    const removed: string[] = [];
    const d2: Deps = { ...deps, publisherFor: () => pub, removePublic: async (k) => void removed.push(k) };
    const a = await toPublish("g-reconcile", d2);
    await drain("publish", (_d, p) => publishHandler(d2, p));
    const j = await jobOf(a);
    expect(j).toMatchObject({ status: "UNKNOWN", remote_hint: "sesion|123" });
    expect(await requestReconcile(pool, j.id)).toBe("queued");
    const before = publishCalls;
    await drain("publish", (_d, p) => publishHandler(d2, p));
    expect((await jobOf(a)).status).toBe("UNKNOWN"); // sigue sin saberse
    expect(removed).toEqual([]); // la plataforma aún podría estar descargando el vídeo temporal
    reconciled = { status: "PUBLISHED", remoteId: "yt:99", remoteUrl: "https://y/99" };
    await requestReconcile(pool, j.id);
    await drain("publish", (_d, p) => publishHandler(d2, p));
    expect((await jobOf(a)).status).toBe("PUBLISHED");
    expect(removed).toEqual([`cms/${j.id}.mp4`]); // resuelto: el vídeo temporal de S3/R2 se borra
    expect((await pool.query("SELECT remote_id FROM publications WHERE job_id=$1", [j.id])).rows).toEqual([
      { remote_id: "yt:99" }
    ]);
    expect(await requestReconcile(pool, j.id)).toBe("not_unknown");
    expect(publishCalls).toBe(before);
    // FAILED: se puede afirmar que no se publicó
    reconciled = { status: "FAILED", error: "sesión caducada" };
    const b = await toPublish("g-reconcile2", d2);
    await drain("publish", (_d, p) => publishHandler(d2, p));
    const jb = await jobOf(b);
    await requestReconcile(pool, jb.id);
    await drain("publish", (_d, p) => publishHandler(d2, p));
    expect((await jobOf(b)).status).toBe("FAILED");
    expect(removed).toEqual([`cms/${j.id}.mp4`, `cms/${jb.id}.mp4`]);
  });
  it("una plataforma que exige URL pública falla de forma limpia si no hay almacén, y sube/borra si lo hay", async () => {
    const seen: (string | undefined)[] = [];
    const pub = {
      ...(deps.publisherFor("telegram", {}, {}) as Publisher),
      needsPublicUrl: true,
      publish: async (i: { publicUrl?: string }) => {
        seen.push(i.publicUrl);
        return { status: "PUBLISHED", remoteId: "ig:1" } as PublishResult;
      }
    };
    const noStore: Deps = { ...deps, publisherFor: () => pub };
    const a = await toPublish("g-pub1", noStore);
    await drain("publish", (_d, p) => publishHandler(noStore, p));
    expect(await jobOf(a)).toMatchObject({ status: "FAILED" });
    expect((await jobOf(a)).last_error).toMatch(/S3_/);
    expect(seen).toEqual([]);
    let removed = 0;
    const withStore: Deps = {
      ...noStore,
      uploadPublic: async (_f, k) => ({
        url: `https://s.example/${k}?sig`,
        remove: async () => {
          removed++;
        }
      })
    };
    const b = await toPublish("g-pub2", withStore);
    await drain("publish", (_d, p) => publishHandler(withStore, p));
    expect((await jobOf(b)).status).toBe("PUBLISHED");
    expect(seen[0]).toMatch(/^https:\/\/s\.example\/cms\/.+\.mp4\?sig$/);
    expect(removed).toBe(1);
  });
  it("dos reconciliaciones simultáneas no llaman dos veces a la plataforma; cuenta desactivada cancela lo pendiente", async () => {
    let calls = 0;
    const pub = {
      ...(deps.publisherFor("telegram", {}, {}) as Publisher),
      publish: async () => ({ status: "UNKNOWN", error: "t", hint: "h" }) as PublishResult,
      reconcile: async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 100));
        return { status: "PUBLISHED", remoteId: "ig:7" } as PublishResult;
      }
    };
    const d2: Deps = { ...deps, publisherFor: () => pub };
    const a = await toPublish("g-race", d2);
    await drain("publish", (_d, p) => publishHandler(d2, p));
    const j = await jobOf(a);
    await Promise.all([
      publishHandler(d2, { jobId: j.id, reconcile: true }),
      publishHandler(d2, { jobId: j.id, reconcile: true })
    ]);
    expect(calls).toBe(1);
    expect((await jobOf(a)).status).toBe("PUBLISHED");
    // cuenta desactivada: el trabajo pendiente no se publica
    const b = await toPublish("g-disabled", d2);
    await pool.query("UPDATE social_accounts SET enabled=false WHERE label='t'");
    const before = publishCalls;
    await drain("publish", (_d, p) => publishHandler(d2, p));
    expect((await jobOf(b)).status).toBe("CANCELLED");
    expect(publishCalls).toBe(before);
    await pool.query("UPDATE social_accounts SET enabled=true WHERE label='t'");
  });
  it("los tokens rotados se guardan cifrados en la cuenta", async () => {
    const d2: Deps = {
      ...deps,
      publisherFor: (_p, _c, _k, onRotate) => ({
        ...(deps.publisherFor("telegram", {}, {}) as Publisher),
        publish: async () => {
          await onRotate!({ refreshToken: "NUEVO_REFRESH" });
          return { status: "PUBLISHED", remoteId: "x:1" } as PublishResult;
        }
      })
    };
    await toPublish("g-rot", d2);
    await drain("publish", (_d, p) => publishHandler(d2, p));
    const row = (await pool.query("SELECT credentials_encrypted FROM social_accounts WHERE label='t'")).rows[0];
    expect(JSON.parse(decrypt(parseKey(key), row.credentials_encrypted))).toMatchObject({
      botToken: "x",
      refreshToken: "NUEVO_REFRESH"
    });
    expect(row.credentials_encrypted.toString("utf8")).not.toContain("NUEVO_REFRESH");
    expect(
      JSON.stringify(
        (await pool.query("SELECT detail FROM audit_logs WHERE action='account.credentials_rotated'")).rows
      )
    ).not.toContain("NUEVO_REFRESH");
  });
  it("motor nativo: se usa si está disponible, y si falla en «auto» se cae a HyperFrames", async () => {
    let nat = 0,
      hf = 0;
    const fakeVideo = (output: string) =>
      ffmpeg(
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=1080x1920:d=4",
        "-f",
        "lavfi",
        "-i",
        "sine=d=4",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        output
      );
    const okNative: Deps = {
      ...deps,
      nativeAvailable: () => true,
      renderNative: async (o) => {
        nat++;
        expect(o.plan.width).toBe(1080);
        expect(o.plan.root.kids?.length).toBeGreaterThan(3);
        // apertura épica: sin miniatura elegida, la portada se compone al vuelo y es el primer fotograma (despejada a 0,95 s)
        expect(o.plan.root.kids?.some((n) => n.k === "group" && n.vis?.[0] === 0 && n.vis[1] === 0.95)).toBe(true);
        fakeVideo(o.output);
        return { stdout: "", stderr: "" };
      },
      render: async ({ output }) => {
        hf++;
        fakeVideo(output);
        return { stdout: "", stderr: "" };
      }
    };
    const before = logs.length;
    const a = await toPublish("g-native1", okNative);
    expect((await status(a)).status).toBe("RENDERED");
    expect({ nat, hf }).toEqual({ nat: 1, hf: 0 });
    expect(logs.slice(before).find((x: any) => x.engine)).toMatchObject({ engine: "native" });
    const badNative: Deps = {
      ...okNative,
      renderNative: async () => {
        nat++;
        throw new Error("binario roto");
      }
    };
    const b = await toPublish("g-native2", badNative);
    expect((await status(b)).status).toBe("RENDERED");
    expect({ nat, hf }).toEqual({ nat: 2, hf: 1 });
    const only: Deps = { ...badNative, config: { ...badNative.config, RENDER_ENGINE: "native" } };
    const c = (await receiveArticle(pool, { ...ARTICLE, externalId: "g-native3" })).id;
    await drain("editorial", (_d, p) => editorialHandler(only, p));
    await decideReview(pool, c, "approve", "t");
    await drain("render", (_d, p) => renderHandler(only, p).catch(() => undefined));
    expect(hf).toBe(1); // en modo «native» no hay caída a HyperFrames
  });
  it("GIPHY: opcional y solo con motor nativo; el sticker lleva atribución y queda registrado con su licencia", async () => {
    let gifCalls = 0;
    let seen: any;
    const fakeVideo = (output: string) =>
      ffmpeg(
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=1080x1920:d=4",
        "-f",
        "lavfi",
        "-i",
        "sine=d=4",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        output
      );
    const gifFile = path.join(os.tmpdir(), `cms-e2e-${process.pid}.gif`);
    writeFileSync(gifFile, Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(10)]));
    const mk = (over: object = {}): Deps => ({
      ...deps,
      nativeAvailable: () => true,
      config: { ...deps.config, GIPHY_ENABLED: true, ...over } as Deps["config"],
      renderNative: async (o) => {
        seen = o.plan;
        fakeVideo(o.output);
        return { stdout: "", stderr: "" };
      },
      fetchGif: async ({ category, dir }) => {
        gifCalls++;
        expect(["local", "other"]).toContain(category);
        expect(dir).toContain("cms");
        return {
          path: gifFile,
          width: 200,
          height: 200,
          record: {
            query: "bicycle",
            provider: "giphy",
            sourceUrl: "https://media0.giphy.com/media/x/200.gif",
            landingUrl: "https://giphy.com/gifs/x",
            license: "giphy",
            creator: "autor"
          }
        };
      }
    });
    const a = await toPublish("g-giphy1", mk());
    expect((await status(a)).status).toBe("RENDERED");
    expect(gifCalls).toBe(1);
    const gifNode = JSON.stringify(seen).includes('"k":"gif"');
    expect(gifNode).toBe(true);
    expect(JSON.stringify(seen)).toContain("GIF vía GIPHY");
    expect(
      (
        await pool.query(
          "SELECT provider, license, creator FROM article_visuals WHERE article_id=$1 AND provider='giphy'",
          [a]
        )
      ).rows
    ).toEqual([{ provider: "giphy", license: "giphy", creator: "autor" }]);
    // apagado => ninguna llamada; con HyperFrames forzado => ninguna llamada
    await toPublish("g-giphy2", mk({ GIPHY_ENABLED: false }));
    await toPublish("g-giphy3", mk({ RENDER_ENGINE: "hyperframes" }));
    expect(gifCalls).toBe(1);
    // si GIPHY falla, el vídeo se genera igualmente sin sticker
    const broken: Deps = {
      ...mk(),
      fetchGif: async () => {
        throw new Error("sin red");
      }
    };
    const b = await toPublish("g-giphy4", broken);
    expect((await status(b)).status).toBe("RENDERED");
    expect(JSON.stringify(seen)).not.toContain('"k":"gif"');
  });
  it("edición desde el panel: fondos elegidos a mano, texto nuevo y regenerar (sin buscar otra vez)", async () => {
    const downloads: string[] = [];
    const d2: Deps = {
      ...deps,
      downloadImage: (async (url: string) => {
        downloads.push(url);
        return { data: jpeg(), contentType: "image/jpeg" };
      }) as never
    };
    const id = (await receiveArticle(pool, { ...ARTICLE, externalId: "edit1" })).id;
    await drain("editorial", (x, p) => editorialHandler(d2, p));
    await decideReview(pool, id, "approve", "t");
    await drain("render", (x, p) => renderHandler(d2, p));
    expect((await status(id)).status).toBe("AWAITING_VIDEO_REVIEW");
    const bg0 = path.join(deps.config.DATA_ROOT, "renders", `${id}-bg0.jpg`);
    expect(existsSync(bg0)).toBe(true); // el render automático deja copia del fondo para el panel

    // el editor elige un fondo a mano y cambia el texto
    const row = (await getVideoEditRow(pool, id))!;
    const a = EditorialAnalysis.parse(row.analysis);
    a.script = "Texto editado a mano: el pleno aprobó el carril bici y las obras empiezan en septiembre.";
    a.category = "politics";
    a.imagesMode = "pinned";
    a.pinnedImages = [
      { url: "https://cdn.example/elegida.jpg", provider: "pixabay", license: "pixabay", creator: "Luis" }
    ];
    expect(await saveVideoEdits(pool, id, a, "admin-panel", ["script", "category", "images"])).toBe("ok");
    const queriesBefore = imageQueries.length;
    expect(await requestRegenerate(pool, id, "admin-panel")).toEqual({ ok: true });
    expect((await status(id)).status).toBe("APPROVED");
    await drain("render", (x, p) => renderHandler(d2, p));
    expect((await status(id)).status).toBe("AWAITING_VIDEO_REVIEW");
    expect(downloads).toEqual(["https://cdn.example/elegida.jpg"]);
    expect(imageQueries.length).toBe(queriesBefore); // usa lo elegido: no vuelve a buscar
    expect(existsSync(bg0)).toBe(true);
    const vis = (await pool.query("SELECT provider, creator, license FROM article_visuals WHERE article_id=$1", [id]))
      .rows;
    expect(vis).toEqual([{ provider: "pixabay", creator: "Luis", license: "pixabay" }]); // la licencia y el autor del fondo elegido quedan registrados
    expect((await pool.query("SELECT body FROM scripts WHERE article_id=$1", [id])).rows[0].body).toMatch(
      /^Texto editado/
    );
    // «sin fotos»: no hay descargas ni copia de fondo
    const a2 = EditorialAnalysis.parse((await getVideoEditRow(pool, id))!.analysis);
    a2.imagesMode = "none";
    await saveVideoEdits(pool, id, a2, "admin-panel", ["images"]);
    await requestRegenerate(pool, id, "admin-panel");
    await drain("render", (x, p) => renderHandler(d2, p));
    expect(downloads).toHaveLength(1);
    expect(existsSync(bg0)).toBe(false);
    expect((await pool.query("SELECT count(*)::int n FROM article_visuals WHERE article_id=$1", [id])).rows[0].n).toBe(
      0
    );
  });
  it("parallax: con el motor nativo y el modelo, cada foto lleva su mapa de profundidad; sin ellos va plana y se avisa", async () => {
    let seen: any;
    const estimated: string[] = [];
    const warns: string[] = [];
    const mk = (depthOk: boolean, over: object = {}): Deps => ({
      ...deps,
      log: { ...deps.log, warn: (_o: object, m?: string) => warns.push(String(m)) } as Deps["log"],
      nativeAvailable: () => true,
      config: { ...deps.config, PARALLAX_DEFAULT: true, ...over } as Deps["config"],
      depth: {
        available: async () => (depthOk ? { ok: true } : { ok: false, reason: "falta el modelo de prueba" }),
        estimate: async (img: string, out: string) => {
          estimated.push(img);
          writeFileSync(out, "gris");
        }
      } as never,
      renderNative: async (o) => {
        seen = o.plan;
        ffmpeg(
          "-f",
          "lavfi",
          "-i",
          "color=c=blue:s=1080x1920:d=4",
          "-f",
          "lavfi",
          "-i",
          "sine=d=4",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-shortest",
          o.output
        );
        return { stdout: "", stderr: "" };
      }
    });
    const flat = (n: any): any[] => [n, ...(n.kids ?? []).flatMap(flat)];
    const a = await toPublish("g-par1", mk(true));
    expect((await status(a)).status).toBe("RENDERED");
    const par = flat(seen.root).filter((n) => n.k === "par");
    expect(par).toHaveLength(1);
    expect(par[0].st.depth).toMatch(/img0\.jpg\.depth\.png$/);
    expect(par[0].tw.some((t: any) => t.p === "val" && t.f === 0 && t.t === 1)).toBe(true);
    expect(estimated).toHaveLength(1);

    const b = await toPublish("g-par2", mk(false));
    expect((await status(b)).status).toBe("RENDERED");
    expect(flat(seen.root).some((n) => n.k === "par")).toBe(false);
    expect(flat(seen.root).some((n) => n.k === "img" && String(n.st?.path).endsWith("img0.jpg"))).toBe(true);
    expect(warns.join("\n")).toContain("parallax omitido: falta el modelo de prueba");
    expect(estimated).toHaveLength(1); // sin modelo no se intenta

    // apagado por defecto: no se toca nada
    const c = await toPublish("g-par3", mk(true, { PARALLAX_DEFAULT: false }));
    expect((await status(c)).status).toBe("RENDERED");
    expect(flat(seen.root).some((n) => n.k === "par")).toBe(false);
    expect(estimated).toHaveLength(1);
  });
  it("contexto predeterminado de la cuenta: el análisis recibe su instrucción y su duración objetivo", async () => {
    const acc = (
      await pool.query(
        "INSERT INTO social_accounts (platform, label, credentials_encrypted, enabled) VALUES ('youtube','ctx-e2e','\\x00',false) RETURNING id"
      )
    ).rows[0].id as string;
    try {
      await setChannelContext(pool, acc, { text: "Canal de bolsa", seconds: 40, default: true });
      let seen: unknown = "no llamado";
      const d2: Deps = {
        ...deps,
        analyze: (a, o) => {
          seen = o.channelContext;
          return deps.analyze(a, o);
        }
      };
      await receiveArticle(pool, { ...ARTICLE, externalId: "ctx-e2e-1" });
      await drain("editorial", (_d, p) => editorialHandler(d2, p));
      expect(seen).toEqual({ text: "Canal de bolsa", seconds: 40 });
      // sin contexto predeterminado no se envía nada
      await setChannelContext(pool, acc, null);
      seen = "no llamado";
      await receiveArticle(pool, { ...ARTICLE, externalId: "ctx-e2e-2" });
      await drain("editorial", (_d, p) => editorialHandler(d2, p));
      expect(seen).toBeUndefined();
    } finally {
      await setChannelContext(pool, acc, null);
      await pool.query("DELETE FROM social_accounts WHERE id=$1", [acc]);
    }
  });
  it("casillas de la creación: «sin imágenes de fondo» llega al análisis como imagesMode «none»; con imágenes y parallax, parallax activo", async () => {
    const run = async (ext: string, vis: { images: boolean; parallax: boolean }) => {
      const r = await receiveArticle(pool, { ...ARTICLE, externalId: ext });
      await setArticleVisuals(pool, r.id, vis);
      await drain("editorial", (_d, p) => editorialHandler(deps, p));
      const a = (await pool.query("SELECT analysis FROM editorial_reviews WHERE article_id=$1", [r.id])).rows[0]
        .analysis as EditorialAnalysis;
      return { imagesMode: a.imagesMode, parallax: a.parallax };
    };
    expect(await run("vis-e2e-1", { images: false, parallax: false })).toEqual({ imagesMode: "none", parallax: false });
    expect(await run("vis-e2e-2", { images: true, parallax: true })).toEqual({ imagesMode: undefined, parallax: true });
  });

  it("contraste: una cifra falsa de la noticia se desmiente con la serie real ANTES de que el modelo escriba el guion", async () => {
    const ts: number[] = [];
    const close: number[] = [];
    for (let t = Date.parse("2026-10-01T16:00:00Z"); t <= Date.parse("2026-12-04T16:00:00Z"); t += 86400000) {
      if ([0, 6].includes(new Date(t).getUTCDay())) continue;
      ts.push(t / 1000);
      const day = new Date(t).toISOString().slice(0, 10);
      close.push(day === "2026-11-30" ? 19394.1 : day === "2026-11-27" ? 19386.3 : day >= "2026-12-01" ? 19450 : 19380);
    }
    const marketFetch = (async (u: string | URL | Request) => {
      if (!String(u).includes("finance/chart")) throw new Error("red no simulada");
      return new Response(
        JSON.stringify({
          chart: { result: [{ meta: { currency: "EUR" }, timestamp: ts, indicators: { quote: [{ close }] } }] }
        }),
        { status: 200 }
      );
    }) as typeof fetch;
    let seen = "";
    const d2: Deps = {
      ...deps,
      marketFetch,
      analyze: async (a, o) => {
        seen = a.content;
        const r = await deps.analyze(a, o);
        // el modelo «se deja» la cifra falsa y una predicción sin contrastar: el sistema las omite del guion
        r.analysis.script =
          "El pleno aprobó un carril bici de 4,5 kilómetros. El IBEX 35 cayó un 3,62 % tras los comicios. El IBEX 35 llegará a 25.000 puntos. Según el concejal, las obras empezarán en septiembre.";
        return r;
      }
    };
    await receiveArticle(pool, {
      ...ARTICLE,
      externalId: "contrast-e2e-1",
      title: "El IBEX 35 tras las elecciones",
      content: `${ARTICLE.content} El IBEX 35 cayó un 3,62% el 30 de noviembre de 2026 tras los comicios por la falta de visibilidad. Es una sesión que los analistas siguen de cerca en toda la Bolsa española.`
    });
    await drain("editorial", (_d, p) => editorialHandler(d2, p));
    expect(seen).toMatch(/^CONTRASTE DE DATOS/);
    expect(seen).toContain("CORRECCIÓN IBEX 35");
    expect(seen).toContain("NOTICIA ORIGINAL:");
    const saved = (
      await pool.query(
        "SELECT body FROM scripts WHERE article_id=(SELECT id FROM articles WHERE external_id='contrast-e2e-1') ORDER BY created_at DESC LIMIT 1"
      )
    ).rows[0].body as string;
    expect(saved).toContain("carril bici");
    expect(saved).not.toContain("3,62");
    expect(saved).not.toContain("25.000");
    // al editar el guion después, las cifras del contraste cuentan como fuente (no salen como «sin respaldo»)
    const aid = (await pool.query("SELECT id FROM articles WHERE external_id='contrast-e2e-1'")).rows[0].id as string;
    expect((await getArticleSource(pool, aid))?.content).toContain("CONTRASTE DE DATOS");
    // una noticia sin valores no cambia nada
    seen = "";
    await receiveArticle(pool, { ...ARTICLE, externalId: "contrast-e2e-2" });
    await drain("editorial", (_d, p) => editorialHandler(d2, p));
    expect(seen).not.toContain("CONTRASTE DE DATOS");
  });
  it("revisión del guion de un dossier: el modelo lo reescribe sin lo que no cuadra; si no puede, se omite y se sigue", async () => {
    const ins = INSTRUMENTS.find((x) => x.id === "NVDA")!;
    const dossier = {
      topic: "Nvidia y el Pentágono",
      kicker: "REPASO · 2026",
      headline: "NVIDIA Y EL PENTÁGONO",
      hook: { value: "+51 %", text: "en un solo día. ¿Y ahora?", tone: "up" as const },
      tickers: [
        {
          id: "NVDA",
          ticker: "NVDA",
          name: ins.name,
          currency: "USD",
          kind: ins.kind,
          source: "Twelve Data",
          dates: ["2026-07-13", "2026-07-14"],
          points: [30, 45.3],
          last: 45.3,
          asOf: "2026-07-14",
          events: [
            {
              date: "2026-07-14",
              excerpt: "NVIDIA se disparó un 51 % en bolsa.",
              source: "Ejemplo",
              url: "https://e.example/a",
              statedPct: 51,
              dayMovePct: 51,
              label: "14 jul +51 %",
              verified: true
            }
          ],
          sincePct: 51,
          fromPeakPct: 0
        }
      ],
      balance: [],
      verdict: { text: "x" },
      sources: [],
      asOf: "2026-07-14",
      warnings: []
    };
    const BAD =
      "NVIDIA se disparó un 51 % el 14 de julio en bolsa. CaixaBank cayó un 6 % el 13 de octubre por la incertidumbre. El mercado sigue atento a lo que ocurra con la compañía en las próximas semanas.";
    const GOOD =
      "NVIDIA se disparó un 51 % el 14 de julio en bolsa. El mercado sigue atento a lo que ocurra con la compañía en las próximas semanas y a sus cuentas.";
    const mkDeps = (fix: Deps["fixScript"]): Deps => ({
      ...deps,
      config: { ...deps.config, OLLAMA_MODEL: "m" } as Deps["config"],
      analyze: async (a, o) => {
        const r = await deps.analyze(a, o);
        r.analysis.script = BAD;
        return r;
      },
      fixScript: fix
    });
    const saveOf = async (ext: string) => {
      const id = (await receiveArticle(pool, { ...ARTICLE, externalId: ext })).id;
      await setSetting(pool, `dossier:${id}`, dossier);
      return id;
    };
    const read = async (id: string) =>
      EditorialAnalysis.parse(
        (await pool.query("SELECT analysis FROM editorial_reviews WHERE article_id=$1", [id])).rows[0].analysis
      );
    // 1) el modelo local recibe lo que no cuadra y reescribe
    const calls: string[][] = [];
    const id1 = await saveOf("review-e2e-1");
    await drain("editorial", (_d, p) =>
      editorialHandler(
        mkDeps(async (_a, _sc, w) => (calls.push(w), { script: GOOD, ms: 1 })),
        p
      )
    );
    expect(calls[0]!.join(" ")).toMatch(/CaixaBank/);
    expect(calls[0]!.join(" ")).toMatch(/no figura en los datos verificados/);
    expect(calls.length).toBeLessThanOrEqual(2); // como mucho 2 rondas; no insiste si el modelo devuelve lo mismo
    const a1 = await read(id1);
    expect(a1.script).toBe(GOOD);
    expect(a1.notes.join(" ")).toMatch(/Guion revisado por el modelo local/);
    // 2) el modelo no está o falla: la frase no contrastable se omite y se sigue
    const id2 = await saveOf("review-e2e-2");
    await drain("editorial", (_d, p) =>
      editorialHandler(
        mkDeps(async () => {
          throw new Error("Ollama no responde");
        }),
        p
      )
    );
    const a2 = await read(id2);
    expect(a2.script).toContain("NVIDIA se disparó un 51 %");
    expect(a2.script).not.toContain("CaixaBank");
    expect(a2.notes.join(" ")).toMatch(/Omitido del guion por no poder contrastarse/);
  });
  it("rendimiento: la voz, las fotos y los datos reales se piden a la vez (no una detrás de otra)", async () => {
    const ev: string[] = [];
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const d2: Deps = {
      ...deps,
      tts: async (o) => {
        ev.push("tts:start");
        await sleep(250);
        const r = await deps.tts(o);
        ev.push("tts:end");
        return r;
      },
      fetchImages: async (q, o) => {
        ev.push("images:start");
        await sleep(100);
        return deps.fetchImages(q, o);
      }
    };
    const id = await toPublish("g-perf1", d2);
    expect((await status(id)).status).toBe("RENDERED");
    // las fotos empiezan mientras la voz sigue generándose
    expect(ev.indexOf("images:start")).toBeGreaterThan(-1);
    expect(ev.indexOf("images:start")).toBeLessThan(ev.indexOf("tts:end"));
  });
  it("formato de bolsa: el dossier se adjunta al análisis, se recalcula con las series del día y el vídeo usa sus escenas (sin fotos)", async () => {
    const ins = INSTRUMENTS.find((x) => x.id === "NVDA")!;
    const dates: string[] = [];
    const closes: number[] = [];
    for (let t = Date.parse("2026-06-01"); t <= Date.parse("2026-12-04"); t += 86400000) {
      const dd = new Date(t);
      if ([0, 6].includes(dd.getUTCDay())) continue;
      const iso = dd.toISOString().slice(0, 10);
      closes.push(iso === "2026-07-14" ? 45.3 : iso > "2026-07-14" ? 33 : 30);
      dates.push(iso);
    }
    const serie = {
      id: "NVDA",
      ticker: "NVDA",
      name: ins.name,
      kind: ins.kind,
      currency: "USD",
      mark: ins.mark,
      source: "Twelve Data",
      dates,
      closes,
      asOf: dates.at(-1)!
    };
    const ev = {
      date: "2026-07-14",
      excerpt: "NVIDIA se disparó un 51 % en bolsa.",
      source: "Ejemplo",
      url: "https://e.example/a",
      statedPct: 51,
      dayMovePct: 51,
      label: "14 jul +51 %",
      verified: true
    };
    const dossier = {
      topic: "Nvidia y el Pentágono",
      kicker: "REPASO · 2026",
      headline: "NVIDIA Y EL PENTÁGONO",
      hook: { value: "+51 %", text: "en un solo día. ¿Y ahora?", tone: "up" as const },
      tickers: [
        {
          id: "NVDA",
          ticker: "NVDA",
          name: ins.name,
          currency: "USD",
          kind: ins.kind,
          source: "Twelve Data",
          dates: ["2026-07-13", "2026-07-14"],
          points: [30, 45.3],
          last: 45.3,
          asOf: "2026-07-14",
          events: [ev],
          sincePct: 51,
          fromPeakPct: 0
        }
      ],
      balance: [],
      verdict: { text: "x" },
      sources: [],
      asOf: "2026-07-14",
      warnings: []
    };
    const id = (await receiveArticle(pool, { ...ARTICLE, externalId: "dossier-e2e" })).id;
    await setSetting(pool, `dossier:${id}`, dossier);
    let seen: any;
    let imagesAsked = 0;
    const d2: Deps = {
      ...deps,
      nativeAvailable: () => true,
      fetchImages: async (q, o) => {
        imagesAsked++;
        return deps.fetchImages(q, o);
      },
      dossierSeries: async () => serie,
      renderNative: async (o) => {
        seen = o.plan;
        ffmpeg(
          "-f",
          "lavfi",
          "-i",
          "color=c=blue:s=1080x1920:d=4",
          "-f",
          "lavfi",
          "-i",
          "sine=d=4",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-shortest",
          o.output
        );
        return { stdout: "", stderr: "" };
      }
    };
    await drain("editorial", (_d, p) => editorialHandler(d2, p));
    const saved = EditorialAnalysis.parse(
      (await pool.query("SELECT analysis FROM editorial_reviews WHERE article_id=$1", [id])).rows[0].analysis
    );
    expect(saved.dossier?.tickers[0]?.ticker).toBe("NVDA"); // se adjuntó al análisis
    await decideReview(pool, id, "approve", "t");
    await drain("render", (_d, p) => renderHandler(d2, p));
    expect((await status(id)).status).toBe("AWAITING_VIDEO_REVIEW");
    const flat = (n: any): any[] => [n, ...(n.kids ?? []).flatMap(flat)];
    const texts = flat(seen.root)
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    expect(texts).toEqual(expect.arrayContaining(["EL VEREDICTO", "Voz sintética generada por IA"]));
    // el titular del gancho va en líneas equilibradas y la cifra es un contador («+0 %» → «+51 %»)
    const rows = flat(seen.root)
      .filter((n) => n.k === "hrow")
      .map((r) => (r.kids ?? []).map((k: any) => k.st?.text).join(" "));
    expect(rows.join(" ")).toContain("NVIDIA Y EL PENTÁGONO");
    const ctr = flat(seen.root).find((n) => n.k === "counter" && n.st?.suf === " %");
    expect(ctr?.tw?.find((t: { p: string }) => t.p === "val")?.t).toBe(51);
    // el precio de HOY (33), no el guardado (45,3)
    expect(texts.some((t) => /^33 \$$/.test(t) || t === "33,00 $")).toBe(true);
    expect(texts.some((t) => /Datos: Twelve Data · No es asesoramiento financiero/.test(t))).toBe(true);
    expect(imagesAsked).toBe(0); // no se buscan fotos
    // ninguna foto: la única imagen permitida es la portada de apertura (la miniatura, generada por nosotros)
    expect(flat(seen.root).some((n) => n.k === "img" && !String(n.st?.path).endsWith("/opener.jpg"))).toBe(false);
  });
  it("tutorial de conceptos (tema libre): sin fotos de fondo, sin sticker, sin contraste ni datos de mercado y con una escena ilustrada por concepto", async () => {
    const id = (
      await receiveArticle(pool, {
        ...ARTICLE,
        externalId: "tutorial-e2e",
        title: "Qué es el MACD",
        content: tutorialContent(["macd", "support"], ARTICLE.content)
      })
    ).id;
    let seen: any;
    let imagesAsked = 0;
    let giphyAsked = 0;
    const d2: Deps = {
      ...deps,
      nativeAvailable: () => true,
      fetchImages: async (q, o) => {
        imagesAsked++;
        return deps.fetchImages(q, o);
      },
      fetchGif: async () => {
        giphyAsked++;
        return undefined;
      },
      renderNative: async (o) => {
        seen = o.plan;
        ffmpeg(
          "-f",
          "lavfi",
          "-i",
          "color=c=blue:s=1080x1920:d=4",
          "-f",
          "lavfi",
          "-i",
          "sine=d=4",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-shortest",
          o.output
        );
        return { stdout: "", stderr: "" };
      }
    };
    await drain("editorial", (_d, p) => editorialHandler(d2, p));
    await decideReview(pool, id, "approve", "t");
    await drain("render", (_d, p) => renderHandler(d2, p));
    expect((await status(id)).status).toBe("AWAITING_VIDEO_REVIEW");
    // las dos cargas del panel: voz y vídeo registradas con su duración, y la media móvil para el porcentaje
    const ph = await getSetting<{ voice?: { state: string; ms?: number }; video?: { state: string; ms?: number } }>(
      pool,
      `phase:${id}`
    );
    expect(ph?.voice?.state).toBe("done");
    expect(ph?.video?.state).toBe("done");
    expect(typeof ph?.voice?.ms).toBe("number");
    const avg = await getSetting<{ voiceMs?: number; videoMs?: number }>(pool, "phase_avg");
    expect(avg?.videoMs).toBeGreaterThanOrEqual(0);
    expect(imagesAsked).toBe(0); // un tutorial no lleva fotos de fondo
    expect(giphyAsked).toBe(0);
    const flat = (n: any): any[] => [n, ...(n.kids ?? []).flatMap(flat)];
    // ninguna foto de fondo: lo único que se dibuja como imagen es la marca de agua del canal
    expect(
      flat(seen.root)
        .filter((n) => n.k === "img")
        .map((n) => String(n.st?.path))
        .filter((p) => !/watermark|\/opener\.jpg$/.test(p))
    ).toEqual([]);
    const texts = flat(seen.root)
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    expect(texts).toContain("ILUSTRACIÓN");
    expect(texts.filter((t) => t === "ILUSTRACIÓN").length).toBe(2); // una escena por concepto
  });

  it("tutorial con ejemplo real: velas diarias de Yahoo en el indicador (con fuente y fecha); si no llegan, ilustración y aviso", async () => {
    const mk = async (ext: string, ex = { id: "SAN", name: "Banco Santander" }) =>
      (
        await receiveArticle(pool, {
          ...ARTICLE,
          externalId: ext,
          title: "El MACD con datos reales",
          content: tutorialContent(["macd"], ARTICLE.content, ex)
        })
      ).id;
    const t0 = Date.UTC(2026, 6, 1) / 1000;
    const n = 120;
    const close = Array.from({ length: n }, (_, k) => 4 + Math.sin(k / 8) * 0.4 + k * 0.003);
    const yahoo = {
      chart: {
        result: [
          {
            meta: { currency: "EUR" },
            timestamp: close.map((_, k) => t0 + k * 86400),
            indicators: {
              quote: [
                {
                  open: close.map((c) => c - 0.01),
                  high: close.map((c) => c + 0.05),
                  low: close.map((c) => c - 0.06),
                  close,
                  volume: close.map((_, k) => 1e6 + k)
                }
              ]
            }
          }
        ]
      }
    };
    const urls: string[] = [];
    const run = async (id: string, ok: boolean) => {
      let seen: any;
      const d2: Deps = {
        ...deps,
        nativeAvailable: () => true,
        marketFetch: (async (u: string | URL) => {
          urls.push(String(u));
          return ok ? new Response(JSON.stringify(yahoo), { status: 200 }) : new Response("", { status: 429 });
        }) as typeof fetch,
        renderNative: async (o) => {
          seen = o.plan;
          ffmpeg(
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=1080x1920:d=4",
            "-f",
            "lavfi",
            "-i",
            "sine=d=4",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
            o.output
          );
          return { stdout: "", stderr: "" };
        }
      };
      await drain("editorial", (_d, p) => editorialHandler(d2, p));
      await decideReview(pool, id, "approve", "t");
      await drain("render", (_d, p) => renderHandler(d2, p));
      const flat = (x: any): any[] => [x, ...(x.kids ?? []).flatMap(flat)];
      return flat(seen.root)
        .filter((x) => x.k === "text")
        .map((x) => String(x.st?.text));
    };
    const real = await run(await mk("tut-real-1"), true);
    expect(urls.some((u) => u.includes("query1.finance.yahoo.com") && u.includes("SAN.MC"))).toBe(true);
    expect(real).toContain("EJEMPLO REAL · BANCO SANTANDER");
    expect(real.some((s) => /Yahoo Finance · SAN · velas diarias hasta/.test(s))).toBe(true);
    // otro valor (el primero quedó en la caché del día) y Yahoo responde 429: ilustración, no se inventa nada
    const fallback = await run(await mk("tut-real-2", { id: "BBVA", name: "BBVA" }), false);
    expect(fallback).toContain("ILUSTRACIÓN");
  });

  it("guion literal (escrito en «Tema»): no llama al modelo, no se reescribe ni se contrasta y la voz recibe EXACTAMENTE ese texto", async () => {
    const script =
      "El Ibex 35 cerró la semana con una subida del 2,4 %. Los bancos tiraron del índice. Santander ganó un 5 % y BBVA un 3,1 %. ¿Crees que seguirá la racha?";
    const id = (
      await receiveArticle(pool, {
        ...ARTICLE,
        externalId: "literal-e2e",
        title: "Semana del Ibex",
        content: literalContent(script)
      })
    ).id;
    let modelCalls = 0;
    let spoken = "";
    let seen: any;
    const d2: Deps = {
      ...deps,
      nativeAvailable: () => true,
      analyze: (a, o) =>
        analyzeArticle(a, {
          ...o,
          fetch: (async () => {
            modelCalls++;
            throw new Error("no debe llamarse al modelo");
          }) as typeof fetch
        }),
      fixScript: async () => {
        modelCalls++;
        throw new Error("no debe reescribirse");
      },
      tts: async (o) => {
        spoken = o.text;
        return deps.tts(o);
      },
      renderNative: async (o) => {
        seen = o.plan;
        ffmpeg(
          "-f",
          "lavfi",
          "-i",
          "color=c=blue:s=1080x1920:d=4",
          "-f",
          "lavfi",
          "-i",
          "sine=d=4",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-shortest",
          o.output
        );
        return { stdout: "", stderr: "" };
      }
    };
    await drain("editorial", (_d, p) => editorialHandler(d2, p));
    const a = (await pool.query("SELECT analysis FROM editorial_reviews WHERE article_id=$1", [id])).rows[0]
      .analysis as EditorialAnalysis;
    expect(a.script).toBe(script);
    expect(a.notes.join(" ")).toMatch(/Guion literal/);
    expect(await getSetting(pool, `contrast:${id}`)).toBeUndefined();
    await decideReview(pool, id, "approve", "t");
    await drain("render", (_d, p) => renderHandler(d2, p));
    expect(modelCalls).toBe(0);
    expect(spoken).toBe(script);
    expect((await status(id)).status).toBe("AWAITING_VIDEO_REVIEW");
    // las cifras salen del propio guion (es la fuente): el director tendrá con qué hacer escenas de datos
    expect(a.dataPoints.map((p) => p.value)).toEqual(expect.arrayContaining([2.4]));
    expect(seen.root.kids.length).toBeGreaterThan(3);
  });

  it("vídeo automático (n8n/Telegram): el guion se aprueba solo (la aprobación humana es la del vídeo) aunque el modo sea revisar todo", async () => {
    const script =
      "¿Sabías que el carril bici de Valencia ya mide 4,5 kilómetros? El pleno lo aprobó ayer. Las obras empiezan en septiembre. ¿Lo usarías?";
    const id = (await receiveArticle(pool, { ...ARTICLE, externalId: "auto-e2e", content: literalContent(script) })).id;
    await setSetting(pool, `auto_approve_script:${id}`, true);
    await drain("editorial", (_d, p) => editorialHandler(deps, p));
    expect((await status(id)).status).toBe("APPROVED");
    const rev = (await pool.query("SELECT decided_by FROM editorial_reviews WHERE article_id=$1", [id])).rows[0];
    expect(rev.decided_by).toBe("n8n");
  });

  it("la voz elegida al aprobar el guion llega a la síntesis (elvira/alvaro); sin elegir se usa la de configuración", async () => {
    const voices: (string | undefined)[] = [];
    const d2: Deps = {
      ...deps,
      tts: async (o) => {
        voices.push(o.voice);
        return deps.tts(o);
      }
    };
    const render = async (externalId: string, voice?: "elvira" | "alvaro") => {
      const vid = (await receiveArticle(pool, { ...ARTICLE, externalId })).id;
      await drain("editorial", (_x, p) => editorialHandler(d2, p));
      await decideReview(pool, vid, "approve", "t", voice);
      await drain("render", (_x, p) => renderHandler(d2, p));
      expect((await status(vid)).status).toBe("AWAITING_VIDEO_REVIEW");
      return vid;
    };
    const a = await render("voz-alvaro", "alvaro");
    const b = await render("voz-elvira", "elvira");
    const c = await render("voz-ninguna");
    expect(voices.slice(-3)).toEqual(["es-ES-AlvaroNeural", "es-ES-ElviraNeural", expect.stringMatching(/^es-ES-/)]);
    // queda registrada con el vídeo (el log del render la refleja)
    expect(JSON.stringify(logs)).toContain("es-ES-AlvaroNeural");
    expect([a, b, c].every(Boolean)).toBe(true);
  });
  it("voz dúo: pide Álvaro y Elvira, y avisa si la síntesis acabó en una sola parte (una sola voz)", async () => {
    const asked: (string[] | undefined)[] = [];
    const mk = (parts: number): Deps => ({
      ...deps,
      tts: async (o) => {
        asked.push(o.voices);
        return { ...(await deps.tts(o)), parts };
      }
    });
    const run = async (externalId: string, parts: number) => {
      const before = logs.length;
      const vid = (await receiveArticle(pool, { ...ARTICLE, externalId })).id;
      await drain("editorial", (_x, p) => editorialHandler(mk(parts), p));
      await decideReview(pool, vid, "approve", "t", "duo");
      await drain("render", (_x, p) => renderHandler(mk(parts), p));
      expect((await status(vid)).status).toBe("AWAITING_VIDEO_REVIEW");
      return JSON.stringify(logs.slice(before));
    };
    expect(await run("duo-ok", 3)).not.toContain("duoFallback");
    expect(await run("duo-una", 1)).toContain('"duoFallback":true');
    expect(asked.at(-1)).toEqual(["es-ES-AlvaroNeural", "es-ES-ElviraNeural"]);
  });
  it("métricas de audiencia: el recolector mide cada publicación, no repite antes de 6 h y guarda el error sin parar", async () => {
    const curve = [
      { at: 0, ratio: 1 },
      { at: 1, ratio: 0.3 }
    ];
    let fail = false;
    const d2: Deps = {
      ...deps,
      publisherFor: () =>
        ({
          ...(deps.publisherFor("telegram", {}, {}) as Publisher),
          getMetrics: async () => {
            if (fail) throw new Error("sin permiso de estadísticas");
            return { views: 100, avgViewSec: 2.5, retention: curve, unavailable: ["saves"] };
          }
        }) as Publisher
    };
    await pool.query("UPDATE social_accounts SET platform='youtube' WHERE label='t'");
    try {
      const first = await collectMetrics(d2);
      expect(first.skipped).toBe(false);
      expect(first.measured).toBeGreaterThan(0);
      expect((await collectMetrics(d2)).measured).toBe(0); // ya medido hace < 6 h
      const rows = await latestMetrics(pool, 30);
      expect(rows.length).toBe(first.measured);
      expect(rows[0]).toMatchObject({ views: "100", avg_view_sec: 2.5, retention: curve, error: null });
      fail = true;
      const again = await collectMetrics(d2, { minGapHours: 0 });
      expect(again.failed).toBe(first.measured);
      expect((await latestMetrics(pool, 30))[0]!.error).toBe("sin permiso de estadísticas");
    } finally {
      await pool.query("UPDATE social_accounts SET platform='telegram' WHERE label='t'");
    }
  });
  it("las credenciales nunca aparecen en los logs", () => {
    expect(JSON.stringify(logs)).not.toContain('"botToken"');
  });
});
