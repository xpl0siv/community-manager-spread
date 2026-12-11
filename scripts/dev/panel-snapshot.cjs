// Foto de comportamiento del panel: DOM de cada pantalla + errores de consola, con la API simulada de la demo y el reloj fijo.
// Uso: node scripts/dev/panel-snapshot.cjs . antes.json   (y después del cambio: … despues.json; cmp antes.json despues.json)
// Sirve el panel fuente con la API simulada de la demo (docs/demo/fixtures.json); necesita Chromium de Playwright.
const { chromium } = require("playwright");
const fs = require("fs");
const http = require("http");
const path = require("path");

const REPO = process.argv[2];
const OUT = process.argv[3];
const ADMIN = path.join(REPO, "apps/api/src/admin");
const DEMO = path.join(REPO, "docs/demo");
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png"
};

// index.html del panel real, con el shim de la demo delante (como hace scripts/demo/build.mts)
const indexHtml = fs
  .readFileSync(path.join(ADMIN, "index.html"), "utf8")
  .replace(/\/admin\//g, "./")
  .replace(
    /(<script[^>]*src="\.\/(?:app|main)\.js"[^>]*><\/script>)/,
    '<script src="./demo-shim.js"></script>\n    $1'
  );

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  if (u === "/" || u === "/index.html") return res.writeHead(200, { "content-type": "text/html" }).end(indexHtml);
  const name = u.replace(/^\//, "");
  const f = ["demo-shim.js", "fixtures.json"].includes(name) ? path.join(DEMO, name) : path.join(ADMIN, name);
  if (!f.startsWith(ADMIN) && !f.startsWith(DEMO)) return res.writeHead(403).end();
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }).end(fs.readFileSync(f));
});

const TABS = [
  "revision",
  "nueva",
  "videos",
  "noticias",
  "producto",
  "clips",
  "publicaciones",
  "cuentas",
  "feeds",
  "panorama",
  "retencion",
  "auditoria"
];

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const b = await chromium.launch();
  const ctx = await b.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "es-ES",
    timezoneId: "Europe/Madrid"
  });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date("2026-12-11T12:00:00+01:00"));
  const logs = [];
  p.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") logs.push(`${m.type()}: ${m.text()}`);
  });
  p.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
  const settle = async () => {
    await p.waitForLoadState("networkidle");
    await p
      .waitForFunction(() => !document.querySelector("#view[aria-busy]"), null, { timeout: 15000 })
      .catch(() => undefined);
    await p.waitForTimeout(400);
  };
  const snap = {};
  await p.goto(base + "#/revision");
  await settle();
  for (const t of TABS) {
    await p.evaluate((h) => (location.hash = h), `#/${t}`);
    await settle();
    snap[t] = await p.evaluate(() => ({
      title: document.title,
      h1: document.querySelector("h1")?.textContent ?? null,
      nav: document.querySelector("nav")?.innerHTML ?? null,
      main: document.querySelector("#main")?.innerHTML ?? null
    }));
  }
  // editor de vídeo: abrir cada tarjeta del listado (como mucho 3)
  await p.evaluate((h) => (location.hash = h), "#/videos");
  await settle();
  const cards = Math.min(3, await p.locator("#main .vm-card").count());
  for (let k = 0; k < cards; k++) {
    await p.evaluate((h) => (location.hash = h), "#/videos");
    await settle();
    await p.locator("#main .vm-card").nth(k).click();
    await settle();
    snap[`video-editor-${k}`] = await p.evaluate(() => document.querySelector("#main")?.innerHTML ?? null);
  }
  // «Nueva publicación»: cada modo de entrada (pestañas del primer paso)
  await p.evaluate((h) => (location.hash = h), "#/nueva");
  await settle();
  const modes = await p.locator("#main .fm-chips .chip").count();
  for (let k = 0; k < modes; k++) {
    await p.locator("#main .fm-chips .chip").nth(k).click();
    await settle();
    snap[`nueva-modo-${k}`] = await p.evaluate(() => document.querySelector("#main")?.innerHTML ?? null);
  }
  // paleta de comandos y ayuda
  await p.keyboard.press("Control+k");
  await p.waitForTimeout(300);
  snap.palette = await p.evaluate(() => document.querySelector("dialog[open]")?.outerHTML ?? null);
  await p.keyboard.press("Escape");
  await p.waitForTimeout(200);
  await p.keyboard.press("?");
  await p.waitForTimeout(300);
  snap.help = await p.evaluate(() => document.querySelector("dialog[open]")?.outerHTML ?? null);
  snap.body = await p.evaluate(() => document.body.className + "|" + document.documentElement.dataset.theme);
  snap.logs = logs;
  await b.close();
  server.close();
  fs.writeFileSync(OUT, JSON.stringify(snap, null, 1));
  console.log(
    Object.entries(snap)
      .map(
        ([k, v]) => `${k}:${typeof v === "string" ? v.length : Array.isArray(v) ? v.length : JSON.stringify(v).length}`
      )
      .join(" ")
  );
})();
