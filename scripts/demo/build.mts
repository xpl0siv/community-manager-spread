/**
 * Construye la DEMO ESTÁTICA del panel (/admin) para GitHub Pages en docs/demo/.
 *
 * 1. Siembra una BD local desechable (nombre «*_test», solo 127.0.0.1) con datos FICTICIOS.
 * 2. Arranca el servidor real en memoria (app.inject) y GRABA las respuestas GET del panel → fixtures.json (mismas formas que la API real).
 * 3. Copia el panel tal cual (app.js, app.css, logo) y añade demo-shim.js, que sustituye fetch() por esas respuestas y desactiva
 *    cualquier acción que escriba.
 *
 * Uso: DEMO_DATABASE_URL=postgresql://…/media_demo_test node --import tsx scripts/demo/build.mts
 * No toca claves, cuentas ni datos reales: todo lo sembrado es inventado y la BD debe ser local y de pruebas.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "@cms/config";
import { assertTestDatabase, createPool, migrate, receiveArticle, saveMetrics } from "@cms/database";
import { buildServer } from "../../apps/api/src/server.js";
import { panelScripts } from "../../apps/api/src/admin-files.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "docs/demo");
const url = process.env.DEMO_DATABASE_URL;
if (!url) throw new Error("Falta DEMO_DATABASE_URL (BD local que acabe en _test)");
const pool = createPool(assertTestDatabase(url));
await migrate(pool, path.join(root, "infra/migrations"));
for (const t of [
  "publication_metrics",
  "publications",
  "publication_jobs",
  "media_assets",
  "scripts",
  "editorial_reviews",
  "article_sources",
  "articles",
  "social_accounts",
  "sources",
  "audit_logs"
])
  await pool.query(`TRUNCATE ${t} CASCADE`).catch(() => undefined);

const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
const mkArticle = async (title: string, status: string, ago: number, category = "economy") => {
  const a = (
    await receiveArticle(pool, {
      sourceId: "demo",
      externalId: title,
      url: "https://example.com/" + encodeURIComponent(title.slice(0, 20)),
      title,
      content: "Texto de ejemplo. ".repeat(40)
    })
  ).id;
  await pool.query("UPDATE articles SET status=$2, received_at=$3 WHERE id=$1", [a, status, day(ago)]);
  await pool.query(
    "INSERT INTO editorial_reviews (article_id, model, analysis, needs_human_review) VALUES ($1,'demo',$2,false)",
    [a, JSON.stringify({ title, category })]
  );
  return a;
};
await mkArticle("¿Gran rally en bolsa? Lo que dicen los datos", "AWAITING_REVIEW", 0.1);
await mkArticle("Latinoamérica frente al dólar en 2026", "AWAITING_REVIEW", 0.2);
await mkArticle("Bitcoin cae casi la mitad en 2026", "AWAITING_VIDEO_REVIEW", 0.3);
await mkArticle("Brasil cae, México resiste", "RENDERING", 0.05);
const published: string[] = [];
for (const [k, t] of [
  "¿Qué es un rally en bolsa?",
  "ASML: de 8,69 € a 1.185 €",
  "Elon Musk 2025-2026",
  "Bolsa 2026: ganadores y perdedores",
  "Nvidia arrastra a Wall Street",
  "Cómo fluctúa el bolívar"
].entries())
  published.push(await mkMedia(t, k + 1));
await mkArticle("Fuente caída de ejemplo", "FAILED", 2);
async function mkMedia(title: string, ago: number) {
  const a = await mkArticle(title, "RENDERED", ago);
  return (
    await pool.query(
      "INSERT INTO media_assets (article_id, kind, path, validated, duration_ms) VALUES ($1,'video','/demo/video.mp4',true,45000) RETURNING id",
      [a]
    )
  ).rows[0].id as string;
}
const accounts: { id: string; platform: string }[] = [];
for (const [platform, label] of [
  ["youtube", "Canal de ejemplo (Shorts)"],
  ["tiktok", "Cuenta de ejemplo"],
  ["instagram", "Cuenta de ejemplo"]
])
  accounts.push({
    platform: platform!,
    id: (
      await pool.query(
        "INSERT INTO social_accounts (platform,label,credentials_encrypted,enabled) VALUES ($1,$2,'\\x00',true) RETURNING id",
        [platform, label]
      )
    ).rows[0].id
  });
for (const [i, asset] of published.entries())
  for (const acc of accounts) {
    const job = (
      await pool.query(
        "INSERT INTO publication_jobs (media_asset_id,account_id,idempotency_key,status,updated_at) VALUES ($1,$2,$3,'PUBLISHED',$4) RETURNING id",
        [asset, acc.id, `demo-${i}-${acc.platform}`, day(i + 1)]
      )
    ).rows[0].id;
    const pub = (
      await pool.query(
        "INSERT INTO publications (job_id,remote_id,remote_url,published_at) VALUES ($1,'X','https://example.com/'||$2,$3) RETURNING id",
        [job, `${acc.platform}-${i}`, day(i + 1)]
      )
    ).rows[0].id;
    if (acc.platform === "youtube") {
      const pts = Array.from({ length: 100 }, (_, k) => {
        const t = (k / 100) * 45;
        let r = 1 - 0.006 * t;
        if (t > 9) r -= Math.min(0.18, (t - 9) * 0.09);
        if (t > 40) r -= (t - 40) * 0.05;
        return { at: k / 100, ratio: +r.toFixed(3) };
      });
      await saveMetrics(pool, pub, {
        views: 600 - i * 70,
        avgViewSec: 24 + i,
        likes: 40 - i * 3,
        comments: 4,
        shares: 2,
        retention: pts,
        unavailable: ["saves", "reach"]
      });
    }
  }
await pool.query(
  "INSERT INTO audit_logs (actor, action, target, detail, at) VALUES ('demo','video.approve','demo','{}',$1),('demo','account.connect','youtube','{}',$2)",
  [day(1), day(2)]
);

const app = buildServer(
  loadConfig({
    APP_ENV: "test",
    API_KEY: "d".repeat(32),
    DATABASE_URL: "x",
    REDIS_URL: "y",
    DATA_ROOT: "/tmp/cms-demo"
  }),
  pool
);
const h = { "x-api-key": "d".repeat(32) };
const fx: Record<string, unknown> = {};
const get = async (p: string) => {
  const r = await app.inject({ method: "GET", url: p, headers: h });
  if (r.statusCode === 200) fx[p.split("?")[0]!] = r.json();
  else console.log("sin captura", p, r.statusCode);
};
for (const p of [
  "/v1/admin/queue",
  "/v1/admin/overview",
  "/v1/admin/articles",
  "/v1/publications",
  "/v1/admin/calendar?days=120",
  "/v1/admin/failures",
  "/v1/admin/analytics?days=14",
  "/v1/admin/accounts",
  "/v1/admin/audit",
  "/v1/admin/videos",
  "/v1/admin/retention",
  "/v1/admin/oauth/providers",
  "/v1/admin/models/status",
  "/v1/admin/ollama/status",
  "/v1/admin/net/status",
  "/v1/admin/clips",
  "/v1/admin/feeds",
  "/v1/admin/topic/concepts",
  "/v1/admin/topic/course"
])
  await get(p);
const vids = fx["/v1/admin/videos"] as { items: { id: string }[] } | undefined;
for (const v of vids?.items ?? []) {
  await get(`/v1/admin/videos/${v.id}`);
  await get(`/v1/admin/videos/${v.id}/covers`); // el editor la pide al abrir un vídeo
}
for (const v of (fx["/v1/admin/queue"] as { items: { id: string }[] }).items) await get(`/v1/admin/videos/${v.id}`);
await app.close();
await pool.end();

mkdirSync(out, { recursive: true });
const adm = path.join(root, "apps/api/src/admin");
// el panel son módulos ES por dominio (core/, shell/, features/, main.js): se copian todos con su estructura
for (const d of ["core", "shell", "features", "app.js"]) rmSync(path.join(out, d), { recursive: true, force: true });
for (const f of ["app.css", "logo.png", ...panelScripts(adm)]) {
  mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
  cpSync(path.join(adm, f), path.join(out, f));
}
// URL firmadas de /media (apuntan a ficheros que no existen aquí y llevan una firma): fuera
const noMedia = (v: unknown): unknown =>
  typeof v === "string"
    ? v.startsWith("/media/")
      ? null
      : v
    : Array.isArray(v)
      ? v.map(noMedia)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, noMedia(x)]))
        : v;
writeFileSync(path.join(out, "fixtures.json"), JSON.stringify(noMedia(fx)));
cpSync(path.join(root, "scripts/demo/demo-shim.js"), path.join(out, "demo-shim.js"));
const html = readFileSync(path.join(adm, "index.html"), "utf8")
  .replaceAll('"/admin/', '"./')
  .replace(
    "<title>Community Manager Spread · Centro de mando</title>",
    "<title>Demo · Community Manager Spread</title>"
  )
  .replace(
    '<script type="module" src="./main.js"></script>',
    '<script src="./demo-shim.js"></script>\n    <script type="module" src="./main.js"></script>'
  );
writeFileSync(path.join(out, "index.html"), html);
console.log("demo escrita en docs/demo con", Object.keys(fx).length, "respuestas");
