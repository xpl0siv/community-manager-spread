import { describe, expect, it } from "vitest";
import { clip, compose, header, spreadTrack, stageOf, stripAnsi, table, visLen, wrap } from "../src/tui.js";

const plain = { fancy: false, color: false },
  fancy = { fancy: true, color: false };

describe("tui", () => {
  it("la tabla ASCII cabe en el ancho y recorta con …", () => {
    const rows = [
      ["1", "Un titular larguísimo que no cabe en una terminal de ochenta columnas de ancho, de verdad", "El País"],
      ["2", "Corto", "BBC"]
    ];
    for (const w of [60, 80, 120]) {
      const t = table([{ title: "#", align: "right" }, { title: "Titular" }, { title: "Fuente", width: 10 }], rows, {
        maxWidth: w,
        fancy: false
      });
      expect(t.length).toBe(rows.length + 4);
      for (const l of t) expect(visLen(l)).toBeLessThanOrEqual(w);
      expect(new Set(t.map(visLen)).size).toBe(1); // todas las líneas miden lo mismo: columnas alineadas
      expect(t[0]).toMatch(/^\+-+\+/);
    }
    expect(table([{ title: "a" }], [["x"]], { maxWidth: 40, fancy: true })[0]).toMatch(/^┌/);
  });
  it("recorta sin romper los códigos de color", () => {
    const s = clip("\x1b[1mhola mundo cruel\x1b[0m", 8);
    expect(visLen(s)).toBe(8);
    expect(stripAnsi(s)).toBe("hola mu…");
  });
  it("la pista SPREAD marca hechas, actual y pendientes", () => {
    expect(stripAnsi(spreadTrack(2, plain))).toBe("S+ - P+ - *R REVIEW - E - A - D");
    expect(stripAnsi(spreadTrack(-1, plain))).toBe("S - P - R - E - A - D");
    expect(stageOf("AWAITING_REVIEW")).toBe(2);
    expect(stageOf("RENDERING")).toBe(3);
    expect(stageOf("RENDERED")).toBe(5);
  });
  it("la cabecera es compacta (3 líneas), cita licencia y creador, y cabe en 80 columnas", () => {
    for (const st of [plain, fancy]) {
      const h = header(80, st);
      expect(h).toHaveLength(3);
      expect(h.every((l) => visLen(l) <= 80)).toBe(true);
      expect(stripAnsi(h.join(" "))).toMatch(/by xpl0siv.*MIT.*github\.com\/xpl0siv\/community-manager-spread/);
    }
  });
  it("el fotograma ocupa SIEMPRE las mismas filas y columnas (UI en posición fija, sin scroll)", () => {
    const base = { tick: 0, status: "API", urls: "u", stage: 2 as const, panel: [], logs: [], prompt: "> ", input: "" };
    for (const rows of [24, 30, 45]) {
      for (const panel of [[], ["a"], Array.from({ length: 80 }, (_, i) => `línea ${i}`)]) {
        const f = compose(
          { ...base, panel, logs: Array.from({ length: 50 }, (_, i) => `log ${i}`) },
          100,
          rows,
          plain,
          ["|"]
        );
        expect(f).toHaveLength(rows);
        expect(f.every((l) => visLen(l) <= 100)).toBe(true);
      }
    }
  });
  it("ajusta el texto por palabras", () => {
    const l = wrap("uno dos tres cuatro cinco seis siete", 14, "  ");
    expect(l.every((x) => x.length <= 14)).toBe(true);
    expect(l.join(" ").replace(/\s+/g, " ").trim()).toBe("uno dos tres cuatro cinco seis siete");
  });
});
