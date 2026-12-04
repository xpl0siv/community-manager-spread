import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Comprobaciones estáticas de dos arreglos de usabilidad (el comportamiento real se probó con Chromium, ver docs/VERIFIED.md V-128).
const js = readFileSync(new URL("../apps/api/src/admin/app.js", import.meta.url), "utf8");
const flat = js.replace(/\s+/g, " ");

describe("panel: buscador de feeds de «Nueva publicación»", () => {
  it("el campo de búsqueda no repinta la pantalla (go/paint) al escribir: solo se rehace la lista", () => {
    const at = flat.indexOf('q.addEventListener("input"');
    expect(at).toBeGreaterThan(0);
    const handler = flat.slice(at, at + 260);
    expect(handler).toContain("refresh()");
    expect(handler).not.toContain("go(loadFeeds)");
    // categoría y orden también lo hacen en el sitio
    expect(flat).not.toMatch(
      /catSel\.addEventListener\("change", \(\) => \{ W\.category = catSel\.value; go\(loadFeeds\)/
    );
    expect(flat).not.toMatch(
      /sortSel\.addEventListener\("change", \(\) => \{ W\.sort = sortSel\.value; go\(loadFeeds\)/
    );
  });
  it("las respuestas fuera de orden se descartan (solo vale la última) y hay un aviso accesible", () => {
    expect(flat).toContain("const mine = ++seq;");
    expect(flat).toContain("if (mine !== seq) return;");
    expect(flat).toMatch(/class: "dim fm-status", role: "status"/);
    expect(flat).toContain("}, 250);"); // pausa de 250 ms
  });
});

describe("panel: del editor completo a la revisión", () => {
  it("abrir el editor guarda antes lo escrito en la revisión", () => {
    const at = flat.indexOf("const openEditor = async () =>");
    expect(at).toBeGreaterThan(0);
    const fn = flat.slice(at, at + 700);
    expect(fn).toContain("await patch(");
    expect(fn.indexOf("await patch(")).toBeLessThan(fn.indexOf('tab = "videos"'));
    expect(fn).toContain("deepLink.back = { id: S.cur }");
  });
  it("el editor ofrece volver a la revisión de ese mismo vídeo y la revisión lo recibe enfocado", () => {
    expect(flat).toContain("← Volver a la revisión");
    expect(flat).toContain("deepLink.review = id;");
    expect(flat).toContain("views[tab](review ? { focus: review } : undefined)");
  });
});
