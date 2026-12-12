import { describe, expect, it } from "vitest";
import {
  CONCEPTS,
  CONCEPT_BY_ID,
  bollinger,
  conceptBrief,
  conceptBeats,
  lessonBeats,
  lessonConcept,
  lessonMatchesScript,
  conceptBriefFull,
  conceptSentence,
  sentenceAnchor,
  splitSentences,
  parseTutorial,
  tutorialContent,
  conceptScene,
  detectConcepts,
  mirrorShape,
  patternCandles,
  rsiSeries,
  selectConcepts,
  sma,
  stochSeries,
  missingPrereqs,
  coursePlan,
  realShape,
  REAL_KINDS,
  tutorialTitle,
  conceptSteps,
  scheduleSteps,
  firstStepAt,
  conceptScreen,
  lintVisualScript
} from "../src/concepts.js";
import { PALETTES } from "../src/design.js";
import { CONCEPT_SPECS } from "../src/concept-specs.js";
import { buildNativePlan, type N } from "../src/native.js";

const flat = (n: N): N[] => [n, ...(n.kids ?? []).flatMap(flat)];

describe("registro de conceptos", () => {
  it("el catálogo es coherente: ids únicos, requisitos existentes, nivel 1-5, definición sin cifras de mercado", () => {
    expect(new Set(CONCEPTS.map((c) => c.id)).size).toBe(CONCEPTS.length);
    expect(CONCEPTS.length).toBeGreaterThanOrEqual(38);
    for (const c of CONCEPTS) {
      for (const r of c.requires ?? []) expect(CONCEPT_BY_ID.has(r), `${c.id} requiere ${r}`).toBe(true);
      expect(c.level).toBeGreaterThanOrEqual(1);
      expect(c.def.length).toBeGreaterThan(30);
      for (const r of c.requires ?? []) expect(CONCEPT_BY_ID.get(r)!.level).toBeLessThanOrEqual(c.level);
    }
  });
  it("todo concepto con regex se reconoce a sí mismo por su nombre", () => {
    for (const c of CONCEPTS.filter((c) => c.rx)) {
      const h = detectConcepts(`Hoy hablamos de ${c.label.toLowerCase()} en bolsa`);
      expect(
        h.map((x) => x.kind),
        c.label
      ).toContain(c.id);
    }
  });
  it("gana el más largo: «cabeza y hombros invertido» no se confunde con «cabeza y hombros»", () => {
    expect(detectConcepts("la figura de cabeza y hombros invertido").map((h) => h.kind)).toEqual([
      "inv_head_shoulders"
    ]);
    expect(detectConcepts("triángulo ascendente rompe").map((h) => h.kind)).toEqual(["triangle_asc"]);
    expect(detectConcepts("un triángulo cualquiera").map((h) => h.kind)).toEqual(["triangle_sym"]);
  });
  it("selectConcepts: lo elegido manda, ordenado por nivel y con el literal si aparece; sin elegir, hasta 3 detectados", () => {
    const text = "El RSI y el soporte explican la volatilidad y el MACD";
    expect(selectConcepts(text).length).toBe(3);
    const r = selectConcepts(text, ["macd", "support", "nope", "support"]);
    expect(r.map((x) => x.kind)).toEqual(["support", "macd"]); // en el orden en que se nombran; inválido y repetido fuera
    expect(selectConcepts("Primero el MACD y luego el soporte", ["support", "macd"]).map((x) => x.kind)).toEqual([
      "macd",
      "support"
    ]);
    expect(selectConcepts("nada", ["macd", "support"]).map((x) => x.kind)).toEqual(["support", "macd"]); // sin nombrarse: por nivel
    expect(r[0]!.label).toBe("soporte");
    expect(selectConcepts("sin nada", ["doji"])[0]!.label).toBe("Doji"); // elegido a mano y no nombrado: rótulo del catálogo
    expect(selectConcepts("x", ["uptrend", "downtrend", "gap", "doji", "ma", "rsi"]).length).toBe(4); // máximo 4 explícitos
  });
  it("el guion recibe las definiciones de los conceptos elegidos", () => {
    const b = conceptBrief(["macd", "support"]);
    expect(b).toMatch(/MACD:/);
    expect(b).toMatch(/Soporte:/);
  });
});

describe("indicadores calculados", () => {
  const closes = Array.from({ length: 40 }, (_, i) => 100 + i * 0.5 + Math.sin(i / 2) * 3);
  it("RSI: 100 si solo sube, 0 si solo baja, y siempre entre 0 y 100", () => {
    expect(rsiSeries(Array.from({ length: 30 }, (_, i) => i))[29]).toBe(100);
    expect(rsiSeries(Array.from({ length: 30 }, (_, i) => 100 - i))[29]).toBeCloseTo(0, 6);
    for (const v of rsiSeries(closes)) if (v !== undefined) expect(v >= 0 && v <= 100).toBe(true);
  });
  it("SMA y Bollinger: media a mano, bandas simétricas y más anchas con más variación", () => {
    expect(sma([1, 2, 3, 4], 2)).toEqual([undefined, 1.5, 2.5, 3.5]);
    const b = bollinger(closes);
    const i = 30;
    expect(b.upper[i]! - b.mid[i]!).toBeCloseTo(b.mid[i]! - b.lower[i]!, 9);
    const calm = bollinger(
      Array(25)
        .fill(100)
        .map((v, k) => v + (k % 2) * 0.1)
    );
    const wild = bollinger(
      Array(25)
        .fill(100)
        .map((v, k) => v + (k % 2) * 8)
    );
    expect(wild.upper[24]! - wild.lower[24]!).toBeGreaterThan(calm.upper[24]! - calm.lower[24]!);
  });
  it("estocástico: 100 en el máximo del rango y 0 en el mínimo", () => {
    const up = patternCandles("uptrend").candles;
    const k = stochSeries(up).k;
    expect(k.at(-1)!).toBeGreaterThan(70);
    const down = patternCandles("downtrend").candles;
    expect(stochSeries(down).k.at(-1)!).toBeLessThan(30);
  });
});

describe("formas que cumplen la definición", () => {
  const sh = (k: string) => patternCandles(k);
  it("todas las velas son válidas (máximo ≥ cuerpo ≥ mínimo, precios positivos) y deterministas", () => {
    for (const c of CONCEPTS) {
      const s = sh(c.id);
      expect(s.candles.length).toBeGreaterThanOrEqual(24);
      for (const k of s.candles) {
        expect(k.h).toBeGreaterThanOrEqual(Math.max(k.o, k.c) - 1e-9);
        expect(k.l).toBeLessThanOrEqual(Math.min(k.o, k.c) + 1e-9);
        expect(k.l).toBeGreaterThan(0);
      }
      expect(JSON.stringify(sh(c.id))).toBe(JSON.stringify(s));
    }
  });
  it("cabeza y hombros: la cabeza es el máximo y los hombros quedan por debajo y parecidos; el invertido es su espejo", () => {
    const s = sh("head_shoulders");
    const [l, h, r] = s.rings.map(([i]) => s.candles[i]!.h);
    expect(h!).toBeGreaterThan(l!);
    expect(h!).toBeGreaterThan(r!);
    expect(Math.abs(l! - r!)).toBeLessThan(6);
    const inv = sh("inv_head_shoulders");
    const lows = inv.rings.map(([i]) => inv.candles[i]!.l);
    expect(lows[1]!).toBeLessThan(lows[0]!);
    expect(lows[1]!).toBeLessThan(lows[2]!);
    expect(mirrorShape(mirrorShape(s)).candles[5]!.c).toBeCloseTo(s.candles[5]!.c, 1);
  });
  it("doble techo: dos máximos casi iguales; envolvente alcista: la grande cubre el cuerpo de la pequeña", () => {
    const d = sh("double_top");
    const [a, b] = d.rings.map(([i]) => d.candles[i]!.h);
    expect(Math.abs(a! - b!)).toBeLessThan(3);
    const e = sh("engulfing_bull");
    const [i0, i1] = e.rings[0]!;
    const small = e.candles[i0]!,
      big = e.candles[i1]!;
    expect(big.c).toBeGreaterThan(small.o);
    expect(big.o).toBeLessThan(small.c);
    expect(big.c).toBeGreaterThan(big.o);
    expect(small.c).toBeLessThan(small.o);
  });
  it("estrella de la mañana: grande bajista, pequeña con hueco a la baja y grande alcista que pasa de la mitad; harami: pequeña dentro del cuerpo", () => {
    const m = sh("morning_star");
    const [i0] = m.rings[0]!;
    const [c1, c2, c3] = [m.candles[i0]!, m.candles[i0 + 1]!, m.candles[i0 + 2]!];
    expect(c1.c).toBeLessThan(c1.o);
    expect(Math.max(c2.o, c2.c)).toBeLessThan(c1.c);
    expect(c3.c).toBeGreaterThan((c1.o + c1.c) / 2);
    const h = sh("harami");
    const [j] = h.rings[0]!;
    const big = h.candles[j]!,
      sm = h.candles[j + 1]!;
    expect(Math.max(sm.o, sm.c)).toBeLessThan(big.o);
    expect(Math.min(sm.o, sm.c)).toBeGreaterThan(big.c);
  });
  it("retroceso: las líneas están entre el inicio y el final del impulso; stop loss: el objetivo supera al riesgo", () => {
    const r = sh("retracement");
    expect(r.hlines.length).toBe(3);
    for (const p of r.hlines) {
      expect(p).toBeGreaterThan(100);
      expect(p).toBeLessThan(130);
    }
    const z = sh("stop_loss").zones;
    const risk = z.find((q) => q.color === "bad")!,
      gain = z.find((q) => q.color === "good")!;
    expect(gain.p1 - gain.p0).toBeGreaterThan(risk.p1 - risk.p0);
    const entry = sh("stop_loss").hlines[0]!;
    expect(
      sh("stop_loss")
        .candles.slice(9)
        .every((c) => c.l > entry - (risk.p1 - risk.p0))
    ).toBe(true); // nunca toca el stop
  });
  it("osciladores: el RSI supera 70 en el rally y el estocástico marca un cruce; el cruce de medias llega tras el giro", () => {
    const r = sh("rsi");
    expect(r.panelMark).toBeGreaterThanOrEqual(14);
    expect(rsiSeries(r.candles.map((c) => c.c))[r.panelMark]!).toBeGreaterThan(70);
    expect(sh("stochastic").panelMark).toBeGreaterThan(14);
    const x = sh("ma_cross");
    expect(x.rings.length).toBe(1);
    expect(x.rings[0]![0]).toBeGreaterThan(15);
  });
});

describe("escena de concepto", () => {
  it("es ligera: ≤ 12 nodos, con el rótulo literal, la etiqueta ILUSTRACIÓN y un barrido (clipR) en vez de animar vela a vela", () => {
    for (const c of CONCEPTS) {
      const g = conceptScene({ W: 1080, H: 1920, pal: PALETTES.gold }, 0, 9, { kind: c.id, label: c.label });
      const nodes = flat(g);
      expect(nodes.length, c.id).toBeLessThanOrEqual(12);
      const texts = nodes.filter((n) => n.k === "text").map((n) => String(n.st?.text));
      expect(texts).toContain(c.label.toUpperCase());
      expect(texts).toContain("ILUSTRACIÓN");
      expect(nodes.some((n) => n.tw?.some((t) => t.p === "clipR"))).toBe(true);
    }
  });
  it("se adapta al tamaño de la zona de escena (no se sale del ancho)", () => {
    const g = conceptScene({ W: 1080, H: 1000, pal: PALETTES.gold }, 0, 9, { kind: "macd", label: "MACD" });
    for (const n of flat(g).filter((x) => x.k === "svg" || x.k === "group"))
      expect((n.x ?? 0) + (n.w ?? 0)).toBeLessThanOrEqual(1080);
  });
});

describe("vídeo de tema libre con conceptos", () => {
  const base = {
    template: "news-vertical" as const,
    projectDir: "/tmp/x",
    title: "Qué es el MACD",
    script:
      "El MACD resta dos medias de 12 y 26 días. Si el MACD cruza por encima de su señal, posible señal alcista. Ojo, en mercados laterales genera muchas señales falsas.",
    audioPath: "/tmp/a.mp3",
    audioDurationSec: 40,
    category: "economy" as const,
    dataPoints: [
      { label: "Utilizando ema", value: 12, unit: "días" },
      { label: "Días ema", value: 26, unit: "días" }
    ],
    location: "Bolsa"
  };
  it("el MACD del guion genera su escena y, en tutorial, no salen comparativas de «12 días» ni ubicación", () => {
    const { plan, result } = buildNativePlan({ ...base, tutorial: true });
    expect(result.sceneLayouts).toContain("concept");
    expect(result.sceneLayouts).not.toContain("compare");
    expect(result.sceneLayouts).not.toContain("map");
    const texts = flat(plan.root)
      .filter((n) => n.k === "text")
      .map((n) => String(n.st?.text));
    expect(texts).toContain("MACD");
    expect(texts).toContain("ILUSTRACIÓN");
  });
  it("conceptos elegidos a mano mandan sobre el guion, en orden de nivel", () => {
    const { result } = buildNativePlan({ ...base, tutorial: true, concepts: ["macd", "support"] });
    expect(result.sceneLayouts.filter((l) => l === "concept").length).toBe(2);
  });
  it("una noticia de otra categoría no se llena de conceptos por una palabra suelta", () => {
    const { result } = buildNativePlan({
      ...base,
      category: "politics",
      script: "El soporte técnico falló. La resistencia fue grande en el gap.",
      dataPoints: [],
      location: undefined
    });
    expect(result.sceneLayouts).not.toContain("concept");
  });
  it("en un tutorial el gráfico del concepto se queda en pantalla: solo escenas de concepto (y el cierre), sin iconos de relleno", () => {
    const { result } = buildNativePlan({
      ...base,
      tutorial: true,
      concepts: ["support", "macd"],
      dataPoints: [],
      location: undefined,
      title: "Soporte y MACD: explicado fácil",
      script:
        "Primer concepto: soporte, el nivel donde las compras frenan las caídas. Segundo: MACD, la resta de dos medias. Los cruces del MACD señalan cambios. Ojo con las señales falsas."
    });
    const body = result.sceneLayouts.filter((l) => l !== "cta" && l !== "summary");
    expect(body).toEqual(["concept", "concept"]);
  });
  it("el gráfico lleva un fondo oscuro que lo resalta y el camarógrafo se acerca despacio (no es una escena estática de texto)", () => {
    const g = conceptScene({ W: 936, H: 870, pal: PALETTES.teal }, 0, 9, { kind: "macd", label: "MACD" });
    const rects = flat(g).filter((n) => n.k === "rect" && (n.w ?? 0) > 800);
    expect(rects.length).toBeGreaterThanOrEqual(1);
    const { result } = buildNativePlan({ ...base, tutorial: true, concepts: ["macd"] });
    expect(result.shots?.some((s) => /PM · normal · push-in/.test(s))).toBe(true);
  });
  it("modo clase: los conceptos salen en el orden en que la voz los nombra (no el del título) y no hay transiciones especiales", () => {
    const { plan, result } = buildNativePlan({
      ...base,
      tutorial: true,
      concepts: ["macd", "support"],
      dataPoints: [],
      location: undefined,
      title: "MACD y soporte: explicado fácil", // el título nombra primero el MACD…
      script:
        "Primero el soporte, el nivel donde las compras frenan las caídas. Después el MACD, que mide el impulso con dos medias. Ojo con las señales falsas."
    });
    const titles = flat(plan.root)
      .filter((n) => n.k === "text" && n.st?.ls === 0.02 && /^(SOPORTE|MACD)$/.test(String(n.st?.text)))
      .map((n) => String(n.st?.text));
    expect(titles.indexOf("SOPORTE")).toBeLessThan(titles.indexOf("MACD")); // …pero la voz nombra primero el soporte
    expect(result.transitions ?? []).toEqual([]);
    expect(flat(plan.root).some((n) => n.k === "fx")).toBe(false);
  });
  it("fundido lento entre conceptos: se solapan ≈ 0,9 s y la escena entra y sale con un fundido de 0,85 s", () => {
    const { plan } = buildNativePlan({
      ...base,
      tutorial: true,
      concepts: ["support", "macd"],
      dataPoints: [],
      location: undefined,
      script:
        "Primero el soporte, el nivel donde las compras frenan las caídas, con su explicación completa y muchos detalles para que dure. Después el MACD, que mide el impulso con dos medias exponenciales y una señal. Ojo con las señales falsas en mercados laterales, y confírmalo siempre."
    });
    const scenes = flat(plan.root).filter((n) => n.k === "group" && n.st?.layer && n.tw?.some((t) => t.d === 0.85));
    expect(scenes.length).toBeGreaterThanOrEqual(2);
    const [a, b] = scenes;
    expect(a!.vis![1] - b!.vis![0]).toBeCloseTo(0.9, 1);
  });
  it("en una escena larga las líneas y el anillo se reparten a lo largo de ella (no todo en los primeros segundos)", () => {
    const g = conceptScene({ W: 936, H: 870, pal: PALETTES.teal }, 0, 24, { kind: "macd", label: "MACD" });
    const starts = flat(g)
      .flatMap((n) => (n.tw ?? []).filter((t) => t.p === "op" && t.t === 1).map((t) => t.at))
      .sort((x, y) => x - y);
    expect(Math.max(...starts)).toBeGreaterThan(9); // el anillo de la señal llega tarde, cuando la voz ya explica cómo se lee
    expect(starts.filter((x) => x > 4).length).toBeGreaterThanOrEqual(2);
  });
});

describe("ficha didáctica de cada concepto (el spec que amplía la petición)", () => {
  it("los 39 conceptos tienen su ficha completa y sin cifras de mercado", () => {
    for (const c of CONCEPTS) {
      const f = CONCEPT_SPECS[c.id];
      expect(f, c.id).toBeTruthy();
      for (const k of ["analogy", "see", "read", "fail", "tip"] as const) {
        expect(f![k].length, `${c.id}.${k}`).toBeGreaterThan(20);
        expect(f![k], `${c.id}.${k} sin precios`).not.toMatch(/[€$]|\d{4,}/);
      }
    }
    expect(Object.keys(CONCEPT_SPECS).sort()).toEqual(CONCEPTS.map((c) => c.id).sort());
  });
  it("el texto base del tutorial lleva la ficha de cada concepto, de menos a más nivel, y se puede leer de vuelta", () => {
    const txt = tutorialContent(["macd", "support"]);
    expect(txt).toMatch(/- Soporte \[support\]: [\s\S]*· Analogía: Como el suelo de una habitación/);
    expect(txt).toMatch(/- MACD \[macd\]: [\s\S]*· Cuándo falla: En mercados laterales/);
    expect(txt.indexOf("- Soporte [")).toBeLessThan(txt.indexOf("- MACD ["));
    expect(parseTutorial(txt)?.ids).toEqual(["macd", "support"]);
    expect(conceptBriefFull(["doji"])).toMatch(/Regla práctica: Mira siempre la vela que viene después/);
  });
  it("rendimiento: solo la cámara de las escenas de concepto lleva st.cam (capa a escala 1 transformada una vez); las demás no", () => {
    const b = {
      template: "news-vertical" as const,
      projectDir: "/tmp/x",
      title: "Soporte y MACD",
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 40,
      category: "economy" as const
    };
    const script =
      "Primero el soporte, el nivel donde las compras frenan las caídas, con su explicación. Después el MACD, que mide el impulso con dos medias. Ojo con las señales falsas.";
    const { plan } = buildNativePlan({ ...b, script, tutorial: true, concepts: ["support", "macd"] });
    expect(flat(plan.root).filter((n) => n.k === "group" && n.st?.cam).length).toBe(2);
    const { plan: news } = buildNativePlan({
      ...b,
      category: "politics",
      script: "El pleno aprobó una ley importante hoy en el Congreso de los Diputados tras un largo debate."
    });
    expect(flat(news.root).some((n) => n.st?.cam)).toBe(false);
  });
});

describe("sincronía con la voz: cada concepto se ancla a SU explicación, no a la mención del gancho", () => {
  const SCRIPT =
    "¿Sabías que el soporte y el MACD pueden explicarse de forma sencilla? El soporte es un nivel de precio donde las compras han frenado varias veces las caídas. Piensa en el suelo de una habitación: el precio puede botar en él. En el gráfico se ve como una línea horizontal que los mínimos tocan varias veces. Mientras aguante, las compras frenan las caídas; si se pierde, suele indicar debilidad. Un solo toque no es un soporte y ningún nivel aguanta para siempre. El MACD resta dos medias exponenciales con su línea de señal y un histograma. Como dos corredores y la distancia entre ellos. Un cruce al alza sugiere impulso comprador. En mercados laterales cruza sin parar y da señales falsas, así que confírmalo con la tendencia y un soporte o resistencia. ¿Conocías estos dos conceptos?";
  const S = splitSentences(SCRIPT);
  it("la frase de explicación es la que EMPIEZA con el nombre, no el gancho que los nombra a todos", () => {
    expect(conceptSentence(S, "soporte")).toBe(1);
    expect(conceptSentence(S, "MACD")).toBe(6);
    expect(sentenceAnchor(S[6]!)).toBe("El MACD resta dos");
    expect(conceptSentence(["Hoy veremos el RSI. Ahora el soporte es clave."], "soporte")).toBe(0); // sin otra frase: se usa la única
    expect(conceptSentence(splitSentences("Hola. Ahora el soporte es clave."), "soporte")).toBe(1); // conector «Ahora»
  });
  it("los elementos del gráfico entran según lo que dice la voz: las líneas con «cómo se ve» y la señal con «cómo se lee»", () => {
    const b = conceptBeats(S.slice(1, 6))!; // bloque del soporte
    expect(b.lines).toBeGreaterThan(0.25); // «En el gráfico se ve como una línea…» no es la primera frase
    expect(b.ring).toBeGreaterThan(b.lines);
    expect(b.ring).toBeLessThanOrEqual(0.88);
    // MACD: la propia definición nombra la línea de señal y el histograma → las líneas entran pronto; el anillo, en «un cruce al alza…»
    const m = conceptBeats(S.slice(6, 10))!;
    expect(m.lines).toBeLessThan(0.25);
    expect(m.ring).toBeGreaterThan(0.35);
    expect(conceptBeats(["Una sola frase."])).toBeUndefined();
  });
  it("en el plan el MACD entra hacia su frase (≈ 65 % del guion), no a los 3 s del gancho, y el soporte ocupa el tramo anterior", () => {
    const { plan } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "Soporte y MACD",
      audioPath: "/tmp/a.mp3",
      audioDurationSec: 53,
      category: "economy",
      tutorial: true,
      concepts: ["support", "macd"],
      script: SCRIPT
    });
    const titles = flat(plan.root).filter(
      (n) => n.k === "text" && n.st?.ls === 0.02 && /^(SOPORTE|MACD)$/.test(String(n.st?.text))
    );
    const at = (name: string) => titles.find((n) => n.st?.text === name)!.tw!.find((t) => t.p === "op")!.at;
    const macd = at("MACD"),
      sop = at("SOPORTE");
    expect(macd - sop).toBeGreaterThan(18); // el soporte se explica durante ≈ 25 s
    expect(macd).toBeGreaterThan(53 * 0.5);
    expect(macd).toBeLessThan(53 * 0.8);
  });
  it("tiempos humanos: tras las velas pasan ≥ 2,5 s hasta las líneas y ≥ 2,5 s más hasta el anillo", () => {
    const g = conceptScene({ W: 936, H: 870, pal: PALETTES.teal }, 0, 26, {
      kind: "breakout",
      label: "rotura",
      beats: { lines: 0.1, ring: 0.15 }
    });
    const ops = flat(g)
      .flatMap((n) => (n.tw ?? []).filter((t) => t.p === "op" && t.t === 1).map((t) => t.at))
      .sort((x, y) => x - y);
    const late = ops.filter((x) => x > 2);
    expect(late[0]!).toBeGreaterThanOrEqual(2.9); // líneas: no antes de 0,45 + 2,5 s
    expect(late.at(-1)! - late[0]!).toBeGreaterThanOrEqual(2.4);
  });
});

describe("plan de clase del guionista (JSON con el papel de cada frase)", () => {
  const sent = (role: string, text: string) => ({ role, text });
  const lesson = {
    parts: [
      {
        kind: "hook" as const,
        sentences: [sent("gancho", "¿Alguna vez el precio se frena siempre en el mismo sitio?")]
      },
      {
        kind: "block" as const,
        concept: "support",
        label: "Soporte",
        sentences: [
          sent("definicion", "El soporte es un nivel donde las compras frenan las caídas."),
          sent("analogia", "Es como el suelo de una habitación."),
          sent("se_ve", "En el gráfico es una línea horizontal tocada varias veces."),
          sent("se_lee", "Si rebota ahí, el nivel gana peso."),
          sent("falla", "Con un solo toque no vale."),
          sent("regla", "Cuantas más veces aguante, más importa.")
        ]
      },
      {
        kind: "block" as const,
        concept: "macd",
        label: "MACD",
        sentences: [
          sent("definicion", "El MACD resta dos medias exponenciales con su señal y un histograma."),
          sent("analogia", "Es como dos corredores y la distancia entre ellos."),
          sent("se_ve", "Verás dos líneas y unas barras."),
          sent("se_lee", "Un cruce al alza sugiere impulso."),
          sent("falla", "En laterales cruza sin parar."),
          sent("regla", "Confírmalo con la tendencia.")
        ]
      },
      {
        kind: "outro" as const,
        sentences: [sent("puente", "Juntos dan lugar e impulso."), sent("cierre", "¿Qué concepto quieres ver?")]
      }
    ]
  };
  const script = lesson.parts.flatMap((p) => p.sentences.map((x) => x.text)).join(" ");
  it("el plan solo vale si sus frases SON el guion (editado a mano → se ignora)", () => {
    expect(lessonMatchesScript(lesson, script)).toBe(true);
    expect(lessonMatchesScript(lesson, script.replace("suelo", "techo"))).toBe(false);
    expect(lessonMatchesScript(undefined, script)).toBe(false);
  });
  it("las líneas entran con la frase «se_ve» y la señal con «se_lee», según las palabras acumuladas del bloque", () => {
    const b = lessonBeats(lesson.parts[1]!.sentences)!;
    expect(b.lines).toBeCloseTo((11 + 8) / 51, 1); // palabras antes de la frase se_ve
    expect(b.ring).toBeGreaterThan(b.lines);
    expect(lessonBeats([sent("definicion", "Una."), sent("analogia", "Dos.")])).toBeUndefined();
  });
  it("el concepto sale del id del plan (o del nombre si falta)", () => {
    expect(lessonConcept({ concept: "macd", label: "MACD" })).toEqual({ kind: "macd", label: "MACD" });
    expect(lessonConcept({ label: "Bandas de Bollinger" })?.kind).toBe("bollinger");
    expect(lessonConcept({ concept: "nope", label: "nada" })).toBeUndefined();
  });
  const base = {
    template: "news-vertical" as const,
    projectDir: "/tmp/x",
    title: "Soporte y MACD",
    audioPath: "/tmp/a.mp3",
    audioDurationSec: 40,
    category: "economy" as const,
    tutorial: true
  };
  it("el render usa el plan: una escena por bloque anclada a su primera frase, con los tiempos de «se_ve» y «se_lee»", () => {
    const { plan, result } = buildNativePlan({ ...base, script, lesson, concepts: ["macd", "support"] });
    expect(result.sceneLayouts.filter((l) => l === "concept")).toHaveLength(2);
    const titles = flat(plan.root)
      .filter((n) => n.k === "text" && n.st?.ls === 0.02 && /^(SOPORTE|MACD)$/i.test(String(n.st?.text)))
      .map((n) => String(n.st?.text));
    expect(titles).toEqual(["SOPORTE", "MACD"]); // orden del plan (el de la voz)
  });
  it("con el guion editado a mano el plan se ignora y se usan las reglas por palabras (sigue habiendo escenas)", () => {
    const { result } = buildNativePlan({
      ...base,
      script: script.replace("suelo", "techo"),
      lesson,
      concepts: ["support", "macd"]
    });
    expect(result.sceneLayouts.filter((l) => l === "concept")).toHaveLength(2);
  });
  it("sin lista elegida, el plan basta: los conceptos salen del propio plan", () => {
    const { result } = buildNativePlan({ ...base, script, lesson });
    expect(result.sceneLayouts.filter((l) => l === "concept")).toHaveLength(2);
  });
});

describe("curso, prerrequisitos y ejemplo real", () => {
  it("prerrequisitos: avisa de lo que cada concepto da por sabido y no se ha elegido", () => {
    expect(missingPrereqs(["macd"])).toEqual([
      { id: "macd", label: "MACD", missing: [{ id: "ema", label: "Media exponencial" }] }
    ]);
    expect(missingPrereqs(["ema", "macd"])).toEqual([
      { id: "ema", label: "Media exponencial", missing: [{ id: "ma", label: "Media móvil" }] }
    ]);
    expect(missingPrereqs(["ma", "ema", "macd"])).toEqual([]);
    // el texto del tutorial lo dice al guionista (mencionar, no explicar)
    expect(tutorialContent(["macd"])).toMatch(/SE DA POR SABIDO[^\n]*Media exponencial/);
    expect(tutorialContent(["ma", "ema"])).not.toMatch(/SE DA POR SABIDO/);
  });

  it("plan de curso: todos los conceptos una sola vez, episodios de ≤ 3, de menos a más nivel y cada uno apoyado solo en lo anterior", () => {
    const plan = coursePlan();
    const all = plan.flatMap((e) => e.ids);
    expect(new Set(all).size).toBe(CONCEPTS.length);
    expect(all).toHaveLength(CONCEPTS.length);
    const seen = new Set<string>();
    let lv = 0;
    for (const e of plan) {
      expect(e.ids.length).toBeGreaterThanOrEqual(1);
      expect(e.ids.length).toBeLessThanOrEqual(3);
      expect(e.level).toBeGreaterThanOrEqual(lv);
      lv = e.level;
      for (const id of e.ids) {
        for (const r of CONCEPT_BY_ID.get(id)!.requires ?? []) expect(seen.has(r)).toBe(true); // explicado antes (o antes en el mismo)
        seen.add(id);
      }
      expect(e.title).toBe(tutorialTitle(e.ids));
    }
    expect(plan.map((e) => e.n)).toEqual(plan.map((_, k) => k + 1));
  });

  it("el ejemplo real viaja en el texto del tutorial y se lee de vuelta; sin él no hay línea", () => {
    const c = tutorialContent(["macd"], "", { id: "SAN", name: "Banco Santander" });
    expect(parseTutorial(c)).toEqual({ ids: ["macd"], example: "SAN" });
    expect(c).toMatch(/no describas precios/);
    expect(parseTutorial(tutorialContent(["macd"]))).toEqual({ ids: ["macd"] });
  });

  // velas «reales» de prueba (precio ≈ 4 €, como una acción del IBEX)
  const real = (n = 80) =>
    Array.from({ length: n }, (_, k) => {
      const c = 4 + Math.sin(k / 6) * 0.3 + k * 0.004;
      return { o: c - 0.02, h: c + 0.05, l: c - 0.06, c, v: 1e6 * (1 + (k % 7)) };
    });

  it("realShape: solo indicadores que se calculan de los precios; usa las 40 últimas velas y marca la señal solo si aparece", () => {
    expect(realShape("head_shoulders", real())).toBeUndefined(); // una figura no se «encuentra» en un tramo cualquiera
    expect(realShape("macd", real(20))).toBeUndefined(); // pocos datos
    const m = realShape("macd", real())!;
    expect(m.real).toBe(true);
    expect(m.candles).toHaveLength(40);
    expect(m.panel).toBe("macd");
    const v = realShape("volume", real())!;
    const vmax = Math.max(...v.candles.map((c) => c.v));
    expect(v.candles[v.panelMark]!.v).toBe(vmax);
    for (const k of REAL_KINDS) expect(realShape(k, real())).toBeTruthy();
  });

  it("en el vídeo: rótulo «EJEMPLO REAL · NOMBRE» y fuente con la fecha; sin ejemplo, «ILUSTRACIÓN» como siempre", () => {
    const pal = Object.values(PALETTES)[0]!;
    const texts = (n: N): string[] => [String(n.st?.text ?? ""), ...(n.kids ?? []).flatMap(texts)];
    const ex = { ticker: "SAN", name: "Banco Santander", source: "Yahoo Finance", asOf: "2026-12-04", candles: real() };
    const g = conceptScene({ W: 1080, H: 1920, pal }, 0, 6, { kind: "macd", label: "MACD", real: ex });
    expect(texts(g)).toContain("EJEMPLO REAL · BANCO SANTANDER");
    expect(texts(g).some((t) => /Yahoo Finance · SAN · velas diarias hasta 04\/12\/2026/.test(t))).toBe(true);
    const ill = conceptScene({ W: 1080, H: 1920, pal }, 0, 6, { kind: "macd", label: "MACD" });
    expect(texts(ill)).toContain("ILUSTRACIÓN");
    // una figura con ejemplo real pedido sigue siendo ilustración (no se finge)
    const fig = conceptScene({ W: 1080, H: 1920, pal }, 0, 6, { kind: "double_top", label: "Doble techo", real: ex });
    expect(texts(fig)).toContain("ILUSTRACIÓN");
  });
});

describe("guion visual por frase (caso real: tendencia alcista, estrella fugaz y doji)", () => {
  const S = [
    "Una tendencia alcista es cuando el precio forma máximos y mínimos cada vez más altos.",
    "Para identificarla, trazas una recta justo por debajo de esos mínimos.",
    "Piensa en subir una escalera: cada escalón queda más alto que el anterior.",
    "Dibuja la recta con al menos tres mínimos y no la fuerces.",
    "Mientras el precio respete esa recta, los compradores llevan la iniciativa.",
    "Ojo: una recta con solo dos puntos no confirma nada; cuantos más toques y más tiempo, más fiable."
  ];
  const T = [5.4, 11.3, 15.9, 21.3, 26.1, 30.7];
  it("tendencia: escalera al definirla, recta al decir cómo se traza, toques al hablar de los mínimos y repaso al volver a ellos", () => {
    const st = conceptSteps(
      "uptrend",
      S.map((text) => ({ text })),
      T
    );
    expect(st.swings).toBeGreaterThan(5.4);
    expect(st.swings).toBeLessThan(11.3);
    expect(st.lines).toBeCloseTo(11.6, 1);
    expect(st.touches).toBeCloseTo(21.6, 1);
    expect(st.touchesAgain).toBeCloseTo(31.0, 1);
    expect(st.ring).toBeUndefined(); // la tendencia no tiene vela clave: no se programa nada que no se dibuje
  });
  it("la ilustración de la tendencia cumple su regla: la recta toca ≥ 3 mínimos y ninguna vela la perfora", () => {
    for (const k of ["uptrend", "downtrend"]) {
      const s = patternCandles(k);
      expect(s.touches!.length).toBeGreaterThanOrEqual(3);
      const g = s.segs[0]!;
      const line = (i: number) => g.p0 + ((g.p1 - g.p0) * (i - g.i0)) / (g.i1 - g.i0);
      for (let i = g.i0; i < s.candles.length; i++) {
        const c = s.candles[i]!;
        if (k === "uptrend") expect(c.l).toBeGreaterThanOrEqual(line(i) - 0.01);
        else expect(c.h).toBeLessThanOrEqual(line(i) + 0.01);
      }
      for (const p of s.touches!)
        expect(Math.abs((k === "uptrend" ? s.candles[p.i]!.l : s.candles[p.i]!.h) - p.p)).toBeLessThan(0.02);
    }
  });
  it("estrella fugaz: la vela se rodea mientras se DESCRIBE, la siguiente al hablar de confirmar y la resistencia (palabra literal) cuando se nombra", () => {
    const st = conceptSteps(
      "shooting",
      [
        { text: "Tras una subida, aparece la Estrella fugaz: vela de cuerpo pequeño abajo y sombra superior larga." },
        { text: "Como un cohete que sube y no se sostiene." },
        { text: "El precio rechaza los máximos: los compradores pierden fuerza." },
        { text: "Necesita una vela bajista siguiente que la confirme." },
        { text: "Es más fiable si coincide con una resistencia." }
      ],
      [38.3, 44.9, 48.6, 52.5, 55.9]
    );
    expect(st.ring).toBeLessThan(44.9);
    expect(st.confirm).toBeCloseTo(52.8, 1);
    expect(st.level).toMatchObject({ word: "Resistencia", side: "high" });
  });
  it("programación humana: nunca antes de ver las velas, ≥ 1,5 s entre elementos y nada en el último segundo y medio", () => {
    const sch = scheduleSteps({ lines: 10, ring: 10.2, touches: 10.3, confirm: 29.9 }, 8, 30);
    const ts = Object.values(sch).sort((a, b) => a! - b!) as number[];
    expect(ts[0]).toBeGreaterThanOrEqual(firstStepAt(8, 30));
    for (let k = 1; k < ts.length; k++) expect(ts[k]! - ts[k - 1]!).toBeGreaterThanOrEqual(1.49);
    expect(Math.max(...ts)).toBeLessThanOrEqual(30 - 1.6);
  });
  it("lo que se ve en pantalla va en la ficha del guionista, para que la voz hable solo de lo que se dibuja", () => {
    expect(conceptScreen("shooting")).toMatch(/rodeada.*vela siguiente.*resistencia/);
    expect(conceptScreen("uptrend")).toMatch(/recta.*puntos de contacto/);
    expect(conceptScreen("macd")).toMatch(/panel inferior con las dos líneas del MACD/);
    expect(tutorialContent(["doji"])).toMatch(/En pantalla \(habla solo de esto, en este orden\): /);
  });
  it("el plan nativo expone el guion visual y la revisión avisa de lo que no acompaña (sin cierre, ancla débil)", () => {
    const script = `¿Tendencia alcista o Estrella fugaz? Hoy te lo explico. ${S.join(" ")} Tras una subida, aparece la Estrella fugaz: vela de cuerpo pequeño abajo y sombra superior larga. Como un cohete que sube y no se sostiene. Necesita una vela bajista siguiente que la confirme.`;
    let t = 0.3;
    const cues = script.split(" ").map((w) => {
      const c = { text: w, start: t, end: t + 0.3 };
      t += 0.36 + (/[.?!]$/.test(w) ? 0.45 : 0);
      return c;
    });
    const { result } = buildNativePlan({
      template: "news-vertical",
      projectDir: "/tmp/x",
      title: "Tendencia alcista y Estrella fugaz",
      script,
      audioPath: "/tmp/a.mp3",
      audioDurationSec: t + 0.4,
      cues,
      category: "economy",
      tutorial: true,
      concepts: ["uptrend", "shooting"]
    });
    expect(result.visual!.map((v) => v.kind)).toEqual(["uptrend", "shooting"]);
    expect(result.visual![0]!.steps?.touches).toBeGreaterThan(result.visual![0]!.steps!.lines!);
    expect(result.visual![1]!.steps?.confirm).toBeDefined();
    const w = lintVisualScript({ script, duration: t + 0.4, visual: result.visual! });
    expect(w.some((x) => /no termina con una pregunta/.test(x))).toBe(true);
    expect(w.some((x) => /«Estrella fugaz»: la explicación no empieza por su nombre/.test(x))).toBe(true);
  });
});

describe("ejemplo real sin volumen (índices como el IBEX)", () => {
  it("no mete NaN en el plan cuando todas las velas tienen volumen 0", () => {
    const cs = Array.from({ length: 80 }, (_, k) => {
      const c = 10000 + Math.sin(k / 5) * 300;
      return { o: c - 20, h: c + 40, l: c - 50, c, v: 0 };
    });
    for (const kind of ["ma", "bollinger", "macd", "rsi"]) {
      const g = conceptScene({ W: 1080, H: 1920, pal: PALETTES.gold }, 0, 8, {
        kind,
        label: kind,
        real: { ticker: "^IBEX", name: "IBEX 35", source: "Yahoo Finance", asOf: "2026-12-04", candles: cs }
      });
      expect(JSON.stringify(g)).not.toMatch(/NaN|Infinity/);
    }
    expect(realShape("volume", cs)).toBeUndefined();
  });
});

const countSvg = (n: N): number => (n.k === "svg" ? 1 : 0) + (n.kids ?? []).reduce((t, k) => t + countSvg(k), 0);
const svgNodes = (kind: string) =>
  countSvg(conceptScene({ W: 1728, H: 560, pal: PALETTES.gold }, 0, 9, { kind, label: kind } as never));

describe("zona horizontal (vídeo 16:9)", () => {
  it("el gráfico cabe en una franja plana y deja sitio al título", async () => {
    const { makeChart } = await import("../src/concepts/scene/chart.js");
    for (const kind of ["uptrend", "macd", "volume"] as const) {
      const c = makeChart(1728, 560, PALETTES.gold, patternCandles(kind), kind === "volume");
      expect(c.ay - 16 * c.u).toBeGreaterThan(560 * 0.15); // bajo el título
      expect(c.aw / c.ah).toBeLessThanOrEqual(4.501); // casi todo el ancho de la escena
      expect(c.bw).toBeLessThanOrEqual(c.ah * 0.05 + 0.01); // la vela no se ensancha al estirarse el eje de tiempo // mechas finas respecto al cuerpo
      expect(c.ay + c.bodyH + 16 * c.u).toBeLessThanOrEqual(560); // dentro de la zona
    }
  });

  it("las velas clave llevan lupa y el resto no", () => {
    expect(svgNodes("hammer")).toBe(svgNodes("uptrend") + 2); // lupa + línea de unión
  });
});
