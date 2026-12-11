/**
 * Graba un recorrido del panel /admin (demo estática de docs/demo) con Playwright → docs/media/admin-demo.mp4 (+ GIF y póster).
 *   node scripts/demo/record.cjs   (necesita Chromium de Playwright y ffmpeg; usa CJS: Playwright solo con require)
 * Solo muestra datos ficticios de la demo. Los rótulos se pintan en la propia página.
 */
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const { mkdirSync, readdirSync, renameSync, rmSync } = require("node:fs");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const tmp = path.join(root, "docs/media/.rec");
const outDir = path.join(root, "docs/media");
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png"
};
const server = http.createServer((req, res) => {
  const f = path.join(root, "docs", decodeURIComponent(req.url.split("?")[0]));
  if (!f.startsWith(path.join(root, "docs")) || !fs.existsSync(f) || fs.statSync(f).isDirectory())
    return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }).end(fs.readFileSync(f));
});

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}/demo/index.html`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: tmp, size: { width: 1280, height: 720 } }
  });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const c = document.createElement("div");
      c.id = "cap";
      c.style.cssText =
        "position:fixed;left:50%;bottom:44px;transform:translateX(-50%);z-index:100000;max-width:880px;padding:10px 20px;border-radius:10px;background:rgba(4,14,31,.92);color:#fff;font:600 22px system-ui;text-align:center;border:2px solid #f5df4d;transition:opacity .3s;opacity:0";
      const d = document.createElement("div");
      d.id = "cur";
      d.style.cssText =
        "position:fixed;z-index:100001;width:22px;height:22px;margin:-4px 0 0 -4px;border-radius:50%;background:rgba(245,223,77,.85);border:3px solid #040e1f;pointer-events:none;left:-50px;top:-50px;transition:left .05s,top .05s";
      document.body.append(c, d);
      document.addEventListener("mousemove", (e) => {
        d.style.left = e.clientX + "px";
        d.style.top = e.clientY + "px";
      });
    });
  });
  const cap = (t) =>
    p.evaluate((t) => {
      const c = document.getElementById("cap");
      if (c) {
        c.textContent = t;
        c.style.opacity = t ? "1" : "0";
      }
    }, t);
  const move = async (sel) => {
    const el = p.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    const bb = await el.boundingBox();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 25 });
  };
  const go = async (label, caption, hold = 3200) => {
    await move(`#side >> text="${label}"`);
    await p.waitForTimeout(250);
    await p.locator(`#side >> text="${label}"`).first().click();
    await p.waitForTimeout(900);
    await cap(caption);
    await p.waitForTimeout(hold);
  };
  await p.goto(base);
  await p.waitForTimeout(1500);
  await p.mouse.move(640, 360);
  await cap("Panel /admin de SPREAD · demo con datos ficticios");
  await p.waitForTimeout(2600);
  await cap("Revisión: apruebas el vídeo final y eliges en qué redes se publica");
  await p.waitForTimeout(3600);
  await go("Vídeos", "Vídeos: todo lo generado, con su estado");
  await move(".nw, #view button, #view a, #view [role=button]");
  await go("Noticias", "Noticias: lo que entra desde las fuentes", 2600);
  await go("Publicaciones", "Publicaciones: estado en cada red y fallos por revisar");
  await go("Cuentas", "Cuentas: conecta YouTube, TikTok, Instagram…", 3000);
  await go("Panorama 360°", "Panorama 360°: embudo y rendimiento por plataforma", 3600);
  await go("Retención real", "Retención real: dónde se va la audiencia en cada vídeo", 4200);
  await go("Feeds", "Feeds: catálogo de fuentes RSS validadas", 3000);
  await go("Revisión", "Todo en local · tú decides qué se publica", 2600);
  await cap("");
  await ctx.close();
  await b.close();
  server.close();
  const webm = path.join(
    tmp,
    readdirSync(tmp).find((f) => f.endsWith(".webm"))
  );
  const mp4 = path.join(outDir, "admin-demo.mp4");
  const ff = (a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a]);
  ff([
    "-i",
    webm,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "26",
    "-preset",
    "slow",
    "-movflags",
    "+faststart",
    "-an",
    mp4
  ]);
  ff([
    "-i",
    mp4,
    "-t",
    "20",
    "-vf",
    "fps=8,scale=560:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4",
    path.join(outDir, "admin-demo-preview.gif")
  ]);
  ff(["-ss", "9", "-i", mp4, "-frames:v", "1", "-vf", "scale=960:-1", path.join(outDir, "admin-demo-poster.png")]);
  rmSync(tmp, { recursive: true, force: true });
  console.log("ok", mp4);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
