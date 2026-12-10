import { describe, expect, it } from "vitest";
import { SHAPE_KINDS, expandShapes } from "../src/shapes.js";
import { elementBoxes, geometryQA, sanitizeArt } from "../src/art.js";

const SCRIPT = "Hola.";
const wrap = (inner: string) =>
  `<svg viewBox="0 0 400 400"><rect x="0" y="0" width="400" height="400" fill="#123" data-anim="fade"/><rect x="0" y="120" width="400" height="110" fill="#234"/><rect x="0" y="280" width="400" height="120" fill="#345"/>${inner}</svg>`;

describe("kit de formas verificadas", () => {
  it("cada forma se expande, pasa el saneado entera (sin perder nada) y cabe en su caja", () => {
    for (const kind of SHAPE_KINDS) {
      const r = sanitizeArt(
        wrap(
          `<shape kind="${kind}" x="200" y="200" size="160" data-anim="pop sway"/><shape kind="sun" x="320" y="70" size="60" data-anim="fade"/><shape kind="cloud" x="90" y="80" size="90" data-anim="fade drift"/>`
        ),
        SCRIPT
      );
      expect(r.ok, `${kind}: ${r.ok ? "" : r.problems.join("; ")}`).toBe(true);
      if (!r.ok) continue;
      expect(r.art.inner, kind).not.toMatch(/NaN|undefined|<shape/);
      // los colores por defecto son de la paleta (se sustituyen al montar la escena)
      expect(r.art.inner, kind).toMatch(/fill="|stroke="/);
    }
  });
  it("una forma pegada al borde se acota para que quepa entera", () => {
    expect(expandShapes(`<shape kind="cloud" x="0" y="-30" size="100"/>`).svg).toContain("translate(52 52)");
    expect(expandShapes(`<shape kind="cloud" x="999" y="999" size="100"/>`).svg).toContain("translate(348 348)");
  });
  it("coloca, escala, gira y voltea; valida colores y números; descarta lo desconocido", () => {
    const e = expandShapes(
      `<shape kind="car" x="120" y="280" size="200" rotate="-10" flip="x" fill="#ff0000" fill2="light" data-anim="slide-l shake" data-delay="0.4"/>`
    );
    expect(e.used).toBe(1);
    expect(e.svg).toContain('transform="translate(120 280) rotate(-10) scale(-2 2)"');
    expect(e.svg).toContain('data-anim="slide-l shake"');
    expect(e.svg).toContain('data-delay="0.4"');
    expect(e.svg).toContain('fill="#ff0000"');
    // un color que no es de la paleta ni hex se ignora (vuelve al de la forma); un tamaño absurdo se acota
    const bad = expandShapes(`<shape kind="sun" fill="javascript:alert(1)" size="99999" x="abc"/>`);
    expect(bad.svg).not.toContain("javascript");
    expect(bad.svg).toContain("scale(4 4)");
    expect(bad.svg).toContain("translate(200 200)");
    expect(expandShapes(`<shape kind="dragon"/>`).unknown).toEqual(["dragon"]);
    expect(sanitizeArt(wrap(`<shape kind="dragon" x="1" y="1"/>`), SCRIPT)).toMatchObject({
      ok: false,
      problems: [expect.stringMatching(/forma desconocida «dragon»/)]
    });
  });
});

describe("control geométrico del lienzo", () => {
  const full = (n: string) => `<rect x="0" y="0" width="400" height="400" fill="#123"/>${n}`;
  it("calcula cajas con el translate/scale de los grupos", () => {
    const b = elementBoxes(
      `<g transform="translate(100 50) scale(2 2)"><circle cx="10" cy="10" r="5"/></g><rect x="1" y="2" width="3" height="4"/>`
    );
    expect(b[0]).toEqual([110, 60, 130, 80]);
    expect(b[1]).toEqual([1, 2, 4, 6]);
  });
  it("un lienzo casi vacío o sin sujeto central se rechaza con el motivo; uno bien compuesto pasa", () => {
    const vacio = full(
      `<circle cx="20" cy="20" r="6"/><circle cx="380" cy="30" r="6"/><circle cx="30" cy="380" r="6"/>`
    );
    expect(geometryQA(vacio).join(" ")).toMatch(/casi no ocupa el lienzo/);
    const sinCentro = full(
      `<rect x="0" y="0" width="400" height="90"/><rect x="0" y="310" width="400" height="90"/><circle cx="30" cy="200" r="30"/><circle cx="370" cy="200" r="30"/>`
    );
    expect(geometryQA(sinCentro).join(" ")).toMatch(/no hay sujeto en el centro/);
    const fuera = full(
      `<circle cx="900" cy="20" r="6"/><circle cx="-90" cy="30" r="6"/><circle cx="500" cy="380" r="6"/><circle cx="200" cy="200" r="90"/>`
    );
    expect(geometryQA(fuera).join(" ")).toMatch(/fuera del lienzo/);
    const bien = full(
      `<rect x="0" y="260" width="400" height="140"/><circle cx="200" cy="190" r="70"/><circle cx="320" cy="70" r="30"/>`
    );
    expect(geometryQA(bien)).toEqual([]);
    // un dibujo hecho con formas del kit centradas pasa
    expect(
      sanitizeArt(
        wrap(
          `<shape kind="mountain" x="200" y="260" size="320" data-anim="rise"/><shape kind="sun" x="300" y="90" size="80" data-anim="pop"/><shape kind="cloud" x="100" y="80" size="100" data-anim="fade drift"/>`
        ),
        SCRIPT
      ).ok
    ).toBe(true);
  });
});

describe("animación que sigue a la voz (data-at)", () => {
  it("el saneador conserva la palabra y el kit la pasa; palabras raras se descartan", () => {
    const r = sanitizeArt(
      wrap(
        `<rect x="0" y="300" width="400" height="100"/><shape kind="gear" x="200" y="190" size="190" data-anim="pop spin" data-at="turbina"/><shape kind="bolt" x="320" y="120" size="80" data-anim="pop blink" data-at="x;alert(1)"/><shape kind="sun" x="60" y="60" size="60" data-anim="pop"/>`
      ),
      SCRIPT
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.art.anims.map((a) => a.at)).toEqual([undefined, "turbina", undefined, undefined]);
    expect(r.art.inner).not.toMatch(/data-at|alert/);
  });
});

import { SHAPE_GLOSS } from "../src/shapes.js";
describe("glosario del kit", () => {
  it("cada forma tiene palabras que la describen (para sugerirla por significado)", () => {
    for (const k of SHAPE_KINDS) expect(SHAPE_GLOSS[k]?.length, k).toBeGreaterThan(8);
    expect(Object.keys(SHAPE_GLOSS).sort()).toEqual([...SHAPE_KINDS].sort());
  });
});
