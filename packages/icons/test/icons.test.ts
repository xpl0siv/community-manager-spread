import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  EMOJI_ICONS,
  EMOJI_KEYS,
  ICON_KEYS,
  PRO_ICONS,
  PRO_KEYS,
  SCENE_LAYOUTS,
  catalogForPrompt,
  iconAsset,
  iconCategory,
  iconFacing,
  iconStyle,
  inferScenes,
  isIconKey,
  matchIcons,
  resolveIcon,
  splitSentences,
  strip
} from "../src/index.js";

const ASSETS = path.resolve(import.meta.dirname, "../assets");
const UNSAFE = /<script|onload=|onclick=|href="https?:|xlink:href="https?:|<foreignObject|<image|<style/i;

describe("catálogo profesional", () => {
  it("entre 600 y 1000 iconos, claves únicas y bien formadas", () => {
    expect(PRO_KEYS.length).toBeGreaterThanOrEqual(600);
    expect(PRO_KEYS.length).toBeLessThanOrEqual(1000);
    expect(new Set(PRO_KEYS).size).toBe(PRO_KEYS.length);
    for (const k of PRO_KEYS) expect(k, k).toMatch(/^[a-z][a-z0-9-]*$/);
  });
  it("cada icono tiene SVG seguro, ligero y con currentColor; no hay SVG huérfanos", () => {
    for (const i of PRO_ICONS) {
      const svg = readFileSync(path.join(ASSETS, "pro", `${i.key}.svg`), "utf8");
      expect(svg, i.key).toContain("<svg");
      expect(svg, i.key).toContain('viewBox="');
      expect(svg, i.key).toContain("currentColor");
      expect(svg.length, i.key).toBeLessThan(8_000);
      expect(UNSAFE.test(svg), i.key).toBe(false);
    }
    expect(
      readdirSync(path.join(ASSETS, "pro"))
        .map((f) => f.replace(".svg", ""))
        .sort()
    ).toEqual([...PRO_KEYS].sort());
  });
  it("todas las categorías están pobladas y hay alias en español para la mayoría", () => {
    const cats = new Set(PRO_ICONS.map((i) => i.category));
    expect(cats.size).toBe(10);
    expect(PRO_ICONS.filter((i) => i.es.length).length).toBeGreaterThan(450);
  });
  it("licencias: no se incluyen conjuntos con atribución obligatoria", () => {
    expect(PRO_ICONS.every((i) => i.src.startsWith("ph:") || i.src.startsWith("mdi:"))).toBe(true);
  });
});

describe("emoji (toque opcional)", () => {
  it("siguen disponibles, con SVG seguro, y los conceptos sin icono pro solo existen como emoji", () => {
    expect(EMOJI_KEYS.length).toBe(217);
    for (const i of EMOJI_ICONS) {
      const svg = readFileSync(path.join(ASSETS, "noto", `${i.key}.svg`), "utf8");
      expect(UNSAFE.test(svg), i.key).toBe(false);
    }
    expect(readdirSync(path.join(ASSETS, "noto")).length).toBe(217);
    expect(iconStyle("eagle")).toBe("emoji");
    expect(iconStyle("bicycle")).toBe("pro");
    expect(iconStyle("emoji:bicycle")).toBe("emoji");
    expect(ICON_KEYS).toContain("eagle");
  });
});

describe("iconAsset", () => {
  it("devuelve viewBox y cuerpo para pro y la ruta para emoji; rechaza claves desconocidas", () => {
    const a = iconAsset("bicycle");
    expect(a).toMatchObject({ style: "pro", key: "bicycle" });
    expect(a.style === "pro" && a.viewBox).toBe("0 0 256 256");
    expect(iconAsset("pig")).toMatchObject({ style: "pro", viewBox: "0 0 24 24" });
    expect(iconAsset("emoji:dog")).toMatchObject({ style: "emoji", key: "dog" });
    expect(iconAsset("eagle")).toMatchObject({ style: "emoji" });
    expect(() => iconAsset("../../etc/passwd")).toThrow();
    expect(() => iconAsset("emoji:../x")).toThrow();
    expect(isIconKey("nope")).toBe(false);
  });
});

describe("resolveIcon (la IA solo produce claves a través de esta función)", () => {
  it("claves, alias y nombres libres en inglés y español", () => {
    expect(resolveIcon("bicycle")).toBe("bicycle");
    expect(resolveIcon("Bicycles")).toBe("bicycle");
    expect(resolveIcon("city hall")).toBe("government");
    expect(resolveIcon("wind turbine")).toBe("wind-turbine");
    expect(resolveIcon("aerogenerador")).toBe("wind-turbine");
    expect(resolveIcon("Panel solar")).toBe("solar-panel");
    expect(resolveIcon("bicycle lane")).toBe("bicycle");
    expect(resolveIcon("stock market chart")).toBeDefined();
  });
  it("emoji forzado y conceptos solo-emoji", () => {
    expect(resolveIcon("emoji:dog")).toBe("emoji:dog");
    expect(resolveIcon("emoji:nope")).toBeUndefined();
    expect(resolveIcon("eagle")).toBe("eagle");
  });
  it("lo desconocido o peligroso no se resuelve", () => {
    for (const bad of ["", "zzzxqj", "../../etc/passwd", "<script>", "a".repeat(200), "emoji:../../x"])
      expect(resolveIcon(bad), bad).toBeUndefined();
  });
  it("siempre devuelve claves válidas del catálogo", () => {
    for (const t of [
      "car",
      "dog",
      "tree",
      "hospital",
      "justice",
      "vote",
      "football",
      "nuclear plant",
      "tractor",
      "stethoscope",
      "drone"
    ]) {
      const r = resolveIcon(t);
      expect(r && isIconKey(r), t).toBe(true);
    }
  });
  it("el prompt orienta con claves habituales de cada categoría", () => {
    const p = catalogForPrompt();
    expect(p).toContain("vehicles: ");
    expect(p).toContain("bicycle");
    expect(p.length).toBeLessThan(3500);
  });
});

describe("búsqueda por palabras clave", () => {
  const keys = (t: string, l = "es") => matchIcons(t, l).map((h) => h.key);
  it("encuentra por alias, sin tildes, con plurales y frases", () => {
    expect(keys("El ayuntamiento aprueba un nuevo carril bici")).toEqual(
      expect.arrayContaining(["bicycle", "government"])
    );
    expect(keys("Los PERROS abandonados")).toContain("dog");
    expect(keys("Un tribunal condena al empresario")).toEqual(expect.arrayContaining(["judge", "scales", "official"]));
    expect(keys("La inflación sube y los precios...")).toEqual(expect.arrayContaining(["cart", "chart-up"]));
    expect(keys("The mayor opened the new bridge", "en")).toEqual(expect.arrayContaining(["official", "bridge"]));
    expect(keys("Instalan un aerogenerador")).toContain("wind-turbine");
    expect(keys("sin ninguna palabra conocida xyz")).toEqual([]);
  });
  it("respeta límites de palabra y orden de aparición", () => {
    expect(keys("carril")).not.toContain("car");
    expect(keys("consolidar")).not.toContain("sun");
    expect(matchIcons("El tren llegó antes que el avión").map((h) => h.key)).toEqual(["train", "plane"]);
  });
  it("strip y frases", () => {
    expect(strip("Ñandú ÁÉÍ")).toBe("nandu aei");
    expect(splitSentences("Una. Dos! ¿Tres? Cuatro")).toEqual(["Una.", "Dos!", "¿Tres?", "Cuatro"]);
  });
});

describe("inferScenes (respaldo)", () => {
  const S =
    "El pleno aprobó un carril bici de 4,5 kilómetros en Valencia. Según el concejal, las obras empezarán en septiembre. La oposición criticó la falta de consulta a los comerciantes.";
  it("una escena por frase con layouts válidos y claves del catálogo", () => {
    const sc = inferScenes(S, { language: "es", category: "local", location: "Valencia" });
    expect(sc).toHaveLength(3);
    for (const s of sc) {
      expect(SCENE_LAYOUTS).toContain(s.layout);
      for (const k of s.icons) expect(isIconKey(k)).toBe(true);
    }
    expect(sc[0]).toMatchObject({ layout: "place", icons: ["pin"], keyword: "Valencia" });
  });
  it("vehículos y animales viajan, subidas y bajadas usan flecha, multitudes se repiten", () => {
    expect(inferScenes("Un autobús recorre la ciudad.", {})[0]).toMatchObject({
      layout: "travel",
      icons: expect.arrayContaining(["bus"])
    });
    expect(inferScenes("El perro corre.", {})[0]).toMatchObject({ layout: "travel" });
    expect(inferScenes("El precio del petróleo sube.", {})[0]).toMatchObject({ layout: "rise", icons: ["oil"] });
    expect(inferScenes("Las ventas caen un 5 %.", {})[0]!.layout).toBe("fall");
    expect(inferScenes("Miles de manifestantes llenan la plaza.", {})[0]).toMatchObject({ layout: "crowd" });
  });
  it("sin coincidencias usa el icono de la categoría, y agrupa si hay más de max frases", () => {
    expect(inferScenes("Nada reconocible aquí.", { category: "economy" })[0]).toMatchObject({
      layout: "hero",
      icons: ["money-bag"]
    });
    expect(
      inferScenes(Array.from({ length: 10 }, (_, i) => `Frase número ${i}.`).join(" "), { max: 4 }).length
    ).toBeLessThanOrEqual(4);
    expect(inferScenes("", {})).toEqual([]);
  });
  it("las categorías por defecto existen", () => {
    for (const c of [
      "economy",
      "politics",
      "society",
      "local",
      "sports",
      "technology",
      "world",
      "culture",
      "science",
      "other"
    ]) {
      const s = inferScenes("Nada reconocible aquí.", { category: c })[0]!;
      expect(isIconKey(s.icons[0]!), c).toBe(true);
    }
    expect(iconCategory("bicycle")).toBe("vehicles");
  });
});

describe("orientación", () => {
  it("emoji: avión y cohete a la derecha, trenes y personas de frente, el resto a la izquierda", () => {
    expect(iconFacing("emoji:plane")).toBe("right");
    expect(iconFacing("emoji:train")).toBe("front");
    expect(iconFacing("emoji:car")).toBe("left");
  });
  it("pro: vehículos laterales a la derecha, cabezas de frente (se acercan), por defecto de frente", () => {
    expect(iconFacing("truck")).toBe("right");
    expect(iconFacing("helicopter")).toBe("left");
    expect(iconFacing("dog")).toBe("front");
    expect(iconFacing("car")).toBe("front");
    expect(iconFacing("windmill")).toBe("front");
  });
});

describe("splitSentences: los puntos dentro de una cifra no cierran la frase", () => {
  it("no corta «11.9», «3.000» ni «0,5», y sigue cortando en puntos de frase", () => {
    expect(splitSentences("El paro cayó un 11.9 % este año. Costó 3.000 euros. Y ahora, ¿qué?")).toEqual([
      "El paro cayó un 11.9 % este año.",
      "Costó 3.000 euros.",
      "Y ahora, ¿qué?"
    ]);
    expect(splitSentences("Subió 0,5 puntos. Bajó otro.")).toEqual(["Subió 0,5 puntos.", "Bajó otro."]);
    expect(splitSentences("")).toEqual([]);
  });
});
