/**
 * Componentes de terminal de `dev`: tablas ASCII, pista «SPREAD», cabecera compacta y una pantalla de POSICIÓN FIJA
 * (búfer alternativo + redibujado completo): el menú no va generando scroll, cada decisión ocupa el mismo sitio.
 * Los componentes son funciones puras (testables); solo `Screen` toca la terminal.
 */
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
export const stripAnsi = (s: string) => s.replace(ANSI, "");
/** Ancho visible (sin códigos de color). Todos nuestros símbolos ocupan 1 columna. */
export const visLen = (s: string) => [...stripAnsi(s)].length;

/** Recorta a `n` columnas visibles conservando los códigos de color (y cierra con reset). */
export function clip(s: string, n: number): string {
  if (n <= 0) return "";
  if (visLen(s) <= n) return s;
  let out = "",
    w = 0;
  for (const m of s.matchAll(/(\x1b\[[0-9;?]*[A-Za-z])|([\s\S])/gu)) {
    if (m[1]) {
      out += m[1];
      continue;
    }
    if (w >= n - 1) break;
    out += m[2];
    w++;
  }
  return `${out}…\x1b[0m`;
}
const padEnd = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visLen(s)));
const padStart = (s: string, n: number) => " ".repeat(Math.max(0, n - visLen(s))) + s;

export interface Style {
  fancy: boolean;
  color: boolean;
}
const c = (st: Style, code: string, s: string) => (st.color ? `\x1b[${code}m${s}\x1b[0m` : s);
export const paint = {
  dim: (st: Style, s: string) => c(st, "2", s),
  bold: (st: Style, s: string) => c(st, "1", s),
  cyan: (st: Style, s: string) => c(st, "36", s),
  green: (st: Style, s: string) => c(st, "32", s),
  yellow: (st: Style, s: string) => c(st, "33", s),
  red: (st: Style, s: string) => c(st, "31", s),
  magenta: (st: Style, s: string) => c(st, "35", s)
};

export interface Column {
  title: string;
  width?: number;
  align?: "left" | "right" | "center";
}

/**
 * Tabla ASCII (o con marco Unicode si la terminal lo permite) que cabe en `maxWidth`: las columnas sin ancho fijo se reparten el
 * resto y las celdas largas se recortan con «…».
 */
export function table(
  cols: Column[],
  rows: string[][],
  o: { maxWidth: number; fancy?: boolean; indent?: string }
): string[] {
  const f = o.fancy ?? true,
    ind = o.indent ?? "";
  const ch = f
    ? { tl: "┌", tr: "┐", bl: "└", br: "┘", h: "─", v: "│", t: "┬", b: "┴", l: "├", r: "┤", x: "┼" }
    : { tl: "+", tr: "+", bl: "+", br: "+", h: "-", v: "|", t: "+", b: "+", l: "+", r: "+", x: "+" };
  const natural = cols.map((col, i) => Math.max(visLen(col.title), ...rows.map((r) => visLen(r[i] ?? ""))));
  const fixed = cols.map((col, i) => (col.width ? Math.min(col.width, natural[i]!) : undefined));
  const chrome = visLen(ind) + cols.length * 3 + 1; // « │ » por columna + borde final
  const room = Math.max(cols.length * 4, o.maxWidth - chrome);
  const widths = natural.map((n, i) => fixed[i] ?? n);
  let total = widths.reduce((a, b) => a + b, 0);
  // recorta primero las columnas flexibles más anchas hasta que quepa
  const flex = cols.map((col, i) => (col.width ? -1 : i)).filter((i) => i >= 0);
  while (total > room && flex.length) {
    const i = flex.reduce((a, b) => (widths[b]! > widths[a]! ? b : a));
    if (widths[i]! <= 6) break;
    widths[i]!--;
    total--;
  }
  while (total > room) {
    const i = widths.indexOf(Math.max(...widths));
    if (widths[i]! <= 3) break;
    widths[i]!--;
    total--;
  }
  const cell = (s: string, i: number) => {
    const t = clip(s, widths[i]!),
      al = cols[i]!.align ?? "left";
    return al === "right"
      ? padStart(t, widths[i]!)
      : al === "center"
        ? padEnd(" ".repeat(Math.floor((widths[i]! - visLen(t)) / 2)) + t, widths[i]!)
        : padEnd(t, widths[i]!);
  };
  const rule = (l: string, m: string, r: string) => `${ind}${l}${widths.map((w) => ch.h.repeat(w + 2)).join(m)}${r}`;
  const line = (cells: string[]) => `${ind}${ch.v} ${cells.map((s, i) => cell(s, i)).join(` ${ch.v} `)} ${ch.v}`;
  return [
    rule(ch.tl, ch.t, ch.tr),
    line(cols.map((col) => col.title)),
    rule(ch.l, ch.x, ch.r),
    ...rows.map((r) => line(cols.map((_, i) => r[i] ?? ""))),
    rule(ch.bl, ch.b, ch.br)
  ];
}

// ---------- SPREAD ----------
export const STAGES = [
  { key: "S", name: "SOURCE", es: "elige la fuente" },
  { key: "P", name: "PLAN", es: "la IA escribe el guion" },
  { key: "R", name: "REVIEW", es: "revisa el guion" },
  { key: "E", name: "ENCODE", es: "voz y vídeo" },
  { key: "A", name: "APPROVE", es: "aprueba el vídeo" },
  { key: "D", name: "DISTRIBUTE", es: "reparte a tus redes" }
] as const;
export type StageIndex = 0 | 1 | 2 | 3 | 4 | 5;

/** Estado de la API → etapa SPREAD en curso. */
export function stageOf(status: string): StageIndex {
  switch (status) {
    case "RECEIVED":
    case "ANALYZING":
      return 1;
    case "AWAITING_REVIEW":
      return 2;
    case "APPROVED":
    case "RENDERING":
      return 3;
    case "AWAITING_VIDEO_REVIEW":
      return 4;
    case "RENDERED":
    case "PUBLISHING":
    case "PUBLISHED":
      return 5;
    default:
      return 0;
  }
}

/** `S ─ P ─ R ─ E ─ A ─ D` con las hechas en verde, la actual resaltada (con su nombre) y las pendientes atenuadas. */
export function spreadTrack(current: StageIndex | -1, st: Style, tick = 0): string {
  const dot = st.fancy ? ["◉", "◎"] : ["*", "o"];
  return STAGES.map((s, i) => {
    if (current < 0) return paint.dim(st, s.key);
    if (i < current) return paint.green(st, `${s.key}${st.fancy ? "✔" : "+"}`);
    if (i === current) return c(st, "1;35", `${dot[tick % 2]}${s.key} ${s.name}`);
    return paint.dim(st, s.key);
  }).join(paint.dim(st, st.fancy ? " ─ " : " - "));
}

/** Efecto «spread»: un punto que se propaga desde el centro (la noticia se reparte). */
export function spreadPulse(width: number, tick: number, st: Style): string {
  const w = Math.max(8, width),
    mid = Math.floor(w / 2),
    r = tick % (mid + 4);
  const chars = st.fancy ? ["·", "∙", "•", "●"] : [".", ".", "o", "O"];
  let s = "";
  for (let x = 0; x < w; x++) {
    const d = Math.abs(x - mid);
    s += d === r ? chars[3]! : d === r - 1 ? chars[2]! : d === r - 2 ? chars[1]! : d === r - 3 ? chars[0]! : " ";
  }
  return paint.magenta(st, s);
}

// ---------- cabecera ----------
const FONT: Record<string, [string, string, string]> = {
  S: ["▄▀▀", "▀▀▄", "▄▄▀"],
  P: ["█▀▄", "█▀▀", "▀  "],
  R: ["█▀▄", "█▀▄", "▀ ▀"],
  E: ["█▀▀", "█▀▀", "▀▀▀"],
  A: ["▄▀▄", "█▀█", "▀ ▀"],
  D: ["█▀▄", "█ █", "▀▀ "]
};
export const REPO = "github.com/xpl0siv/community-manager-spread";

/** Cabecera de 3 líneas: «SPREAD» en bloques + título, descripción, licencia y creador. */
export function header(width: number, st: Style, tick = 0): string[] {
  const text = [
    `${paint.bold(st, "community manager")} ${paint.dim(st, "· SPREAD · by xpl0siv")}`,
    paint.dim(st, "Local AI Media Distribution Engine"),
    paint.dim(st, `MIT · ${REPO}`)
  ];
  if (!st.fancy)
    return [` COMMUNITY MANAGER SPREAD · by xpl0siv`, ` ${text[1]}`, ` ${text[2]}`].map((l) => clip(l, width));
  const shade = [36, 36, 35, 35, 95, 95];
  const art = [0, 1, 2].map((row) =>
    [..."SPREAD"].map((ch, i) => c(st, `1;${shade[(i + tick) % shade.length]}`, FONT[ch]![row]!)).join(" ")
  );
  return art.map((a, i) => clip(` ${a}   ${text[i]}`, width));
}

/** Barra de estado: «● API :3000  ● WORKERS  ● OLLAMA qwen…». */
export function statusBar(
  items: { name: string; ok: boolean | "wait"; detail?: string }[],
  st: Style,
  spin = "⠋"
): string {
  return items
    .map((i) => {
      const icon =
        i.ok === "wait"
          ? paint.yellow(st, spin)
          : i.ok
            ? paint.green(st, st.fancy ? "●" : "+")
            : paint.red(st, st.fancy ? "●" : "x");
      return `${icon} ${paint.bold(st, i.name)}${i.detail ? paint.dim(st, ` ${i.detail}`) : ""}`;
    })
    .join("   ");
}

// ---------- pantalla de posición fija ----------
export interface ScreenState {
  tick: number;
  status: string;
  urls: string;
  stage: StageIndex | -1;
  panel: string[];
  logs: string[];
  prompt: string;
  input: string;
  busy?: string;
  hint?: string;
}

/** Compone el fotograma completo (filas × columnas). Pura: sirve para tests y para dibujar. */
export function compose(s: ScreenState, cols: number, rows: number, st: Style, spinFrames: string[]): string[] {
  const out: string[] = [];
  const rule = paint.dim(st, (st.fancy ? "─" : "-").repeat(cols));
  out.push(...header(cols, st, Math.floor(s.tick / 4)));
  out.push(clip(` ${s.status}`, cols));
  out.push(clip(` ${s.urls}`, cols));
  out.push(rule);
  const cur: number = s.stage;
  out.push(
    clip(
      ` ${spreadTrack(cur as StageIndex | -1, st, Math.floor(s.tick / 5))}${cur >= 0 ? paint.dim(st, `  ${STAGES[cur]!.es}`) : ""}`,
      cols
    )
  );
  out.push(cur >= 0 && s.busy ? ` ${spreadPulse(Math.min(cols - 2, 60), s.tick, st)}` : "");
  const logRows = rows >= 26 ? 5 : 3;
  const fixedBottom = 1 + logRows + 2; // regla + registros + pista + prompt
  const panelRows = Math.max(3, rows - out.length - fixedBottom);
  const panel = s.panel.slice(0, panelRows).map((l) => clip(l, cols));
  while (panel.length < panelRows) panel.push("");
  out.push(...panel);
  out.push(rule);
  const logs = s.logs.slice(-logRows).map((l) => clip(l, cols));
  while (logs.length < logRows) logs.unshift("");
  out.push(...logs);
  out.push(
    clip(
      s.busy
        ? ` ${paint.cyan(st, spinFrames[s.tick % spinFrames.length]!)} ${s.busy}`
        : s.hint
          ? ` ${paint.dim(st, s.hint)}`
          : "",
      cols
    )
  );
  out.push(clip(`${s.prompt}${s.input}`, cols));
  return out.slice(0, rows);
}

/** Ajuste de línea por palabras a `width` columnas (para mostrar el guion dentro del panel). */
export function wrap(text: string, width: number, indent = ""): string[] {
  const out: string[] = [];
  let line = indent;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (visLen(line) + visLen(w) + 1 > width && line.trim()) {
      out.push(line);
      line = indent;
    }
    line += (line.trim() ? " " : "") + w;
  }
  if (line.trim()) out.push(line);
  return out;
}
