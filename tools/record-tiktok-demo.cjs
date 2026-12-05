/**
 * Graba el vídeo de demostración que pide TikTok para revisar la app (flujo completo: Login Kit + Content Posting API).
 * Playwright no es dependencia del proyecto:  npm i -g playwright && npx playwright install chromium
 *
 *   $env:CMS_KEY="<tu API_KEY>"; $env:NODE_PATH=$(npm root -g); node tools/record-tiktok-demo.cjs
 *
 * Variables: CMS_URL (por defecto http://127.0.0.1:3100), CMS_KEY (si falta, se lee API_KEY de docker.env o .env), OUT (carpeta de salida, por defecto ./demo-out),
 * DEMO_SIZE (tamaño del vídeo, por defecto 1920x1080 = pantalla completa; p. ej. 1280x720 si tu pantalla es pequeña).
 * La ventana se abre a pantalla completa y sin barra de pestañas; para salir de ella antes de tiempo, Alt+F4 (Ctrl+C en la consola).
 *
 * IMPORTANTE (honestidad hacia TikTok): el script solo conduce NUESTRA aplicación y pone rótulos explicativos. La pantalla de
 * autorización de TikTok y la publicación son REALES: se abre Chromium con ventana y TÚ inicias sesión y aceptas en tu cuenta de
 * Sandbox. No simula ninguna pantalla de TikTok. No se escribe nunca el secreto de la app (debe estar ya guardado en «Cuentas»).
 *
 * Todo ocurre en una sola pestaña (la ventana de TikTok se abre en la misma), así que sale UN solo vídeo (.webm); se convierte
 * a .mp4 con ffmpeg si está instalado (TikTok acepta mp4/mov, hasta 50 MB).
 */
const { chromium } = require("playwright");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const base = (process.env.CMS_URL || "http://127.0.0.1:3100").replace(/\/+$/, "");
/** Si no defines CMS_KEY, la lee de API_KEY en docker.env o .env (la carpeta actual). Nunca se imprime. */
function keyFromEnvFiles() {
  for (const f of ["docker.env", ".env"]) {
    try {
      const m = /^\s*API_KEY\s*=\s*(.+?)\s*$/m.exec(fs.readFileSync(path.resolve(f), "utf8"));
      if (m) return m[1].replace(/^["']|["']$/g, "");
    } catch {
      /* ese fichero no existe */
    }
  }
  return "";
}
const key = process.env.CMS_KEY || keyFromEnvFiles();
const out = path.resolve(process.env.OUT || "demo-out");
const stub = process.env.DEMO_STUB === "1"; // solo para probar el propio script sin TikTok: NO sirve como demo
if (!key) {
  console.error(
    "Falta la clave de la API. Ejecuta el comando desde la carpeta del proyecto (lee API_KEY de docker.env o .env)\n" +
      'o defínela:  $env:CMS_KEY="<tu API_KEY>"; npm run demo:tiktok'
  );
  process.exit(1);
}

if (require.main === module)
  console.log(
    "AVISO: este vídeo se graba con las credenciales de SANDBOX de tu app de TikTok (no las de producción), con tu cuenta como «Target user»,\n" +
      "la Redirect URI registrada en TikTok (la del relé https o http://127.0.0.1:3100/... si es Desktop) y la cuenta de TikTok en PRIVADO\n" +
      "(una app sin auditar solo publica en privado). Con credenciales de producción de una app sin aprobar TikTok responde «client_key».\n"
  );
/** Tamaño del vídeo y de la página («pantalla completa» = 1920x1080 por defecto). */
const size = (() => {
  const m = /^(\d{3,4})x(\d{3,4})$/.exec(process.env.DEMO_SIZE || "1920x1080");
  return m ? { width: +m[1], height: +m[2] } : { width: 1920, height: 1080 };
})();
const scale = size.width / 1280; // los rótulos crecen con el vídeo para leerse igual que en 1280 de ancho
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Rótulo visible en el vídeo (se dibuja con CSSOM: la CSP del panel prohíbe estilos en línea). */
async function caption(page, text, ms = 3500) {
  await page
    .evaluate(
      ([t, sc]) => {
        let d = document.getElementById("demo-cap");
        if (!d) {
          d = document.createElement("div");
          d.id = "demo-cap";
          d.setAttribute("aria-hidden", "true");
          Object.assign(d.style, {
            position: "fixed",
            left: "0",
            right: "0",
            bottom: "0",
            zIndex: "2147483647",
            padding: `${Math.round(14 * sc)}px ${Math.round(24 * sc)}px`,
            background: "rgba(0,0,0,.88)",
            color: "#fff",
            font: `600 ${Math.round(20 * sc)}px/1.35 system-ui,sans-serif`,
            textAlign: "center",
            pointerEvents: "none"
          });
          document.documentElement.appendChild(d);
        }
        d.textContent = t;
      },
      [text, scale]
    )
    .catch(() => undefined);
  await sleep(ms);
}
/**
 * Espera a que la publicación de la red figure como publicada (o fallida) en «Publicaciones». La lista no se refresca sola, así que se recarga
 * cada `pollMs`. Devuelve "published", "failed" o "timeout" (nunca se queda esperando más de `timeoutMs`). El estado se llama «Publicada» en el panel.
 */
async function waitForPublished(page, platform, { timeoutMs = 90_000, pollMs = 4_000 } = {}) {
  const t0 = Date.now();
  for (;;) {
    const rows = await page.locator("tbody tr").allInnerTexts();
    const mine = rows.find((r) => r.toLowerCase().includes(platform));
    const text = (mine || "").toLowerCase();
    if (/publicada|published/.test(text)) return "published";
    if (/fallida|failed/.test(text)) return "failed";
    if (Date.now() - t0 >= timeoutMs) return "timeout";
    await sleep(pollMs);
    await page.reload();
    await page.waitForSelector("table, .empty, .card");
  }
}
const step = async (label, fn) => {
  console.log(`▶ ${label}`);
  await fn();
};

/** Si no es null al terminar, el vídeo NO sirve para TikTok: se avisa con claridad al final. */
let publishProblem = null;

const main = async () => {
  fs.mkdirSync(out, { recursive: true });
  const headless = process.env.HEADLESS === "1";
  const browser = await chromium.launch({
    headless,
    slowMo: headless ? 0 : 250,
    // ventana a pantalla completa (sin barra de pestañas ni de direcciones)
    args: headless ? [] : ["--start-fullscreen", "--window-position=0,0", `--window-size=${size.width},${size.height}`]
  });
  const ctx = await browser.newContext({
    viewport: size,
    recordVideo: { dir: out, size }
  });
  const page = await ctx.newPage();
  // el asistente abre la red en una ventana nueva: aquí se abre en la misma pestaña para grabar un único vídeo continuo
  await page.addInitScript(
    ([k]) => {
      try {
        if (!sessionStorage.getItem("seeded")) {
          sessionStorage.setItem("cms-key", k);
          sessionStorage.setItem("seeded", "1");
        }
      } catch {
        /* sin almacenamiento */
      }
      window.open = (u) => {
        location.href = String(u);
        return null;
      };
    },
    [key]
  );
  if (stub)
    await ctx.route("https://www.tiktok.com/**", (r) =>
      r.fulfill({ contentType: "text/html", body: "<h1>(stub de prueba, no es TikTok)</h1>" })
    );

  await step("Panel", async () => {
    await page.goto(`${base}/admin`);
    await page.waitForSelector("#side button");
    await caption(
      page,
      "Community Manager Spread: self-hosted admin panel that turns news into short videos and publishes them after the owner's approval.",
      5000
    );
  });

  await step("Cuentas → TikTok (Login Kit)", async () => {
    await page.click('#side [data-tab="cuentas"]');
    await page.waitForSelector(".cn-card");
    await caption(page, "Step 1 · Accounts: the owner connects their own TikTok account.", 3000);
    await page.click(".cn-card:has-text('TikTok') button");
    await page.waitForSelector("dialog[open] .cn-steps");
    // los avisos de ayuda para el dueño (en español, con consejos de depuración) no forman parte de lo que se enseña a TikTok
    await page
      .evaluate(() => {
        for (const w of document.querySelectorAll("dialog[open] .rv-warn")) w.style.display = "none";
      })
      .catch(() => undefined);
    await caption(
      page,
      "The app shows the redirect URI and the permissions it requests: user.info.basic (profile name) and video.publish (post the approved video).",
      6000
    );
    await page.click("dialog button:has-text('Conectar con TikTok')");
    await caption(page, "Login Kit: the owner is sent to TikTok to log in and authorize the app.", 3000).catch(
      () => undefined
    );
  });

  if (!stub) {
    await step("Autorizar en TikTok (manual)", async () => {
      console.log("   → Inicia sesión en TikTok (cuenta Sandbox) y pulsa «Autorizar». Tienes 5 minutos.");
      await page.waitForURL(`${base}/oauth/callback/tiktok**`, { timeout: 300_000 });
      await page.waitForLoadState("domcontentloaded");
      await caption(
        page,
        "TikTok redirects back with an authorization code; the app exchanges it for a token stored encrypted on the owner's server.",
        5000
      );
    });
  } else await page.goto(`${base}/admin`);

  await step("Cuenta conectada y activada", async () => {
    await page.goto(`${base}/admin`);
    await page.waitForSelector("#side button");
    await page.click('#side [data-tab="cuentas"]');
    await page.waitForSelector(".cn-card");
    await caption(
      page,
      "Step 2 · The connected TikTok account appears here (display name from user.info.basic). It starts disabled.",
      4000
    );
    const row = page.locator("tr:has-text('tiktok')").first();
    const btn = row.locator("button:has-text('Activar')");
    if (await btn.count()) {
      await btn.first().click();
      await sleep(1200);
      await caption(page, "The owner enables the account to allow publishing.", 2500);
    }
  });

  await step("Vídeo aprobado → publicar", async () => {
    await page.click('#side [data-tab="videos"]');
    await page.waitForSelector(".vm-card");
    await caption(
      page,
      "Step 3 · Videos: every generated video is reviewed by the owner before anything is published.",
      4000
    );
    // el primer vídeo que se pueda publicar en TikTok (aprobado, con la cuenta de TikTok activa y SIN publicar ya en ella); si ninguno
    // lo permite, se para aquí: grabar una demo sin la pantalla de publicación no sirve para TikTok
    const cards = page.locator(".vm-card");
    const total = await cards.count();
    let found = false;
    for (let k = 0; k < total && !found; k++) {
      await cards.nth(k).click();
      await page.waitForSelector("video");
      if (await page.locator("label:has-text('tiktok') input[type=checkbox]:not([disabled])").count()) found = true;
      else {
        await page.click(".vm-head button:has-text('Vídeos')");
        await page.waitForSelector(".vm-card");
      }
    }
    if (!found)
      throw new Error(
        "No hay ningún vídeo que se pueda publicar ahora en TikTok (los aprobados ya están publicados en esa cuenta, o la cuenta no está activa). " +
          "Genera y aprueba un vídeo NUEVO («Nueva publicación» → Revisión → Aprobar) y activa la cuenta de TikTok en «Cuentas»; después repite la demo."
      );
    await caption(page, "The owner watches the video, its text and sources.", 4500);
    const card = page.locator(".card:has-text('Publicar en tus cuentas')");
    await card.scrollIntoViewIfNeeded();
    await caption(page, "Step 4 · The owner chooses the TikTok account to post to (video.publish, Direct Post).", 3500);
    const cb = card.locator("label:has-text('tiktok') input[type=checkbox]:not([disabled])").first();
    if (await cb.count()) {
      await cb.check();
      // pantalla de publicación de TikTok (Content Sharing Guidelines): ajustes del creador consultados a TikTok y elegidos a mano
      await page.waitForSelector(".tt-panel select", { timeout: 30_000 });
      await card.locator(".tt-panel").scrollIntoViewIfNeeded();
      await caption(
        page,
        "The app queries the creator's current settings from TikTok (Content Posting API) and shows the account nickname.",
        4500
      );
      await caption(
        page,
        "Privacy has NO default value: the owner chooses it manually from the options TikTok allows for this account.",
        4000
      );
      // una app sin auditar solo puede publicar con «Solo yo» (SELF_ONLY): elegir otra privacidad hace que TikTok rechace la publicación
      await card.locator(".tt-panel select").selectOption("SELF_ONLY");
      await caption(
        page,
        "Comments, Duet and Stitch are unchecked by default (and greyed out when disabled in the creator's TikTok settings).",
        4500
      );
      const cm = card.locator(".tt-panel label:has-text('Comentarios') input:not([disabled])");
      if (await cm.count()) {
        await cm.check();
        await caption(page, "The owner turns on only what they want.", 2500);
      }
      await caption(
        page,
        "Commercial content disclosure is off by default and the Music Usage Confirmation is shown before posting.",
        4500
      );
      await card.locator(".tt-panel label:has-text('Autorizo') input").check();
      await caption(page, "The owner gives express consent before any file is sent to TikTok.", 3500);
      await caption(page, "Nothing is posted until the owner presses «Publish now».", 3000);
      await card.locator("button:has-text('Publicar ahora')").click();
    } else await caption(page, "(No hay cuenta de TikTok activa o el vídeo no está aprobado)", 4000);
  });

  await step("Resultado", async () => {
    await page.click('#side [data-tab="publicaciones"]');
    await page.waitForSelector("table, .empty, .card");
    await caption(page, "Step 5 · Publications: the app uploads the file to TikTok and tracks the result.", 4000);
    if (!stub) {
      const r = await waitForPublished(page, "tiktok");
      console.log(`   Resultado en el panel: ${r}`);
      if (r === "published")
        await caption(
          page,
          "TikTok accepted and published the video. The app is not audited yet, so the post is private (only the owner can see it).",
          5500
        );
      else if (r === "failed") {
        await caption(page, "TikTok rejected the post: the reason is shown in the Result column.", 5000);
        publishProblem =
          "TikTok rechazó la publicación (casi seguro: la cuenta de TikTok NO es privada; Perfil → ☰ → Ajustes y privacidad → Cuenta privada).";
      } else publishProblem = "La publicación no llegó a figurar como publicada en 90 s: revisa «Publicaciones».";
    }
    await caption(
      page,
      "Final step: the owner opens TikTok → Profile → lock tab to see the private post (recorded on the phone and appended).",
      4000
    );
  });

  const video = page.video();
  await ctx.close();
  await browser.close();
  const webm = await video.path();
  const mp4 = path.join(out, "tiktok-demo.mp4");
  const ff = spawnSync(
    "ffmpeg",
    ["-y", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "28", "-an", mp4],
    { stdio: "ignore" }
  );
  const f = ff.status === 0 ? mp4 : webm;
  console.log(
    `\nVídeo: ${f} (${(fs.statSync(f).size / 1048576).toFixed(1)} MB)${ff.status === 0 ? "" : " — instala ffmpeg para convertir a mp4 (TikTok no acepta webm)"}`
  );
  if (publishProblem) {
    console.error(`\n⛔ NO subas este vídeo a TikTok: ${publishProblem}\n   Corrígelo y vuelve a grabar.`);
    process.exitCode = 2;
  }
};
module.exports = { waitForPublished };
if (require.main === module)
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
