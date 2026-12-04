/**
 * Auditoría de accesibilidad del panel /admin con un navegador real (Playwright; no es dependencia del proyecto).
 *   CMS_URL=http://127.0.0.1:3100 CMS_KEY=<API_KEY> npm run a11y:audit        (opciones: -- --theme dark --width 375)
 * Recorre cada sección y comprueba: encabezados, regiones, nombres accesibles de controles, ids duplicados, contraste real del texto
 * renderizado (WCAG 1.4.3), tamaño de los controles (2.5.8), foco visible (2.4.7) y desbordamiento horizontal. No sustituye una revisión
 * con lector de pantalla, pero detecta lo mecánico.
 */
const { chromium } = require("playwright");
const base = process.env.CMS_URL || process.argv[2] || "http://127.0.0.1:3100";
const key = process.env.CMS_KEY || process.argv[3] || "";
const opt = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const theme = opt("theme", "light"),
  width = Number(opt("width", "1280"));

const inPage = () => {
  const out = [];
  const add = (rule, el, msg) =>
    out.push({
      rule,
      where:
        (el.tagName || "").toLowerCase() +
        (el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""),
      msg: String(msg).slice(0, 90)
    });
  const vis = (el) => {
    const r = el.getBoundingClientRect(),
      cs = getComputedStyle(el);
    return (
      r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && !el.closest("[hidden]")
    );
  };
  const name = (el) =>
    (
      el.getAttribute("aria-label") ||
      (el.getAttribute("aria-labelledby") &&
        el
          .getAttribute("aria-labelledby")
          .split(" ")
          .map((i) => document.getElementById(i)?.textContent || "")
          .join(" ")) ||
      (el.labels && [...el.labels].map((l) => l.textContent).join(" ")) ||
      el.textContent ||
      el.getAttribute("title") ||
      (el.getAttribute("placeholder") && "") ||
      ""
    ).trim();
  // encabezados y regiones
  const h1 = [...document.querySelectorAll("h1")].filter(vis);
  if (h1.length !== 1) add("heading-h1", document.body, `h1 visibles: ${h1.length}`);
  let last = 0;
  for (const h of document.querySelectorAll("h1,h2,h3,h4")) {
    if (!vis(h)) continue;
    const l = Number(h.tagName[1]);
    if (last && l > last + 1) add("heading-order", h, `salto h${last}→h${l}`);
    last = l;
  }
  for (const sel of ["main", "nav[aria-label]", "header"])
    if (!document.querySelector(sel)) add("landmark", document.body, `falta ${sel}`);
  if (!document.querySelector('a[href^="#"][class*="skip"]'))
    add("skip-link", document.body, "falta enlace «saltar al contenido»");
  // ids duplicados
  const ids = new Map();
  for (const e of document.querySelectorAll("[id]")) ids.set(e.id, (ids.get(e.id) || 0) + 1);
  for (const [i, n] of ids) if (n > 1) add("duplicate-id", document.body, `${i} ×${n}`);
  // nombres accesibles
  for (const e of document.querySelectorAll(
    "button,a[href],input:not([type=hidden]),select,textarea,[role=button],summary"
  )) {
    if (!vis(e)) continue;
    if (!name(e)) add("name", e, "control sin nombre accesible");
  }
  for (const e of document.querySelectorAll("img")) if (!e.hasAttribute("alt")) add("img-alt", e, "imagen sin alt");
  for (const e of document.querySelectorAll("video"))
    if (vis(e) && !e.getAttribute("aria-label") && !e.getAttribute("title")) add("video-name", e, "vídeo sin nombre");
  for (const t of document.querySelectorAll("table")) {
    if (!vis(t)) continue;
    if (!t.querySelector("caption") && !t.getAttribute("aria-label")) add("table-caption", t, "tabla sin título");
    if (!t.querySelector("th")) add("table-th", t, "tabla sin cabeceras");
  }
  // tamaño del objetivo (mínimo 24×24 CSS px, WCAG 2.5.8)
  for (const e of document.querySelectorAll("button,a[href],input:not([type=hidden]),select,[role=button]")) {
    if (!vis(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 24 || r.height < 24) add("target-size", e, `${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  // contraste del texto real
  const lum = (c) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const parse = (s) => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1]
      .split(/[ ,\/]+/)
      .filter(Boolean)
      .map(Number);
    return { c: p.slice(0, 3), a: p[3] === undefined ? 1 : p[3] };
  };
  const bgOf = (el) => {
    let acc = [255, 255, 255];
    const chain = [];
    for (let e = el; e; e = e.parentElement) chain.push(e);
    for (const e of chain.reverse()) {
      const b = parse(getComputedStyle(e).backgroundColor);
      if (b && b.a > 0) acc = acc.map((v, i) => Math.round(b.c[i] * b.a + v * (1 - b.a)));
    }
    return acc;
  };
  const seen = new Set();
  for (const e of document.querySelectorAll("body *")) {
    if (!vis(e) || !e.childNodes.length) continue;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!own) continue;
    const cs = getComputedStyle(e),
      fg = parse(cs.color);
    if (!fg) continue;
    const bg = bgOf(e),
      fgc = fg.c.map((v, i) => Math.round(v * fg.a + bg[i] * (1 - fg.a)));
    const L1 = lum(fgc),
      L2 = lum(bg),
      ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize),
      bold = Number(cs.fontWeight) >= 700,
      large = size >= 24 || (bold && size >= 18.66);
    const need = large ? 3 : 4.5;
    if (e.disabled || e.closest(":disabled")) continue; // los controles desactivados están exentos
    if (ratio < need) {
      const k = `${e.className}|${cs.color}|${bg}`;
      if (!seen.has(k)) {
        seen.add(k);
        add("contrast", e, `${ratio.toFixed(2)}:1 < ${need} («${e.textContent.trim().slice(0, 24)}»)`);
      }
    }
  }
  if (document.documentElement.scrollWidth > innerWidth + 2)
    add("reflow", document.body, `desbordamiento horizontal ${document.documentElement.scrollWidth}>${innerWidth}`);
  return out;
};

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
  const p = await ctx.newPage();
  const all = {};
  await p.addInitScript((k) => sessionStorage.setItem("cms-key", k), key);
  await p.goto(`${base}/admin`);
  await p.waitForTimeout(1200);
  const items = await p.$$eval("#tabs button, #side button, nav button", (bs) =>
    bs.map((x) => x.textContent.trim().replace(/\d+$/, ""))
  );
  const uniq = [...new Set(items)].filter(Boolean);
  for (const label of uniq) {
    const btn = p.locator("nav button", { hasText: label }).first();
    await btn.click().catch(() => undefined);
    await p.waitForTimeout(900);
    all[label] = await p.evaluate(inPage);
  }
  // foco visible: Tab por la página y comprobar que el elemento enfocado tiene contorno
  await p.goto(`${base}/admin`);
  await p.waitForTimeout(900);
  let noRing = 0;
  for (let i = 0; i < 12; i++) {
    await p.keyboard.press("Tab");
    const ok = await p.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return true;
      const cs = getComputedStyle(e);
      return (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 2) || cs.boxShadow !== "none";
    });
    if (!ok) noRing++;
  }
  all["(foco visible)"] = noRing
    ? [{ rule: "focus-visible", where: "tab", msg: `${noRing}/12 elementos sin contorno de foco` }]
    : [];
  let total = 0;
  const byRule = {};
  for (const [sec, list] of Object.entries(all)) {
    for (const f of list) {
      total++;
      byRule[f.rule] = (byRule[f.rule] || 0) + 1;
    }
  }
  console.log(
    JSON.stringify(
      {
        theme,
        width,
        sections: uniq.length,
        total,
        byRule,
        details: Object.fromEntries(Object.entries(all).map(([s, l]) => [s, l.slice(0, 6)]))
      },
      null,
      1
    )
  );
  await b.close();
})();
