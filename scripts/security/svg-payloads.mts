// Genera las salidas del saneador para la prueba en Chromium (ver svg-in-chrome.cjs).
import { sanitizeArt } from "../../packages/renderer/src/art.ts";
import { writeFileSync } from "node:fs";
const SCRIPT = "El mar Muerto se seca. Los sumideros se abren bajo la sal. ¿Tú qué opinas?";
const base = (
  extra: string,
  textExtra = "mar Muerto"
) => `<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="accent"/><stop offset="1" stop-color="#001"/></linearGradient></defs>
  <rect x="0" y="0" width="400" height="400" fill="url(#sky)"/>
  <circle cx="300" cy="90" r="40" fill="accent2" data-anim="pop" data-delay="0.3"/>
  <path d="M0 300 C100 260 200 340 400 290 L400 400 L0 400 Z" fill="dim" data-anim="rise"/>
  <g transform="translate(150 200)" data-anim="float"><ellipse cx="0" cy="0" rx="40" ry="14" fill="light"/><text x="0" y="60" fill="light" font-size="28" text-anchor="middle">${textExtra}</text></g>
  <path d="M20 350 L380 350" stroke="accent" stroke-width="4" data-anim="draw"/>
  ${extra}
</svg>`;
const P: Record<string, string> = {
  control: base(""),
  styleAttr: base(`<rect x="1" y="1" width="9" height="9" style="fill:url(https://evil.example/a.svg#x)"/>`),
  styleBg: base(`<rect x="1" y="1" width="9" height="9" style="background-image:url(//evil.example/p)"/>`),
  fillExternal: base(`<rect x="1" y="1" width="9" height="9" fill="url(https://evil.example/a.svg#x)"/>`),
  transformInject: base(
    `<rect x="1" y="1" width="9" height="9" transform="translate(1)&quot; onmouseover=&quot;window.__x=1"/>`
  ),
  textMarkup: base("", "mar Muerto &lt;img src=x onerror=alert(1)&gt;"),
  textEntity: base("", "&#60;script&#62;window.__x=2&#60;/script&#62;"),
  unknownTag: base(`<svg:script>window.__x=3</svg:script>`),
  tspan: base(`<text x="1" y="1"><tspan onclick="window.__x=4">mar Muerto</tspan></text>`),
  idQuote: base(`<rect id='a" onload="window.__x=5' x="1" y="1" width="9" height="9"/>`),
  dataUri: base(`<rect x="1" y="1" width="9" height="9" fill="url('data:image/svg+xml,<svg onload=alert(1)>')"/>`),
  bigNumber: base(`<rect x="1e309" y="1" width="9" height="9"/>`)
};
const out: Record<string, { ok: boolean; inner?: string; problems?: string[] }> = {};
for (const [k, v] of Object.entries(P)) {
  const r = sanitizeArt(v, SCRIPT);
  out[k] = r.ok ? { ok: true, inner: r.art.inner } : { ok: false, problems: r.problems };
}
writeFileSync(process.argv[2] ?? "svg-out.json", JSON.stringify(out));
for (const [k, v] of Object.entries(out))
  console.log(k, v.ok ? "ACEPTADO" : "RECHAZADO: " + v.problems!.join("; ").slice(0, 110));
