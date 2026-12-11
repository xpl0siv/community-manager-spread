import type { Pal } from "./design.js";
import type { N, Tw } from "./native.js";
import { conceptScene, selectConcepts } from "./concepts.js";

/**
 * Escenas del formato de bolsa («porquecae»): gancho con cifra gigante, gráfico de línea con marcas de hechos, balance, ranking y veredicto.
 * Todo son cifras ya calculadas y verificadas (ver @cms/dossier): aquí solo se dibujan. Función pura: dossier + paleta + duración → nodos.
 * La forma de entrada es estructural (no depende del paquete @cms/dossier).
 */
export interface DossierEventIn {
  date: string;
  label: string;
  dayMovePct: number;
  verified: boolean;
}
export interface DossierTickerIn {
  ticker: string;
  name: string;
  currency: string;
  proxy?: string;
  dates: string[];
  points: number[];
  last: number;
  events: DossierEventIn[];
  sincePct: number;
  fromPeakPct: number;
  /** Con "start" el cambio mostrado es siempre el de todo el periodo (series sin «máximo» con sentido, p. ej. el valor de una moneda). */
  basis?: "start";
}
export interface DossierIn {
  /** Logotipo de la empresa (SVG ya saneado: solo trazos; ver fetchSiteLogo) con la proporción y el sitio de donde sale (crédito). */
  logo?: { svg: string; aspect: number; source: string };
  kicker: string;
  headline: string;
  hook: { value: string; text: string; tone: "up" | "down" };
  tickers: DossierTickerIn[];
  balance: { kind: "ticker" | "news"; label: string; text: string; tone: "up" | "down" | "news"; source?: string }[];
  verdict: { text: string };
  /** Reacción del mercado en cada hecho con fecha (p. ej. elecciones 2023 y 2026). */
  comparison?: {
    title: string;
    ticker: string;
    name: string;
    rows: { label: string; date: string; sessionDate: string; dayPct: number; weekPct?: number; monthPct?: number }[];
  };
  ranking?: {
    title: string;
    period: string;
    up: { ticker: string; name: string; pct: number }[];
    down: { ticker: string; name: string; pct: number }[];
    all: { ticker: string; name: string; pct: number }[];
  };
}
export interface DossierSceneOpts {
  W: number;
  H: number;
  duration: number;
  pal: Pal;
  /** Nombre del canal para el aviso final («¿Por Qué Cae? · No es asesoramiento financiero»). Vacío = solo el aviso. */
  brand?: string;
  /** Texto del botón del cierre. */
  cta?: string;
  /** Frases de la narración con su momento (para las tarjetas de frase clave del director). Sin ellas, el director solo amplía gráficos. */
  phrases?: { start: number; end: number; text: string }[];
  /** Conceptos elegidos a mano (ids del registro); si hay, mandan sobre la detección en el guion. */
  concepts?: string[];
  /** Guion: si nombra un patrón de velas (colgado, martillo, estrella fugaz, doji) el director añade su escena de velas (hasta 2 conceptos). */
  script?: string;
  /** Duración máxima de una escena sin cambio visual (s). Por defecto 9,5. */
  maxScene?: number;
}

const r3 = (n: number) => +n.toFixed(3);
const R = Math.round;
const SERIES_COLORS = ["#5b9bff", "#b08cff", "#2dd4bf", "#f5c451"];

function tw(n: N, p: string, f: number | undefined, t: number, at: number, d: number, e = "none") {
  (n.tw ??= []).push({ p, f, t, at: r3(at), d: r3(d), e } as Tw);
}
/** Latido continuo: escala hasta `amp` y vuelve, cada `period` s, entre `from` y `to` (nada se queda quieto mucho rato). */
function pulse(n: N, from: number, to: number, amp = 1.3, period = 0.9) {
  for (let t = from; t + period <= to + 0.01; t += period) {
    tw(n, "s", 1, amp, t, period / 2, "power1.out");
    tw(n, "s", amp, 1, t + period / 2, period / 2, "power1.in");
  }
}
/** Entrada suave: aparece y sube. */
function enter(n: N, at: number, d = 0.45, dy = 28) {
  tw(n, "op", 0, 1, at, d, "power2.out");
  tw(n, "y", dy, 0, at, d, "power3.out");
}
const text = (
  x: number,
  y: number,
  t: string,
  fs: number,
  fw: number,
  color: string,
  o: Record<string, unknown> = {}
): N => ({
  k: "text",
  x,
  y,
  w: 0,
  // texto centrado: el bloque mide `tw` (por defecto 960 px) y cada línea se centra dentro; así no se recorta con interletraje ni cuando salta de línea
  st: {
    text: t,
    fs,
    fw,
    lh: 1.12,
    color,
    ha: "center",
    ...((o.ha ?? "center") === "center" ? { align: "center", tw: 960 } : {}),
    ...o
  }
});

// separador de miles también con 4 cifras («1.185 €», como el titular y la narración; es-ES por defecto escribe «1185»)
const numFmt = (v: number, dec = 2) =>
  new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
    useGrouping: "always"
  } as Intl.NumberFormatOptions).format(v);
const cur = (c: string) => (c === "USD" ? "$" : c === "EUR" ? "€" : c);
const sgn = (n: number, d = 0) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${numFmt(Math.abs(n), d)}%`;
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dmy = (iso: string) => `${Number(iso.slice(8, 10))} ${MES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const mdate = (iso: string) => `${MES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}`;

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre"
];
const DATE_RE = new RegExp(
  `\\b(?:(\\d{1,2})\\s+de\\s+(${MESES.join("|")})\\s+(?:de\\s+|del\\s+)?((?:19|20)\\d{2})|(${MESES.join("|")})\\s+(?:de\\s+)?((?:19|20)\\d{2})|(?:a\\s+|al\\s+)?(final(?:es)?|cierre|principios?|comienzos?)\\s+de\\s+((?:19|20)\\d{2})|((?:19|20)\\d{2}))\\b`,
  "gi"
);

/**
 * Fechas que la VOZ nombra y que están en la serie del gráfico («noviembre de 2008», «a final de 2015», «2020»), con el punto de la serie y el
 * instante aproximado en que se dicen. El valor de cada marca sale de la serie, nunca del texto.
 */
export function spokenDates(
  t: Pick<DossierTickerIn, "dates" | "points">,
  phrases: { start: number; end: number; text: string }[]
): { i: number; at: number }[] {
  const out: { i: number; at: number }[] = [];
  const last = (pre: string) => {
    let k = -1;
    t.dates.forEach((d, j) => d.startsWith(pre) && (k = j));
    return k;
  };
  for (const ph of phrases) {
    const txt = ph.text;
    for (const m of txt.matchAll(DATE_RE)) {
      let i = -1;
      const mm = (name: string) => String(MESES.indexOf(name.toLowerCase()) + 1).padStart(2, "0");
      if (m[1] && m[2] && m[3]) {
        // día concreto: la primera sesión de ese día en adelante, dentro del mismo mes (con series mensuales, el punto de ese mes)
        const day = `${m[3]}-${mm(m[2])}-${m[1].padStart(2, "0")}`;
        const k = t.dates.findIndex((d) => d >= day);
        i = k >= 0 && t.dates[k]!.slice(0, 7) === day.slice(0, 7) ? k : last(day.slice(0, 7));
      } else if (m[4] && m[5]) i = last(`${m[5]}-${mm(m[4])}`);
      else if (m[6] && m[7])
        i = /^(principio|comienzo)/i.test(m[6]) ? t.dates.findIndex((d) => d.startsWith(m[7]!)) : last(m[7]);
      else if (m[8]) i = last(m[8]);
      if (i < 0 || out.some((x) => x.i === i)) continue;
      const frac = (m.index ?? 0) / Math.max(1, txt.length);
      out.push({ i, at: +(ph.start + frac * (ph.end - ph.start)).toFixed(3) });
    }
  }
  return out;
}

/** Reparto del tiempo entre escenas: pesos relativos, mínimo 3 s por escena si cabe. */
export function allocate(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const min = Math.min(3, total / weights.length);
  let raw = weights.map((w) => Math.max(min, (w / sum) * total));
  const k = total / raw.reduce((a, b) => a + b, 0);
  raw = raw.map((x) => x * k);
  return raw.map(r3);
}

interface Scene {
  group: N;
  start: number;
  end: number;
}
const sceneGroup = (W: number, H: number, start: number, end: number): N => ({
  k: "group",
  x: 0,
  y: 0,
  w: W,
  h: H,
  vis: [r3(start), r3(end)],
  kids: []
});

/** «×136», «+51 %», «−8,5 %» → prefijo, número (para el contador) y sufijo. Sin número, todo es prefijo. */
export function splitHookValue(v: string): { pre: string; num?: number; dec: number; suf: string } {
  const m = /^(\D*?)(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)(.*)$/.exec(v.trim());
  if (!m) return { pre: v, dec: 0, suf: "" };
  const raw = m[2]!;
  const dec = raw.includes(",") ? raw.split(",")[1]!.length : 0;
  return { pre: m[1]!, num: Number(raw.replace(/\./g, "").replace(",", ".")), dec, suf: m[3]! };
}

/**
 * Corta el titular del gancho en líneas equilibradas SIN separar lo que va junto: número + unidad («8,69 €», «51 %») y las palabras de una o
 * dos letras con la siguiente («A 1.185 €», «DE 8,69 €»). Elige el corte con la línea más larga más corta (1, 2 o 3 líneas).
 */
export function hookLines(h: string, maxChars: number): string[] {
  const units: string[] = [];
  for (const t of h.split(/\s+/).filter(Boolean)) {
    if (units.length && /^(?:€|\$|%|pb)$/i.test(t)) units[units.length - 1] += ` ${t}`;
    else units.push(t);
  }
  const u: string[] = [];
  for (let i = 0; i < units.length; i++) {
    if (/^\p{L}{1,2}$/u.test(units[i]!) && i + 1 < units.length) {
      u.push(`${units[i]} ${units[i + 1]}`);
      i++;
    } else u.push(units[i]!);
  }
  const join = (xs: string[]) => xs.join(" ");
  if (join(u).length <= maxChars || u.length < 2) return [join(u)];
  let best: string[] = [join(u)];
  let score = Infinity;
  const tryCut = (cuts: number[]) => {
    const ls: string[] = [];
    let s0 = 0;
    for (const c of [...cuts, u.length]) {
      ls.push(join(u.slice(s0, c)));
      s0 = c;
    }
    const mx = Math.max(...ls.map((l) => l.length));
    const sc = (mx > maxChars ? 10_000 : 0) + ls.length * 100 + mx; // primero que quepa, luego menos líneas, luego la más equilibrada
    if (sc < score) [score, best] = [sc, ls];
  };
  for (let i = 1; i < u.length; i++) {
    tryCut([i]);
    for (let j = i + 1; j < u.length; j++) tryCut([i, j]);
  }
  return best;
}

/**
 * Gancho (primer fotograma del vídeo = miniatura): UN foco, la cifra. Bloque medido de arriba abajo (la `y` de un texto es su borde
 * SUPERIOR) con huecos fijos y centrado en la zona segura, por encima de los subtítulos: kicker → titular (líneas equilibradas, sin
 * palabras colgando) → cifra que cuenta (×1 → ×136) y remata con un golpe → frase final con la pregunta en el color de acento.
 */
function hook(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const up = d.hook.tone === "up";
  const col = up ? pal.good : pal.bad;
  const fsKick = 34,
    lhHead = 1.06,
    fsSub = 52;
  const twHead = W - 180;
  // el titular baja de tamaño hasta caber en ≤ 3 líneas sin cortar unidades
  const fit = (fs: number) => {
    const cpl = Math.max(8, Math.floor(twHead / (fs * 0.58)));
    const ls = hookLines(d.headline, cpl);
    return { fs, ls, ok: ls.length <= 3 && ls.every((l) => l.length <= cpl) };
  };
  // primero DOS líneas (bajando el tamaño si hace falta) y solo si no caben, tres: «MUSK 2025–2026: / TESLA, XAI Y SPACEX», no «… / TESLA, / …»
  const sizes = [92, 84, 76, 68, 60].map(fit);
  const pick = sizes.find((x) => x.ok && x.ls.length <= 2) ?? sizes.find((x) => x.ok) ?? fit(60);
  const fsHead = pick.fs,
    headLines = pick.ls;
  const lines = headLines.length;
  const v = d.hook.value ? splitHookValue(d.hook.value) : undefined;
  const valFs = v ? (d.hook.value.length <= 4 ? 330 : d.hook.value.length <= 6 ? 290 : 230) : 0;
  // la frase final en UNA fila si cabe; si no, partida en líneas centradas (la pregunta, en su propia línea)
  const qAt = d.hook.text.lastIndexOf("¿");
  const subParts = qAt > 0 ? [d.hook.text.slice(0, qAt).trim(), d.hook.text.slice(qAt)] : [d.hook.text];
  const subW = (t: string, k: number) => [...t].length * (k ? fsSub * 1.12 : fsSub) * 0.55;
  const subStack = subParts.reduce((x, t, k) => x + subW(t, k), 0) + 14 > W - 140;
  const subLines: { t: string; k: number }[] = subStack
    ? subParts.flatMap((t, k) =>
        hookLines(t, Math.max(10, Math.floor((W - 140) / ((k ? fsSub * 1.12 : fsSub) * 0.55)))).map((l) => ({
          t: l,
          k
        }))
      )
    : [];
  const GAP_K = 26,
    GAP_V = 64,
    GAP_S = 30;
  const hKick = fsKick * 1.12,
    hHead = lines * fsHead * lhHead,
    hVal = valFs,
    hSub = !d.hook.text ? 0 : subStack ? fsSub * 1.15 * (subLines.length + 0.12) + 10 : fsSub * 1.15;
  const block = hKick + GAP_K + hHead + (v ? GAP_V + hVal + (hSub ? GAP_S + hSub : 0) : 0);
  // zona segura: debajo de la barra de progreso y por encima de la interfaz de las redes (≈ 74 %; durante el gancho no hay subtítulo)
  // con serie, el bloque sube para dejar debajo el gráfico de la subida; sin ella, centrado
  const top = Math.max(H * 0.15, (d.tickers[0] ? H * 0.4 : H * 0.46) - block / 2);
  const yKick = top,
    yHead = yKick + hKick + GAP_K,
    yVal = yHead + hHead + GAP_V,
    ySub = yVal + hVal + GAP_S;

  const t0 = d.tickers[0];
  // cinta de cotizaciones arriba (estilo terminal): SOLO cifras de la serie del dossier, desfilando de derecha a izquierda
  if (t0) {
    const peak = Math.max(...t0.points);
    const pd = t0.dates[t0.points.indexOf(peak)]!;
    const items = [
      `${t0.ticker} ${numFmt(t0.last, t0.last >= 100 ? 0 : 2)} ${cur(t0.currency)}`,
      `${sgn(t0.sincePct)} DESDE ${MES[Number(t0.dates[0]!.slice(5, 7)) - 1]!.toUpperCase()} ${t0.dates[0]!.slice(0, 4)}`,
      `MÁX. ${numFmt(peak, peak >= 100 ? 0 : 2)} ${cur(t0.currency)} (${MES[Number(pd.slice(5, 7)) - 1]!.toUpperCase()} ${pd.slice(0, 4)})`,
      `${sgn(t0.fromPeakPct)} DESDE EL MÁXIMO`
    ];
    const line = `${items.join("   •   ")}   •   `;
    const fsT = 30,
      bandH = 64,
      bandY = H * 0.09; // por debajo de las pestañas de TikTok/Reels
    const approxW = line.length * fsT * 0.62;
    const tape = text(0, (bandH - fsT * 1.12) / 2, line + line + line, fsT, 800, pal.a, { ha: "left", ls: 0.06 });
    tw(tape, "x", 0, -approxW, a, Math.max(1, b - a), "none"); // desfile continuo durante todo el gancho
    const band: N = {
      k: "group",
      x: 0,
      y: bandY,
      w: W,
      h: bandH,
      st: { clip: true },
      kids: [{ k: "rect", x: 0, y: 0, w: W, h: bandH, st: { fill: "rgba(0,0,0,.55)" } }, tape]
    };
    tw(band, "op", 0, 1, a, 0.2);
    g.kids!.push(band);
  }
  const kicker = text(W / 2, yKick, d.kicker, fsKick, 800, pal.a, {
    ls: 0.16,
    tsh: { dx: 0, dy: 0, b: 20, c: `${pal.a}44` }
  });
  enter(kicker, a, 0.3, -18); // baja desde arriba; todo entra en < 0,4 s: el primer fotograma ya cuenta la historia
  g.kids!.push(kicker);
  // TITULAR EN ESTILO VIRAL: palabra a palabra (rebote escalonado), blanco con sombra DURA (sin desenfoque) y la cifra de llegada en un
  // marcador del color de acento con el texto oscuro, ligeramente inclinado como una pegatina
  const HARD = { dx: 0, dy: 6, b: 0, c: "rgba(0,0,0,.6)" };
  const isNum = (w: string) => /^[+−-]?\d[\d.,]*$/.test(w);
  const isUnit = (w: string) => /^(?:€|\$|%|pb)$/i.test(w);
  const lineToks = headLines.map((ln) => {
    const ws = ln.split(" ");
    const out: { t: string; fig: boolean }[] = [];
    for (let i = 0; i < ws.length; i++) {
      if (isNum(ws[i]!) && i + 1 < ws.length && isUnit(ws[i + 1]!)) {
        out.push({ t: `${ws[i]} ${ws[i + 1]}`, fig: true });
        i++;
      } else out.push({ t: ws[i]!, fig: isNum(ws[i]!) });
    }
    return out;
  });
  // solo se marca la ÚLTIMA cifra (la de llegada: «A 1.185 €»); con una sola cifra, esa
  const figs = lineToks.flatMap((l, li) => l.map((t, ti) => ({ li, ti, fig: t.fig }))).filter((x) => x.fig);
  const mark = figs.at(-1);
  let wk = 0;
  lineToks.forEach((toks, li) => {
    const kids: N[] = toks.map((tk, ti) => {
      const at = a + 0.05 + wk++ * 0.06;
      if (mark && mark.li === li && mark.ti === ti) {
        const lab: N = {
          k: "label",
          x: 0,
          y: 0,
          w: 0,
          h: 0,
          ox: 0.5,
          oy: 0.5,
          st: {
            text: tk.t,
            fs: fsHead,
            fw: 900,
            color: pal.bg0,
            fill: pal.a,
            rad: 14,
            px: 18,
            py: 2,
            sh: [{ dx: 0, dy: 8, b: 0, c: "rgba(0,0,0,.45)" }]
          }
        };
        tw(lab, "rot", -2.5, -2.5, a, 0.01);
        tw(lab, "op", 0, 1, at + 0.1, 0.15);
        tw(lab, "s", 0.5, 1.1, at + 0.1, 0.22, "power3.out");
        tw(lab, "s", 1.1, 1, at + 0.32, 0.25, "back.out(3)");
        return lab;
      }
      const w: N = {
        k: "text",
        x: 0,
        y: 0,
        w: 0,
        st: { text: tk.t, fs: fsHead, fw: 900, lh: lhHead, ls: -0.015, color: "#ffffff", ha: "left", tsh: HARD }
      };
      tw(w, "op", 0, 1, at, 0.16, "power2.out");
      tw(w, "y", 26, 0, at, 0.32, "back.out(2.2)");
      return w;
    });
    g.kids!.push({
      k: "hrow",
      x: W / 2,
      y: yHead + li * fsHead * lhHead,
      w: 0,
      h: fsHead,
      st: { gap: R(fsHead * 0.27) },
      kids
    });
  });
  if (v) {
    // halo detrás de la cifra: se enciende con el golpe y queda como luz de fondo
    const R0 = valFs * 1.7;
    const halo: N = {
      k: "radial",
      x: W / 2 - R0,
      y: yVal + hVal / 2 - R0,
      w: R0 * 2,
      h: R0 * 2,
      st: {
        fill: {
          rad: {
            s: [
              [0, `${col}5c`],
              [0.45, `${col}1f`],
              [1, "rgba(0,0,0,0)"]
            ]
          }
        }
      }
    };
    tw(halo, "op", 0, 1, a + 0.2, 0.5, "power2.out");
    tw(halo, "s", 0.4, 1, a + 0.2, 1.3, "power3.out");
    g.kids!.push(halo);
    const st = { fs: valFs, fw: 900, lh: 1, ls: -0.03, color: col, tsh: { dx: 0, dy: 0, b: 54, c: `${col}cc` } };
    let countEnd = a + 0.25;
    let valNode: N;
    if (v.num !== undefined) {
      // un solo contador con su prefijo y sufijo («×1 → ×136»): crece desde el centro (grow), sin saltar de lado mientras cuenta
      valNode = {
        k: "counter",
        x: 560,
        y: 0,
        w: 0,
        h: valFs,
        st: { ...st, ha: "center", grow: "center", dec: v.dec, dsep: ",", gsep: ".", pre: v.pre.trim(), suf: v.suf }
      };
      const from = v.pre.includes("×") ? 1 : 0;
      countEnd = a + 0.2 + 1.05;
      tw(valNode, "val", from, v.num, a + 0.2, 1.05, "power3.out"); // cuenta rápido al principio y frena al llegar
    } else valNode = { k: "text", x: 560, y: 0, w: 0, st: { ...st, text: d.hook.value, ha: "center" } };
    // la serie REAL en el hueco de abajo, dibujándose como gráfico de área (línea en el color secundario y punto vivo en el precio de hoy):
    // el gancho ya «es» bolsa y enseña la subida sin tapar la cifra
    const cTop = ySub + hSub + 70,
      cBot = H * 0.8;
    if (t0 && t0.points.length >= 3 && cBot - cTop >= 200) {
      const cw0 = W - 120;
      // el viewBox con la MISMA proporción que la caja (el motor respeta la proporción y, si no, la serie no llega al borde)
      const VW = 1000,
        VH = R((VW * (cBot - cTop)) / cw0),
        lo = Math.min(...t0.points),
        hi = Math.max(...t0.points),
        n = t0.points.length;
      const P = t0.points.map(
        (p, k) => [(k / (n - 1)) * VW, 16 + (1 - (p - lo) / (hi - lo || 1)) * (VH - 32)] as const
      );
      const pts = P.map(([x, y]) => `${R(x)},${R(y)}`).join(" ");
      const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal.b}" stop-opacity=".38"/><stop offset="1" stop-color="${pal.b}" stop-opacity="0"/></linearGradient></defs>`;
      const svgOf = (inner: string) =>
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${defs}${inner}</svg>`;
      const cw = W - 120,
        chh = cBot - cTop;
      const layer = (inner: string): N => ({
        k: "group",
        x: 60,
        y: cTop,
        w: cw,
        h: chh,
        st: { clip: true },
        kids: [{ k: "svg", x: 0, y: 0, w: cw, h: chh, st: { svg: svgOf(inner) } }]
      });
      const area = layer(`<polygon points="${pts} ${VW},${VH} 0,${VH}" fill="url(#g)"/>`);
      const line = layer(
        `<polyline points="${pts}" fill="none" stroke="${pal.b}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>`
      );
      for (const l of [area, line]) {
        tw(l, "op", 0, 1, a + 0.1, 0.25);
        tw(l, "clipR", 100, 0, a + 0.1, 1.15, "power2.inOut"); // se dibuja a la vez que cuenta la cifra
      }
      const [lx, ly] = P[n - 1]!;
      const dot: N = {
        k: "rect",
        x: 60 + (lx / VW) * cw - 12,
        y: cTop + (ly / VH) * chh - 12,
        w: 24,
        h: 24,
        st: { fill: pal.b, bw: 4, bc: "#ffffff", radp: 50 }
      };
      tw(dot, "op", 0, 1, a + 1.25, 0.2);
      pulse(dot, a + 1.5, b - 0.3, 1.5, 0.8);
      g.kids!.push(area, line, dot);
    }
    const box: N = { k: "group", x: W / 2 - 560, y: yVal, w: 1120, h: valFs, ox: 0.5, oy: 0.5, kids: [valNode] };
    tw(box, "op", 0.35, 1, a + 0.05, 0.2, "power2.out");
    tw(box, "s", 0.8, 1, a + 0.05, 0.5, "back.out(2)");
    // golpe al llegar a la cifra final
    tw(box, "s", 1, 1.12, countEnd, 0.12, "power2.out");
    tw(box, "s", 1.12, 1, countEnd + 0.12, 0.35, "back.out(3)");
    pulse(box, countEnd + 0.6, b - 0.3, 1.035, 1.2); // respira mientras se lee
    g.kids!.push(box);
    // barrido de luz sobre la cifra justo después del golpe
    const sweep: N = {
      k: "group",
      x: W / 2 - 560,
      y: yVal - 20,
      w: 1120,
      h: valFs + 40,
      st: { clip: true },
      kids: [
        {
          k: "rect",
          x: -260,
          y: -valFs * 0.3,
          w: 150,
          h: valFs * 1.6,
          st: {
            fill: {
              lin: {
                a: 90,
                s: [
                  [0, "rgba(255,255,255,0)"],
                  [0.5, "rgba(255,255,255,.38)"],
                  [1, "rgba(255,255,255,0)"]
                ]
              }
            }
          },
          tw: [
            { p: "rot", f: 18, t: 18, at: 0, d: 0.01, e: "none" },
            { p: "x", f: 0, t: 1500, at: +(countEnd + 0.12).toFixed(3), d: 0.55, e: "power2.inOut" }
          ]
        }
      ]
    };
    g.kids!.push(sweep);
    // destello y sacudida de cámara al llegar a la cifra final («slam»)
    const flash: N = { k: "rect", x: 0, y: 0, w: W, h: H, st: { fill: "#ffffff" } };
    tw(flash, "op", 0, 0, a, 0.01);
    tw(flash, "op", 0, 0.16, countEnd, 0.04, "power2.out");
    tw(flash, "op", 0.16, 0, countEnd + 0.04, 0.16, "power2.out");
    g.kids!.push(flash);
    for (const [f, t, at, du] of [
      [0, 14, 0, 0.04],
      [14, -10, 0.04, 0.05],
      [-10, 6, 0.09, 0.05],
      [6, 0, 0.14, 0.08]
    ] as const)
      tw(g, "x", f, t, countEnd + at, du, "power1.out");
    if (d.hook.text) {
      // la pregunta final («¿Cómo?») en el color de acento, el resto en blanco
      const subSt = (t: string, k: number) => ({
        text: t,
        fs: k ? R(fsSub * 1.12) : fsSub,
        fw: k ? 900 : 800,
        lh: 1.15,
        color: k ? pal.a : "#ffffff",
        tsh: { dx: 0, dy: 4, b: 0, c: "rgba(0,0,0,.6)" }
      });
      if (subStack) {
        let yy = ySub;
        subLines.forEach(({ t, k }, j) => {
          const node = text(W / 2, yy, t, Number(subSt(t, k).fs), k ? 900 : 800, k ? pal.a : "#ffffff", {
            tw: W - 140,
            lh: 1.15,
            tsh: { dx: 0, dy: 4, b: 0, c: "rgba(0,0,0,.6)" }
          });
          enter(node, countEnd - 0.2 + j * 0.12, 0.4, 20);
          g.kids!.push(node);
          yy += Number(subSt(t, k).fs) * 1.15 + (subLines[j + 1] && subLines[j + 1]!.k !== k ? 10 : 0);
        });
        return { group: g, start: a, end: b };
      }
      const subKids: N[] = subParts.map((t, k) => ({
        k: "text",
        x: 0,
        y: 0,
        w: 0,
        st: {
          text: t,
          fs: k ? R(fsSub * 1.12) : fsSub,
          fw: k ? 900 : 800,
          lh: 1.15,
          color: k ? pal.a : "#ffffff",
          ha: "left",
          tsh: { dx: 0, dy: 4, b: 0, c: "rgba(0,0,0,.6)" }
        }
      }));
      const sub: N = { k: "hrow", x: W / 2, y: ySub, w: 0, h: fsSub, st: { gap: 14 }, kids: subKids };
      enter(sub, countEnd - 0.2, 0.4, 20);
      g.kids!.push(sub);
    }
  }
  return { group: g, start: a, end: b };
}

/** Gráfico de línea de un valor, con marcas verticales en los hechos y el cambio desde el primero. */
function tickerScene(t: DossierTickerIn, idx: number, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  // con la paleta Pantone, el primer valor va en su color secundario (Aqua Splash): la misma serie que se dibujó en la portada
  const color = idx === 0 && pal.name === "pantone" ? pal.b : SERIES_COLORS[idx % SERIES_COLORS.length]!;
  const title = text(
    W / 2,
    H * 0.135,
    `${t.name}${t.ticker && t.ticker !== t.name ? ` (${t.ticker})` : ""}${t.proxy ? ` · ${t.proxy}` : ""}`,
    46,
    800,
    "#ffffff",
    {
      tw: W - 120
    }
  );
  enter(title, a + 0.1);
  g.kids!.push(title);
  // área del gráfico
  const ax = 50,
    aw = W - 100,
    ay = H * 0.2,
    ah = H * 0.31;
  const VW = 1000,
    VH = R((VW * ah) / aw),
    pad = 30;
  const n = t.points.length;
  const lo = Math.min(...t.points),
    hi = Math.max(...t.points),
    span = hi - lo || 1;
  // franja libre arriba para las etiquetas de los hechos (una fila de 42 px por hecho), así no pisan la serie
  const nEv = t.events.filter((e) => t.dates.includes(e.date)).length;
  const padTop = nEv ? R(((44 + (Math.min(nEv, 4) + 1) * 42) * VH) / ah) : pad;
  const X = (k: number) => R((k / (n - 1)) * VW);
  const Y = (v: number) => R(padTop + (1 - (v - lo) / span) * (VH - padTop - pad));
  const svg = (inner: string, defs = "") =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${defs}${inner}</svg>`;
  const grid = [0, 1, 2, 3]
    .map((k) => {
      const yy = R(padTop + (k * (VH - padTop - pad)) / 3);
      return `<line x1="0" y1="${yy}" x2="${VW}" y2="${yy}" stroke="#ffffff" stroke-opacity=".09" stroke-width="2" stroke-dasharray="8 10"/>`;
    })
    .join("");
  const frame: N = {
    k: "rect",
    x: ax - 20,
    y: ay - 20,
    w: aw + 40,
    h: ah + 40,
    st: { fill: "rgba(10,18,40,.55)", rad: 22 }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  const gridN: N = { k: "svg", x: ax, y: ay, w: aw, h: ah, st: { svg: svg(grid) } };
  const pts = t.points.map((v, k) => `${X(k)},${Y(v)}`).join(" ");
  const defs = `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
  const draw = 1.6; // s que tarda en dibujarse
  const clipG = (inner: string, d?: string): N => ({
    k: "group",
    x: ax,
    y: ay,
    w: aw,
    h: ah,
    st: { clip: true },
    kids: [{ k: "svg", x: 0, y: 0, w: aw, h: ah, st: { svg: svg(inner, d) } }]
  });
  const area = clipG(`<polygon points="${pts} ${VW},${VH} 0,${VH}" fill="url(#a)"/>`, defs);
  tw(area, "clipR", 100, 0, a + 0.4, draw, "power2.inOut");
  const line = clipG(
    `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
  );
  tw(line, "clipR", 100, 0, a + 0.4, draw, "power2.inOut");
  g.kids!.push(frame, gridN, area, line);
  // ejes: precio mínimo/máximo a la derecha y fechas extremas debajo
  const axis = (s: string, x: number, y: number, ha: "left" | "right" | "center") =>
    text(x, y, s, 24, 600, pal.dim, { ha });
  const hiY = nEv ? ay + (padTop / VH) * ah - 36 : ay - 12;
  g.kids!.push(
    axis(`${numFmt(hi, hi >= 100 ? 0 : 2)} ${cur(t.currency)}`, ax + aw - 6, hiY, "right"),
    axis(`${numFmt(lo, lo >= 100 ? 0 : 2)} ${cur(t.currency)}`, ax + aw - 6, ay + ah - 30, "right")
  );
  g.kids!.push(
    axis(mdate(t.dates[0]!), ax, ay + ah + 32, "left"),
    axis(mdate(t.dates[n - 1]!), ax + aw, ay + ah + 32, "right")
  );
  // marcas de los hechos: línea vertical discontinua, punto y etiqueta (aparecen cuando la línea llega)
  const evDots = t.events
    .map((e) => t.dates.indexOf(e.date))
    .filter((i) => i >= 0)
    .map((i) => ({ x: ax + (X(i) / VW) * aw, y: ay + (Y(t.points[i]!) / VH) * ah }));
  // la etiqueta del máximo del eje (arriba a la derecha) también es un obstáculo para las etiquetas
  const evPlaced: { x0: number; x1: number; y: number }[] = [{ x0: ax + aw - 190, x1: ax + aw, y: hiY }];
  /** Fila de la etiqueta de un hecho: la primera que no pisa otra etiqueta ni un punto y queda por encima de la serie en
   *  su ancho; si ninguna queda libre de la serie, la primera sin choques. */
  const evRow = (cx: number, label: string): { x: number; y: number } => {
    const half = (label.length * 28 * 0.56) / 2 + 8;
    const x = Math.min(Math.max(cx, ax + half), ax + aw - half);
    const lineTop = (x0: number, x1: number) => {
      let m = Infinity;
      for (let j = 0; j < n; j++) {
        const xj = ax + (X(j) / VW) * aw;
        if (xj >= x0 && xj <= x1) m = Math.min(m, ay + (Y(t.points[j]!) / VH) * ah);
      }
      return m;
    };
    const free = (y: number) =>
      !evPlaced.some((q) => q.x0 < x + half && q.x1 > x - half && Math.abs(q.y - y) < 40) &&
      !evDots.some((d) => d.x > x - half - 14 && d.x < x + half + 14 && d.y > y - 14 && d.y < y + 44);
    const rows = Array.from({ length: 6 }, (_, r) => ay + 18 + r * 42);
    const y =
      rows.find((y) => free(y) && y + 40 < lineTop(x - half, x + half)) ??
      rows.find(free) ??
      rows[evPlaced.length % 3]!;
    evPlaced.push({ x0: x - half, x1: x + half, y });
    return { x, y };
  };
  t.events.forEach((e, k) => {
    const i = t.dates.indexOf(e.date);
    if (i < 0) return;
    const px = ax + (X(i) / VW) * aw,
      py = ay + (Y(t.points[i]!) / VH) * ah;
    const at = a + 0.4 + (i / (n - 1)) * draw;
    const col = e.dayMovePct >= 0 ? pal.good : pal.bad;
    const v: N = { k: "rect", x: px - 1.5, y: ay, w: 3, h: py - ay, st: { fill: "rgba(255,255,255,.28)" } };
    const dot: N = {
      k: "rect",
      x: px - 11,
      y: py - 11,
      w: 22,
      h: 22,
      st: { fill: col, bw: 4, bc: "#ffffff", radp: 50 }
    };
    const pos = evRow(px, e.label);
    const lab = text(pos.x, pos.y, e.label, 28, 800, col, {
      tsh: { dx: 0, dy: 2, b: 10, c: "rgba(0,0,0,.85)" }
    });
    for (const nn of [v, dot, lab]) tw(nn, "op", 0, 1, at, 0.3);
    tw(dot, "s", 0.3, 1, at, 0.4, "back.out(2.5)");
    pulse(dot, at + 0.5 + k * 0.15, b - 0.3, 1.45, 1.0);
    g.kids!.push(v, dot, lab);
  });
  // fechas que la voz va nombrando: su punto, una guía y la etiqueta con el valor de la serie aparecen JUSTO cuando se dicen, para seguir el tramo
  {
    const evIdx = new Set(t.events.map((e) => t.dates.indexOf(e.date)));
    const said = spokenDates(
      t,
      (o.phrases ?? []).filter((p) => p.start < b - 0.3 && p.end > a)
    ).filter((x) => x.at < b - 0.4);
    const placed: { x: number; y: number }[] = evPlaced.map((q) => ({ x: (q.x0 + q.x1) / 2, y: q.y }));
    said.slice(0, 8).forEach(({ i, at: when }) => {
      const px = ax + (X(i) / VW) * aw,
        py = ay + (Y(t.points[i]!) / VH) * ah;
      const at = Math.max(when, a + 0.4 + (i / (n - 1)) * draw + 0.1); // nunca antes de que la línea llegue a ese punto
      if (evIdx.has(i)) {
        // ya marcado como hecho: solo un golpe de énfasis cuando se nombra
        const ring: N = {
          k: "rect",
          x: px - 20,
          y: py - 20,
          w: 40,
          h: 40,
          st: { fill: "rgba(0,0,0,0)", bw: 4, bc: pal.a, radp: 50 }
        };
        tw(ring, "op", 0, 1, at, 0.2);
        tw(ring, "s", 0.4, 1.6, at, 0.6, "power2.out");
        tw(ring, "op", 1, 0, at + 0.6, 0.4);
        g.kids!.push(ring);
        return;
      }
      const guide: N = { k: "rect", x: px - 1.5, y: py, w: 3, h: ay + ah - py, st: { fill: "rgba(255,255,255,.22)" } };
      const dot: N = {
        k: "rect",
        x: px - 10,
        y: py - 10,
        w: 20,
        h: 20,
        st: { fill: pal.a, bw: 4, bc: "#ffffff", radp: 50 }
      };
      // etiqueta encima del punto (debajo si no cabe), sin pisar a las anteriores
      let lx = Math.min(Math.max(px, ax + 130), ax + aw - 130),
        ly = py - 58 < ay + 6 ? py + 26 : py - 58;
      while (placed.some((q) => Math.abs(q.x - lx) < 230 && Math.abs(q.y - ly) < 40)) ly += ly > py ? 40 : -40;
      placed.push({ x: lx, y: ly });
      const lab = text(
        lx,
        ly,
        `${MES[Number(t.dates[i]!.slice(5, 7)) - 1]} ${t.dates[i]!.slice(0, 4)} · ${numFmt(t.points[i]!, t.points[i]! >= 100 ? 0 : 2)} ${cur(t.currency)}`,
        28,
        800,
        pal.a,
        {
          tsh: { dx: 0, dy: 2, b: 10, c: "rgba(0,0,0,.9)" }
        }
      );
      for (const nn of [guide, dot, lab]) tw(nn, "op", 0, 1, at, 0.25);
      tw(dot, "s", 0.2, 1, at, 0.45, "back.out(3)");
      tw(lab, "y", 16, 0, at, 0.35, "power2.out"); // desplazamiento relativo (sube 16 px hasta su sitio)
      pulse(dot, at + 0.5, Math.min(b - 0.3, at + 3.5), 1.4, 0.9);
      g.kids!.push(guide, dot, lab);
    });
  }
  // punto vivo en el último precio: la serie sigue «en directo» hasta el final de la escena
  {
    const lx = ax + aw,
      ly = ay + (Y(t.points[n - 1]!) / VH) * ah;
    const live: N = {
      k: "rect",
      x: lx - 13,
      y: ly - 13,
      w: 26,
      h: 26,
      st: { fill: color, bw: 4, bc: "#ffffff", radp: 50 }
    };
    tw(live, "op", 0, 1, a + 0.4 + draw, 0.3);
    pulse(live, a + 0.4 + draw + 0.3, b - 0.3, 1.6, 0.8);
    g.kids!.push(live);
  }
  // precio actual y cambio: desde el máximo de la serie mostrada si cae ≥5 % desde él y eso pesa más que el cambio desde el
  // primer punto (lo que se narra en una caída); si no, desde el primer punto
  const peak = Math.max(...t.points),
    fromPeak = (t.last / peak - 1) * 100,
    usePeak = t.basis !== "start" && fromPeak <= -5 && Math.abs(fromPeak) > Math.abs(t.sincePct),
    pct = usePeak ? fromPeak : t.sincePct,
    up = pct >= 0,
    col = up ? pal.good : pal.bad;
  const price = text(
    W * 0.28,
    ay + ah + 100,
    `${numFmt(t.last, t.last >= 100 ? 0 : 2)} ${cur(t.currency)}`,
    76,
    900,
    "#ffffff",
    { tsh: { dx: 0, dy: 0, b: 30, c: `${color}66` } }
  );
  const pl = text(W * 0.28, ay + ah + 192, "precio actual", 26, 600, pal.dim);
  const chg = text(W * 0.72, ay + ah + 100, sgn(pct), 76, 900, col, {
    tsh: { dx: 0, dy: 0, b: 30, c: `${col}66` }
  });
  const cl = text(W * 0.72, ay + ah + 192, usePeak ? "desde el máximo" : "desde el primer hecho", 26, 600, pal.dim);
  for (const nn of [price, pl, chg, cl]) enter(nn, a + 0.4 + draw * 0.6, 0.5, 20);
  g.kids!.push(price, pl, chg, cl);
  return { group: g, start: a, end: b };
}

/** Comparación base 100: todos los valores parten de 100 en la misma fecha y se ve quién va mejor. */
function compareScene(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const ts = d.tickers.slice(0, 4);
  const start = ts.map((t) => t.dates[0]!).reduce((x, y) => (x > y ? x : y));
  const end = ts.map((t) => t.dates[t.dates.length - 1]!).reduce((x, y) => (x < y ? x : y));
  const days = [...new Set(ts.flatMap((t) => t.dates))].filter((x) => x >= start && x <= end).sort();
  // valor de cada ticker en cada día común (se arrastra el último conocido) y base 100 en el primer día
  const lines = ts.map((t) => {
    let j = 0;
    const raw = days.map((day) => {
      while (j + 1 < t.dates.length && t.dates[j + 1]! <= day) j++;
      return t.points[j]!;
    });
    return raw.map((v) => (v / raw[0]!) * 100);
  });
  const title = text(W / 2, H * 0.12, "COMPARATIVA", 40, 800, pal.a, { ls: 0.14 });
  const sub = text(W / 2, H * 0.12 + 62, `Base 100 · desde ${mdate(start)}`, 30, 600, "#ffffff");
  enter(title, a + 0.1);
  enter(sub, a + 0.25);
  g.kids!.push(title, sub);
  const ax = 50,
    aw = W - 100,
    ay = H * 0.24,
    // la leyenda (una fila por valor) debe acabar antes de la zona de subtítulos (≤0.66H)
    ah = Math.min(H * 0.3, H * 0.66 - H * 0.24 - 60 - ts.length * 84);
  const VW = 1000,
    VH = R((VW * ah) / aw),
    pad = 30;
  const all = lines.flat();
  const lo = Math.min(...all, 100),
    hi = Math.max(...all, 100),
    span = hi - lo || 1;
  const X = (k: number) => R((k / Math.max(1, days.length - 1)) * VW);
  const Y = (v: number) => R(pad + (1 - (v - lo) / span) * (VH - 2 * pad));
  const svg = (inner: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${inner}</svg>`;
  const frame: N = {
    k: "rect",
    x: ax - 20,
    y: ay - 20,
    w: aw + 40,
    h: ah + 40,
    st: { fill: "rgba(10,18,40,.55)", rad: 22 }
  };
  tw(frame, "op", 0, 1, a + 0.15, 0.4);
  const base100 = `<line x1="0" y1="${Y(100)}" x2="${VW}" y2="${Y(100)}" stroke="#ffffff" stroke-opacity=".35" stroke-width="3" stroke-dasharray="10 10"/>`;
  g.kids!.push(frame, { k: "svg", x: ax, y: ay, w: aw, h: ah, st: { svg: svg(base100) } });
  const draw = 1.8;
  ts.forEach((t, k) => {
    const color = SERIES_COLORS[k % SERIES_COLORS.length]!;
    const pts = lines[k]!.map((v, i) => `${X(i)},${Y(v)}`).join(" ");
    const ln: N = {
      k: "group",
      x: ax,
      y: ay,
      w: aw,
      h: ah,
      st: { clip: true },
      kids: [
        {
          k: "svg",
          x: 0,
          y: 0,
          w: aw,
          h: ah,
          st: {
            svg: svg(
              `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
            )
          }
        }
      ]
    };
    tw(ln, "clipR", 100, 0, a + 0.4, draw, "power2.inOut");
    g.kids!.push(ln);
    // punto vivo al final de la línea
    const last = lines[k]![lines[k]!.length - 1]!;
    const dot: N = {
      k: "rect",
      x: ax + aw - 13,
      y: ay + (Y(last) / VH) * ah - 13,
      w: 26,
      h: 26,
      st: { fill: color, bw: 4, bc: "#ffffff", radp: 50 }
    };
    tw(dot, "op", 0, 1, a + 0.4 + draw, 0.3);
    pulse(dot, a + 0.4 + draw + 0.3, b - 0.3, 1.6, 0.8);
    g.kids!.push(dot);
  });
  // leyenda ordenada de mejor a peor, con el cambio de cada uno
  const order = ts.map((t, k) => ({ t, k, pct: lines[k]![lines[k]!.length - 1]! - 100 })).sort((x, y) => y.pct - x.pct);
  order.forEach(({ t, k, pct }, row) => {
    const color = SERIES_COLORS[k % SERIES_COLORS.length]!;
    const y = ay + ah + 60 + row * 84;
    const chip: N = { k: "rect", x: 90, y: y + 12, w: 26, h: 26, st: { fill: color, radp: 50 } };
    const name = text(140, y, t.name.length > 16 ? t.ticker : t.name, 44, 800, "#ffffff", { ha: "left", tw: 520 });
    const val = text(W - 90, y, sgn(pct, 1), 52, 900, pct >= 0 ? pal.good : pal.bad, { ha: "right", tw: 360 });
    for (const nn of [chip, name, val]) enter(nn, a + 0.5 + draw * 0.55 + row * 0.3, 0.45, 24);
    g.kids!.push(chip, name, val);
  });
  return { group: g, start: a, end: b };
}

/** Reacción del mercado en cada hecho con fecha: una tarjeta por hecho con la cifra de la sesión (grande) y a 5 y 21 sesiones. */
function eventsScene(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const cmp = d.comparison!;
  const g = sceneGroup(W, H, a, b);
  const k0 = text(W / 2, H * 0.12, "ASÍ REACCIONÓ", 38, 800, pal.a, { ls: 0.14 });
  const t0 = text(W / 2, H * 0.12 + 58, cmp.name.toUpperCase(), 78, 900, "#ffffff", { tw: W - 120 });
  enter(k0, a + 0.1);
  enter(t0, a + 0.25);
  g.kids!.push(k0, t0);
  const rows = cmp.rows.slice(0, 4);
  const top = H * 0.27;
  const rh = Math.min(330, (H * 0.58) / Math.max(1, rows.length));
  rows.forEach((r, k) => {
    const y = top + k * (rh + 22);
    const col = r.dayPct >= 0 ? pal.good : pal.bad;
    const card: N = { k: "group", x: 60, y, w: W - 120, h: rh, kids: [] };
    card.kids!.push({
      k: "rect",
      x: 0,
      y: 0,
      w: W - 120,
      h: rh,
      st: { fill: "rgba(10,18,40,.92)", rad: 22, sh: [{ dx: 0, dy: 12, b: 30, c: "rgba(0,0,0,.4)" }] }
    });
    card.kids!.push({ k: "rect", x: 0, y: 0, w: 12, h: rh, st: { fill: col } });
    card.kids!.push(text(48, 28, r.label, 40, 800, "#ffffff", { ha: "left", tw: W - 260 }));
    card.kids!.push(
      text(48, 28 + 52, `sesión del ${dmy(r.sessionDate)}`, 28, 600, pal.dim, { ha: "left", tw: W - 260 })
    );
    const big = text((W - 120) / 2, rh * 0.3, sgn(r.dayPct, 1), rh > 250 ? 128 : 100, 900, col, {
      tsh: { dx: 0, dy: 0, b: 40, c: `${col}77` }
    });
    card.kids!.push(big);
    const extra = [
      r.weekPct === undefined ? "" : `5 sesiones ${sgn(r.weekPct, 1)}`,
      r.monthPct === undefined ? "" : `21 sesiones ${sgn(r.monthPct, 1)}`
    ]
      .filter(Boolean)
      .join("  ·  ");
    if (extra) card.kids!.push(text((W - 120) / 2, rh - 62, extra, 30, 700, pal.dim, { tw: W - 200 }));
    enter(card, a + 0.4 + k * 0.5, 0.5);
    pulse(big, a + 1.2 + k * 0.5, b - 0.3, 1.04, 1.2);
    g.kids!.push(card);
  });
  return { group: g, start: a, end: b };
}

function balance(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const title = text(W / 2, H * 0.16, "EL BALANCE", 40, 800, pal.a, { ls: 0.14 });
  enter(title, a + 0.1);
  g.kids!.push(title);
  const rows = d.balance.slice(0, 4);
  // las tarjetas acaban por encima de los subtítulos (≈ 66 % de la altura): antes la cuarta quedaba debajo del texto de la voz
  const rh = Math.min(230, (H * 0.44 - (rows.length - 1) * 22) / Math.max(1, rows.length));
  rows.forEach((r, k) => {
    const y = H * 0.22 + k * (rh + 22);
    const col = r.tone === "up" ? pal.good : r.tone === "down" ? pal.bad : pal.a;
    const card: N = { k: "group", x: 60, y, w: W - 120, h: rh, kids: [] };
    card.kids!.push({
      k: "rect",
      x: 0,
      y: 0,
      w: W - 120,
      h: rh,
      st: { fill: "rgba(10,18,40,.92)", rad: 20, sh: [{ dx: 0, dy: 12, b: 30, c: "rgba(0,0,0,.4)" }] }
    });
    card.kids!.push({ k: "rect", x: 0, y: 0, w: 10, h: rh, st: { fill: col } });
    card.kids!.push(text(44, 26, r.label, 38, 800, col, { ha: "left", tw: W - 220 }));
    card.kids!.push(text(44, 82, r.text, 32, 600, "#ffffff", { ha: "left", tw: W - 220, lh: 1.2 }));
    if (r.source) {
      const lines = Math.max(1, Math.ceil(r.text.length / 40));
      card.kids!.push(
        text(44, 82 + lines * 40 + 8, `Fuente: ${r.source}`, 26, 600, pal.dim, { ha: "left", tw: W - 220 })
      );
    }
    enter(card, a + 0.35 + k * 0.45, 0.5);
    g.kids!.push(card);
  });
  return { group: g, start: a, end: b };
}

/** Ranking: barras de rentabilidad de todos los instrumentos (ordenados) y, aparte, los tres que más suben y los tres que más caen. */
function rankingBars(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const rk = d.ranking!;
  const g = sceneGroup(W, H, a, b);
  const title = text(W / 2, H * 0.12, rk.title, 46, 800, "#ffffff");
  enter(title, a + 0.1);
  g.kids!.push(title);
  const rows = rk.all.slice(0, 16);
  const top = H * 0.19,
    rh = Math.min(58, (H * 0.46) / Math.max(1, rows.length));
  const max = Math.max(...rows.map((r) => Math.abs(r.pct)), 1);
  const bx = 250,
    bw = W - bx - 210;
  rows.forEach((r, k) => {
    const y = top + k * rh;
    const col = r.pct >= 0 ? pal.good : pal.bad;
    const lab = text(50, y + 6, r.name.length > 14 ? r.ticker : r.name, 28, 700, "#ffffff", { ha: "left" });
    const bar: N = {
      k: "rect",
      x: bx,
      y: y + 8,
      w: Math.max(6, (Math.abs(r.pct) / max) * bw),
      h: rh * 0.5,
      ox: 0,
      oy: 0.5,
      st: { fill: col, rad: 8 }
    };
    tw(bar, "sx", 0, 1, a + 0.4 + k * 0.08, 0.7, "power3.out");
    const val = text(W - 50, y + 6, sgn(r.pct), 28, 800, col, { ha: "right" });
    tw(val, "op", 0, 1, a + 0.5 + k * 0.08, 0.3);
    g.kids!.push(lab, bar, val);
  });
  const note = text(W / 2, top + rows.length * rh + 6, `Variación del precio ${rk.period}`, 24, 600, pal.dim);
  g.kids!.push(note);
  return { group: g, start: a, end: b };
}

function rankingTop(d: DossierIn, o: DossierSceneOpts, a: number, b: number, kind: "up" | "down"): Scene {
  const { W, H, pal } = o;
  const rk = d.ranking!;
  const g = sceneGroup(W, H, a, b);
  const col = kind === "up" ? pal.good : pal.bad;
  const rows = (kind === "up" ? rk.up : rk.down).slice(0, 3);
  const title = text(W / 2, H * 0.17, kind === "up" ? "LOS QUE MÁS SUBEN" : "LOS QUE MÁS CAEN", 40, 800, pal.a, {
    ls: 0.14
  });
  enter(title, a + 0.1);
  g.kids!.push(title);
  rows.forEach((r, k) => {
    const y = H * 0.25 + k * 250;
    const v = text(W / 2, y, sgn(r.pct), 150, 900, col, { tsh: { dx: 0, dy: 0, b: 40, c: `${col}77` } });
    const n = text(W / 2, y + 160, r.name, 34, 700, pal.dim);
    for (const nn of [v, n]) enter(nn, a + 0.35 + k * 0.4, 0.5);
    g.kids!.push(v, n);
  });
  return { group: g, start: a, end: b };
}

function verdict(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const t = text(W / 2, H * 0.3, "EL VEREDICTO", 104, 900, "#ffffff", { ls: -0.01 });
  enter(t, a + 0.1, 0.5);
  const body = text(W / 2, H * 0.3 + 160, d.verdict.text, 48, 700, "#ffffff", { tw: W - 160, lh: 1.2 });
  enter(body, a + 0.4, 0.5);
  const btn: N = {
    k: "label",
    x: W / 2,
    y: H * 0.3 + 160 + 330,
    w: 0,
    st: {
      text: o.cta ?? "COMENTA",
      fs: 54,
      fw: 900,
      color: "#1a1204",
      py: 24,
      px: 78,
      rad: 52,
      fill: pal.a,
      ha: "center",
      sh: [{ dx: 0, dy: 14, b: 36, c: "rgba(0,0,0,.45)" }]
    }
  };
  tw(btn, "op", 0, 1, a + 0.8, 0.4);
  tw(btn, "s", 0.6, 1, a + 0.8, 0.5, "back.out(2.4)");
  const disc = text(
    W / 2,
    H * 0.3 + 160 + 480,
    `${o.brand ? `¿${o.brand}? · ` : ""}No es asesoramiento financiero`,
    28,
    600,
    pal.dim
  );
  enter(disc, a + 1.1, 0.4, 10);
  g.kids!.push(t, body, btn, disc);
  return { group: g, start: a, end: b };
}

/** Días en común entre las series (para decidir si la comparación tiene sentido). */
function commonDays(d: DossierIn): number {
  const ts = d.tickers.slice(0, 4);
  const start = ts.map((t) => t.dates[0]!).reduce((x, y) => (x > y ? x : y));
  const end = ts.map((t) => t.dates[t.dates.length - 1]!).reduce((x, y) => (x < y ? x : y));
  return new Set(ts.flatMap((t) => t.dates).filter((x) => x >= start && x <= end)).size;
}

export {
  bullishCross,
  detectCandleConcepts,
  detectCandlePattern,
  ema,
  macdSeries,
  patternCandles,
  type Candle
} from "./concepts.js";
const candleScene = (o: DossierSceneOpts, a: number, b: number, pat: { kind: string; label: string }): Scene => ({
  group: conceptScene({ W: o.W, H: o.H, pal: o.pal }, a, b, pat),
  start: a,
  end: b
});

/** «últimas 30 sesiones», «últimas 30 semanas» o «últimos 30 meses» según el espaciado real de las fechas (la mediana entre puntos). */
export function spanLabel(dates: string[], k: number): string {
  const gaps = dates
    .slice(1)
    .map((d, i) => (Date.parse(d) - Date.parse(dates[i]!)) / 86_400_000)
    .filter((g) => Number.isFinite(g))
    .sort((a, b) => a - b);
  const med = gaps.length ? gaps[Math.floor(gaps.length / 2)]! : 1;
  return med >= 25 ? `últimos ${k} meses` : med >= 6 ? `últimas ${k} semanas` : `últimas ${k} sesiones`;
}

/** Vista ampliada de una serie: las últimas sesiones (40 % de los puntos, mínimo 30), con sus cifras recalculadas sobre ese tramo. */
export function zoomTicker(t: DossierTickerIn): DossierTickerIn | undefined {
  const n = t.points.length;
  // con pocos puntos la ampliación quedaría suave y poco creíble: solo se amplía si el tramo conserva ≥ 30 puntos reales (aspecto de gráfica real, con sus picos)
  if (n < 45) return undefined;
  const k = Math.max(30, Math.ceil(n * 0.4));
  const points = t.points.slice(n - k),
    dates = t.dates.slice(n - k);
  const first = points[0]!,
    peak = Math.max(...points);
  return {
    ...t,
    points,
    dates,
    proxy: spanLabel(dates, k),
    events: t.events.filter((e) => dates.includes(e.date)),
    sincePct: first ? +((t.last / first - 1) * 100).toFixed(2) : t.sincePct,
    fromPeakPct: peak ? +((t.last / peak - 1) * 100).toFixed(2) : t.fromPeakPct
  };
}

/** Tarjeta de frase clave: la narración literal de ese tramo en grande (el director la usa para romper escenas largas sin inventar contenido). */
function phraseScene(o: DossierSceneOpts, a: number, b: number, txt: string, idx: number, total: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const kick = text(W / 2, H * 0.2, total > 1 ? `EN CORTO · ${idx}/${total}` : "EN CORTO", 34, 800, pal.a, {
    ls: 0.16
  });
  enter(kick, a + 0.1, 0.4, 12);
  const bar: N = { k: "rect", x: W / 2 - 60, y: H * 0.2 + 70, w: 120, h: 6, ox: 0.5, st: { fill: pal.a, rad: 3 } };
  tw(bar, "sx", 0, 1, a + 0.2, 0.5, "power3.out");
  const fs = txt.length > 110 ? 50 : txt.length > 70 ? 58 : 68;
  const body = text(W / 2, H * 0.3, txt, fs, 800, "#ffffff", { tw: W - 150, lh: 1.18 });
  enter(body, a + 0.35, 0.55);
  g.kids!.push(kick, bar, body);
  return { group: g, start: a, end: b };
}

type Part = { name: string; weight: number; build: (a: number, b: number) => Scene };

/**
 * Logotipo en una tarjeta de frase: centrado en el hueco entre el texto de la tarjeta y los subtítulos, entra con un pequeño «pop» ≈ 1,4 s
 * después de la tarjeta y se va ≈ 1 s antes de que acabe; debajo, el crédito («Logotipo: asml.com»).
 */
function addLogo(g: N, logo: NonNullable<DossierIn["logo"]>, o: DossierSceneOpts, a: number, b: number) {
  const { W, H, pal } = o;
  const body = (g.kids ?? []).find((n) => n.k === "text" && Number(n.st?.fs) >= 50);
  const fs = Number(body?.st?.fs ?? 58),
    len = String(body?.st?.text ?? "").length;
  const lines = Math.max(1, Math.ceil((len * fs * 0.52) / (W - 150)));
  const bodyBottom = (body?.y ?? H * 0.3) + lines * fs * 1.18;
  const zoneTop = bodyBottom + 60,
    zoneBot = H * 0.66 - 50; // los subtítulos empiezan hacia el 67 % de la altura
  const w = Math.min(560, W * 0.55, Math.max(120, (zoneBot - zoneTop - 40) * logo.aspect));
  const h = w / logo.aspect;
  const y = zoneTop + Math.max(0, (zoneBot - zoneTop - h - 40) / 2);
  const node: N = { k: "svg", x: W / 2 - w / 2, y, w, h, ox: 0.5, oy: 0.5, st: { svg: logo.svg } };
  const credit = text(W / 2, y + h + 18, `Logotipo: ${logo.source}`, 24, 600, pal.dim);
  const tIn = a + Math.min(1.4, (b - a) * 0.25),
    tOut = b - Math.min(1, (b - a) * 0.2);
  tw(node, "op", 0, 1, tIn, 0.3, "power2.out");
  tw(node, "s", 0.82, 1, tIn, 0.55, "back.out(2.2)");
  pulse(node, tIn + 0.8, tOut - 0.2, 1.025, 1.4);
  tw(node, "op", 1, 0, tOut, 0.35, "power2.in");
  tw(credit, "op", 0, 1, tIn + 0.2, 0.3);
  tw(credit, "op", 1, 0, tOut, 0.35);
  g.kids!.push(node, credit);
}

/**
 * EL DIRECTOR DE BOLSA. El reparto por pesos deja escenas de 15-20 s con el mismo cuadro (los gráficos no cambian mientras la voz sigue):
 * ninguna escena aguanta más de `maxScene` s (9,5 por defecto). Si una parte pasa del tope, se parte así, sin inventar datos:
 *  - un gráfico de una serie → su vista ampliada a las últimas sesiones (datos reales recalculados) y, si aún sobra, frases clave;
 *  - cualquier otra parte → la parte (≤ 8,5 s) y, con el resto, tarjetas con la narración literal de ese tramo (el cierre las lleva ANTES
 *    del veredicto, que siempre es lo último).
 * Cada subescena tiene entre 3 y 9,5 s; el total no cambia.
 */
/** ¿El texto nombra este valor (por su nombre o su símbolo)? */
function names(t: DossierTickerIn, text: string): boolean {
  const s = text.toLowerCase();
  // nombre, símbolo, nombre sin paréntesis («IPC (México)» → «IPC») y lo que va entre paréntesis («México»)
  const forms = [
    t.name,
    t.ticker,
    ...[t.name, t.ticker].flatMap((x) => [
      x.replace(/\s*\(.*?\)/g, ""),
      ...[...x.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]!)
    ])
  ];
  return forms.some((x) => x && x.length >= 3 && s.includes(x.trim().toLowerCase()));
}

export function directDossier(parts: Part[], d: DossierIn, o: DossierSceneOpts): { parts: Part[]; spans: number[] } {
  const max = o.maxScene ?? 9.5;
  const base = allocate(
    parts.map((p) => p.weight),
    o.duration
  );
  // el gráfico de un valor se queda mientras la voz hable de fechas que contiene (hasta su última fecha narrada); lo que viene después
  // (balance, veredicto…) se reparte el tiempo restante, con su mínimo de 3 s
  const tickOf = (p: Part) =>
    p.name.startsWith("ticker:") ? d.tickers.find((t) => `ticker:${t.ticker}` === p.name) : undefined;
  for (let k = 0; k < parts.length - 1; k++) {
    const tick = tickOf(parts[k]!);
    if (!tick) continue;
    const start = base.slice(0, k).reduce((x, y) => x + y, 0),
      end = start + base[k]!;
    const limit = o.duration - 3 * (parts.length - 1 - k);
    // también mientras la voz lo nombra; se corta en cuanto nombra OTRO valor del dossier (le toca a su gráfico)
    let lastEnd = -Infinity,
      open = false;
    const ordered = [...(o.phrases ?? [])]
      .sort((x, y) => x.start - y.start)
      .filter((p) => p.start >= start - 0.2 && p.end <= limit);
    // si más adelante la voz pasa a OTRO valor, todo lo que se dice hasta entonces sigue siendo de este (frases con cifras sin su nombre)
    const handOver = ordered.findIndex(
      (p) => !names(tick, p.text) && d.tickers.some((t) => t !== tick && names(t, p.text))
    );
    for (const [i, p] of ordered.entries()) {
      const own = names(tick, p.text);
      if (!own && d.tickers.some((t) => t !== tick && names(t, p.text))) break;
      if (handOver >= 0 && i < handOver && lastEnd > -Infinity) {
        lastEnd = p.end;
        open = !/[.!?…]\s*$/.test(p.text.trim());
        continue;
      }
      // la frase que siguió a una que lo nombraba sin cerrar la oración («…el S&P 500 cayó un» + «2,9 %.») también cuenta
      if (own || spokenDates(tick, [p]).length || (open && lastEnd >= p.start - 0.3)) lastEnd = p.end;
      open = lastEnd === p.end && !/[.!?…]\s*$/.test(p.text.trim());
    }
    if (!(lastEnd > end)) continue;
    const newEnd = Math.min(limit, lastEnd + 0.4);
    base[k] = r3(newEnd - start);
    allocate(
      parts.slice(k + 1).map((p) => p.weight),
      o.duration - newEnd
    ).forEach((x, j) => (base[k + 1 + j] = x));
  }
  const out: { part: Part; span: number }[] = [];
  // frases enteras del tramo (sin cortar a mitad), hasta ≈ 150 caracteres
  // lo que SE ESTÁ DICIENDO en el tramo (también la frase que empezó un poco antes): si solo contaran las que empiezan dentro, la tarjeta
  // enseñaría la frase siguiente mientras la voz aún dice la anterior
  const phrasesIn = (a: number, b: number) => {
    let acc = "";
    for (const c of (o.phrases ?? []).filter((c) => c.start < b - 0.5 && c.end > a + 1)) {
      const next = `${acc} ${c.text}`.replace(/\s+/g, " ").trim();
      if (acc && next.length > 150) break;
      acc = next;
    }
    return acc;
  };
  let t0 = 0;
  parts.forEach((p, k) => {
    const span = base[k]!;
    const a = t0;
    t0 += span;
    if (span <= max) return void out.push({ part: p, span });
    const isLast = p.name === "verdict";
    const tick = p.name.startsWith("ticker:") ? d.tickers.find((t) => `ticker:${t.ticker}` === p.name) : undefined;
    const zoom = tick ? zoomTicker(tick) : undefined;
    const pieces: { part: Part; span: number }[] = [];
    // la parte original ocupa su primer tramo (≤ 7 s); el verdict va al final y sus tarjetas, antes
    const own = Math.min(8.5, span / 2);
    const rest = span - own;
    const nf = Math.max(1, Math.ceil(rest / 9));
    const fill = rest / nf;
    const mk = (name: string, build: (a2: number, b2: number) => Scene): Part => ({ name, weight: 1, build });
    const fillers: { part: Part; span: number }[] = [];
    const cards = { n: 0 };
    let cursor = isLast ? a : a + own;
    let ownExtra = 0;
    for (let f = 0; f < nf; f++) {
      const fa = cursor,
        fb = cursor + fill;
      cursor = fb;
      const txt = phrasesIn(fa, fb);
      // la vista ampliada no sirve si la voz habla de un año anterior a su primer punto (p. ej. «en 2008» sobre los últimos 115 meses)
      const zoomFits = (z: DossierTickerIn) =>
        !(txt.match(/\b(?:19|20)\d{2}\b/g) ?? []).some((y) => Number(y) < Number(z.dates[0]!.slice(0, 4)));
      // ¿la voz nombra en este tramo fechas que están en el gráfico? entonces se sigue viendo el gráfico (con sus marcas), no una tarjeta
      const namesChart = !!tick && spokenDates(tick, [{ start: fa, end: fb, text: txt }]).length > 0;
      if (f === 0 && zoom && zoomFits(zoom))
        fillers.push({ part: mk(`${p.name}:zoom`, (x, y) => tickerScene(zoom, 0, o, x, y)), span: fill });
      else if ((f === 0 && zoom) || namesChart) {
        if (!fillers.length)
          ownExtra += fill; // contiguo a la escena: se alarga el gráfico completo, que sí incluye esas fechas
        else if (fillers.at(-1)!.part.name.endsWith(":sigue"))
          fillers.at(-1)!.span += fill; // un solo tramo: no vuelve a dibujar la línea
        else fillers.push({ part: mk(`${p.name}:sigue`, (x, y) => tickerScene(tick!, 0, o, x, y)), span: fill });
        continue;
      } else if (txt) {
        // numeración «n/total» solo entre las tarjetas de frase que de verdad salen (la escena se construye después)
        const idx = ++cards.n;
        fillers.push({
          part: mk(`${p.name}:frase`, (x, y) => phraseScene(o, x, y, txt, idx, cards.n)),
          span: fill
        });
      } else {
        fillers.length = cards.n = 0; // sin narración ni vista ampliada que mostrar no se parte: repetir el mismo cuadro no ayudaría
        break;
      }
    }
    if (!fillers.length) return void out.push({ part: p, span });
    if (isLast) pieces.push(...fillers, { part: p, span: own + ownExtra });
    else pieces.push({ part: p, span: own + ownExtra }, ...fillers);
    out.push(...pieces);
  });
  return { parts: out.map((x) => x.part), spans: out.map((x) => r3(x.span)) };
}

/** Todas las escenas del dossier repartidas en `duration` segundos. */
export function dossierScenes(
  d: DossierIn,
  o: DossierSceneOpts
): { scenes: N[]; times: { name: string; start: number; end: number }[] } {
  const parts0: Part[] = [];
  const add = (name: string, weight: number, build: Part["build"]) => parts0.push({ name, weight, build });
  if (d.hook.value) add("hook", 1.1, (a, b) => hook(d, o, a, b));
  selectConcepts(`${o.script ?? ""} ${d.headline}`, o.concepts).forEach((pat, k) =>
    add(k ? `candles:${pat.kind}` : "candles", 1.6, (a, b) => candleScene(o, a, b, pat))
  );
  if (d.ranking && d.ranking.all.length >= 3) {
    add("ranking", 1.8, (a, b) => rankingBars(d, o, a, b));
    if (d.ranking.up.length) add("up", 1.1, (a, b) => rankingTop(d, o, a, b, "up"));
    if (d.ranking.down.length) add("down", 1.1, (a, b) => rankingTop(d, o, a, b, "down"));
  }
  if (d.comparison && d.comparison.rows.length) add("events", 2.2, (a, b) => eventsScene(d, o, a, b));
  d.tickers.forEach((t, k) => add(`ticker:${t.ticker}`, 2, (a, b) => tickerScene(t, k, o, a, b)));
  if (d.tickers.length >= 2 && commonDays(d) >= 8) add("compare", 2, (a, b) => compareScene(d, o, a, b));
  if (d.balance.length) add("balance", 1.5, (a, b) => balance(d, o, a, b));
  add("verdict", 1.2, (a, b) => verdict(d, o, a, b));
  const { parts, spans } = directDossier(parts0, d, o);
  let t = 0;
  const scenes: N[] = [];
  const times: { name: string; start: number; end: number }[] = [];
  let logoDone = !d.logo;
  parts.forEach((p, k) => {
    const a = t,
      b = k === parts.length - 1 ? o.duration : t + spans[k]!;
    const s = p.build(a, b);
    // el logotipo de la empresa, en la primera tarjeta de frase (justo tras el gancho), en el hueco entre su texto y el subtítulo
    if (!logoDone && p.name.endsWith(":frase") && b - a >= 3) {
      logoDone = true;
      addLogo(s.group, d.logo!, o, a, b);
    }
    // movimiento de cámara constante: zoom lento (entra / sale alternando) para que ningún plano esté quieto
    tw(s.group, "s", k % 2 === 0 ? 1 : 1.045, k % 2 === 0 ? 1.045 : 1, a, b - a);
    // salida suave al cambiar de escena
    tw(s.group, "op", undefined as unknown as number, 0, b - 0.25, 0.25);
    scenes.push(s.group);
    times.push({ name: p.name, start: r3(a), end: r3(b) });
    t = b;
  });
  return { scenes, times };
}
