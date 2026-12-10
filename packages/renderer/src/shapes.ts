/**
 * KIT DE FORMAS VERIFICADAS para el arte de HyperFrames. Un modelo pequeño dibuja mal trazados libres (un viento que parece una boca, un huracán
 * con un estadio), pero compone bien con piezas ya dibujadas. El modelo escribe `<shape kind="cloud" x="120" y="90" size="90" fill="light"
 * data-anim="fade drift"/>` y este módulo lo sustituye por geometría correcta ANTES del saneado (así pasa por las mismas reglas que todo lo demás).
 * Cada forma vive en una caja de 100×100 centrada en el origen; `size` es su ancho en el lienzo de 400×400.
 */
export const SHAPE_KINDS = [
  "sun",
  "moon",
  "star",
  "cloud",
  "rain",
  "wind",
  "bolt",
  "drop",
  "flame",
  "wave",
  "mountain",
  "volcano",
  "tree",
  "leaf",
  "bird",
  "fish",
  "house",
  "building",
  "factory",
  "car",
  "ship",
  "plane",
  "turbine",
  "panel",
  "person",
  "heart",
  "shield",
  "check",
  "alert",
  "bulb",
  "gear",
  "coin",
  "bars-up",
  "bars-down",
  "trend-up",
  "trend-down",
  "arrow-up",
  "arrow-down",
  "arrow-right",
  "arrow-left",
  "magnifier",
  "globe",
  "pin",
  "clock",
  "book",
  "phone",
  "tv"
] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

/** Resumen para el prompt del ilustrador. */
export const SHAPE_HELP = SHAPE_KINDS.join(", ");

/** Palabras (es/en) que describen cada forma: BGE-M3 las compara con la frase del guion para sugerir las formas más cercanas. */
export const SHAPE_GLOSS: Record<ShapeKind, string> = {
  sun: "sol, calor, día, verano, sunny, sunshine",
  moon: "luna, noche, night, moon",
  star: "estrella, destacar, éxito, star",
  cloud: "nube, cielo, vapor, humo, cloud, steam",
  rain: "lluvia, tormenta, rain, storm, precipitación",
  wind: "viento, aire, brisa, huracán, wind, air",
  bolt: "rayo, energía, electricidad, bolt, power, electric",
  drop: "gota, agua, líquido, water, drop",
  flame: "fuego, llama, incendio, calor, fire, flame",
  wave: "ola, mar, océano, agua, wave, sea, ocean",
  mountain: "montaña, sierra, relieve, mountain",
  volcano: "volcán, erupción, lava, volcano, eruption",
  tree: "árbol, bosque, naturaleza, tree, forest",
  leaf: "hoja, planta, ecología, leaf, green",
  bird: "pájaro, ave, vuelo, bird",
  fish: "pez, pesca, fish, marine",
  house: "casa, hogar, vivienda, alquiler, house, home",
  building: "edificio, ciudad, oficina, building, city",
  factory: "fábrica, industria, producción, contaminación, factory, industry",
  car: "coche, automóvil, tráfico, car, vehicle",
  ship: "barco, puerto, comercio marítimo, ship, boat",
  plane: "avión, viaje, vuelo, plane, flight",
  turbine: "aerogenerador, turbina, eólica, turbine, wind power",
  panel: "panel solar, fotovoltaica, solar panel",
  person: "persona, gente, ciudadano, people, person",
  heart: "corazón, amor, salud, heart, love",
  shield: "escudo, seguridad, protección, shield, security",
  check: "correcto, verificado, éxito, check, done",
  alert: "alerta, peligro, aviso, warning, alert",
  bulb: "idea, bombilla, luz, innovación, bulb, idea",
  gear: "engranaje, mecanismo, proceso, funcionamiento, gear, machine",
  coin: "moneda, dinero, precio, coste, coin, money",
  "bars-up": "gráfico de barras subiendo, aumento, bars rising",
  "bars-down": "gráfico de barras bajando, descenso, bars falling",
  "trend-up": "tendencia al alza, sube, crecimiento, trend up, growth",
  "trend-down": "tendencia a la baja, cae, caída, trend down, decline",
  "arrow-up": "flecha arriba, sube, aumentar, arrow up",
  "arrow-down": "flecha abajo, baja, descender, arrow down",
  "arrow-right": "flecha derecha, avanza, siguiente, arrow right",
  "arrow-left": "flecha izquierda, vuelve, atrás, arrow left",
  magnifier: "lupa, investigar, buscar, analizar, magnifier, search",
  globe: "mundo, planeta, global, internacional, globe, world",
  pin: "lugar, ubicación, mapa, pin, location",
  clock: "reloj, tiempo, hora, plazo, clock, time",
  book: "libro, estudio, leyes, book, study",
  phone: "móvil, teléfono, app, phone",
  tv: "televisión, noticias, pantalla, tv, media"
};

type Gen = (a: string, b: string) => string;
const f = (n: number) => String(+n.toFixed(2));
const rays = (n: number, r0: number, r1: number, color: string, w: number) =>
  Array.from({ length: n }, (_, k) => {
    const t = (k / n) * Math.PI * 2;
    return `<line x1="${f(Math.cos(t) * r0)}" y1="${f(Math.sin(t) * r0)}" x2="${f(Math.cos(t) * r1)}" y2="${f(Math.sin(t) * r1)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;
  }).join("");
const star5 = (R: number, r: number) =>
  Array.from({ length: 10 }, (_, k) => {
    const t = -Math.PI / 2 + (k * Math.PI) / 5;
    const rad = k % 2 ? r : R;
    return `${f(Math.cos(t) * rad)} ${f(Math.sin(t) * rad)}`;
  }).join(" ");
const cloudBody: Gen = (a, b) =>
  `<circle cx="-18" cy="6" r="18" fill="${a}"/><circle cx="4" cy="-8" r="25" fill="${a}"/><circle cx="27" cy="7" r="16" fill="${a}"/><rect x="-34" y="6" width="68" height="18" rx="9" fill="${a}"/><ellipse cx="0" cy="20" rx="30" ry="4" fill="${b}" opacity="0.25"/>`;

/** [generador, color principal por defecto, color secundario por defecto] */
const SHAPES: Record<ShapeKind, [Gen, string, string]> = {
  sun: [(a) => `<circle r="19" fill="${a}"/>${rays(8, 28, 43, a, 6)}`, "accent2", "light"],
  moon: [
    (a, b) =>
      `<path d="M10 -40 A40 40 0 1 0 10 40 A30 30 0 1 1 10 -40 Z" fill="${a}"/><circle cx="-6" cy="-6" r="3" fill="${b}" opacity="0.35"/>`,
    "light",
    "dim"
  ],
  star: [(a) => `<polygon points="${star5(44, 18)}" fill="${a}"/>`, "accent2", "light"],
  cloud: [cloudBody, "light", "dim"],
  rain: [
    (a, b) =>
      `<g transform="translate(0 -14) scale(0.8)">${cloudBody(a, b)}</g>${[-24, -6, 12, 30].map((x, k) => `<line x1="${x + 6}" y1="${14 + (k % 2) * 6}" x2="${x}" y2="${30 + (k % 2) * 6}" stroke="${b}" stroke-width="5" stroke-linecap="round"/>`).join("")}`,
    "light",
    "accent"
  ],
  wind: [
    (a) =>
      `<path d="M-44 -14 H18 C34 -14 34 -34 20 -34" fill="none" stroke="${a}" stroke-width="6" stroke-linecap="round"/><path d="M-44 4 H34 C52 4 52 -18 36 -18" fill="none" stroke="${a}" stroke-width="6" stroke-linecap="round"/><path d="M-44 22 H8 C22 22 22 40 10 40" fill="none" stroke="${a}" stroke-width="6" stroke-linecap="round"/>`,
    "light",
    "dim"
  ],
  bolt: [(a) => `<polygon points="12 -46 -24 6 -4 6 -12 46 24 -8 4 -8 12 -46" fill="${a}"/>`, "accent2", "light"],
  drop: [
    (a, b) =>
      `<path d="M0 -44 C14 -22 26 -6 26 10 A26 26 0 0 1 -26 10 C-26 -6 -14 -22 0 -44 Z" fill="${a}"/><ellipse cx="-9" cy="12" rx="5" ry="9" fill="${b}" opacity="0.45"/>`,
    "accent",
    "light"
  ],
  flame: [
    (a, b) =>
      `<path d="M0 -46 C10 -26 30 -14 30 8 A30 30 0 0 1 -30 8 C-30 -6 -20 -14 -14 -26 C-10 -16 -6 -14 -2 -14 C-4 -26 -2 -36 0 -46 Z" fill="${a}"/><path d="M0 -8 C6 2 14 8 14 20 A14 14 0 0 1 -14 20 C-14 10 -6 6 0 -8 Z" fill="${b}"/>`,
    "bad",
    "accent2"
  ],
  wave: [
    (a, b) =>
      `<path d="M-50 8 Q-37 -8 -25 8 T0 8 T25 8 T50 8 L50 40 L-50 40 Z" fill="${a}"/><path d="M-50 -4 Q-37 -18 -25 -4 T0 -4 T25 -4 T50 -4" fill="none" stroke="${b}" stroke-width="4" stroke-linecap="round"/>`,
    "accent",
    "light"
  ],
  mountain: [
    (a, b) =>
      `<polygon points="-50 40 -15 -26 5 4 20 -16 50 40" fill="${a}"/><polygon points="-15 -26 -27 -6 -17 -11 -9 -4" fill="${b}"/><polygon points="20 -16 12 -2 20 -6 27 0" fill="${b}"/>`,
    "dim",
    "light"
  ],
  volcano: [
    (a, b) =>
      `<polygon points="-50 40 -15 -18 15 -18 50 40" fill="${a}"/><ellipse cx="0" cy="-18" rx="15" ry="4" fill="${b}"/><polygon points="-6 -16 -2 14 3 -4 6 -16" fill="${b}" opacity="0.9"/><circle cx="-8" cy="-32" r="7" fill="${a}" opacity="0.5"/><circle cx="6" cy="-42" r="9" fill="${a}" opacity="0.4"/>`,
    "dim",
    "bad"
  ],
  tree: [
    (a, b) =>
      `<rect x="-5" y="8" width="10" height="32" fill="${b}"/><circle cx="0" cy="-12" r="26" fill="${a}"/><circle cx="-17" cy="6" r="17" fill="${a}"/><circle cx="17" cy="6" r="17" fill="${a}"/>`,
    "good",
    "#7a4b2a"
  ],
  leaf: [
    (a, b) =>
      `<path d="M-34 30 C-34 -20 10 -44 40 -40 C44 -4 20 40 -34 30 Z" fill="${a}"/><path d="M-30 28 L24 -24" fill="none" stroke="${b}" stroke-width="3"/>`,
    "good",
    "dark"
  ],
  bird: [
    (a) =>
      `<path d="M-34 4 Q-17 -22 0 2 Q17 -22 34 4" fill="none" stroke="${a}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,
    "light",
    "dim"
  ],
  fish: [
    (a, b) =>
      `<ellipse cx="-4" cy="0" rx="32" ry="19" fill="${a}"/><polygon points="24 0 46 -18 46 18" fill="${a}"/><circle cx="-18" cy="-4" r="4" fill="${b}"/>`,
    "accent",
    "dark"
  ],
  house: [
    (a, b) =>
      `<rect x="-30" y="-2" width="60" height="42" fill="${a}"/><polygon points="-38 0 0 -34 38 0" fill="${b}"/><rect x="-7" y="16" width="14" height="24" fill="#06120f"/><rect x="13" y="8" width="12" height="12" fill="light"/>`,
    "light",
    "bad"
  ],
  building: [
    (a, b) =>
      `<rect x="-22" y="-44" width="44" height="86" fill="${a}"/>${[-30, -14, 2, 18].map((y) => `<rect x="-14" y="${y}" width="8" height="8" fill="${b}"/><rect x="6" y="${y}" width="8" height="8" fill="${b}"/>`).join("")}`,
    "dim",
    "accent2"
  ],
  factory: [
    (a, b) =>
      `<rect x="-42" y="-2" width="84" height="42" fill="${a}"/><rect x="22" y="-40" width="14" height="40" fill="${a}"/><polygon points="-42 -2 -42 -20 -20 -2 -20 -20 2 -2 2 -20 24 -2" fill="${a}"/><circle cx="29" cy="-46" r="7" fill="${b}" opacity="0.6"/><circle cx="38" cy="-56" r="5" fill="${b}" opacity="0.4"/><rect x="-32" y="14" width="10" height="10" fill="${b}"/><rect x="-14" y="14" width="10" height="10" fill="${b}"/><rect x="4" y="14" width="10" height="10" fill="${b}"/>`,
    "dim",
    "light"
  ],
  car: [
    (a, b) =>
      `<rect x="-44" y="0" width="88" height="24" rx="8" fill="${a}"/><polygon points="-26 0 -18 -18 14 -18 28 0" fill="${a}"/><polygon points="-20 -3 -15 -14 -2 -14 -2 -3" fill="${b}"/><polygon points="3 -3 3 -14 12 -14 22 -3" fill="${b}"/><circle cx="-24" cy="26" r="10" fill="#06120f"/><circle cx="24" cy="26" r="10" fill="#06120f"/><circle cx="-24" cy="26" r="4" fill="${b}"/><circle cx="24" cy="26" r="4" fill="${b}"/>`,
    "accent",
    "light"
  ],
  ship: [
    (a, b) =>
      `<polygon points="-46 6 46 6 32 32 -32 32" fill="${a}"/><rect x="-14" y="-12" width="28" height="18" fill="${b}"/><rect x="-6" y="-26" width="12" height="14" fill="${b}"/><rect x="-5" y="-40" width="3" height="14" fill="${a}"/>`,
    "bad",
    "light"
  ],
  plane: [
    (a, b) =>
      `<ellipse cx="0" cy="0" rx="42" ry="8" fill="${a}"/><polygon points="-8 0 -26 -30 -14 -30 8 0" fill="${a}"/><polygon points="-8 0 -26 30 -14 30 8 0" fill="${a}"/><polygon points="-38 0 -46 -16 -38 -16 -28 0" fill="${a}"/><circle cx="28" cy="-1" r="3" fill="${b}"/>`,
    "light",
    "accent"
  ],
  turbine: [
    (a, b) =>
      `<polygon points="-3 46 3 46 2 -4 -2 -4" fill="${a}"/><g transform="translate(0 -6)">${[0, 120, 240].map((r) => `<g transform="rotate(${r})"><polygon points="-3 0 3 0 1 -40 -1 -40" fill="${a}"/></g>`).join("")}<circle r="5" fill="${b}"/></g>`,
    "light",
    "accent"
  ],
  panel: [
    (a, b) =>
      `<polygon points="-40 20 -24 -20 40 -20 24 20" fill="${a}"/><line x1="-32" y1="0" x2="32" y2="0" stroke="${b}" stroke-width="2"/><line x1="-8" y1="-20" x2="-16" y2="20" stroke="${b}" stroke-width="2"/><line x1="16" y1="-20" x2="8" y2="20" stroke="${b}" stroke-width="2"/><line x1="0" y1="20" x2="0" y2="42" stroke="${b}" stroke-width="5"/>`,
    "#1d4e89",
    "light"
  ],
  person: [
    (a) =>
      `<circle cx="0" cy="-30" r="11" fill="${a}"/><path d="M-18 44 L-18 -4 Q-18 -16 0 -16 Q18 -16 18 -4 L18 44 Z" fill="${a}"/>`,
    "light",
    "dim"
  ],
  heart: [
    (a) =>
      `<path d="M0 40 C-50 8 -40 -34 -18 -34 C-8 -34 0 -26 0 -20 C0 -26 8 -34 18 -34 C40 -34 50 8 0 40 Z" fill="${a}"/>`,
    "bad",
    "light"
  ],
  shield: [
    (a, b) =>
      `<path d="M0 -44 L36 -30 L36 4 Q36 30 0 46 Q-36 30 -36 4 L-36 -30 Z" fill="${a}"/><polyline points="-14 2 -4 12 16 -12" fill="none" stroke="${b}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
    "accent",
    "light"
  ],
  check: [
    (a, b) =>
      `<circle r="40" fill="${a}"/><polyline points="-18 2 -6 14 20 -14" fill="none" stroke="${b}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`,
    "good",
    "light"
  ],
  alert: [
    (a, b) =>
      `<polygon points="0 -42 44 36 -44 36" fill="${a}"/><rect x="-4" y="-14" width="8" height="30" rx="3" fill="${b}"/><circle cx="0" cy="27" r="5" fill="${b}"/>`,
    "bad",
    "light"
  ],
  bulb: [
    (a, b) =>
      `<circle cx="0" cy="-12" r="26" fill="${a}"/><rect x="-12" y="14" width="24" height="8" fill="${b}"/><rect x="-9" y="24" width="18" height="8" fill="${b}"/>${rays(6, 34, 44, a, 4).replace(/<line /g, '<line transform="translate(0 -12)" ')}`,
    "accent2",
    "dim"
  ],
  gear: [
    (a, b) =>
      `<circle r="26" fill="${a}"/>${Array.from({ length: 8 }, (_, k) => `<g transform="rotate(${k * 45})"><rect x="-6" y="-42" width="12" height="16" fill="${a}"/></g>`).join("")}<circle r="10" fill="${b}"/>`,
    "dim",
    "dark"
  ],
  coin: [
    (a, b) =>
      `<circle r="40" fill="${a}"/><circle r="31" fill="none" stroke="${b}" stroke-width="4"/><rect x="-4" y="-18" width="8" height="36" rx="3" fill="${b}"/>`,
    "accent2",
    "dark"
  ],
  "bars-up": [
    (a, b) =>
      `<rect x="-40" y="14" width="18" height="26" fill="${a}"/><rect x="-14" y="-4" width="18" height="44" fill="${a}"/><rect x="12" y="-24" width="18" height="64" fill="${b}"/>`,
    "dim",
    "good"
  ],
  "bars-down": [
    (a, b) =>
      `<rect x="-40" y="-24" width="18" height="64" fill="${a}"/><rect x="-14" y="-4" width="18" height="44" fill="${a}"/><rect x="12" y="14" width="18" height="26" fill="${b}"/>`,
    "dim",
    "bad"
  ],
  "trend-up": [
    (a, b) =>
      `<polyline points="-42 30 -16 4 2 18 34 -24" fill="none" stroke="${a}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><polygon points="38 -40 48 -12 20 -18" fill="${b}"/>`,
    "good",
    "good"
  ],
  "trend-down": [
    (a, b) =>
      `<g transform="scale(1 -1)"><polyline points="-42 30 -16 4 2 18 34 -24" fill="none" stroke="${a}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><polygon points="38 -40 48 -12 20 -18" fill="${b}"/></g>`,
    "bad",
    "bad"
  ],
  "arrow-up": [
    (a) => `<polygon points="0 -44 30 -8 12 -8 12 44 -12 44 -12 -8 -30 -8" fill="${a}"/>`,
    "accent",
    "light"
  ],
  "arrow-down": [
    (a) =>
      `<g transform="rotate(180)"><polygon points="0 -44 30 -8 12 -8 12 44 -12 44 -12 -8 -30 -8" fill="${a}"/></g>`,
    "bad",
    "light"
  ],
  "arrow-right": [
    (a) => `<g transform="rotate(90)"><polygon points="0 -44 30 -8 12 -8 12 44 -12 44 -12 -8 -30 -8" fill="${a}"/></g>`,
    "accent",
    "light"
  ],
  "arrow-left": [
    (a) =>
      `<g transform="rotate(-90)"><polygon points="0 -44 30 -8 12 -8 12 44 -12 44 -12 -8 -30 -8" fill="${a}"/></g>`,
    "accent",
    "light"
  ],
  magnifier: [
    (a, b) =>
      `<circle cx="-8" cy="-8" r="26" fill="${b}" fill-opacity="0.25" stroke="${a}" stroke-width="8"/><line x1="12" y1="12" x2="40" y2="40" stroke="${a}" stroke-width="10" stroke-linecap="round"/>`,
    "light",
    "accent"
  ],
  globe: [
    (a, b) =>
      `<circle r="40" fill="${a}"/><ellipse rx="16" ry="40" fill="none" stroke="${b}" stroke-width="2.5"/><line x1="-40" y1="0" x2="40" y2="0" stroke="${b}" stroke-width="2.5"/><path d="M-34 -20 Q0 -10 34 -20" fill="none" stroke="${b}" stroke-width="2.5"/><path d="M-34 20 Q0 10 34 20" fill="none" stroke="${b}" stroke-width="2.5"/>`,
    "accent",
    "light"
  ],
  pin: [
    (a, b) =>
      `<path d="M0 46 C-26 14 -30 -4 -30 -14 A30 30 0 0 1 30 -14 C30 -4 26 14 0 46 Z" fill="${a}"/><circle cx="0" cy="-14" r="11" fill="${b}"/>`,
    "bad",
    "light"
  ],
  clock: [
    (a, b) =>
      `<circle r="40" fill="${a}"/><circle r="33" fill="${b}"/><line x1="0" y1="0" x2="0" y2="-22" stroke="#06120f" stroke-width="5" stroke-linecap="round"/><line x1="0" y1="0" x2="15" y2="8" stroke="#06120f" stroke-width="5" stroke-linecap="round"/>`,
    "accent",
    "light"
  ],
  book: [
    (a, b) =>
      `<rect x="-40" y="-30" width="38" height="60" rx="3" fill="${a}"/><rect x="2" y="-30" width="38" height="60" rx="3" fill="${b}"/>`,
    "accent",
    "light"
  ],
  phone: [
    (a, b) =>
      `<rect x="-22" y="-44" width="44" height="88" rx="8" fill="${a}"/><rect x="-17" y="-36" width="34" height="66" rx="3" fill="${b}"/><circle cx="0" cy="37" r="3" fill="${b}"/>`,
    "dark",
    "accent"
  ],
  tv: [
    (a, b) =>
      `<rect x="-42" y="-30" width="84" height="58" rx="6" fill="${a}"/><rect x="-36" y="-24" width="72" height="46" fill="${b}"/><rect x="-14" y="30" width="28" height="6" fill="${a}"/>`,
    "dim",
    "accent"
  ]
};

const TOKEN = /^(?:accent2|accent|good|bad|dim|light|dark|#[0-9a-fA-F]{3,8})$/;
const num = (v: string | undefined, d: number, lo: number, hi: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
const attr = (tag: string, name: string): string | undefined =>
  new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i")
    .exec(tag)
    ?.slice(1)
    .find((x) => x !== undefined);

/** Sustituye cada `<shape …/>` por su geometría verificada. Una forma desconocida se elimina (la comprobación posterior pedirá más contenido). */
export function expandShapes(raw: string): { svg: string; used: number; unknown: string[] } {
  let used = 0;
  const unknown: string[] = [];
  const svg = raw.replace(/<shape\b[^>]*?\/?>(?:\s*<\/shape>)?/gi, (tag) => {
    const kind = (attr(tag, "kind") ?? "").trim().toLowerCase() as ShapeKind;
    const def = SHAPES[kind];
    if (!def) {
      unknown.push(kind || "(sin kind)");
      return "";
    }
    used++;
    const a = attr(tag, "fill");
    const b = attr(tag, "fill2");
    const c1 = a && TOKEN.test(a) ? a : def[1];
    const c2 = b && TOKEN.test(b) ? b : def[2];
    const s = num(attr(tag, "size"), 80, 8, 400) / 100;
    // la forma cabe ENTERA en el lienzo (nada recortado en el borde de la tarjeta): su centro se acota a media caja
    const half = Math.min(200, s * 52);
    const x = num(attr(tag, "x"), 200, half, 400 - half);
    const y = num(attr(tag, "y"), 200, half, 400 - half);
    const rot = num(attr(tag, "rotate"), 0, -360, 360);
    const flip = (attr(tag, "flip") ?? "").toLowerCase() === "x" ? -1 : 1;
    const anim = attr(tag, "data-anim");
    const delay = attr(tag, "data-delay");
    const at = attr(tag, "data-at");
    const tr = `translate(${f(x)} ${f(y)})${rot ? ` rotate(${f(rot)})` : ""} scale(${f(s * flip)} ${f(s)})`;
    const op = attr(tag, "opacity");
    return `<g transform="${tr}"${anim ? ` data-anim="${anim.replace(/[^a-z\- ]/g, "")}"` : ""}${delay ? ` data-delay="${delay.replace(/[^\d.]/g, "")}"` : ""}${at && /^[\p{L}]{3,24}$/u.test(at) ? ` data-at="${at}"` : ""}${op && /^(?:0|1|0?\.\d{1,3})$/.test(op) ? ` opacity="${op}"` : ""}>${def[0](c1, c2)}</g>`;
  });
  return { svg, used, unknown };
}
