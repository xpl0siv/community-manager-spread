import { panelScripts } from "../src/admin-files.js";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadConfig } from "@cms/config";
import { idempotencyKey } from "@cms/domain";
import { addAccount, addReviewFlags, assertTestDatabase, createPool, migrate } from "@cms/database";
import { setFetchOverrideForTests } from "@cms/media-search";
import { encrypt, generateKey, parseKey } from "@cms/secrets";
import { parseRange } from "../src/admin.js";
import { buildServer } from "../src/server.js";
import { _thumbs, ollamaFetch, sniffImage } from "../src/admin-videos.js";
import { nativeBinary } from "@cms/renderer";
import { ICON_KEYS } from "@cms/icons";

const DB = process.env.TEST_DATABASE_URL;
const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../infra/migrations");
const h = { "x-api-key": "k".repeat(32) };
const ID = "11111111-1111-4111-8111-111111111111";

describe("parseRange", () => {
  it("interpreta rangos válidos y rechaza el resto", () => {
    expect(parseRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=0-999", 100)).toEqual({ start: 0, end: 99 });
    for (const bad of ["bytes=100-", "bytes=5-2", "bytes=-", "bytes=-0", "items=0-1", "bytes=0-1,4-5", "bytes=a-b"])
      expect(parseRange(bad, 100)).toBeUndefined();
  });
});

describe.skipIf(!DB)("panel de administración", () => {
  const pool = createPool(DB ? assertTestDatabase(DB) : "");
  let app: ReturnType<typeof buildServer>;
  let root = "";
  const key = generateKey();
  beforeAll(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "cms-admin-"));
    await mkdir(path.join(root, "renders"));
    await writeFile(path.join(root, "renders", `${ID}.mp4`), Buffer.from("0123456789".repeat(10)));
    await writeFile(path.join(root, "secreto.txt"), "no debe salir");
    app = buildServer(
      loadConfig({ APP_ENV: "test", API_KEY: "k".repeat(32), DATABASE_URL: "x", REDIS_URL: "y", DATA_ROOT: root }),
      pool
    );
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool, migrations);
    await addAccount(pool, {
      platform: "youtube",
      label: "yt",
      credentials: encrypt(parseKey(key), JSON.stringify({ refreshToken: "SUPERSECRETO" })),
      config: {},
      enabled: false
    });
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it("sirve el HTML/JS/CSS sin clave, con CSP estricta y sin scripts en línea", async () => {
    const r = await app.inject("/admin");
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(r.headers["content-security-policy"]).not.toContain("unsafe-inline");
    expect(r.body).not.toMatch(/<script>[^<]/);
    for (const f of panelScripts())
      expect((await app.inject(`/admin/${f}`)).headers["content-type"], f).toContain("javascript");
    expect((await app.inject("/admin/app.js")).statusCode).toBe(401); // ya no existe: solo se sirven los módulos que hay en disco
    expect((await app.inject("/admin/../admin.ts")).statusCode).not.toBe(200);
    expect((await app.inject("/admin/otra.js")).statusCode).toBe(401);
  });
  it("la analítica 360° devuelve embudo, plataformas, serie diaria y atención, sin secretos", async () => {
    const r = await app.inject({ url: "/v1/admin/analytics?days=7", headers: h });
    const j = r.json();
    expect(j.daily).toHaveLength(7);
    expect(j.funnel.received).toBeGreaterThanOrEqual(0);
    expect(j.platforms.find((p: { platform: string }) => p.platform === "youtube")).toBeTruthy();
    expect(Object.keys(j.attention)).toEqual(
      expect.arrayContaining(["scriptsWaiting", "videosWaiting", "unknown", "stuck"])
    );
    expect(r.body).not.toContain("SUPERSECRETO");
    expect(
      (await app.inject({ url: "/v1/admin/analytics?days=999999", headers: h })).json().daily.length
    ).toBeLessThanOrEqual(90);
  });
  it("gestor de feeds: búsqueda, filtros, orden y paginación en el servidor; suscripción en bloque validada y con tope", async () => {
    const get = async (qs: string) => (await app.inject({ url: `/v1/admin/feeds?${qs}`, headers: h })).json();
    const base = await get("grade=all&size=100");
    expect(base.facets.all).toBeGreaterThan(700);
    expect(base.items).toHaveLength(100);
    expect(base.pages).toBeGreaterThan(5);
    const usable = await get("grade=usable&size=100");
    expect(usable.items.every((r: { grade: string }) => r.grade === "A" || r.grade === "B")).toBe(true);
    const spain = await get("q=spain&grade=all&sort=title&dir=asc");
    expect(spain.total).toBeGreaterThan(0);
    const titles = spain.items.map((r: { title: string }) => r.title.toLowerCase());
    expect(titles).toEqual([...titles].sort((a: string, b: string) => a.localeCompare(b)));
    const byItems = await get("grade=A&sort=items&dir=desc&size=10");
    const it = byItems.items.map((r: { items: number }) => r.items);
    expect(it).toEqual([...it].sort((a: number, b: number) => b - a));
    const ids = usable.items.slice(0, 3).map((r: { id: string }) => r.id);
    const add = await app.inject({
      method: "POST",
      url: "/v1/admin/feeds/subscribe",
      headers: h,
      payload: { ids, action: "add", maxItems: 2 }
    });
    expect(add.json()).toMatchObject({ subscribed: 3, maxItems: 2, limit: 200 });
    expect((await get("subscribed=1&grade=all")).total).toBe(3);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/v1/admin/feeds/subscribe",
          headers: h,
          payload: { ids: [ids[0]], action: "remove" }
        })
      ).json().subscribed
    ).toBe(2);
    for (const bad of [
      { ids: ["../etc"], action: "add" },
      { ids, action: "borrar" },
      { ids, action: "add", maxItems: 99 },
      { ids: "x", action: "add" }
    ])
      expect(
        (await app.inject({ method: "POST", url: "/v1/admin/feeds/subscribe", headers: h, payload: bad })).statusCode
      ).toBe(400);
    expect(
      (await app.inject({ method: "POST", url: "/v1/admin/feeds/check", headers: h, payload: { ids: [] } })).statusCode
    ).toBe(400);
    expect(
      (await app.inject({ method: "POST", url: "/v1/admin/feeds/subscribe", payload: { ids, action: "add" } }))
        .statusCode
    ).toBe(401);
  });
  it("editor de vídeos: ver, editar texto/categoría/iconos/fondos con validación, y regenerar con guardas", async () => {
    const A = "22222222-2222-4222-8222-222222222222",
      B = "33333333-3333-4333-8333-333333333333";
    const [i0, i1] = [ICON_KEYS[0]!, ICON_KEYS[1]!];
    const analysis = {
      title: "Carril bici",
      description: "d",
      category: "local",
      urgency: 0.2,
      needsHumanReview: false,
      reviewReasons: [],
      notes: [],
      script: "El pleno aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto.",
      facts: [{ statement: "x", excerpt: "x" }],
      scenes: [
        { layout: "hero", icons: [i0] },
        { layout: "stat", icons: [], value: 4.5, unit: "km", label: "Carril" }
      ],
      imageQueries: ["bike lane"]
    };
    await pool.query(
      "INSERT INTO sources (id,name,kind,slug) VALUES ('44444444-4444-4444-8444-444444444444','t','rss','t') ON CONFLICT DO NOTHING"
    );
    for (const [id, st] of [
      [A, "AWAITING_VIDEO_REVIEW"],
      [B, "AWAITING_VIDEO_REVIEW"]
    ] as const) {
      await pool.query(
        "INSERT INTO articles (id,source_id,external_id,url,title,status) VALUES ($1::uuid,'44444444-4444-4444-8444-444444444444',$1::text,'https://e.example/x','Fuente',$2)",
        [id, st]
      );
      await pool.query(
        "INSERT INTO editorial_reviews (article_id,model,analysis,needs_human_review) VALUES ($1,'m',$2,false)",
        [id, JSON.stringify(analysis)]
      );
      await pool.query("INSERT INTO scripts (article_id,body) VALUES ($1,$2)", [id, analysis.script]);
      await pool.query(
        "INSERT INTO media_assets (article_id,kind,path,validated,duration_ms) VALUES ($1,'video','/x.mp4',true,30000)",
        [id]
      );
    }
    const accId = (await pool.query("SELECT id FROM social_accounts LIMIT 1")).rows[0].id;
    const assetB = (await pool.query("SELECT id FROM media_assets WHERE article_id=$1", [B])).rows[0].id;
    await pool.query(
      "INSERT INTO publication_jobs (media_asset_id,account_id,idempotency_key,status) VALUES ($1,$2,'k-b','PUBLISHED')",
      [assetB, accId]
    );
    const call = (method: "GET" | "PATCH" | "POST", url: string, payload?: unknown) =>
      app.inject({ method, url, headers: h, ...(payload ? { payload } : {}) });

    expect((await app.inject("/v1/admin/videos")).statusCode).toBe(401);
    const list = (await call("GET", "/v1/admin/videos")).json().items.map((v: { id: string }) => v.id);
    expect(list).toEqual(expect.arrayContaining([A, B]));
    const d0 = (await call("GET", `/v1/admin/videos/${A}`)).json();
    expect(d0).toMatchObject({
      title: "Carril bici",
      category: "local",
      editable: true,
      canRegenerate: true,
      imagesMode: "auto"
    });
    expect(d0.scenes[0].editable).toBe(true);
    // noticia original, paleta por categoría y contexto aplicado para el editor
    expect(typeof d0.sourceText).toBe("string");
    expect(d0.palette).toBe(d0.palettes[d0.category].name);
    expect(d0.palettes.economy).toMatchObject({ a: expect.stringMatching(/^#/), bg0: expect.stringMatching(/^#/) });
    expect(d0.context).toBeNull();
    expect(d0.scenes[0].icons[0].svg).toMatch(/^<svg/);
    expect(d0.scenes[1].editable).toBe(false);
    expect(d0.video.url).toMatch(/^\/media\/.*\.mp4\?exp=/);

    // edición válida
    const ok = await call("PATCH", `/v1/admin/videos/${A}`, {
      title: "Nuevo título",
      script: "Texto nuevo del vídeo, escrito a mano por el editor, con datos de la noticia.",
      category: "politics",
      scenes: [{ index: 0, icons: [i1, i0] }],
      imageQueries: ["ciudad"]
    });
    expect(ok.json().changed).toEqual(
      expect.arrayContaining(["title", "script", "category", "scene0.icons", "imageQueries"])
    );
    const d1 = (await call("GET", `/v1/admin/videos/${A}`)).json();
    expect(d1).toMatchObject({ title: "Nuevo título", category: "politics", imageQueries: ["ciudad"] });
    expect(d1.scenes[0].icons.map((i: { key: string }) => i.key)).toEqual([i1, i0]);
    expect((await pool.query("SELECT body FROM scripts WHERE article_id=$1", [A])).rows[0].body).toMatch(
      /^Texto nuevo/
    );
    expect(
      (await pool.query("SELECT detail FROM audit_logs WHERE action='video.edit' AND target=$1", [A])).rows[0].detail
        .changed
    ).toContain("script");
    // «parallax»: apagado por defecto, se activa y se desactiva desde el panel; sin cambios no se guarda nada
    expect(d1).toMatchObject({ parallax: false, parallaxReady: false });
    expect((await call("PATCH", `/v1/admin/videos/${A}`, { parallax: false })).json().changed).toEqual([]);
    expect((await call("PATCH", `/v1/admin/videos/${A}`, { parallax: true })).json().changed).toEqual(["parallax"]);
    expect((await call("GET", `/v1/admin/videos/${A}`)).json().parallax).toBe(true);
    expect((await call("PATCH", `/v1/admin/videos/${A}`, { parallax: "si" })).statusCode).toBe(400);
    expect((await call("PATCH", `/v1/admin/videos/${A}`, { parallax: false })).json().changed).toEqual(["parallax"]);
    // validaciones
    for (const bad of [
      { scenes: [{ index: 0, icons: ["no-existe"] }] },
      { scenes: [{ index: 1, icons: [i0] }] },
      { scenes: [{ index: 5, icons: [i0] }] },
      { scenes: [{ index: 0, icons: [] }] },
      { script: "corto" },
      { category: "otra" },
      { campo: 1 },
      { images: { mode: "pinned", pinned: [] } },
      { images: { mode: "pinned", pinned: [{ token: "a".repeat(32) }] } }
    ]) {
      const r = await call("PATCH", `/v1/admin/videos/${A}`, bad);
      expect([400, 410]).toContain(r.statusCode);
    }
    // fondos: elegidos por token (nunca por URL libre)
    const tok = "b".repeat(32);
    _thumbs.set(tok, {
      cand: { url: "https://cdn.example/foto.jpg", license: "cc0", provider: "pixabay", creator: "Ana" },
      at: Date.now()
    });
    expect(
      (await call("PATCH", `/v1/admin/videos/${A}`, { images: { mode: "pinned", pinned: [{ token: tok }] } }))
        .statusCode
    ).toBe(200);
    const d2 = (await call("GET", `/v1/admin/videos/${A}`)).json();
    expect(d2.imagesMode).toBe("pinned");
    expect(d2.pinned[0]).toMatchObject({ provider: "pixabay", creator: "Ana" });
    expect(d2.pinned[0].thumb).toMatch(/^\/media\/thumb\/[0-9a-f]{32}$/);
    expect(
      (await call("PATCH", `/v1/admin/videos/${A}`, { images: { mode: "pinned", pinned: [{ keep: 0 }] } })).statusCode
    ).toBe(200);
    expect((await call("PATCH", `/v1/admin/videos/${A}`, { images: { mode: "none" } })).statusCode).toBe(200);
    expect((await call("GET", `/v1/admin/videos/${A}`)).json().imagesMode).toBe("none");
    // iconos
    const ic = (await call("GET", "/v1/admin/icons?q=" + encodeURIComponent("bici"))).json().items;
    expect(ic.length).toBeGreaterThan(0);
    expect(ic[0].svg).toMatch(/^<svg/);
    // miniaturas y fondos: token desconocido 404; fondo sin firma 403
    expect((await app.inject("/media/thumb/" + "c".repeat(32))).statusCode).toBe(404);
    expect((await app.inject(`/media/${A}-bg0.jpg`)).statusCode).toBe(403);
    // regenerar: ok una vez; ya publicado no
    expect((await call("POST", `/v1/admin/videos/${A}/regenerate`)).statusCode).toBe(200);
    expect((await pool.query("SELECT status FROM articles WHERE id=$1", [A])).rows[0].status).toBe("APPROVED");
    expect(
      (await pool.query("SELECT 1 FROM outbox WHERE queue='render' AND payload->>'articleId'=$1", [A])).rows
    ).toHaveLength(1);
    expect((await call("POST", `/v1/admin/videos/${A}/regenerate`)).statusCode).toBe(409);
    expect((await call("PATCH", `/v1/admin/videos/${A}`, { title: "durante el render" })).statusCode).toBe(409); // no se edita mientras se renderiza
    const rb = await call("POST", `/v1/admin/videos/${B}/regenerate`);
    expect(rb.statusCode).toBe(409);
    expect(rb.json().error).toBe("already_published");
    expect((await call("GET", `/v1/admin/videos/${B}`)).json().canRegenerate).toBe(false);
  });
  it("cola de revisión: guiones y vídeos por aprobar, publicación solo en las redes elegidas, texto y etiquetas editables", async () => {
    const V = "55555555-5555-4555-8555-555555555551",
      Sx = "55555555-5555-4555-8555-555555555552";
    const analysis = {
      title: "Vídeo C",
      description: "desc",
      hashtags: ["uno"],
      category: "local",
      urgency: 0.1,
      needsHumanReview: true,
      reviewReasons: ["motivo"],
      notes: ["nota"],
      script: "Guion de prueba suficientemente largo para la cola de revisión.",
      facts: [{ statement: "x", excerpt: "x" }],
      scenes: [],
      imageQueries: []
    };
    await pool.query(
      "INSERT INTO sources (id,name,kind,slug) VALUES ('66666666-6666-4666-8666-666666666666','q','rss','q') ON CONFLICT DO NOTHING"
    );
    for (const [id, st] of [
      [V, "AWAITING_VIDEO_REVIEW"],
      [Sx, "AWAITING_REVIEW"]
    ] as const) {
      await pool.query(
        "INSERT INTO articles (id,source_id,external_id,url,title,status) VALUES ($1::uuid,'66666666-6666-4666-8666-666666666666',$1::text,'https://e.example/q','Fuente',$2)",
        [id, st]
      );
      await pool.query(
        "INSERT INTO editorial_reviews (article_id,model,analysis,needs_human_review) VALUES ($1,'m',$2,true)",
        [id, JSON.stringify(analysis)]
      );
      await pool.query("INSERT INTO scripts (article_id,body) VALUES ($1,$2)", [id, analysis.script]);
    }
    await pool.query(
      "INSERT INTO media_assets (article_id,kind,path,validated,duration_ms) VALUES ($1,'video','/x.mp4',true,20000)",
      [V]
    );
    const accs = (
      await pool.query(
        "INSERT INTO social_accounts (platform,label,credentials_encrypted,enabled) VALUES ('telegram','cola-a','\\x00',true),('telegram','cola-b','\\x00',true) RETURNING id"
      )
    ).rows.map((r: { id: string }) => r.id);
    const asset = (await pool.query("SELECT id FROM media_assets WHERE article_id=$1", [V])).rows[0].id;
    for (const a of accs)
      await pool.query(
        "INSERT INTO publication_jobs (media_asset_id,account_id,idempotency_key,status) VALUES ($1,$2,$3,'PENDING')",
        [asset, a, idempotencyKey(asset, "telegram", a)]
      );
    const call = (method: "GET" | "PATCH" | "POST", url: string, payload?: unknown) =>
      app.inject({ method, url, headers: h, ...(payload ? { payload } : {}) });

    const q = (await call("GET", "/v1/admin/queue")).json();
    const mine = q.items.filter((i: { id: string }) => [V, Sx].includes(i.id));
    expect(mine.map((i: { kind: string }) => i.kind)).toEqual(["video", "script"]); // lo más cercano a publicar, primero
    expect(q.accounts.map((a: { id: string }) => a.id)).toEqual(expect.arrayContaining(accs));
    const d = (await call("GET", `/v1/admin/videos/${V}`)).json();
    expect(d).toMatchObject({
      description: "desc",
      hashtags: ["uno"],
      reasons: ["motivo"],
      notes: ["nota"],
      needsReview: true
    });
    expect(d.targets.filter((t: { status: string }) => t.status === "PENDING")).toHaveLength(2);
    // texto y etiquetas de la publicación
    expect(
      (await call("PATCH", `/v1/admin/videos/${V}`, { description: "Nuevo texto", hashtags: ["nuevo", "dos"] })).json()
        .changed
    ).toEqual(["description", "hashtags"]);
    expect((await call("PATCH", `/v1/admin/videos/${V}`, { hashtags: ["mal hecho!"] })).statusCode).toBe(400);
    // aprobar publicando SOLO en una cuenta
    expect(
      (
        await call("POST", `/v1/articles/${V}/video-decision`, {
          decision: "approve",
          decidedBy: "t",
          accountIds: ["x"]
        })
      ).statusCode
    ).toBe(400);
    expect(
      (
        await call("POST", `/v1/articles/${V}/video-decision`, {
          decision: "approve",
          decidedBy: "t",
          accountIds: [accs[0]]
        })
      ).statusCode
    ).toBe(200);
    const st = Object.fromEntries(
      (await pool.query("SELECT account_id, status FROM publication_jobs WHERE media_asset_id=$1", [asset])).rows.map(
        (r: { account_id: string; status: string }) => [r.account_id, r.status]
      )
    );
    expect(st[accs[0]!]).toBe("PENDING");
    expect(st[accs[1]!]).toBe("CANCELLED");
    expect(
      (await pool.query("SELECT payload FROM outbox WHERE queue='publish'")).rows.filter(
        (r: { payload: { jobId: string } }) => r.payload.jobId
      ).length
    ).toBeGreaterThanOrEqual(1);
    expect(
      (await pool.query("SELECT detail FROM audit_logs WHERE action='video.approve' AND target=$1", [V])).rows[0].detail
    ).toMatchObject({ chosen: 1, published_to: 1 });
    // el guion pasa de la cola al render al aprobarlo
    expect(
      (await call("POST", `/v1/articles/${Sx}/decision`, { decision: "approve", decidedBy: "t" })).statusCode
    ).toBe(200);
    expect((await call("GET", "/v1/admin/queue")).json().items.some((i: { id: string }) => i.id === Sx)).toBe(false);
    expect((await app.inject("/v1/admin/overview")).statusCode).toBe(401);
    expect((await call("GET", "/v1/admin/overview")).json().panel.build).toMatch(/^[0-9a-f]{7}$/);
  });
  it.skipIf(!nativeBinary())(
    "portadas: genera candidatas con el título, elige una (queda como activo 'thumbnail') y se puede quitar",
    async () => {
      const V = "55555555-5555-4555-8555-555555555571";
      await pool.query(
        "INSERT INTO sources (id,name,kind,slug) VALUES ('66666666-6666-4666-8666-666666666668','c','rss','c') ON CONFLICT DO NOTHING"
      );
      await pool.query(
        "INSERT INTO articles (id,source_id,external_id,url,title,status) VALUES ($1::uuid,'66666666-6666-4666-8666-666666666668',$1::text,'https://e.example/c','Titular de la portada','RENDERED')",
        [V]
      );
      await pool.query(
        "INSERT INTO media_assets (article_id,kind,path,validated,duration_ms) VALUES ($1,'video','/c.mp4',true,20000)",
        [V]
      );
      const call = (method: "GET" | "POST" | "DELETE", url: string, payload?: unknown) =>
        app.inject({ method, url, headers: h, ...(payload ? { payload: payload as object } : {}) });
      expect((await call("GET", `/v1/admin/videos/${V}/covers`)).json().items).toEqual([]);
      expect((await call("POST", `/v1/admin/videos/${V}/covers`, { title: "x" })).statusCode).toBe(400); // título demasiado corto
      const g = await call("POST", `/v1/admin/videos/${V}/covers`, { title: "Titular de la portada", format: "wide" });
      expect(g.statusCode).toBe(200);
      const body = g.json();
      expect(body.made).toEqual(["bold", "split", "neon"]); // sin datos de mercado no hay variante «bolsa»
      expect(body.items).toHaveLength(3);
      const img = await app.inject(body.items[0].url);
      expect(img.statusCode).toBe(200);
      expect(img.headers["content-type"]).toBe("image/jpeg");
      expect(img.rawPayload.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(true);
      expect(img.rawPayload.length).toBeLessThan(2_000_000);
      expect((await app.inject(body.items[0].url.replace(/sig=[0-9a-f]+/, "sig=00"))).statusCode).toBe(403);
      expect(
        (await call("POST", `/v1/admin/videos/${V}/covers/select`, { variant: "market", format: "wide" })).statusCode
      ).toBe(404);
      const sel = await call("POST", `/v1/admin/videos/${V}/covers/select`, {
        variant: "split",
        format: "wide",
        title: "Titular de la portada"
      });
      expect(sel.json().selected).toMatchObject({ variant: "split", format: "wide" });
      // la miniatura elegida es el «poster» del vídeo: el detalle la devuelve con su formato y una URL firmada que sirve la imagen
      const withThumb = (await call("GET", `/v1/admin/videos/${V}`)).json();
      expect(withThumb.thumbnail).toMatchObject({ format: "wide", variant: "split" });
      expect((await app.inject(withThumb.thumbnail.url)).statusCode).toBe(200);

      expect(
        (await pool.query("SELECT path, validated FROM media_assets WHERE article_id=$1 AND kind='thumbnail'", [V]))
          .rows
      ).toMatchObject([{ validated: true }]);
      const job = await pool.query("SELECT 1 FROM audit_logs WHERE action='video.cover_selected' AND target=$1", [V]);
      expect(job.rows).toHaveLength(1);
      expect((await call("DELETE", `/v1/admin/videos/${V}/covers/selected`)).json().selected).toBeNull();
      expect((await call("GET", `/v1/admin/videos/${V}`)).json().thumbnail).toBeNull();
      expect(
        (await pool.query("SELECT 1 FROM media_assets WHERE article_id=$1 AND kind='thumbnail'", [V])).rows
      ).toHaveLength(0);
    }
  );
  it("avisos de contraste: quedan en la revisión (motivos que piden revisión humana y notas) sin duplicarse", async () => {
    const V = "55555555-5555-4555-8555-555555555581";
    await pool.query(
      "INSERT INTO sources (id,name,kind,slug) VALUES ('66666666-6666-4666-8666-666666666669','k','rss','k') ON CONFLICT DO NOTHING"
    );
    await pool.query(
      "INSERT INTO articles (id,source_id,external_id,url,title,status) VALUES ($1::uuid,'66666666-6666-4666-8666-666666666669',$1::text,'https://e.example/k','Aviso','AWAITING_VIDEO_REVIEW')",
      [V]
    );
    const analysis = {
      title: "Aviso",
      description: "d",
      category: "sports",
      urgency: 0.1,
      needsHumanReview: false,
      reviewReasons: [],
      notes: ["nota previa"],
      script: "Guion de prueba suficientemente largo para el aviso.",
      facts: [{ statement: "x", excerpt: "x" }],
      scenes: [],
      imageQueries: []
    };
    await pool.query(
      "INSERT INTO editorial_reviews (article_id,model,analysis,needs_human_review) VALUES ($1,'m',$2,false)",
      [V, JSON.stringify(analysis)]
    );
    await pool.query("INSERT INTO scripts (article_id,body) VALUES ($1,$2)", [V, analysis.script]);
    await pool.query(
      "INSERT INTO media_assets (article_id,kind,path,validated,duration_ms) VALUES ($1,'video','/k.mp4',true,20000)",
      [V]
    );
    const flags = {
      reasons: ["Contraste: el texto dice 5-0 pero TheSportsDB indica Barcelona 2-1 Atlético."],
      notes: ["Marcador de TheSportsDB: Barcelona 2-1 Atlético."]
    };
    await addReviewFlags(pool, V, flags);
    await addReviewFlags(pool, V, flags); // repetirlo no duplica
    const d = (await app.inject({ method: "GET", url: `/v1/admin/videos/${V}`, headers: h })).json();
    expect(d.reasons).toEqual(flags.reasons);
    expect(d.notes.sort()).toEqual(["Marcador de TheSportsDB: Barcelona 2-1 Atlético.", "nota previa"]);
    expect(d.needsReview).toBe(true);
    await addReviewFlags(pool, V, {}); // sin nada que añadir no toca la fila
  });
  it("el logo se sirve sin clave como imagen PNG", async () => {
    const r = await app.inject("/admin/logo.png");
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
    expect(r.rawPayload.subarray(1, 4).toString()).toBe("PNG");
  });
  it("publicar un vídeo ya aprobado en una cuenta conectada DESPUÉS del render: crea el envío, no duplica y respeta cuentas desactivadas", async () => {
    const V = "55555555-5555-4555-8555-555555555561";
    await pool.query(
      "INSERT INTO sources (id,name,kind,slug) VALUES ('66666666-6666-4666-8666-666666666667','p','rss','p') ON CONFLICT DO NOTHING"
    );
    await pool.query(
      "INSERT INTO articles (id,source_id,external_id,url,title,status) VALUES ($1::uuid,'66666666-6666-4666-8666-666666666667',$1::text,'https://e.example/p','Publicable','RENDERED')",
      [V]
    );
    await pool.query(
      "INSERT INTO media_assets (article_id,kind,path,validated,duration_ms) VALUES ($1,'video','/p.mp4',true,20000)",
      [V]
    );
    const [on, off] = (
      await pool.query(
        "INSERT INTO social_accounts (platform,label,credentials_encrypted,enabled) VALUES ('youtube','tarde-on','\\x00',true),('youtube','tarde-off','\\x00',false) RETURNING id"
      )
    ).rows.map((r: { id: string }) => r.id);
    const call = (url: string, payload?: unknown) =>
      app.inject({ method: "POST", url, headers: h, payload: payload as object });
    const d = (await app.inject({ method: "GET", url: `/v1/admin/videos/${V}`, headers: h })).json();
    expect(d.canPublish).toBe(true);
    expect(d.accounts.map((a: { id: string }) => a.id)).toEqual(expect.arrayContaining([on, off]));
    expect((await call(`/v1/admin/videos/${V}/publish`, { accountIds: [] })).statusCode).toBe(400);
    const r = (await call(`/v1/admin/videos/${V}/publish`, { accountIds: [on, off] })).json();
    expect(r.queued).toEqual([on]);
    expect(r.skipped).toEqual([{ accountId: off, reason: "account_disabled" }]);
    const jobs = (
      await pool.query(
        "SELECT j.id, j.account_id, j.status FROM publication_jobs j JOIN media_assets m ON m.id=j.media_asset_id WHERE m.article_id=$1",
        [V]
      )
    ).rows;
    expect(jobs).toMatchObject([{ account_id: on, status: "PENDING" }]);
    expect(
      (await pool.query("SELECT 1 FROM outbox WHERE queue='publish' AND payload->>'jobId'=$1", [jobs[0].id])).rows
    ).toHaveLength(1);
    // un clic repetido, con el envío ya en curso, no lo duplica
    await pool.query("UPDATE publication_jobs SET status='PROCESSING' WHERE account_id=$1", [on]);
    const r2 = (await call(`/v1/admin/videos/${V}/publish`, { accountIds: [on] })).json();
    expect(r2.queued).toEqual([]);
    expect(r2.skipped[0].reason).toBe("in_progress");
    // solo se publica lo aprobado
    await pool.query("UPDATE articles SET status='AWAITING_VIDEO_REVIEW' WHERE id=$1", [V]);
    expect((await call(`/v1/admin/videos/${V}/publish`, { accountIds: [on] })).statusCode).toBe(409);
    // al aprobar desde la cola, una cuenta sin envío previo también recibe el suyo
    expect(
      (await call(`/v1/articles/${V}/video-decision`, { decision: "approve", decidedBy: "t", accountIds: [on] }))
        .statusCode
    ).toBe(200);
  });
  it("corregir avisos con Ollama: propuesta (no se guarda), el avisos se recalculan al aceptar y sin modelo/sin avisos se rechaza", async () => {
    const F = "77777777-7777-4777-8777-777777777771";
    const content =
      "El pleno de Valencia aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto. Según el concejal de Movilidad, las obras empezarán en septiembre con 1,2 millones de euros. La oposición criticó la falta de consulta a los comerciantes de la zona.";
    const bad =
      "El pleno de Valencia aprobó un carril bici de 9 kilómetros en la avenida del Puerto. Según el concejal de Movilidad, las obras empezarán en septiembre con 1,2 millones de euros.";
    const analysis = {
      title: "Carril",
      description: "d",
      category: "local",
      urgency: 0.1,
      needsHumanReview: true,
      reviewReasons: ["El guion contiene cifras que no aparecen en la fuente: 9"],
      notes: [],
      script: bad,
      facts: [{ statement: "x", excerpt: "x" }],
      scenes: [],
      imageQueries: []
    };
    await pool.query(
      "INSERT INTO sources (id,name,kind,slug) VALUES ('88888888-8888-4888-8888-888888888888','f','rss','f') ON CONFLICT DO NOTHING"
    );
    await pool.query(
      "INSERT INTO articles (id,source_id,external_id,url,title,content,language,status) VALUES ($1::uuid,'88888888-8888-4888-8888-888888888888',$1::text,'https://e.example/f','Carril bici en Valencia',$2,'es','AWAITING_REVIEW')",
      [F, content]
    );
    await pool.query(
      "INSERT INTO editorial_reviews (article_id,model,analysis,needs_human_review) VALUES ($1,'m',$2,true)",
      [F, JSON.stringify(analysis)]
    );
    await pool.query("INSERT INTO scripts (article_id,body) VALUES ($1,$2)", [F, bad]);
    const cfg = loadConfig({
      APP_ENV: "test",
      API_KEY: "k".repeat(32),
      DATABASE_URL: "x",
      REDIS_URL: "y",
      DATA_ROOT: root,
      OLLAMA_MODEL: "m"
    });
    const app2 = buildServer(cfg, pool);
    const good =
      "El pleno de Valencia aprobó un carril bici de 4,5 kilómetros en la avenida del Puerto. Según el concejal de Movilidad, las obras empezarán en septiembre con 1,2 millones de euros. La oposición criticó la falta de consulta a los comerciantes de la zona.";
    let prompt = "";
    ollamaFetch.fn = (async (_u: unknown, init: { body: string }) => {
      prompt = JSON.parse(init.body).messages[1].content;
      return new Response(JSON.stringify({ message: { content: good } }));
    }) as unknown as typeof fetch;
    try {
      expect(
        (await app.inject({ method: "POST", url: `/v1/admin/videos/${F}/fix-warnings`, headers: h, payload: {} }))
          .statusCode
      ).toBe(503); // este servidor no tiene OLLAMA_MODEL
      const r = await app2.inject({
        method: "POST",
        url: `/v1/admin/videos/${F}/fix-warnings`,
        headers: h,
        payload: { hint: "cita la fuente" }
      });
      expect(r.statusCode).toBe(200);
      const j = r.json();
      expect(prompt).toMatch(/cifras que no aparecen[\s\S]*cita la fuente/);
      expect(j.script).toBe(good);
      expect(j.resolved).toBeGreaterThanOrEqual(1);
      expect(j.after.reasons).toEqual([]);
      // es una propuesta: el guion guardado NO cambia hasta aceptarla
      expect((await pool.query("SELECT body FROM scripts WHERE article_id=$1", [F])).rows[0].body).toBe(bad);
      // aceptarla = guardar el guion: los avisos obsoletos se recalculan
      expect(
        (
          await app2.inject({
            method: "PATCH",
            url: `/v1/admin/videos/${F}`,
            headers: h,
            payload: { script: j.script }
          })
        ).json().changed
      ).toEqual(expect.arrayContaining(["script", "warnings"]));
      const d = (await app2.inject({ url: `/v1/admin/videos/${F}`, headers: h })).json();
      expect(d.reasons).toEqual([]);
      expect(d.needsReview).toBe(false);
      expect(
        (await app2.inject({ method: "POST", url: `/v1/admin/videos/${F}/fix-warnings`, payload: {} })).statusCode
      ).toBe(401);
      // Ollama caído → 502 con mensaje
      ollamaFetch.fn = (async () => {
        throw new Error("ECONNREFUSED");
      }) as unknown as typeof fetch;
      expect(
        (
          await app2.inject({
            method: "POST",
            url: `/v1/admin/videos/${F}/fix-warnings`,
            headers: h,
            payload: { hint: "más corto" }
          })
        ).statusCode
      ).toBe(502);
    } finally {
      ollamaFetch.fn = undefined;
      await app2.close();
    }
  });
  it("publicación individual: feed/URL/tema → noticia → crear (sin duplicar) → seguimiento; texto propio; tokens y SSRF", async () => {
    const para = "Texto de párrafo suficientemente largo para superar el mínimo de extracción de la noticia. ";
    const page = `<html lang="en"><head><title>Bike lane approved</title></head><body><article><p>${para.repeat(6)}</p></article></body></html>`;
    const rss = `<rss><channel>${[1, 2, 3].map((n) => `<item><title>Titular ${n}</title><link>https://93.184.216.34/n${n}</link><description>resumen ${n}</description><pubDate>${new Date().toUTCString()}</pubDate></item>`).join("")}</channel></rss>`;
    setFetchOverrideForTests((async (u: URL | string) => {
      const url = String(u);
      return url.includes("/rss.xml") || url.includes("news/search")
        ? new Response(rss, { headers: { "content-type": "application/rss+xml" } })
        : new Response(page, { headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch);
    try {
      const call = (url: string, payload: unknown) =>
        app.inject({ method: "POST", url, headers: h, payload: payload as object });
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/v1/admin/sources/url",
            payload: { url: "https://93.184.216.34/rss.xml" }
          })
        ).statusCode
      ).toBe(401);
      const f = (await call("/v1/admin/sources/url", { url: "https://93.184.216.34/rss.xml" })).json();
      expect(f.kind).toBe("feed");
      expect(f.items).toHaveLength(3);
      expect(f.items[0]).toMatchObject({ title: "Titular 1", text: "resumen" });
      expect(f.items[0].token).toMatch(/^[0-9a-f]{32}$/);
      const a = (await call("/v1/admin/sources/resolve", { token: f.items[0].token })).json();
      expect(a).toMatchObject({
        kind: "article",
        title: "Bike lane approved",
        language: "en",
        translate: true,
        limited: false
      });
      expect(a.excerpt.length).toBeGreaterThan(100);
      const c1 = await call("/v1/admin/sources/create", { token: a.token });
      expect(c1.statusCode).toBe(202);
      const id = c1.json().id;
      expect((await call("/v1/admin/sources/create", { token: a.token })).statusCode).toBe(200); // misma noticia: no se duplica
      expect((await app.inject({ url: `/v1/articles/${id}`, headers: h })).json().status).toBe("RECEIVED"); // entra en el pipeline (Ollama escribirá el guion)
      expect(
        (await pool.query("SELECT 1 FROM outbox WHERE queue='editorial' AND payload->>'articleId'=$1", [id])).rows
      ).toHaveLength(1);
      // una noticia suelta por URL y por tema
      const art = (await call("/v1/admin/sources/url", { url: "https://93.184.216.34/una-noticia" })).json();
      expect(art.kind).toBe("article");
      expect(art.token).toBeTruthy();
      // (el buscador de temas y los feeds del catálogo usan nombres de host reales: sin DNS en el sandbox responden 502 controlado; su lógica se prueba en media-search)
      const nw = await call("/v1/admin/sources/news", { q: "carril bici" });
      expect([200, 502]).toContain(nw.statusCode);
      if (nw.statusCode === 502) expect(nw.json().error).toBe("source_failed");
      // feed del catálogo por id
      const cat = (await app.inject({ url: "/v1/admin/feeds?size=5&grade=usable", headers: h })).json().items[0].id;
      const cf = await call("/v1/admin/sources/feed", { feedId: cat });
      expect([200, 502]).toContain(cf.statusCode);
      if (cf.statusCode === 502) expect(cf.json().error).toBe("source_failed");
      expect((await call("/v1/admin/sources/feed", { feedId: "noexiste1" })).statusCode).toBe(404);
      // tokens falsos/caducados y entradas inválidas
      expect((await call("/v1/admin/sources/resolve", { token: "a".repeat(32) })).statusCode).toBe(410);
      expect((await call("/v1/admin/sources/create", { token: "no-es-un-token" })).statusCode).toBe(410);
      expect((await call("/v1/admin/sources/news", { q: "x" })).statusCode).toBe(400);
      expect((await call("/v1/admin/sources/url", { url: "ftp://x" })).statusCode).toBe(400);
      // SSRF: direcciones privadas se rechazan
      expect((await call("/v1/admin/sources/url", { url: "https://127.0.0.1/rss.xml" })).statusCode).toBe(502);
      // texto propio
      expect((await call("/v1/admin/sources/text", { title: "ab", content: "x".repeat(100) })).statusCode).toBe(400);
      expect((await call("/v1/admin/sources/text", { title: "Mi texto", content: "corto" })).statusCode).toBe(400);
      const t = await call("/v1/admin/sources/text", {
        title: "Mi propio texto",
        content: "Esta es una noticia escrita a mano con datos suficientes para generar el guion del vídeo. ".repeat(3),
        language: "ES"
      });
      expect(t.statusCode).toBe(202);
      expect((await pool.query("SELECT language FROM articles WHERE id=$1", [t.json().id])).rows[0].language).toBe(
        "es"
      );
    } finally {
      setFetchOverrideForTests();
      vi.unstubAllGlobals();
    }
  });
  it("editor: reordenar iconos y fondos, subir una imagen propia (fondo o superpuesta) con validación real del archivo", async () => {
    const U = "99999999-9999-4999-8999-999999999991";
    const [i0, i1, i2] = [ICON_KEYS[0]!, ICON_KEYS[1]!, ICON_KEYS[2]!];
    const analysis = {
      title: "Imagen propia",
      description: "d",
      category: "local",
      urgency: 0.1,
      needsHumanReview: false,
      reviewReasons: [],
      notes: [],
      script: "Guion de prueba suficientemente largo para el editor de imágenes.",
      facts: [{ statement: "x", excerpt: "x" }],
      scenes: [{ layout: "travel", icons: [i0, i1, i2] }],
      imageQueries: ["bike lane"]
    };
    await pool.query(
      "INSERT INTO sources (id,name,kind,slug) VALUES ('99999999-0000-4000-8000-000000000000','u','rss','u') ON CONFLICT DO NOTHING"
    );
    await pool.query(
      "INSERT INTO articles (id,source_id,external_id,url,title,status) VALUES ($1::uuid,'99999999-0000-4000-8000-000000000000',$1::text,'https://e.example/u','Fuente','AWAITING_VIDEO_REVIEW')",
      [U]
    );
    await pool.query(
      "INSERT INTO editorial_reviews (article_id,model,analysis,needs_human_review) VALUES ($1,'m',$2,false)",
      [U, JSON.stringify(analysis)]
    );
    await pool.query("INSERT INTO scripts (article_id,body) VALUES ($1,$2)", [U, analysis.script]);
    await pool.query(
      "INSERT INTO media_assets (article_id,kind,path,validated,duration_ms) VALUES ($1,'video','/x.mp4',true,9000)",
      [U]
    );
    await pool.query(
      "INSERT INTO article_visuals (article_id,query,provider,source_url,license,creator,position) VALUES ($1,'q','openverse','https://cdn.example/a.jpg','cc0','Ana',0),($1,'q','pixabay','https://cdn.example/b.jpg','pixabay','Luis',1)",
      [U]
    );
    const call = (method: "GET" | "PATCH" | "POST", url: string, payload?: unknown) =>
      app.inject({ method, url, headers: h, ...(payload ? { payload } : {}) });
    const upload = (body: Buffer, type: string) =>
      app.inject({
        method: "POST",
        url: `/v1/admin/videos/${U}/uploads`,
        headers: { ...h, "content-type": type },
        payload: body
      });
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from("0123456789abcdef")
    ]);
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("0123456789abcdef")]);

    // 1) reordenar iconos: el orden guardado es el elegido
    const reorder = await call("PATCH", `/v1/admin/videos/${U}`, { scenes: [{ index: 0, icons: [i2, i0, i1] }] });
    expect(reorder.json()).toMatchObject({ ok: true, changed: ["scene0.icons"] });
    expect(
      (await call("GET", `/v1/admin/videos/${U}`)).json().scenes[0].icons.map((i: { key: string }) => i.key)
    ).toEqual([i2, i0, i1]);
    // 2) validación de la subida: tipo real por bytes, tamaño y sin clave
    expect(sniffImage(png)?.ext).toBe("png");
    expect(sniffImage(Buffer.from("<svg onload=alert(1)></svg>"))).toBeUndefined();
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/v1/admin/videos/${U}/uploads`,
          headers: { "content-type": "image/png" },
          payload: png
        })
      ).statusCode
    ).toBe(401);
    expect(
      (await upload(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>"), "image/png"))
        .statusCode
    ).toBe(415); // dice PNG, es SVG: se rechaza
    expect((await upload(Buffer.alloc(9 * 1024 * 1024, 1), "image/jpeg")).statusCode).toBe(413);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/v1/admin/videos/${U}/uploads`,
          headers: { ...h, "content-type": "image/gif" },
          payload: png
        })
      ).statusCode
    ).toBe(415);
    const up = await upload(png, "image/png");
    expect(up.statusCode).toBe(200);
    const { file, preview } = up.json();
    expect(file).toMatch(/^[0-9a-f]{16}\.png$/);
    expect((await upload(png, "image/png")).json().file).toBe(file); // mismo contenido: mismo archivo (sin duplicar)
    expect((await app.inject(preview)).statusCode).toBe(200);
    expect((await app.inject(preview)).headers["content-type"]).toBe("image/png");
    expect((await app.inject(preview.replace(/sig=[0-9a-f]+/, "sig=" + "0".repeat(64)))).statusCode).toBe(403); // firma falsa
    expect((await app.inject(`/media/upload/${U}/${file}`)).statusCode).toBe(403); // sin firma
    expect((await app.inject(`/media/upload/${U}/..%2F..%2Fetc%2Fpasswd?exp=9999999999&sig=x`)).statusCode).toBe(403); // no se puede salir de la carpeta
    // 3) imagen propia como fondo + fijar los fondos del último render + reordenar
    expect(
      (
        await call("PATCH", `/v1/admin/videos/${U}`, {
          images: { mode: "pinned", pinned: [{ visual: 0 }, { file }, { visual: 1 }] }
        })
      ).statusCode
    ).toBe(200);
    let d = (await call("GET", `/v1/admin/videos/${U}`)).json();
    expect(d.imagesMode).toBe("pinned");
    expect(d.pinned.map((p: { own: boolean }) => p.own)).toEqual([false, true, false]);
    expect(
      (
        await call("PATCH", `/v1/admin/videos/${U}`, {
          images: { mode: "pinned", pinned: [{ keep: 2 }, { keep: 0 }, { keep: 1 }] }
        })
      ).statusCode
    ).toBe(200);
    d = (await call("GET", `/v1/admin/videos/${U}`)).json();
    expect(d.pinned.map((p: { creator: string }) => p.creator)).toEqual(["Luis", "Ana", "Imagen propia"]); // el orden elegido se guarda
    expect(
      (
        await call("PATCH", `/v1/admin/videos/${U}`, {
          images: { mode: "pinned", pinned: [{ file: "0000000000000000.png" }] }
        })
      ).statusCode
    ).toBe(400); // archivo que no existe
    // 4) imagen superpuesta (logotipo)
    const ov = await call("PATCH", `/v1/admin/videos/${U}`, { overlay: { file, position: "tr", size: "m" } });
    expect(ov.json().changed).toEqual(["overlay"]);
    d = (await call("GET", `/v1/admin/videos/${U}`)).json();
    expect(d.overlay).toMatchObject({ file, position: "tr", size: "m", opacity: 1 });
    expect(d.overlay.preview).toMatch(/^\/media\/upload\//);
    expect(
      (await call("PATCH", `/v1/admin/videos/${U}`, { overlay: { file, position: "abajo", size: "m" } })).statusCode
    ).toBe(400);
    expect(
      (await call("PATCH", `/v1/admin/videos/${U}`, { overlay: { file: "../x.png", position: "tr", size: "m" } }))
        .statusCode
    ).toBe(400);
    expect(
      (await call("PATCH", `/v1/admin/videos/${U}`, { overlay: { file, position: "center", size: "l" } })).statusCode
    ).toBe(200);
    expect((await call("GET", `/v1/admin/videos/${U}`)).json().overlay.opacity).toBe(0.4); // en el centro es semitransparente por defecto
    // 5) limpieza: al quitar todo uso, el archivo subido se borra; un segundo archivo no usado también
    const j2 = (await upload(jpg, "image/jpeg")).json().file;
    expect(
      (await call("GET", `/v1/admin/videos/${U}`))
        .json()
        .uploads.map((u: { file: string }) => u.file)
        .sort()
    ).toEqual([file, j2].sort());
    expect((await call("PATCH", `/v1/admin/videos/${U}`, { title: "Otro título" })).statusCode).toBe(200);
    expect((await call("GET", `/v1/admin/videos/${U}`)).json().uploads.map((u: { file: string }) => u.file)).toEqual([
      file
    ]); // j2 no lo usaba nadie: barrido
    expect((await call("PATCH", `/v1/admin/videos/${U}`, { overlay: null, images: { mode: "none" } })).statusCode).toBe(
      200
    );
    expect((await call("GET", `/v1/admin/videos/${U}`)).json().uploads).toEqual([]);
  });
  it("el JS del panel no usa innerHTML ni eval", async () => {
    for (const f of panelScripts()) {
      const js = (await app.inject(`/admin/${f}`)).body;
      expect(js.length, f).toBeGreaterThan(0);
      expect(js, f).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function|document\.write/);
    }
  });
  it("los endpoints de datos exigen API key", async () => {
    for (const u of [
      "/v1/admin/overview",
      "/v1/admin/accounts",
      "/v1/admin/audit",
      "/v1/admin/stats",
      "/v1/admin/calendar",
      "/v1/admin/articles",
      "/v1/admin/analytics",
      "/v1/admin/feeds",
      "/v1/admin/queue"
    ]) {
      expect((await app.inject(u)).statusCode).toBe(401);
      expect((await app.inject({ url: u, headers: h })).statusCode).toBe(200);
    }
  });
  it("las cuentas no exponen credenciales y se activan/desactivan con auditoría", async () => {
    const list = await app.inject({ url: "/v1/admin/accounts", headers: h });
    expect(list.body).not.toContain("SUPERSECRETO");
    expect(list.body).not.toContain("credentials");
    const id = list.json().items[0].id;
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/v1/admin/accounts/${id}/enabled`,
          headers: h,
          payload: { enabled: "si" }
        })
      ).statusCode
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/v1/admin/accounts/${id}/enabled`,
          headers: h,
          payload: { enabled: true }
        })
      ).json()
    ).toEqual({ enabled: true });
    expect((await app.inject({ url: "/v1/admin/audit", headers: h })).json().items[0]).toMatchObject({
      action: "account.enabled",
      target: id
    });
  });
  it("vídeo: enlace firmado, caducable, con Range y confinado a DATA_ROOT", async () => {
    expect((await app.inject({ method: "POST", url: `/v1/admin/articles/${ID}/video-link` })).statusCode).toBe(401);
    const { url } = (
      await app.inject({ method: "POST", url: `/v1/admin/articles/${ID}/video-link`, headers: h })
    ).json();
    const full = await app.inject(url);
    expect(full.statusCode).toBe(200);
    expect(full.headers["content-length"]).toBe("100");
    expect(full.headers["content-type"]).toBe("video/mp4");
    const part = await app.inject({ url, headers: { range: "bytes=10-19" } });
    expect(part.statusCode).toBe(206);
    expect(part.headers["content-range"]).toBe("bytes 10-19/100");
    expect(part.body).toBe("0123456789");
    expect((await app.inject({ url, headers: { range: "bytes=500-" } })).statusCode).toBe(416);
    expect((await app.inject(url.replace(/sig=.{4}/, "sig=0000"))).statusCode).toBe(403);
    expect((await app.inject(`/media/${ID}.mp4`)).statusCode).toBe(403);
    const expired = `/media/${ID}.mp4?exp=1&sig=${"0".repeat(64)}`;
    expect((await app.inject(expired)).statusCode).toBe(403);
    for (const name of ["..%2Fsecreto.txt", "secreto.txt", `${ID}.mp4%00.txt`, "..%2F..%2Fetc%2Fpasswd"])
      expect((await app.inject(`/media/${name}?exp=9999999999&sig=${"0".repeat(64)}`)).statusCode).toBe(403);
    // una firma válida para otro id no sirve
    const other = "22222222-2222-4222-8222-222222222222";
    expect((await app.inject(url.replace(ID, other))).statusCode).toBe(403);
    // id firmado correctamente pero sin archivo => 404, nunca una ruta del disco
    const { url: u2 } = (
      await app.inject({ method: "POST", url: `/v1/admin/articles/${other}/video-link`, headers: h })
    ).json();
    expect((await app.inject(u2)).statusCode).toBe(404);
  });
});
