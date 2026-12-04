/**
 * Flujos de accesibilidad con teclado en /admin (Playwright, que no es dependencia del proyecto).
 *   CMS_URL=http://127.0.0.1:3100 CMS_KEY=<API_KEY> npm run a11y:flows
 * Comprueba: saltar al contenido, foco al cambiar de sección, aria-current, paleta Ctrl+K, ayuda «?», Esc, atajos desactivables,
 * tema, confirmación accesible, estados en español, tablas con título y acceso con clave incorrecta.
 */
const { chromium } = require("playwright");
const base = process.env.CMS_URL || process.argv[2] || "http://127.0.0.1:3100";
const key = process.env.CMS_KEY || process.argv[3] || "";
const results = [];
const ok = (name, cond, detail = "") => results.push([cond ? "PASS" : "FAIL", name, detail]);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript((k) => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("cms-key", k);
      sessionStorage.setItem("seeded", "1");
    }
  }, key);
  await p.goto(`${base}/admin`);
  await p.waitForSelector("#side button");
  await p.waitForTimeout(800);
  const active = () =>
    p.evaluate(() => {
      const e = document.activeElement;
      return e ? `${e.tagName}|${e.textContent.trim().slice(0, 30)}|${e.id}` : "";
    });

  // 1) saltar al contenido
  await p.keyboard.press("Tab");
  ok("el primer Tab llega a «Saltar al contenido»", (await active()).includes("Saltar"), await active());
  await p.keyboard.press("Enter");
  await p.waitForTimeout(150);
  ok("«Saltar» mueve el foco al contenido principal", (await p.evaluate(() => document.activeElement?.id)) === "main");

  // 2) navegación
  const secs = await p.$$eval("#side button", (bs) => bs.map((x) => x.dataset.tab));
  ok("hay 9 secciones en la navegación", secs.length === 9, secs.join(","));
  await p.click('#side [data-tab="videos"]');
  await p.waitForTimeout(500);
  ok("al cambiar de sección el foco va al título (h1)", (await p.evaluate(() => document.activeElement?.id)) === "h1");
  ok(
    "el h1 y el título de la pestaña reflejan la sección",
    (await p.textContent("#h1")) === "Vídeos" && (await p.title()).startsWith("Vídeos")
  );
  ok(
    "solo la sección activa lleva aria-current=page",
    (await p.getAttribute('#side [data-tab="videos"]', "aria-current")) === "page" &&
      (await p.$$('#side [aria-current="page"]')).length === 1
  );
  const labels = await p.$$eval("#side button", (bs) => bs.map((x) => x.textContent));
  ok(
    "ya no existen las secciones duplicadas (Resumen, Guiones, Calendario)",
    !labels.some((x) => /Resumen|Guiones|Calendario/.test(x))
  );

  // 3) paleta Ctrl+K
  await p.keyboard.press("Control+k");
  await p.waitForSelector("dialog[open]");
  ok(
    "Ctrl+K abre la paleta con el foco en su campo",
    (await p.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Buscar sección o acción"
  );
  await p.keyboard.type("audit");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(500);
  ok("la paleta navega a Auditoría", (await p.textContent("#h1")) === "Auditoría" && !(await p.$("dialog[open]")));

  // 4) ayuda y Esc
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press("?");
  await p.waitForSelector("dialog[open]");
  ok("«?» abre la ayuda", (await p.textContent("dialog h2")) === "Ayuda y atajos");
  await p.keyboard.press("Escape");
  await p.waitForTimeout(200);
  ok("Esc cierra el diálogo", !(await p.$("dialog[open]")));

  // 5) atajos desactivables (WCAG 2.1.4)
  await p.click("#btn-keys");
  ok("el botón «Atajos» alterna aria-pressed", (await p.getAttribute("#btn-keys", "aria-pressed")) === "false");
  await p.click('#side [data-tab="revision"]');
  await p.waitForSelector(".rv-body");
  await p.waitForTimeout(600);
  const before = await p.evaluate(() => document.querySelector(".rv-body")?.textContent.slice(0, 40));
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press("a");
  await p.waitForTimeout(500);
  ok(
    "con los atajos desactivados, «A» no aprueba nada",
    (await p.evaluate(() => document.querySelector(".rv-body")?.textContent.slice(0, 40))) === before
  );
  await p.click("#btn-keys");

  // 6) tema
  await p.click("#btn-theme");
  const t1 = await p.evaluate(() => document.documentElement.dataset.theme);
  await p.click("#btn-theme");
  const t2 = await p.evaluate(() => document.documentElement.dataset.theme);
  ok("el botón de tema cicla oscuro (por defecto) → auto → claro", t1 === undefined && t2 === "light", `${t1},${t2}`);
  await p.click("#btn-theme");

  // 7) confirmación accesible
  await p.click('#side [data-tab="cuentas"]');
  await p.waitForSelector("table");
  await p.waitForTimeout(300);
  await p.click("button:has-text('Desactivar') >> nth=0");
  await p.waitForSelector("dialog[open]");
  ok(
    "desactivar una cuenta pide confirmación con el foco en «Cancelar»",
    (await p.evaluate(() => document.activeElement?.textContent)) === "Cancelar"
  );
  await p.keyboard.press("Escape");
  await p.waitForTimeout(200);
  ok(
    "al cerrar, el foco vuelve al botón que abrió el diálogo",
    (await p.evaluate(() => document.activeElement?.textContent)) === "Desactivar"
  );

  // 8) estados en español y tablas con título
  await p.click('#side [data-tab="noticias"]');
  await p.waitForSelector("table");
  await p.waitForTimeout(300);
  const txt = await p.textContent("#view");
  ok(
    "los estados salen en español (sin AWAITING_VIDEO_REVIEW)",
    !/AWAITING_|RENDERED|APPROVED/.test(txt) && /Vídeo por aprobar|Guion por revisar|Lista/.test(txt)
  );
  ok(
    "las tablas tienen título accesible y cabeceras con scope",
    await p.$$eval("table", (ts) =>
      ts.every(
        (t) =>
          t.querySelector("caption") && [...t.querySelectorAll("th")].every((h) => h.getAttribute("scope") === "col")
      )
    )
  );

  // 9) clave incorrecta
  await p.evaluate(() => sessionStorage.setItem("cms-key", "clave-incorrecta-clave-incorrecta-12"));
  await p.reload();
  await p.waitForTimeout(1500);
  const alerts = await p.$$eval("[role=alert]", (a) => a.map((x) => x.textContent));
  ok(
    "con clave incorrecta: aviso en región alert y foco en el campo de la clave",
    !!(await p.$("#key-in")) &&
      alerts.some((x) => /clave/i.test(x)) &&
      (await p.evaluate(() => document.activeElement?.id)) === "key-in",
    alerts.join("|")
  );

  const failed = results.filter((r) => r[0] === "FAIL");
  for (const r of results) console.log(r.join(" | "));
  console.log(`\n${results.length - failed.length}/${results.length} correctos`);
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})();
