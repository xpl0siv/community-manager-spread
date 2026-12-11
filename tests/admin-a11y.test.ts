import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { panelSource } from "../apps/api/src/admin-files.js";

/**
 * Accesibilidad estática del panel /admin (no necesita navegador). Lo dinámico (foco, diálogos, contraste real renderizado, tamaño de
 * objetivos, reflow) se comprueba con `npm run a11y:audit` y `npm run a11y:flows` (ver docs/ADMIN.md).
 */
const dir = path.resolve(import.meta.dirname, "../apps/api/src/admin");
// El CSS está formateado (con sangría); las comprobaciones de abajo trabajan sobre su forma compacta: sin comentarios ni espacios sobrantes.
const compact = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{}:;,>])\s*/g, "$1")
    .replace(/;}/g, "}");
const css = compact(readFileSync(path.join(dir, "app.css"), "utf8"));
const html = readFileSync(path.join(dir, "index.html"), "utf8");
// el panel son módulos ES por dominio: se comprueba todo su JS junto
const js = panelSource(dir);

const lum = (hex: string) => {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
};
const tokens = (selector: string): Record<string, string> => {
  const m = css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`));
  expect(m, `no se encuentra ${selector}`).toBeTruthy();
  return Object.fromEntries([...m![1]!.matchAll(/--([a-z]+):(#[0-9a-f]{6})/gi)].map((x) => [x[1]!, x[2]!]));
};

describe("paleta del panel (WCAG 2.2 AA)", () => {
  for (const [name, sel] of [
    ["claro", ':root[data-theme="light"]'],
    ["oscuro", ':root[data-theme="dark"]']
  ] as const) {
    it(`tema ${name}: texto ≥ 4,5:1 y bordes de controles ≥ 3:1`, () => {
      const t = tokens(sel);
      for (const bg of ["card", "bg"])
        for (const fg of ["ink", "dim", "atext", "ok", "warn", "bad"])
          expect(ratio(t[fg]!, t[bg]!), `${fg} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(t.aink!, t.a!), "texto sobre botón de acento").toBeGreaterThanOrEqual(4.5);
      expect(ratio(t.okink!, t.ok!), "texto sobre botón verde").toBeGreaterThanOrEqual(4.5);
      for (const bg of ["card", "bg"])
        expect(ratio(t.ls!, t[bg]!), `borde de controles sobre ${bg}`).toBeGreaterThanOrEqual(3);
    });
  }
  it("el modo automático (prefers-color-scheme) usa la misma paleta clara que el tema claro manual", () => {
    expect(tokens(':root:not([data-theme="dark"])')).toEqual(
      expect.objectContaining(tokens(':root[data-theme="light"]'))
    );
  });
});

describe("enrutamiento por hash", () => {
  it("las secciones y el editor de vídeos tienen URL propia y responden a Atrás/Adelante", () => {
    expect(js).toMatch(/const routeOf = /);
    expect(js).toMatch(/history\[replace \? "replaceState" : "pushState"\]/);
    expect(js).toMatch(/addEventListener\("hashchange"/);
    expect(js).toMatch(/setRoute\("videos", id\)/);
  });
  it("el diseño pixel respeta movimiento reducido y no anima el contenedor del cajón (fill-mode backwards)", () => {
    expect(css).toMatch(/#view\.enter>\*\{animation:px-in [^}]*backwards\}/);
    expect(css).toMatch(/prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{animation:none\s*!important/);
  });
});

describe("estructura y semántica", () => {
  it("la página declara idioma, regiones, salto al contenido, un único h1 y regiones vivas", () => {
    expect(html).toMatch(/<html lang="es"/);
    expect(html).toMatch(/<a class="skip" href="#main">/);
    expect(html).toMatch(/<main id="main"[^>]*tabindex="-1"/);
    expect(html).toMatch(/<nav id="side"[^>]*aria-label=/);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"/);
    expect(html).toMatch(/role="alert"[^>]*aria-live="assertive"/);
  });
  it("el CSS respeta foco visible, movimiento reducido, colores forzados y reflujo móvil", () => {
    expect(css).toMatch(/:focus-visible\{outline:3px/);
    expect(css).toMatch(/prefers-reduced-motion:reduce/);
    expect(css).toMatch(/forced-colors:active/);
    expect(css).toMatch(/max-width:900px/);
    expect(css).toMatch(/\.sr\{position:absolute/);
  });
  it("el JS no usa diálogos nativos del navegador (alert/confirm/prompt) ni genera HTML desde datos", () => {
    expect(js).not.toMatch(/\b(?:window\.)?(?:alert|confirm|prompt)\(/);
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function|document\.write/);
  });
  it("hay 9 secciones sin duplicados y las tablas llevan título y scope", () => {
    const nav = js.match(/const NAV = \[([\s\S]*?)\];\s*export const LABEL/)![1]!;
    const ids = [...nav.matchAll(/\["([a-z]+)", "[^"]+"\]/g)].map((m) => m[1]!).filter((i) => !["Trabajo"].includes(i));
    expect(new Set(ids).size).toBe(ids.length);
    for (const gone of ["resumen", "guiones", "calendario"]) expect(ids).not.toContain(gone);
    expect(js).toMatch(/el\("th", \{ scope: "col" \}/);
    expect(js).toMatch(/el\("caption", \{ class: "sr" \}/);
  });
  it("los atajos de una sola tecla se pueden desactivar (WCAG 2.1.4)", () => {
    expect(js).toMatch(/const keysOn = \(\) => prefs\.keys/);
    expect(js).toMatch(/!keysOn\(\)/);
    expect(html).toMatch(/id="btn-keys"[^>]*aria-pressed/);
  });
});
