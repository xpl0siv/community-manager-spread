import { describe, expect, it } from "vitest";
import { sanitizeArt } from "../src/art.js";
import { buildScenes, type PlannedScene } from "../src/scenes.js";

const SCRIPT = "El mar Muerto se seca. Los sumideros se abren bajo la sal. ¿Tú qué opinas?";
const GOOD = `<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="accent"/><stop offset="1" stop-color="#001"/></linearGradient></defs>
  <rect x="0" y="0" width="400" height="400" fill="url(#sky)"/>
  <circle cx="300" cy="90" r="40" fill="accent2" data-anim="pop" data-delay="0.3"/>
  <path d="M0 300 C100 260 200 340 400 290 L400 400 L0 400 Z" fill="dim" data-anim="rise"/>
  <g transform="translate(150 200)" data-anim="float"><ellipse cx="0" cy="0" rx="40" ry="14" fill="light"/><text x="0" y="60" fill="light" font-size="28" text-anchor="middle">mar Muerto</text></g>
  <path d="M20 350 L380 350" stroke="accent" stroke-width="4" data-anim="draw"/>
</svg>`;

describe("saneador del arte SVG del LLM", () => {
  it("acepta un dibujo bien formado y lo reescribe con ids propios, referencias y movimientos", () => {
    const r = sanitizeArt(GOOD, SCRIPT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.art.anims.map((a) => a.type)).toEqual(["pop", "rise", "fade", "draw"]);
    // «float» solo pide continuo: la entrada es fade; sin continuo no se inventa ninguno (solo grow se mece)
    expect(r.art.anims.map((a) => a.idle)).toEqual([undefined, undefined, "float", undefined]);
    expect(r.art.anims[0]).toMatchObject({ id: "a0", delay: 0.3 });
    expect(r.art.inner).toMatch(/<linearGradient [^>]*id="g0"/);
    expect(r.art.inner).toContain('fill="url(#g0)"'); // la referencia sigue al id renombrado
    expect(r.art.inner).toContain('pathLength="1"'); // el trazado «draw»
    expect(r.art.inner).toContain("mar Muerto"); // el texto figura en el guion
    expect(r.art.inner).not.toMatch(/data-anim|data-delay|sky/);
  });
  it("rechaza scripts, eventos, enlaces, imágenes, estilos y foreignObject", () => {
    for (const bad of [
      `<svg><script>alert(1)</script><circle r="5" data-anim="pop"/></svg>`,
      `<svg><circle r="5" onclick="x()" data-anim="pop"/></svg>`,
      `<svg><a href="http://evil"><circle r="5"/></a></svg>`,
      `<svg><image href="http://x/y.png"/></svg>`,
      `<svg><style>*{}</style></svg>`,
      `<svg><foreignObject><div/></foreignObject></svg>`,
      `<svg><use href="#a"/></svg>`,
      `<svg><circle r="5" fill="url(http://evil/x)" data-anim="pop"/></svg>`
    ])
      expect(sanitizeArt(bad, SCRIPT).ok, bad).toBe(false);
  });
  it("descarta los atributos que no son de su etiqueta y los valores raros", () => {
    const r = sanitizeArt(
      `<svg><circle cx="200" cy="200" r="90" fill="accent"/><rect x="0" y="300" width="400" height="100" fill="dim"/><circle cx="10" cy="10" r="5" d="M0 0" style="x:y" fill="red" data-anim="pop"/><rect x="0" y="0" width="9" height="9" data-anim="fade"/><line x1="0" y1="0" x2="5" y2="5" data-anim="draw"/></svg>`,
      SCRIPT
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.art.inner).not.toMatch(/style=|d="M0/);
    expect(
      sanitizeArt(`<svg><circle r="5" cx="1" cy="1" transform="rotate(5) evil" data-anim="pop"/></svg>`, SCRIPT).ok
    ).toBe(false);
    expect(sanitizeArt(`<svg><path d="M0 0 <script>" data-anim="pop"/></svg>`, SCRIPT).ok).toBe(false);
  });
  it("el texto tiene que figurar en el guion: si no, se elimina ese texto", () => {
    const r = sanitizeArt(
      `<svg><circle cx="200" cy="200" r="90" fill="accent"/><rect x="0" y="300" width="400" height="100" fill="dim"/><circle cx="1" cy="1" r="5" data-anim="pop"/><rect x="0" y="0" width="9" height="9" data-anim="fade"/><line x1="0" y1="0" x2="5" y2="5" data-anim="draw"/><text x="5" y="5">Coca-Cola barata</text><text x="5" y="9">sumideros</text></svg>`,
      SCRIPT
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.art.inner).not.toContain("Coca-Cola");
    expect(r.art.inner).toContain("sumideros");
  });
  it("admite entrada + movimiento continuo, escalona solo las entradas y rechaza movimientos desconocidos o más de dos", () => {
    const r = sanitizeArt(
      `<svg><circle cx="200" cy="200" r="90" fill="accent"/><rect x="0" y="300" width="400" height="100" fill="dim"/><rect x="0" y="0" width="9" height="9" data-anim="fade drift"/><circle cx="1" cy="1" r="5" data-anim="pop sway"/><circle cx="3" cy="3" r="5" data-anim="grow twinkle" data-delay="1.2"/><path d="M0 0 L5 5" stroke="light" data-anim="draw"/></svg>`,
      SCRIPT
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.art.anims.map((a) => [a.type, a.idle])).toEqual([
      ["fade", "drift"],
      ["pop", "sway"],
      ["grow", "twinkle"],
      ["draw", undefined]
    ]);
    expect(r.art.anims.map((a) => a.delay)).toEqual([0, 0.08, 1.2, 0.24]);
    // tres valores no son válidos: ese atributo se descarta (y con él el movimiento)
    expect(
      sanitizeArt(
        `<svg><circle r="1" data-anim="pop sway float"/><rect data-anim="fade"/><line data-anim="fade"/></svg>`,
        SCRIPT
      ).ok
    ).toBe(false);
  });
  it("pide corregir lo pobre o ininteligible: sin movimiento, pocas formas, mal anidado, vacío o enorme", () => {
    expect(
      sanitizeArt(
        `<svg><circle cx="1" cy="1" r="5"/><rect x="0" y="0" width="9" height="9"/><line x1="0" y1="0" x2="5" y2="5"/></svg>`,
        SCRIPT
      )
    ).toMatchObject({ ok: false });
    expect(
      sanitizeArt(
        `<svg><circle cx="1" cy="1" r="5" data-anim="pop"/><rect x="0" y="0" width="9" height="9"/><line x1="0" y1="0" x2="5" y2="5"/></svg>`,
        SCRIPT
      )
    ).toMatchObject({ ok: false, problems: [expect.stringMatching(/solo 1 elemento/)] });
    expect(sanitizeArt(`<svg><g><circle r="5"/></svg>`, SCRIPT)).toMatchObject({ ok: false });
    expect(sanitizeArt("", SCRIPT)).toMatchObject({ ok: false });
    expect(sanitizeArt(`<svg>${'<circle r="1"/>'.repeat(900)}</svg>`, SCRIPT)).toMatchObject({ ok: false });
    expect(sanitizeArt(`<circle r="1"/>`, SCRIPT)).toMatchObject({ ok: false });
  });
});

describe("escena «art» en HyperFrames", () => {
  it("se compone con ids por escena, colores de la paleta y los movimientos de GSAP", () => {
    const r = sanitizeArt(GOOD, SCRIPT);
    if (!r.ok) throw new Error("no válido");
    const sc: PlannedScene = { layout: "art", icons: [], art: r.art, start: 1, end: 7 };
    const pal = { a: "#33dd99", b: "#aaee44", good: "#00ff00", bad: "#ff0000", dim: "#889999" } as never;
    const mood = { ease: "power3.out", speed: 1 } as never;
    const b = buildScenes({
      scenes: [sc, { ...sc, start: 7, end: 12 }],
      stage: { w: 1080, h: 1920 },
      pal,
      mood,
      transition: "push" as never,
      lang: "es"
    });
    expect(b.html).toContain('id="sc0_a0"');
    expect(b.html).toContain('id="sc1_a0"'); // la segunda escena no choca con la primera
    expect(b.html).toContain('fill="url(#sc0_g0)"');
    expect(b.html).toContain('stop-color="#33dd99"'); // «accent» → color de la paleta
    expect(b.html).not.toMatch(/fill="accent2?"/);
    expect(b.anim).toContain('"#sc0_a0"');
    expect(b.anim).toMatch(/strokeDashoffset/); // draw
    expect(b.anim).toMatch(/back\.out/); // pop
  });
});
