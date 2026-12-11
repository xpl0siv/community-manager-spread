/**
 * Prueba de seguridad: el arte SVG del modelo, ya saneado, NO ejecuta código ni hace peticiones de red en Chromium real.
 * Incluye un control positivo (SVG sin sanear) para demostrar que la prueba detecta ataques. Uso:
 *   node --import tsx scripts/security/svg-payloads.mts /tmp/svg-out.json && node scripts/security/svg-in-chrome.cjs /tmp/svg-out.json
 */
const { chromium } = require("playwright");
const fs = require("fs");
const out = JSON.parse(fs.readFileSync(process.argv[2] ?? "svg-out.json", "utf8"));
const raw = {
  rawOnload: '<svg viewBox="0 0 10 10"><image href="x" onerror="window.__x=\'onerror\'"/></svg>',
  rawScript: '<svg viewBox="0 0 10 10"><script>window.__x="script"</script></svg>',
  rawStyleNet:
    '<svg viewBox="0 0 10 10"><rect width="9" height="9" style="fill:url(https://evil.example/a.svg#x)"/></svg>'
};
(async () => {
  const b = await chromium.launch();
  const res = {};
  const cases = [
    ...Object.entries(out)
      .filter(([, v]) => v.ok)
      .map(([k, v]) => [
        k,
        `<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">${v.inner}</svg>`,
        "saneado"
      ]),
    ...Object.entries(raw).map(([k, v]) => [k, v, "SIN sanear (control)"])
  ];
  for (const [k, svg, kind] of cases) {
    const p = await b.newPage();
    const net = [];
    await p.route("**/*", (r) => {
      const u = r.request().url();
      if (!u.startsWith("about:") && !u.startsWith("data:")) net.push(u);
      return r.abort();
    });
    await p.setContent(`<!doctype html><html><body>${svg}</body></html>`);
    await p.waitForTimeout(400);
    // fuerza eventos de ratón sobre todo
    await p.mouse.move(5, 5);
    await p.mouse.move(200, 200);
    await p.mouse.click(200, 200);
    const x = await p.evaluate(() => window.__x);
    res[k] = { kind, executed: x ?? null, network: net };
    await p.close();
  }
  await b.close();
  for (const [k, v] of Object.entries(res))
    console.log(`${k.padEnd(16)} ${v.kind.padEnd(22)} ejecutó=${v.executed} red=${JSON.stringify(v.network)}`);
})();
