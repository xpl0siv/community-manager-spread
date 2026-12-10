import { iconAsset, iconFacing } from "@cms/icons";
import type { Mood, Pal, TransitionName } from "./design.js";
import { seeded } from "./design.js";
import { esc } from "./util.js";

export type Layout =
  | "hero"
  | "travel"
  | "duo"
  | "crowd"
  | "rise"
  | "fall"
  | "place"
  | "stat"
  | "compare"
  | "steps"
  | "quote"
  | "headline"
  | "orbit"
  | "alert"
  | "chart"
  | "score"
  | "indic"
  | "quake"
  | "map"
  | "concept"
  | "local"
  | "person"
  | "rank"
  | "table"
  | "round"
  | "moves"
  | "crests"
  | "venue"
  | "recap"
  | "preview"
  | "fact"
  | "code"
  | "flow"
  // arte dibujado por el LLM (solo HyperFrames; se sanea en ./art.ts)
  | "art"
  // internas del director de escenas (cierre del vídeo): la IA no puede pedirlas
  | "summary"
  | "cta"
  | "databars"
  | "change";
export interface PlannedItem {
  label: string;
  icon?: string;
  value?: string;
  unit?: string;
}
/** Serie de precios REAL (de @cms/market) para la escena «chart». Solo la dibuja el motor nativo. */
export interface ChartSeries {
  ticker: string;
  name: string;
  currency: string;
  proxy?: string;
  /** Marca junto al ticker: icono del catálogo de iconos o glifo corto. */
  mark?: { icon?: string; glyph?: string };
  /** Pie de la escena; si falta se usa «Datos: fuente · moneda · cierre fecha». */
  caption?: string;
  /** Decimales y sufijo del valor (p. ej. 1 decimal y «M» para millones). */
  decimals?: number;
  unitLabel?: string;
  /** Texto del chip de variación (p. ej. «▲ +0,88 pp» para un tipo de interés); si falta, el cambio porcentual. */
  changeLabel?: string;
  /** Contraste del último cierre con una segunda fuente (solo informativo; no se dibuja). */
  crossCheck?: "ok" | "unavailable";
  source: string;
  points: number[];
  dates: string[];
  first: number;
  last: number;
  changePct: number;
  high: number;
  low: number;
  asOf: string;
}
/** Marcador REAL de un partido terminado (de @cms/sports). Solo lo dibuja el motor nativo. */
export interface ScoreData {
  league: string;
  date: string;
  status: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  source: string;
  homeBadgePath?: string;
  awayBadgePath?: string;
  /** Color de cada club: fondo del escudo cuando no hay imagen. */
  homeColor?: string;
  awayColor?: string;
}
/** Comparación REAL de un indicador económico/social (de @cms/indicators). Solo la dibuja el motor nativo. */
export interface IndicatorScene {
  label: string;
  unit: string;
  country: string;
  period: string;
  source: string;
  note?: string;
  rows: { label: string; value: number; main: boolean }[];
}
/** Terremoto REAL (de @cms/quakes) con el contorno del mundo (`landPath`, en grados: x = lon + 180, y = 90 − lat). Solo motor nativo. */
export interface QuakeScene {
  mag: number;
  place: string;
  lat: number;
  lon: number;
  depthKm: number;
  time: string;
  source: string;
  others: { lat: number; lon: number; mag: number }[];
  landPath: string;
}
/** Mapa de localización de un lugar que la noticia nombra (ciudad, región o país). `label` es el literal del texto. Solo motor nativo. */
export interface MapScene {
  label: string;
  lat: number;
  lon: number;
  /** Anchura de la ventana en grados de longitud. */
  span: number;
  kind: "city" | "region" | "country";
  /** Otros lugares nombrados en el mismo texto (con su rótulo literal): se enmarcan todos y cada uno lleva su chincheta. */
  pins?: { label: string; lat: number; lon: number }[];
  source: string;
  landPath: string;
}
/** Tiempo o calidad del aire REAL de una ciudad (de @cms/local). Solo motor nativo. */
export interface LocalScene {
  kind: "weather" | "air";
  place: string;
  region?: string;
  time: string;
  source: string;
  weather?: {
    temp: number;
    wind: number;
    label: string;
    icon: string;
    days: { date: string; max: number; min: number; rain: number; label: string; icon: string }[];
  };
  air?: { aqi: number; pm25?: number; pm10?: number; level: { key: string; label: string } };
}
/** Portada REAL de Hacker News (de @cms/tech) con la historia de la noticia resaltada. Solo motor nativo. */
export interface RankScene {
  asOf: string;
  source: string;
  rows: { rank: number; title: string; points: number; comments: number; main: boolean }[];
}
/** Clasificación REAL de una liga (de @cms/sports) con el club de la noticia resaltado. Solo motor nativo. */
export interface TableScene {
  league: string;
  season: string;
  asOf: string;
  source: string;
  /** Cabeceras si no son PJ / DG / PTS (baloncesto: PJ / D / V). */
  heads?: [string, string, string];
  rows: {
    pos: number;
    team: string;
    played: number;
    gd: number;
    pts: number;
    /** Texto de la columna central en lugar de la diferencia con signo (baloncesto: derrotas). */
    mid?: string;
    badgePath?: string;
    main: boolean;
  }[];
}
/** Jornada REAL de una liga (de @cms/sports): resultados con escudos o, si está por jugar, los emparejamientos. Solo motor nativo. */
export interface RoundScene {
  league: string;
  season: string;
  round: number;
  kind: "results" | "fixtures";
  source: string;
  matches: {
    home: string;
    away: string;
    homeScore?: number;
    awayScore?: number;
    date: string;
    homeBadgePath?: string;
    awayBadgePath?: string;
    main: boolean;
  }[];
}
/** Resumen de partidos de la jornada con la cronología real (goles, penaltis, rojas) o los máximos anotadores. Solo motor nativo. */
export interface RecapScene {
  league: string;
  source: string;
  matches: {
    home: string;
    away: string;
    homeScore: number;
    awayScore: number;
    homeBadgePath?: string;
    awayBadgePath?: string;
    events: { minute: string; kind: "goal" | "pen" | "own" | "red"; team: "home" | "away"; who: string }[];
    leaders?: string;
    main: boolean;
  }[];
}
/** Estimación PROPIA de probabilidades de los próximos partidos (no son cuotas; el método se muestra en pantalla). Solo motor nativo. */
export interface PreviewScene {
  league: string;
  method: string;
  source: string;
  matches: {
    home: string;
    away: string;
    date: string;
    homeBadgePath?: string;
    awayBadgePath?: string;
    pHome: number;
    pDraw?: number;
    pAway: number;
    xgHome?: number;
    xgAway?: number;
    main: boolean;
  }[];
}
/** Ascensos y descensos REALES de una liga (de @cms/sports): quién sube y quién baja con sus escudos. Solo motor nativo. */
export interface MovesScene {
  league: string;
  season: string;
  prevSeason: string;
  stay: number;
  source: string;
  promoted: { name: string; badgePath?: string }[];
  relegated: { name: string; badgePath?: string }[];
}
/** Escudos de los equipos de los que habla la noticia (≥ 3), con su nombre. Solo motor nativo. */
export interface CrestsScene {
  title: string;
  source: string;
  teams: { name: string; badgePath?: string }[];
}
/** Trazado real de un circuito de F1 o esquema de una pista/campo con medidas reglamentarias. Solo motor nativo. */
export interface VenueScene {
  kind: "circuit" | "football" | "basketball" | "tennis";
  title: string;
  subtitle?: string;
  source: string;
  track?: [number, number][];
  aspect?: number;
}
/** Tarjeta «dato contrastado» con el resumen literal de Wikipedia (de @cms/facts). Solo motor nativo. */
export interface FactScene {
  title: string;
  description?: string;
  summary: string;
  /** Dirección de la página (se muestra sin «https://»). */
  url: string;
  source: string;
}
/** Ficha de una persona pública (cargo y partido) con datos REALES de Wikidata. Sin foto. Solo motor nativo. */
export interface PersonScene {
  qid: string;
  name: string;
  description?: string;
  office?: { label: string; sinceYear?: number; current: boolean };
  party?: string;
  /** Rótulos de la tarjeta principal cuando no es un cargo (p. ej. «ÚLTIMO ÁLBUM» / «Año»); por defecto CARGO ACTUAL / ÚLTIMO CARGO / Desde. */
  kicker?: string;
  sinceLabel?: string;
  /** Icono del catálogo para la placa (por defecto un perfil de persona). */
  icon?: string;
  source: string;
}
export interface PlannedScene {
  layout: Layout;
  /** Arte SVG ya saneado (layout «art», solo HyperFrames). */
  art?: import("./art.js").ArtResult;
  chart?: ChartSeries;
  score?: ScoreData;
  indicator?: IndicatorScene;
  quake?: QuakeScene;
  /** Concepto de bolsa ilustrado (id del registro y rótulo literal del texto). Solo motor nativo. */
  concept?: {
    kind: string;
    label: string;
    beats?: { lines: number; ring: number };
    /** Velas reales del «ejemplo real» del tutorial (solo se usan en los conceptos que se calculan de los precios). */
    real?: import("./concepts.js").RealCandles;
    /** Guion visual: instante (s) de cada elemento según la voz. */
    steps?: import("./concepts.js").ConceptSteps;
  };
  map?: MapScene;
  local?: LocalScene;
  person?: PersonScene;
  rank?: RankScene;
  table?: TableScene;
  round?: RoundScene;
  moves?: MovesScene;
  crests?: CrestsScene;
  venue?: VenueScene;
  recap?: RecapScene;
  /** Clip ilustrativo (GIF corto en bucle) que sustituye al icono de una escena «hero». */
  /** Clip de vídeo genérico: sustituye al icono de una escena de solo icono durante toda la escena. */
  clip?: { path: string; width: number; height: number };
  /** Clips anclados a un concepto: cada uno se superpone solo en su tramo `win` (segundos absolutos, la frase que lo dice); sin solaparse. */
  overlays?: { path: string; width: number; height: number; win: [number, number] }[];
  preview?: PreviewScene;
  fact?: FactScene;
  /** Ventana de editor con un ejemplo del catálogo cerrado de ./code.ts (solo motor nativo). */
  code?: import("./code.js").CodeScene;
  /** Esquema animado de un concepto de tecnología (petición cliente → servidor → base de datos, CI/CD…), del catálogo cerrado de ./techflow.ts. */
  flow?: import("./techflow.js").FlowScene;
  icons: string[];
  keyword?: string;
  text?: string;
  by?: string;
  value?: number;
  unit?: string;
  label?: string;
  /** Equivalente absoluto entendible de la cifra (p. ej. «≈ 27 M de personas»). */
  context?: string;
  /** Valor de partida de un cambio «de X a Y» (el final es `value`). */
  from?: number;
  /** Segundo, dentro de la escena, en que arranca la animación del segundo valor. */
  delay?: number;
  items?: PlannedItem[];
  /** Cambios de la voz dentro de una escena larga: frase corta literal que aparece cuando la voz llega a ella (evita escenas quietas). */
  beats?: { t: number; text: string }[];
  start: number;
  end: number;
}
export interface SceneBuildInput {
  scenes: PlannedScene[];
  stage: { w: number; h: number };
  pal: Pal;
  mood: Mood;
  transition: TransitionName;
  lang: string;
}
export interface SceneBuild {
  html: string;
  anim: string;
  icons: string[];
}

const r3 = (n: number) => +n.toFixed(3);
const js = (o: object) => JSON.stringify(o);
const num = (s?: string) => {
  const m = s?.match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : undefined;
};

/** Estado de construcción de UNA escena (HTML + líneas de animación GSAP). */
class Ctx {
  readonly body: string[] = [];
  readonly a: string[] = [];
  constructor(
    readonly id: string,
    readonly t0: number,
    readonly d: number,
    readonly W: number,
    readonly H: number,
    readonly S: number,
    readonly wide: boolean,
    readonly pal: Pal,
    readonly mood: Mood,
    readonly lang: string,
    readonly used: Set<string>,
    readonly n: number
  ) {}
  e(name: string) {
    return `${this.id}_${name}`;
  }
  /** instante absoluto = inicio de la escena + desplazamiento (escalado por el ánimo) */
  at(x: number) {
    return r3(this.t0 + x * this.mood.speed);
  }
  du(x: number) {
    return r3(x * this.mood.speed);
  }
  fs(f: number) {
    return Math.round(this.S * f);
  }
  px(v: number) {
    return `${Math.round(v)}px`;
  }
  from(name: string, from: object, to: object, at: number) {
    this.a.push(`tl.fromTo("#${this.e(name)}", ${js(from)}, ${js(to)}, ${this.at(at)});`);
  }
  to(name: string, to: object, at: number) {
    this.a.push(`tl.to("#${this.e(name)}", ${js(to)}, ${this.at(at)});`);
  }
  raw(line: string) {
    this.a.push(line);
  }
  icon(key: string, cls = ""): string {
    this.used.add(key);
    const a = iconAsset(key);
    return a.style === "pro"
      ? `<svg class="ic ${cls}" viewBox="${a.viewBox}" aria-hidden="true"><use href="#i-${a.key}"/></svg>`
      : `<img class="ic ${cls}" src="assets/icons/emoji-${a.key}.svg" alt="">`;
  }
  /** movimiento de reposo: sube y baja mientras dure la escena */
  idle(name: string, from: number, amp: number, per: number) {
    const rep = Math.floor((this.d - from * this.mood.speed) / (per * this.mood.speed)) - 1;
    if (rep >= 1)
      this.to(
        name,
        { y: -amp * this.mood.amp, duration: this.du(per), ease: "sine.inOut", yoyo: true, repeat: rep },
        from
      );
  }
  /** placa de cristal con un icono dentro (o con texto) */
  plate(name: string, cx: number, cy: number, size: number, inner: string, cls = "", entrance = 0.1) {
    this.body.push(
      `<div id="${this.e(name)}" class="plate ${cls}" style="left:${this.px(cx - size / 2)};top:${this.px(cy - size / 2)};width:${this.px(size)};height:${this.px(size)}"><div class="plate-in">${inner}</div><div id="${this.e(name)}s" class="shine"></div></div>`
    );
    this.from(
      name,
      { scale: 0.35, rotation: -10, opacity: 0 },
      { scale: 1, rotation: 0, opacity: 1, duration: this.du(0.6), ease: this.mood.pop },
      entrance
    );
    this.from(
      `${name}s`,
      { xPercent: -200 },
      { xPercent: 420, duration: this.du(0.9), ease: "power2.inOut" },
      entrance + 0.45
    );
  }
  /** icono sin placa (grande, con resplandor) */
  bare(name: string, cx: number, cy: number, size: number, key: string, cls = "", bottomAnchor = false, flip = false) {
    this.body.push(
      `<div id="${this.e(name)}" class="bare" style="left:${this.px(cx - size / 2)};top:${this.px(bottomAnchor ? cy - size : cy - size / 2)};width:${this.px(size)};height:${this.px(size)}"><div class="bare-in"${flip ? ' style="transform:scaleX(-1)"' : ""}>${this.icon(key, cls)}</div></div>`
    );
  }
  chip(text: string, big = false) {
    this.body.push(
      `<div class="kwwrap${big ? " big" : ""}"><div id="${this.e("k")}" class="kw">${esc(text)}</div></div>`
    );
    this.from("k", { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: this.du(0.42), ease: this.mood.ease }, 0.55);
  }
  /** texto revelado palabra a palabra (máscara con subida) */
  words(name: string, text: string, cls: string, at: number, stagger = 0.07) {
    const ws = text.split(/\s+/).filter(Boolean);
    this.body.push(
      `<div id="${this.e(name)}" class="${cls}">${ws.map((w, k) => `<span class="wm"><span id="${this.e(`${name}${k}`)}" class="wd">${esc(w)}</span></span>`).join(" ")}</div>`
    );
    ws.forEach((_, k) =>
      this.from(
        `${name}${k}`,
        { y: "115%", opacity: 0 },
        { y: "0%", opacity: 1, duration: this.du(0.5), ease: this.mood.ease },
        at + k * stagger
      )
    );
    return ws.length;
  }
  particles(count: number, seed: number) {
    const rnd = seeded(seed);
    for (let k = 0; k < count; k++) {
      const x = rnd() * this.W,
        y = this.H * (0.15 + rnd() * 0.7),
        s = this.S * (0.012 + rnd() * 0.014);
      this.body.push(
        `<div id="${this.e(`p${k}`)}" class="dot2" style="left:${this.px(x)};top:${this.px(y)};width:${this.px(s)};height:${this.px(s)}"></div>`
      );
      const at = 0.3 + rnd() * 0.8,
        drift = this.S * (0.05 + rnd() * 0.08),
        total = Math.max(1.2, this.d / this.mood.speed - at);
      this.from(`p${k}`, { y: 0 }, { y: -drift, duration: this.du(total), ease: "sine.out" }, at);
      this.from(`p${k}`, { opacity: 0 }, { opacity: 0.7, duration: this.du(0.4), ease: "none" }, at);
      this.to(`p${k}`, { opacity: 0, duration: this.du(0.5) }, Math.max(at + 0.6, this.d / this.mood.speed - 0.8));
    }
  }
}

/** Entrada y salida de cada escena según la transición elegida. */
function transitionLines(
  id: string,
  t0: number,
  d: number,
  last: boolean,
  tr: TransitionName,
  W: number,
  mood: Mood
): string[] {
  const sel = `#${id}`,
    out: string[] = [];
  const dIn = r3(0.45 * mood.speed),
    tOut = r3(t0 + d - 0.3);
  switch (tr) {
    case "push":
      out.push(
        `tl.fromTo("${sel}", { opacity: 0, x: ${Math.round(W * 0.1)} }, { opacity: 1, x: 0, duration: ${dIn}, ease: "${mood.ease}" }, ${t0});`
      );
      if (!last)
        out.push(
          `tl.to("${sel}", { opacity: 0, x: ${-Math.round(W * 0.08)}, duration: 0.3, ease: "power2.in" }, ${tOut});`
        );
      break;
    case "zoom":
      out.push(
        `tl.fromTo("${sel}", { opacity: 0, scale: 1.14 }, { opacity: 1, scale: 1, duration: ${dIn}, ease: "${mood.ease}" }, ${t0});`
      );
      if (!last) out.push(`tl.to("${sel}", { opacity: 0, scale: 0.92, duration: 0.3, ease: "power2.in" }, ${tOut});`);
      break;
    case "wipe":
      out.push(
        `tl.fromTo("${sel}", { clipPath: "inset(0% 100% 0% 0%)", opacity: 1 }, { clipPath: "inset(0% 0% 0% 0%)", duration: ${r3(0.5 * mood.speed)}, ease: "power3.inOut" }, ${t0});`
      );
      if (!last) out.push(`tl.to("${sel}", { opacity: 0, duration: 0.25, ease: "none" }, ${tOut});`);
      break;
    default:
      out.push(`tl.fromTo("${sel}", { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "none" }, ${t0});`);
      if (!last) out.push(`tl.to("${sel}", { opacity: 0, duration: 0.25, ease: "none" }, ${tOut});`);
  }
  return out;
}

/** Formatea `v` con los decimales de `like` (por defecto los suyos): el contador parte de «0,0» y acaba en el valor exacto. */
function fmtNumber(v: number, lang: string, like = v): string {
  const dec = Math.min(2, (String(like).split(".")[1] ?? "").length);
  return new Intl.NumberFormat(lang, { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v);
}

/** Genera el HTML y las animaciones GSAP de las escenas (coordenadas dentro del escenario). */
export function buildScenes(i: SceneBuildInput): SceneBuild {
  const { w: W, h: H } = i.stage;
  const wide = W > H * 1.4;
  const S = wide ? H * 1.1 : Math.min(W, H);
  const used = new Set<string>();
  const html: string[] = [];
  const anim: string[] = [];

  i.scenes.forEach((sc, n) => {
    const id = `sc${n}`;
    const t0 = sc.start,
      d = Math.max(1.2, sc.end - sc.start),
      last = n === i.scenes.length - 1;
    const c = new Ctx(id, t0, d, W, H, S, wide, i.pal, i.mood, i.lang, used, n);
    const K = sc.icons[0],
      K2 = sc.icons[1];
    const cx = W / 2;

    switch (sc.layout) {
      case "hero": {
        const ico = S * 0.5,
          cy = H * (wide ? 0.5 : 0.44);
        for (const [k, f, st] of [
          [0, 1.32, "solid"],
          [1, 1.68, "dashed"]
        ] as const) {
          c.body.push(
            `<div id="${c.e(`r${k}`)}" class="ring ${st}" style="left:${c.px(cx - (ico * f) / 2)};top:${c.px(cy - (ico * f) / 2)};width:${c.px(ico * f)};height:${c.px(ico * f)}"></div>`
          );
          c.from(
            `r${k}`,
            { scale: 0.6, opacity: 0 },
            { scale: 1, opacity: k ? 0.35 : 0.55, duration: c.du(0.8), ease: c.mood.ease },
            0.1 + k * 0.15
          );
          c.to(`r${k}`, { rotation: k ? -50 : 40, duration: c.d, ease: "none" }, 0);
        }
        c.particles(8, 11 + n);
        c.plate("p", cx, cy, ico, K ? c.icon(K) : "");
        c.idle("p", 0.9, 14, 1.1);
        break;
      }
      case "travel": {
        const size = S * 0.44,
          road = H * 0.76,
          face = K ? iconFacing(K) : "front";
        c.body.push(`<div id="${c.e("road")}" class="road" style="top:${c.px(road)};width:${c.px(W)}"></div>`);
        c.from(
          "road",
          { backgroundPosition: "0px 0px", opacity: 0 },
          { backgroundPosition: `${face === "front" ? 0 : -264}px 0px`, opacity: 0.55, duration: c.d, ease: "none" },
          0
        );
        if (K && face === "front") {
          c.body.push(
            `<div id="${c.e("glow")}" class="ground" style="left:${c.px(cx - size * 0.5)};top:${c.px(road - size * 0.06)};width:${c.px(size)};height:${c.px(size * 0.16)}"></div>`
          );
          c.from(
            "glow",
            { opacity: 0, scale: 0.4 },
            { opacity: 1, scale: 1, duration: c.du(0.9), ease: c.mood.ease },
            0.1
          );
          c.bare("m", cx, road + size * 0.04, size, K, "", true);
          c.from(
            "m",
            { scale: 0.22, y: -size * 0.1, opacity: 0 },
            { scale: 1, y: 0, opacity: 1, duration: c.du(1.2), ease: c.mood.ease },
            0.1
          );
          c.idle("m", 1.4, 8, 0.5);
        } else if (K) {
          for (let k = 0; k < 3; k++) {
            c.body.push(
              `<div id="${c.e(`l${k}`)}" class="speed" style="left:${c.px(W * 0.05)};top:${c.px(road - size * (0.2 + k * 0.22))};width:${c.px(size * (0.5 - k * 0.08))}"></div>`
            );
            c.from(
              `l${k}`,
              { x: -W * 0.1, opacity: 0 },
              { x: W * (0.28 + k * 0.03), opacity: 0.55, duration: c.du(1.4), ease: "power2.out" },
              0.15 + k * 0.1
            );
            c.to(`l${k}`, { opacity: 0, duration: c.du(0.4) }, 1.7 + k * 0.1);
          }
          c.bare("m", 0, road + size * 0.06, size, K, "", true, face === "left");
          const target = W * (K2 ? 0.46 : 0.54) - size / 2,
            run = Math.min(c.d - 0.5, 3.4);
          c.a.push(
            `tl.fromTo("#${c.e("m")}", { x: ${Math.round(-size * 1.3)} }, { x: ${Math.round(target)}, duration: ${r3(run)}, ease: "power2.out" }, ${c.at(0.1)});`
          );
          c.a.push(
            `tl.to("#${c.e("m")}", { y: -10, duration: 0.28, ease: "sine.inOut", yoyo: true, repeat: ${Math.max(1, Math.floor(run / 0.28) - 1)} }, ${c.at(0.1)});`
          );
        }
        if (K2) c.plate("p2", W * 0.82, road - size * 0.32, size * 0.6, c.icon(K2), "", 1.0);
        break;
      }
      case "duo": {
        const ico = S * 0.38,
          cy = H * 0.45,
          x0 = W * (wide ? 0.3 : 0.27),
          x1 = W * (wide ? 0.7 : 0.73);
        c.body.push(
          `<div id="${c.e("link")}" class="link" style="left:${c.px(x0 + ico / 2)};top:${c.px(cy - 2)};width:${c.px(x1 - x0 - ico)}"></div><div id="${c.e("pulse")}" class="dot2 big" style="left:${c.px(x0 + ico / 2)};top:${c.px(cy - S * 0.012)};width:${c.px(S * 0.024)};height:${c.px(S * 0.024)}"></div>`
        );
        c.from("link", { scaleX: 0 }, { scaleX: 1, duration: c.du(0.7), ease: "power2.inOut" }, 0.6);
        c.a.push(
          `tl.fromTo("#${c.e("pulse")}", { x: 0, opacity: 0 }, { x: ${Math.round(x1 - x0 - ico)}, opacity: 1, duration: ${c.du(1.2)}, ease: "power1.inOut", repeat: ${Math.max(0, Math.floor(c.d / 1.4) - 1)} }, ${c.at(1.0)});`
        );
        if (K) c.plate("p0", x0, cy, ico, c.icon(K), "", 0.1);
        c.plate("p1", x1, cy, ico, c.icon(K2 ?? K ?? "star"), "b", 0.45);
        c.idle("p0", 1.2, 10, 1.0);
        c.idle("p1", 1.5, 10, 1.0);
        break;
      }
      case "crowd": {
        const size = S * 0.23,
          rows = wide
            ? [
                { y: H * 0.32, n: 5 },
                { y: H * 0.7, n: 4 }
              ]
            : [
                { y: H * 0.3, n: 4 },
                { y: H * 0.6, n: 3 }
              ];
        let k = 0;
        for (const row of rows) {
          const gap = W / (row.n + 1);
          for (let m = 0; m < row.n; m++, k++) {
            c.bare(`c${k}`, gap * (m + 1), row.y, size, K ?? "user", k % 3 === 1 ? "cb" : k % 3 === 2 ? "cw" : "");
            c.from(
              `c${k}`,
              { scale: 0, opacity: 0, y: 30 },
              { scale: 1, opacity: 1, y: 0, duration: c.du(0.5), ease: c.mood.pop },
              0.08 + k * 0.11
            );
          }
        }
        for (let j = 0; j < k; j += 2) c.idle(`c${j}`, 1.2 + j * 0.05, 9, 0.9);
        break;
      }
      case "rise":
      case "fall": {
        const up = sc.layout === "rise",
          color = up ? i.pal.good : i.pal.bad;
        const ico = S * 0.4,
          ccx = W * 0.27,
          cy = H * 0.46,
          as = Math.min(W * 0.44, H * 0.7),
          ax = W * 0.52,
          ay = cy - as / 2;
        c.plate("p", ccx, cy, ico, K ? c.icon(K) : "", "", 0.1);
        c.idle("p", 1.2, 12, 1.1);
        const line = up ? "20,250 90,190 140,215 210,120 270,60" : "20,60 90,120 140,95 210,190 270,250";
        const head = up ? "292,30 236,44 284,92" : "292,280 236,266 284,218";
        c.body.push(
          `<svg class="arrow" style="left:${c.px(ax)};top:${c.px(ay)};width:${c.px(as)};height:${c.px(as)}" viewBox="0 0 300 300" aria-hidden="true">` +
            `<defs><linearGradient id="${c.e("g")}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${up ? 0.45 : 0.05}"/><stop offset="1" stop-color="${color}" stop-opacity="${up ? 0.02 : 0.45}"/></linearGradient></defs>` +
            [60, 120, 180, 240]
              .map(
                (y) =>
                  `<line x1="10" y1="${y}" x2="290" y2="${y}" stroke="#ffffff" stroke-opacity=".08" stroke-width="2"/>`
              )
              .join("") +
            `<polygon id="${c.e("area")}" points="${line} ${up ? "270,290 20,290" : "270,10 20,10"}" fill="url(#${c.e("g")})"/>` +
            `<polyline id="${c.e("pl")}" points="${line}" fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 1.2" stroke-dashoffset="1.1"/>` +
            `<polygon id="${c.e("hd")}" points="${head}" fill="${color}"/></svg>`
        );
        c.from("area", { opacity: 0 }, { opacity: 1, duration: c.du(0.8), ease: "none" }, 0.9);
        c.to("pl", { strokeDashoffset: 0, duration: c.du(0.9), ease: "power2.inOut" }, 0.45);
        c.from(
          "hd",
          { scale: 0, opacity: 0, transformOrigin: up ? "86% 28%" : "86% 72%" },
          { scale: 1, opacity: 1, duration: c.du(0.3), ease: "back.out(3)" },
          1.25
        );
        break;
      }
      case "place": {
        const cy = H * 0.6,
          pin = S * 0.3;
        c.body.push(`<div id="${c.e("g")}" class="grid"></div>`);
        for (let k = 0; k < 3; k++)
          c.body.push(
            `<div id="${c.e(`r${k}`)}" class="ripple" style="left:${c.px(cx - S * 0.25)};top:${c.px(cy - S * 0.25)};width:${c.px(S * 0.5)};height:${c.px(S * 0.5)}"></div>`
          );
        c.bare("m", cx, cy, pin, K ?? "pin", "cb", true);
        c.from("g", { opacity: 0 }, { opacity: 0.5, duration: c.du(0.6), ease: "none" }, 0);
        c.from("m", { y: -S * 0.7, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.9), ease: "bounce.out" }, 0.2);
        for (let k = 0; k < 3; k++) {
          const rep = Math.max(0, Math.floor((d - 1.1 - k * 0.45) / 1.5) - 1);
          c.a.push(
            `tl.fromTo("#${c.e(`r${k}`)}", { scale: 0.15, opacity: 0.8 }, { scale: 1.5, opacity: 0, duration: 1.5, ease: "power1.out", repeat: ${rep} }, ${c.at(1.0 + k * 0.45)});`
          );
        }
        if (K2 && K2 !== "pin") c.plate("p2", W * 0.82, cy - S * 0.1, S * 0.28, c.icon(K2), "b", 0.9);
        break;
      }
      case "stat": {
        const v = sc.value ?? 0,
          big = c.fs(wide ? 0.34 : 0.3);
        const cy = H * (K ? 0.5 : 0.46);
        if (K) c.plate("p", cx, H * 0.2, S * 0.2, c.icon(K), "", 0.05);
        c.body.push(
          `<div class="statbox" style="left:0;width:${c.px(W)};top:${c.px(cy - big * 0.6)}">` +
            `<div class="statrow"><span id="${c.e("n")}" class="statnum" style="font-size:${big}px">${esc(fmtNumber(0, i.lang, v))}</span>${sc.unit ? `<span id="${c.e("u")}" class="statunit" style="font-size:${Math.round(big * 0.34)}px">${esc(sc.unit)}</span>` : ""}</div>` +
            `${sc.label ? `<div id="${c.e("l")}" class="statlabel" style="font-size:${c.fs(0.07)}px">${esc(sc.label)}</div>` : ""}` +
            `<div id="${c.e("bar")}" class="statbar" style="width:${c.px(W * 0.5)}"></div></div>`
        );
        c.from("n", { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.6), ease: c.mood.ease }, 0.15);
        if (sc.unit)
          c.from("u", { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.5), ease: c.mood.ease }, 0.5);
        if (sc.label)
          c.from("l", { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: c.mood.ease }, 0.7);
        c.from("bar", { scaleX: 0 }, { scaleX: 1, duration: c.du(1.4), ease: "power2.out" }, 0.4);
        // cuenta de cero hasta la cifra (verificado con el render: V-006); acaba exactamente en el valor
        const dec = Math.min(2, (String(v).split(".")[1] ?? "").length);
        c.a.push(
          `{ const st = { v: 0 }; tl.to(st, { v: ${v}, duration: ${c.du(1.4)}, ease: "power2.out", onUpdate: () => { document.getElementById("${c.e("n")}").textContent = new Intl.NumberFormat(${JSON.stringify(i.lang)}, { minimumFractionDigits: ${dec}, maximumFractionDigits: ${dec} }).format(st.v); } }, ${c.at(0.3)}); }`
        );
        break;
      }
      case "compare": {
        const items = (sc.items ?? []).slice(0, 2);
        const cw = W * (wide ? 0.36 : 0.4),
          ch = H * (wide ? 0.82 : 0.66),
          top = H * (wide ? 0.09 : 0.14);
        const vals = items.map((it) => num(it.value)),
          mx = Math.max(...vals.map((v) => Math.abs(v ?? 0)), 1e-9);
        items.forEach((it, k) => {
          const x = W * (k ? 0.73 : 0.27),
            left = x - cw / 2;
          const pct = vals[k] !== undefined ? Math.max(8, (Math.abs(vals[k]!) / mx) * 100) : undefined;
          c.body.push(
            `<div id="${c.e(`c${k}`)}" class="card" style="left:${c.px(left)};top:${c.px(top)};width:${c.px(cw)};height:${c.px(ch)}">` +
              `${it.icon ? `<div class="cardic${k ? " b" : ""}">${c.icon(it.icon)}</div>` : ""}` +
              `<div class="cardlabel" style="font-size:${c.fs(0.062)}px">${esc(it.label)}</div>` +
              `${it.value ? `<div class="cardval${k ? " b" : ""}" style="font-size:${c.fs(wide ? 0.12 : 0.105)}px">${esc(it.value)}</div>` : ""}` +
              `${pct !== undefined ? `<div class="cardtrack"><div id="${c.e(`b${k}`)}" class="cardbar${k ? " b" : ""}" style="width:${pct}%"></div></div>` : ""}</div>`
          );
          c.from(
            `c${k}`,
            { y: 50, opacity: 0, scale: 0.94 },
            { y: 0, opacity: 1, scale: 1, duration: c.du(0.6), ease: c.mood.ease },
            0.1 + k * 0.25
          );
          if (pct !== undefined)
            c.from(
              `b${k}`,
              { scaleX: 0, transformOrigin: "0% 50%" },
              { scaleX: 1, duration: c.du(1.0), ease: "power3.out" },
              0.8 + k * 0.2
            );
        });
        c.body.push(
          `<div id="${c.e("vs")}" class="vs" style="left:${c.px(cx - c.fs(0.06))};top:${c.px(top + ch / 2 - c.fs(0.06))};width:${c.px(c.fs(0.12))};height:${c.px(c.fs(0.12))};font-size:${c.fs(0.045)}px">VS</div>`
        );
        c.from(
          "vs",
          { scale: 0, rotation: -90 },
          { scale: 1, rotation: 0, duration: c.du(0.5), ease: "back.out(2.5)" },
          0.5
        );
        break;
      }
      case "steps": {
        const items = (sc.items ?? []).slice(0, 4),
          nn = items.length;
        const psize = S * (wide ? 0.3 : 0.2);
        items.forEach((it, k) => {
          const px_ = wide ? W * ((k + 1) / (nn + 1)) : W * 0.2;
          const py_ = wide ? H * 0.4 : H * (nn > 1 ? 0.15 + (k * 0.7) / (nn - 1) : 0.5);
          if (k < nn - 1) {
            const nx = wide ? W * ((k + 2) / (nn + 1)) : W * 0.2,
              ny = wide ? H * 0.4 : H * (0.15 + ((k + 1) * 0.7) / (nn - 1));
            c.body.push(
              `<div id="${c.e(`ln${k}`)}" class="link ${wide ? "" : "v"}" style="left:${c.px(wide ? px_ + psize / 2 : px_ - 2)};top:${c.px(wide ? py_ - 2 : py_ + psize / 2)};${wide ? `width:${c.px(nx - px_ - psize)}` : `height:${c.px(ny - py_ - psize)}`}"></div>`
            );
            c.from(
              `ln${k}`,
              wide ? { scaleX: 0 } : { scaleY: 0 },
              wide
                ? { scaleX: 1, duration: c.du(0.5), ease: "power2.inOut" }
                : { scaleY: 1, duration: c.du(0.5), ease: "power2.inOut" },
              0.5 + k * 0.45
            );
          }
          c.plate(
            `p${k}`,
            px_,
            py_,
            psize,
            it.icon
              ? c.icon(it.icon, k % 2 ? "cb" : "")
              : `<span class="stepnum" style="font-size:${Math.round(psize * 0.5)}px">${k + 1}</span>`,
            k % 2 ? "b" : "",
            0.1 + k * 0.45
          );
          c.body.push(
            `<div id="${c.e(`t${k}`)}" class="steptext" style="${wide ? `left:${c.px(px_ - W / (nn + 1) / 2)};width:${c.px(W / (nn + 1))};top:${c.px(py_ + psize / 2 + 14)};text-align:center` : `left:${c.px(W * 0.2 + psize / 2 + 28)};width:${c.px(W * 0.7 - psize)};top:${c.px(py_ - c.fs(0.04))};text-align:left`};font-size:${c.fs(wide ? 0.088 : 0.062)}px">${esc(it.label)}</div>`
          );
          c.from(
            `t${k}`,
            { y: 24, opacity: 0 },
            { y: 0, opacity: 1, duration: c.du(0.45), ease: c.mood.ease },
            0.35 + k * 0.45
          );
        });
        break;
      }
      case "quote": {
        const t = sc.text ?? "",
          len = t.length;
        const f = len <= 60 ? 0.078 : len <= 110 ? 0.064 : 0.052,
          fsz = c.fs(wide ? f * 1.3 : f);
        c.body.push(
          `<div id="${c.e("qm")}" class="qmark" style="left:${c.px(W * 0.06)};top:${c.px(H * 0.04)};font-size:${c.fs(wide ? 0.4 : 0.3)}px">“</div>`
        );
        c.from(
          "qm",
          { scale: 0.4, opacity: 0 },
          { scale: 1, opacity: 0.9, duration: c.du(0.6), ease: c.mood.pop },
          0.05
        );
        c.body.push(
          `<div class="qwrap" style="left:${c.px(W * 0.07)};width:${c.px(W * 0.86)};top:${c.px(H * (wide ? 0.2 : 0.24))}">`
        );
        c.words("q", t, 'qtext" style="font-size:' + fsz + "px", 0.3, 0.05);
        c.body.push(`</div>`);
        if (sc.by) {
          c.body.push(
            `<div id="${c.e("by")}" class="qby" style="left:${c.px(W * 0.07)};bottom:${c.px(H * 0.06)};font-size:${c.fs(wide ? 0.07 : 0.05)}px">— ${esc(sc.by)}</div>`
          );
          c.from(
            "by",
            { x: -30, opacity: 0 },
            { x: 0, opacity: 1, duration: c.du(0.5), ease: c.mood.ease },
            0.3 + Math.min(t.split(/\s+/).length, 20) * 0.05 + 0.2
          );
        }
        break;
      }
      case "headline": {
        const t = sc.text ?? "",
          len = t.length,
          f = len <= 14 ? 0.2 : len <= 28 ? 0.14 : 0.1;
        const ws = t.split(/\s+/).filter(Boolean),
          accent = ws.reduce((best, w, k) => (w.length >= (ws[best]?.length ?? 0) ? k : best), 0);
        c.body.push(
          `<div id="${c.e("h")}" class="headline" style="left:${c.px(W * 0.06)};width:${c.px(W * 0.88)};top:${c.px(H * (wide ? 0.12 : 0.2))};font-size:${c.fs(wide ? f * 0.85 : f)}px">${ws.map((w, k) => `<span class="wm"><span id="${c.e(`w${k}`)}" class="wd${k === accent ? " acc" : ""}">${esc(w)}</span></span>`).join(" ")}</div>`
        );
        ws.forEach((_, k) =>
          c.from(
            `w${k}`,
            { y: "120%", rotation: 4, opacity: 0 },
            { y: "0%", rotation: 0, opacity: 1, duration: c.du(0.55), ease: c.mood.ease },
            0.15 + k * 0.14
          )
        );
        c.body.push(
          `<div id="${c.e("u")}" class="statbar" style="left:${c.px(W * 0.06)};width:${c.px(W * 0.3)};bottom:${c.px(H * 0.18)};position:absolute"></div>`
        );
        c.from(
          "u",
          { scaleX: 0, transformOrigin: "0% 50%" },
          { scaleX: 1, duration: c.du(0.8), ease: "power3.out" },
          0.5 + ws.length * 0.14
        );
        break;
      }
      case "art": {
        // escena recreada por el LLM: SVG saneado dentro de un lienzo 400×400 (los movimientos los ejecuta nuestro GSAP, no el modelo)
        if (!sc.art) break;
        // lienzo CUADRADO dentro de la zona segura de HyperFrames (en 1080×1920: x 120-888, y 288-1248; la barra de acciones de TikTok ocupa la derecha):
        // en vertical, 795 ‰ del ancho del escenario, desplazado a la izquierda; en horizontal, centrado
        const side = wide ? Math.min(H * 0.95, W * 0.5) : W * 0.795;
        const artLeft = wide ? (W - side) / 2 : W * 0.064;
        const artTop = wide ? (H - side) / 2 : H * 0.0115;
        const tok: Record<string, string> = {
          accent: i.pal.a,
          accent2: i.pal.b,
          good: i.pal.good,
          bad: i.pal.bad,
          dim: i.pal.dim,
          light: "#ffffff",
          dark: "#06120f"
        };
        let inner = sc.art.inner;
        for (const k of sc.art.ids)
          inner = inner
            .replace(new RegExp(`id="${k}"`, "g"), `id="${c.e(k)}"`)
            .replace(new RegExp(`url\\(#${k}\\)`, "g"), `url(#${c.e(k)})`);
        inner = inner.replace(
          /(fill|stroke|stop-color)="(accent2|accent|good|bad|dim|light|dark)"/g,
          (_m, a: string, t: string) => `${a}="${tok[t]}"`
        );
        c.body.push(
          `<div id="${c.e("art")}" style="position:absolute;left:${c.px(artLeft)};top:${c.px(artTop)};width:${c.px(side)};height:${c.px(side)};border-radius:${c.px(side * 0.06)};overflow:hidden;background:linear-gradient(180deg,#0e2233,#06120f);box-shadow:0 ${c.px(side * 0.04)} ${c.px(side * 0.12)} rgba(0,0,0,.5),inset 0 0 0 ${c.px(2)} rgba(255,255,255,.09)"><svg id="${c.e("artsvg")}" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid meet" width="${c.px(side)}" height="${c.px(side)}" xmlns="http://www.w3.org/2000/svg" style="display:block">${inner}</svg></div>`
        );
        c.from(
          "art",
          { opacity: 0, scale: 0.96 },
          { opacity: 1, scale: 1, duration: c.du(0.5), ease: c.mood.ease },
          0.05
        );
        const rep = (_n: number, every: number) => Math.max(1, Math.min(14, Math.floor((c.d - 0.3) / every))) * 2 - 1;
        for (const an of sc.art.anims) {
          const sel = c.e(an.id);
          const at = 0.2 + an.delay;
          const O = { transformOrigin: "50% 50%" };
          switch (an.type) {
            case "rise":
              c.from(
                an.id,
                { y: 60, opacity: 0, ...O },
                { y: 0, opacity: 1, duration: c.du(0.9), ease: "expo.out" },
                at
              );
              break;
            case "pop":
              c.from(
                an.id,
                { scale: 0.2, opacity: 0, ...O },
                { scale: 1, opacity: 1, duration: c.du(0.75), ease: "back.out(1.2)" },
                at
              );
              break;
            case "fade":
              c.from(an.id, { opacity: 0 }, { opacity: 1, duration: c.du(0.8), ease: "power2.out" }, at);
              break;
            case "draw":
              c.from(
                an.id,
                { strokeDasharray: 1, strokeDashoffset: 1 },
                { strokeDashoffset: 0, duration: c.du(1.1), ease: "power2.inOut" },
                at
              );
              break;
            case "slide-l":
              c.from(an.id, { x: -120, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.9), ease: "power4.out" }, at);
              break;
            case "slide-r":
              c.from(an.id, { x: 120, opacity: 0 }, { x: 0, opacity: 1, duration: c.du(0.9), ease: "power4.out" }, at);
              break;
            case "grow":
              c.from(
                an.id,
                { scaleY: 0, opacity: 0, transformOrigin: "50% 100%" },
                { scaleY: 1, opacity: 1, duration: c.du(0.9), ease: "back.out(1.1)" },
                at
              );
              break;
            default:
              break;
          }
          // movimiento continuo: empieza al terminar la entrada y dura toda la escena (con desfase por elemento para que no vayan al unísono)
          const t0 = at + 0.75 + (an.id.length % 3) * 0.13;
          const k = Number(an.id.slice(1)) % 2 ? -1 : 1;
          switch (an.idle) {
            case "float":
              c.to(an.id, { y: -12 * k, duration: 1.3, ease: "sine.inOut", yoyo: true, repeat: rep(0, 1.3) }, t0);
              break;
            case "pulse":
              c.to(
                an.id,
                { scale: 1.07, ...O, duration: 0.95, ease: "sine.inOut", yoyo: true, repeat: rep(0, 0.95) },
                t0
              );
              break;
            case "spin":
              c.to(an.id, { rotation: 360 * k, ...O, duration: Math.max(3, c.d), ease: "none" }, t0);
              break;
            case "shake":
              c.to(an.id, { x: 6, duration: 0.08, ease: "none", yoyo: true, repeat: rep(0, 0.08) }, t0);
              break;
            case "sway":
              c.to(
                an.id,
                {
                  rotation: 5 * k,
                  transformOrigin: "50% 100%",
                  duration: 1.5,
                  ease: "sine.inOut",
                  yoyo: true,
                  repeat: rep(0, 1.5)
                },
                t0
              );
              break;
            case "drift":
              c.to(an.id, { x: 34 * k, duration: Math.max(3, c.d), ease: "sine.inOut" }, t0);
              break;
            case "blink":
              c.to(an.id, { opacity: 0.25, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: rep(0, 0.5) }, t0);
              break;
            case "orbit":
              c.to(
                an.id,
                { x: 16 * k, y: -12, duration: 1.1, ease: "sine.inOut", yoyo: true, repeat: rep(0, 1.1) },
                t0
              );
              break;
            case "wave":
              c.to(
                an.id,
                { skewX: 7 * k, x: 10 * k, ...O, duration: 1.2, ease: "sine.inOut", yoyo: true, repeat: rep(0, 1.2) },
                t0
              );
              break;
            case "twinkle":
              c.to(
                an.id,
                {
                  scale: 1.25,
                  opacity: 0.45,
                  ...O,
                  duration: 0.6,
                  ease: "sine.inOut",
                  yoyo: true,
                  repeat: rep(0, 0.6)
                },
                t0
              );
              break;
            case "zoom":
              c.to(an.id, { scale: 1.16, ...O, duration: Math.max(3, c.d), ease: "sine.inOut" }, t0);
              break;
            default:
              break;
          }
          void sel;
        }
        // cámara: avance lento y suave sobre toda la escena (alterna el sentido entre escenas) para que nada esté nunca quieto
        const dir = Math.floor(sc.start) % 2 ? -1 : 1;
        // la cámara se mueve DENTRO de la tarjeta (esta queda en la zona segura): zoom suave y pequeño desplazamiento
        c.to(
          "artsvg",
          {
            scale: 1.07,
            x: 10 * dir,
            y: -6,
            transformOrigin: "50% 50%",
            duration: Math.max(2, c.d),
            ease: "power2.inOut"
          },
          0.6
        );
        break;
      }
      case "orbit": {
        const cy = H * 0.47,
          R = wide ? H * 0.36 : S * 0.34,
          sat = sc.icons.slice(1, 5),
          center = S * (wide ? 0.34 : 0.3),
          ps = S * (wide ? 0.22 : 0.19);
        c.body.push(
          `<div id="${c.e("orb")}" class="orb" style="left:${c.px(cx - R)};top:${c.px(cy - R)};width:${c.px(R * 2)};height:${c.px(R * 2)}"><div class="ring dashed" style="inset:0"></div>`
        );
        sat.forEach((key, k) => {
          const ang = (k / sat.length) * Math.PI * 2 - Math.PI / 2,
            x = R + Math.cos(ang) * R,
            y = R + Math.sin(ang) * R;
          c.body.push(
            `<div id="${c.e(`s${k}`)}" class="plate b" style="left:${c.px(x - ps / 2)};top:${c.px(y - ps / 2)};width:${c.px(ps)};height:${c.px(ps)}"><div class="plate-in">${c.icon(key, k % 2 ? "cb" : "")}</div></div>`
          );
          c.from(
            `s${k}`,
            { scale: 0, opacity: 0 },
            { scale: 1, opacity: 1, duration: c.du(0.5), ease: c.mood.pop },
            0.5 + k * 0.15
          );
          c.to(`s${k}`, { rotation: -60, duration: c.d, ease: "none" }, 0);
        });
        c.body.push(`</div>`);
        c.from(
          "orb",
          { scale: 0.6, opacity: 0 },
          { scale: 1, opacity: 1, duration: c.du(0.7), ease: c.mood.ease },
          0.2
        );
        c.to("orb", { rotation: 60, duration: c.d, ease: "none" }, 0);
        c.plate("p", cx, cy, center, K ? c.icon(K) : "", "", 0.05);
        break;
      }
      case "alert": {
        const cy = H * (sc.text ? 0.38 : 0.46),
          size = S * 0.38;
        for (let k = 0; k < 3; k++) {
          c.body.push(
            `<div id="${c.e(`r${k}`)}" class="ripple bad" style="left:${c.px(cx - size * 0.9)};top:${c.px(cy - size * 0.9)};width:${c.px(size * 1.8)};height:${c.px(size * 1.8)}"></div>`
          );
          const rep = Math.max(0, Math.floor((d - 0.3 - k * 0.35) / 1.1) - 1);
          c.a.push(
            `tl.fromTo("#${c.e(`r${k}`)}", { scale: 0.4, opacity: 0.8 }, { scale: 1.2, opacity: 0, duration: 1.1, ease: "power1.out", repeat: ${rep} }, ${c.at(0.2 + k * 0.35)});`
          );
        }
        c.plate("p", cx, cy, size, c.icon(K ?? "siren", "cbad"), "bad", 0.05);
        c.a.push(
          `tl.to("#${c.e("p")}", { scale: 1.06, duration: 0.3, ease: "sine.inOut", yoyo: true, repeat: ${Math.max(1, Math.floor((d - 0.8) / 0.3) - 1)} }, ${c.at(0.7)});`
        );
        if (sc.text) {
          c.body.push(
            `<div id="${c.e("bn")}" class="banner" style="left:${c.px(W * 0.06)};width:${c.px(W * 0.88)};bottom:${c.px(H * 0.08)};font-size:${c.fs(0.062)}px">${esc(sc.text)}</div>`
          );
          c.from("bn", { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.5), ease: c.mood.ease }, 0.5);
        }
        break;
      }
    }
    if (sc.keyword && !["quote", "headline", "stat", "compare", "steps"].includes(sc.layout))
      c.chip(sc.keyword, sc.layout === "place");
    html.push(
      `<div id="${id}" class="scene clip" data-start="${r3(t0)}" data-duration="${r3(d)}" data-track-index="${12 + n}">${c.body.join("")}</div>`
    );
    anim.push(
      ...transitionLines(id, r3(t0), d, last, i.transition, W, i.mood).map((x) => `      ${x}`),
      ...c.a.map((x) => `      ${x}`)
    );
  });
  return { html: html.join("\n    "), anim: anim.join("\n"), icons: [...used] };
}
