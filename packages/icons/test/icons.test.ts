import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ICON_KEYS, ICONS, SCENE_LAYOUTS, catalogForPrompt, iconFacing, iconPath, inferScenes, isIconKey, matchIcons, splitSentences, strip } from "../src/index.js";

describe("catálogo", () => {
  it("claves únicas, formato válido y todos los SVG existen y son seguros", () => {
    expect(new Set(ICON_KEYS).size).toBe(ICON_KEYS.length);
    expect(ICON_KEYS.length).toBeGreaterThan(150);
    for (const i of ICONS) {
      expect(i.key, i.key).toMatch(/^[a-z][a-z0-9-]*$/);
      const svg = readFileSync(iconPath(i.key), "utf8");
      expect(svg, i.key).toContain("<svg");
      expect(svg.length, i.key).toBeLessThan(60_000);
      expect(/<script|onload=|href="https?:|<foreignObject|<image/i.test(svg), i.key).toBe(false);
      expect(i.es.length + i.en.length, i.key).toBeGreaterThan(0);
    }
  });
  it("no hay SVG huérfanos y la ruta solo se resuelve para claves del catálogo", () => {
    expect(readdirSync(path.dirname(iconPath("dog"))).map((f) => f.replace(".svg", "")).sort()).toEqual([...ICON_KEYS].sort());
    expect(() => iconPath("../../etc/passwd")).toThrow();
    expect(isIconKey("dog")).toBe(true);
    expect(isIconKey("nope")).toBe(false);
  });
  it("el prompt lista todas las claves", () => {
    const p = catalogForPrompt();
    for (const k of ICON_KEYS) expect(p).toContain(k);
  });
});

describe("búsqueda por palabras clave", () => {
  it("encuentra por alias, sin tildes, con plurales y frases", () => {
    const keys = (t: string, l = "es") => matchIcons(t, l).map((h) => h.key);
    expect(keys("El ayuntamiento aprueba un nuevo carril bici")).toEqual(expect.arrayContaining(["bicycle", "government"]));
    expect(keys("Los PERROS abandonados")).toContain("dog");
    expect(keys("Un tribunal condena al empresario")).toEqual(expect.arrayContaining(["judge", "scales", "official"]));
    expect(keys("La inflación sube y los precios...")).toEqual(expect.arrayContaining(["cart", "chart-up"]));
    expect(keys("The mayor opened the new bridge", "en")).toEqual(expect.arrayContaining(["official", "bridge"]));
    expect(keys("sin ninguna palabra conocida xyz")).toEqual([]);
  });
  it("respeta límites de palabra (carril no es coche, sol no está en consolidar)", () => {
    expect(matchIcons("carril").map((h) => h.key)).not.toContain("car");
    expect(matchIcons("consolidar").map((h) => h.key)).not.toContain("sun");
  });
  it("ordena por aparición", () => {
    const hs = matchIcons("El tren llegó antes que el avión");
    expect(hs.map((h) => h.key)).toEqual(["train", "plane"]);
    expect(hs[0]!.index).toBeLessThan(hs[1]!.index);
  });
  it("strip y frases", () => {
    expect(strip("Ñandú ÁÉÍ")).toBe("nandu aei");
    expect(splitSentences("Una. Dos! ¿Tres? Cuatro")).toEqual(["Una.", "Dos!", "¿Tres?", "Cuatro"]);
  });
});

describe("inferScenes (respaldo)", () => {
  const S = "El pleno aprobó un carril bici de 4,5 kilómetros en Valencia. Según el concejal, las obras empezarán en septiembre. La oposición criticó la falta de consulta a los comerciantes.";
  it("una escena por frase con layouts válidos y claves del catálogo", () => {
    const sc = inferScenes(S, { language: "es", category: "local", location: "Valencia" });
    expect(sc).toHaveLength(3);
    for (const s of sc) {
      expect(SCENE_LAYOUTS).toContain(s.layout);
      expect(s.icons.length).toBeGreaterThan(0);
      for (const k of s.icons) expect(isIconKey(k)).toBe(true);
    }
    expect(sc[0]).toMatchObject({ layout: "place", icons: ["pin"], keyword: "Valencia" });
    expect(sc[1]!.icons.length).toBeGreaterThan(0);
  });
  it("vehículos y animales viajan, subidas y bajadas usan flecha, multitudes se repiten", () => {
    expect(inferScenes("Un autobús recorre la ciudad.", {})[0]).toMatchObject({ layout: "travel", icons: expect.arrayContaining(["bus"]) });
    expect(inferScenes("El perro corre.", {})[0]).toMatchObject({ layout: "travel" });
    expect(inferScenes("El precio del petróleo sube.", {})[0]).toMatchObject({ layout: "rise", icons: ["oil"] });
    expect(inferScenes("Las ventas caen un 5 %.", {})[0]!.layout).toBe("fall");
    expect(inferScenes("Miles de manifestantes llenan la plaza.", {})[0]).toMatchObject({ layout: "crowd" });
  });
  it("sin coincidencias usa el icono de la categoría, y agrupa si hay más de max frases", () => {
    expect(inferScenes("Nada reconocible aquí.", { category: "economy" })[0]).toMatchObject({ layout: "hero", icons: ["money-bag"] });
    expect(inferScenes(Array.from({ length: 10 }, (_, i) => `Frase número ${i}.`).join(" "), { max: 4 }).length).toBeLessThanOrEqual(4);
    expect(inferScenes("", {})).toEqual([]);
  });
});

describe("orientación", () => {
  it("avión y cohete a la derecha, trenes y personas de frente, el resto a la izquierda", () => {
    expect(iconFacing("plane")).toBe("right");
    expect(iconFacing("rocket")).toBe("right");
    expect(iconFacing("train")).toBe("front");
    expect(iconFacing("doctor")).toBe("front");
    expect(iconFacing("car")).toBe("left");
    expect(iconFacing("dog")).toBe("left");
  });
});
