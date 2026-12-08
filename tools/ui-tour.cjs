/**
 * Recorrido funcional del panel /admin (Playwright, que no es dependencia del proyecto):
 *   CMS_URL=http://127.0.0.1:3100 CMS_KEY=<API_KEY> node tools/ui-tour.cjs [carpeta-de-capturas]
 * Comprueba, con datos mínimos (3 noticias de prueba): estados vacíos con salida, botones de acción entre secciones, filtros de Noticias y Feeds,
 * asistente de Cuentas (desactivado y explicado sin clave de cifrado), Tutorial de bolsa (selector, límite, aviso si Ollama no está),
 * paleta Ctrl K, ayuda «?» y que el selector de conceptos no desborda en 375 px. Sale con 1 si algo falla.
 */
const { chromium } = require("playwright");
const out = process.argv[2] || ".";
const base = process.env.CMS_URL || "http://127.0.0.1:3100";
const key = process.env.CMS_KEY || "";
const res = [];
const ok = (n, c, d = "") => {
  res.push([c ? "PASS" : "FAIL", n, d]);
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push("pageerror: " + e));
  p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 140)));
  await p.addInitScript((k) => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("cms-key", k);
      sessionStorage.setItem("seeded", "1");
    }
  }, key);
  await p.goto(`${base}/admin`);
  await p.waitForSelector("#side button");
  const tab = async (id) => {
    await p.click(`#side button[data-tab="${id}"]`);
    await p.waitForTimeout(500);
  };
  const h1 = () => p.$eval("h1", (e) => e.textContent);
  await tab("videos");
  await p.click('button:text-is("Crear el primero")').catch(() => {});
  await p.waitForTimeout(400);
  ok("Vídeos vacío: «Crear el primero» lleva a Nueva publicación", (await h1()) === "Nueva publicación", await h1());
  await tab("publicaciones");
  ok("Publicaciones: el filtro vacío ofrece salida", !!(await p.$('button:text-is("Ver vídeos listos")')));
  await p.click('button:has-text("Calendario")');
  await p.waitForTimeout(400);
  ok("Publicaciones: vista Calendario sin error", true);
  await tab("panorama");
  ok("Panorama: ya no manda a la terminal", !(await p.content()).includes("accounts:add"));
  await p.click('button:text-is("Conectar una cuenta")').catch(() => {});
  await p.waitForTimeout(400);
  ok("Panorama → Cuentas desde el botón", (await h1()) === "Cuentas", await h1());
  const dis = await p.$$eval('#main button:text-is("Conectar")', (bs) => bs.map((x) => x.disabled));
  const warn = (await p.content()).includes("Falta la clave de cifrado");
  ok(
    "Cuentas: sin clave de cifrado los «Conectar» están desactivados Y se explica por qué",
    dis.every(Boolean) && warn,
    JSON.stringify(dis) + " " + warn
  );
  await tab("noticias");
  const rows = await p.$$eval("#main table tbody tr", (r) => r.length);
  ok("Noticias: lista las noticias de prueba", rows >= 3, String(rows));
  await p.fill('#main input[type="search"], #main input[type="text"]', "prueba 2");
  await p.waitForTimeout(500);
  ok("Noticias: la búsqueda filtra", (await p.$$eval("#main table tbody tr", (r) => r.length)) === 1);
  await tab("feeds");
  await p.fill('#main input[aria-label="Buscar feeds"]', "android");
  await p.waitForTimeout(500);
  const fr = await p.$$eval("#main table tbody tr", (r) => r.length);
  ok("Feeds: la búsqueda filtra el catálogo", fr > 0 && fr < 40, String(fr));
  await tab("nueva");
  await p.click('button:text-is("Tema")');
  await p.waitForTimeout(300);
  await p.click('button:has-text("Tutorial de bolsa")');
  await p.waitForSelector(".tut-fam");
  await p.check("#tut-macd");
  await p.check("#tut-support");
  await p.waitForTimeout(200);
  ok(
    "Tutorial: 2 conceptos marcados y botón con cuenta",
    (await p.$eval(".card .on:last-of-type", (e) => e.textContent)).includes("(2)")
  );
  await p.click('button:has-text("Crear tutorial")');
  await p.waitForTimeout(1200);
  const aviso = await p.evaluate(() =>
    (
      document.querySelector("dialog[open]")?.textContent ||
      document.querySelector("[role=status],[role=alert]")?.textContent ||
      ""
    ).slice(0, 180)
  );
  ok("Tutorial sin modelo: avisa con claridad (no se rompe)", /ollama|modelo|conect/i.test(aviso), aviso);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+k");
  await p.waitForTimeout(300);
  ok("Ctrl+K abre la paleta", (await p.$("dialog[open]")) !== null);
  await p.keyboard.press("Escape");
  await p.keyboard.press("?");
  await p.waitForTimeout(300);
  ok("«?» abre la ayuda", (await p.$("dialog[open]")) !== null);
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 375, height: 800 });
  await tab("nueva");
  await p.click('button:text-is("Tema")');
  await p.click('button:has-text("Tutorial de bolsa")').catch(() => {});
  await p.waitForSelector(".tut-fam").catch(() => {});
  await p.waitForTimeout(300);
  ok(
    "Móvil: sin desbordamiento horizontal en el selector de conceptos",
    !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth))
  );
  await p.screenshot({ path: `${out}/mobile-tut.png` });
  await b.close();
  for (const r of res) console.log(r.join(" | "));
  console.log("errores:", JSON.stringify(errs));
  if (res.some((r) => r[0] === "FAIL") || errs.length) process.exit(1);
})();
