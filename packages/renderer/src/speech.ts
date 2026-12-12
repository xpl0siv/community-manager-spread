import { squash as normalize } from "@cms/domain/text";
export interface Cue {
  start: number;
  end: number;
  text: string;
}
export interface CaptionWord {
  text: string;
  start: number;
  end: number;
}
export interface CaptionChunk {
  text: string;
  start: number;
  duration: number;
  words: CaptionWord[];
}

const weight = (ch: string) => (",;:".includes(ch) ? 4 : 1);
const strip = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * Convierte posiciones del guion en segundos. Con los tiempos reales de Edge TTS (cues) la
 * correspondencia es exacta en los límites de cada cue; sin ellos se reparte por longitud.
 */
export class SpeechTimeline {
  readonly text: string;
  private readonly prefix: number[];
  private readonly cues: Cue[];
  private readonly cueEnds: number[] = []; // peso acumulado al final de cada cue
  private readonly usable: boolean;
  /** Tiempos por palabra del guion cuando los cues son por palabra (alineación directa). */
  private readonly wordTimes?: { s: number; e: number; start: number; end: number }[];

  constructor(
    script: string,
    cues: Cue[],
    private readonly totalSec: number
  ) {
    this.text = normalize(script);
    this.prefix = [0];
    for (const ch of this.text) this.prefix.push((this.prefix.at(-1) ?? 0) + weight(ch));
    this.cues = cues.filter((c) => c.end > c.start && normalize(c.text)).sort((a, b) => a.start - b.start);
    const aligned = this.alignWords();
    if (aligned) this.wordTimes = aligned;
    const joinedLen = this.cues.map((c) => normalize(c.text)).join(" ").length;
    this.usable =
      !!aligned ||
      (this.cues.length > 0 &&
        this.text.length > 0 &&
        Math.abs(joinedLen - this.text.length) / this.text.length <= 0.2);
    let acc = 0;
    for (const c of this.cues) {
      for (const ch of normalize(c.text)) acc += weight(ch);
      this.cueEnds.push(acc);
      acc += 1; // espacio entre cues
    }
  }

  get usesCues(): boolean {
    return this.usable;
  }
  get wordLevel(): boolean {
    return !!this.wordTimes;
  }
  get endSec(): number {
    return this.usable ? this.cues.at(-1)!.end : this.totalSec;
  }

  /**
   * Cues por palabra → tiempo de cada palabra del guion. Tolera puntuación ausente y palabras que no coinciden
   * (se interpolan entre vecinas). Devuelve undefined si los cues no son por palabra o coinciden poco.
   */
  private alignWords(): { s: number; e: number; start: number; end: number }[] | undefined {
    const sw: { w: string; s: number; e: number }[] = [];
    let p = 0;
    for (const w of this.text.split(" ").filter(Boolean)) {
      sw.push({ w, s: p, e: p + w.length });
      p += w.length + 1;
    }
    if (sw.length < 2 || this.cues.length < sw.length * 0.6) return undefined;
    if (this.cues.filter((c) => normalize(c.text).includes(" ")).length > this.cues.length * 0.2) return undefined; // cues de frase
    const tok = (x: string) => strip(x).replace(/[^a-z0-9]/g, "");
    const ct = this.cues.map((c) => tok(c.text));
    const times: ({ start: number; end: number } | undefined)[] = [];
    let j = 0,
      matched = 0;
    for (const w of sw) {
      const t = tok(w.w);
      let hit = -1;
      for (let k = j; k < Math.min(ct.length, j + 4) && t; k++)
        if (ct[k] === t) {
          hit = k;
          break;
        }
      if (hit >= 0) {
        times.push({ start: this.cues[hit]!.start, end: this.cues[hit]!.end });
        j = hit + 1;
        matched++;
      } else times.push(undefined);
    }
    if (matched < sw.length * 0.6) return undefined;
    // interpolar huecos entre vecinas conocidas, repartiendo por longitud
    const first = this.cues[0]!.start,
      last = this.cues.at(-1)!.end;
    for (let i = 0; i < times.length;) {
      if (times[i]) {
        i++;
        continue;
      }
      let k = i;
      while (k < times.length && !times[k]) k++;
      const from = i > 0 ? times[i - 1]!.end : first;
      const to = k < times.length ? times[k]!.start : last;
      const lens = sw.slice(i, k).map((x) => x.w.length);
      const sum = lens.reduce((a, b) => a + b, 0) || 1;
      let t = from;
      for (let m = i; m < k; m++) {
        const d = Math.max(0, to - from) * (lens[m - i]! / sum);
        times[m] = { start: t, end: t + d };
        t += d;
      }
      i = k;
    }
    return sw.map((w, i) => ({
      s: w.s,
      e: w.e,
      start: times[i]!.start,
      end: Math.max(times[i]!.start, times[i]!.end)
    }));
  }

  at(pos: number): number {
    if (this.wordTimes) {
      const wt = this.wordTimes;
      const p = Math.max(0, Math.min(this.text.length, pos));
      let lo = 0,
        hi = wt.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (wt[mid]!.e < p) lo = mid + 1;
        else hi = mid;
      }
      const w = wt[lo]!;
      if (p <= w.s) return w.start;
      return w.start + Math.min(1, (p - w.s) / Math.max(1, w.e - w.s)) * (w.end - w.start);
    }
    const p = Math.max(0, Math.min(this.text.length, pos));
    const total = this.prefix.at(-1) || 1;
    const f = (this.prefix[p] ?? 0) / total;
    if (!this.usable) return f * this.totalSec;
    const cueTotal = this.cueEnds.at(-1) || 1;
    const target = f * cueTotal;
    let start = 0;
    for (let k = 0; k < this.cues.length; k++) {
      const end = this.cueEnds[k]!;
      if (target < end + 1 || k === this.cues.length - 1) {
        const c = this.cues[k]!;
        const span = Math.max(1e-9, end - start);
        return c.start + Math.max(0, Math.min(1, (target - start) / span)) * (c.end - c.start);
      }
      start = end + 1;
    }
    return this.endSec;
  }

  /** Segundo en el que se pronuncia la primera aparición de alguno de los textos (o undefined). */
  /**
   * Instante en que la voz EMPIEZA un fragmento literal del guion (sus primeros caracteres), buscando desde `from` (posición en `text`).
   * Sirve para el guion visual de una escena: cada elemento entra con su frase. `undefined` si no aparece.
   */
  startOf(fragment: string, from = 0): { t: number; pos: number } | undefined {
    const head = normalize(fragment).slice(0, 28).trim();
    if (!head) return undefined;
    const pos = this.text.indexOf(head, Math.max(0, from));
    return pos < 0 ? undefined : { t: this.at(pos), pos };
  }

  find(needles: string[]): number | undefined {
    const low = this.text.toLowerCase();
    const hits = needles.map((n) => low.indexOf(n.toLowerCase())).filter((i) => i >= 0);
    return hits.length ? this.at(Math.min(...hits)) : undefined;
  }
}

/** Reparte el guion en subtítulos (≤ maxChars) cuyos inicios siguen el audio real. */
export function alignCaptions(
  script: string,
  cues: Cue[],
  totalSec: number,
  maxChars = 80
): { chunks: CaptionChunk[]; timeline: SpeechTimeline } {
  const tl = new SpeechTimeline(script, cues, totalSec);
  const words: { w: string; start: number }[] = [];
  let pos = 0;
  for (const w of tl.text.split(" ").filter(Boolean)) {
    words.push({ w, start: pos });
    pos += w.length + 1;
  }

  // 1) frases; 2) las que no caben en maxChars se parten en trozos equilibrados (mejor tras una coma).
  const sentences: { w: string; start: number }[][] = [];
  let sent: { w: string; start: number }[] = [];
  for (const word of words) {
    sent.push(word);
    if (/[.!?…]["»”')\]]*$/.test(word.w)) {
      sentences.push(sent);
      sent = [];
    }
  }
  if (sent.length) sentences.push(sent);

  const raw: { text: string; start: number; words: { w: string; start: number }[] }[] = [];
  for (const sn of sentences) {
    for (const part of splitBalanced(sn, maxChars))
      raw.push({ text: part.map((x) => x.w).join(" "), start: part[0]!.start, words: part });
  }

  const end = tl.endSec + 0.4;
  const chunks = raw.map((c, i): CaptionChunk => {
    const start = tl.at(c.start);
    const next = raw[i + 1] ? tl.at(raw[i + 1]!.start) : end;
    const duration = Math.max(0.25, next - start);
    // cada palabra queda "activa" desde que se pronuncia hasta que empieza la siguiente
    const starts = c.words.map((x) => Math.min(start + duration, Math.max(start, tl.at(x.start))));
    for (let k = 1; k < starts.length; k++) starts[k] = Math.max(starts[k]!, starts[k - 1]!);
    const words = c.words.map((x, k) => ({
      text: x.w,
      start: +starts[k]!.toFixed(3),
      end: +(starts[k + 1] ?? start + duration).toFixed(3)
    }));
    return { text: c.text, start: +start.toFixed(3), duration: +duration.toFixed(3), words };
  });
  return { chunks, timeline: tl };
}

/** Palabras tras las que un subtítulo NO se corta: dejarían el trozo colgando («cae por | debajo», «el | de la vela»). */
const WEAK =
  /^(el|la|los|las|lo|un|una|unos|unas|al|del|de|a|en|con|sin|por|para|sobre|entre|hasta|desde|hacia|tras|según|ante|bajo|su|sus|mi|mis|tu|tus|cuyo|cuya|cuyos|cuyas|este|esta|estos|estas|ese|esa|y|e|o|u|ni|que|se|le|les|me|te|nos|muy|más|menos|tan|the|a|an|of|to|in|on|at|for|with|by|and|or)$/i;
/** Conjunciones: cortar JUSTO ANTES de ellas deja dos trozos con sentido propio. */
const JOIN = /^(y|e|o|u|pero|mientras|aunque|porque|cuando|donde|que|and|but|while|because|which)$/i;
const bare = (w: string) => w.replace(/^[¿¡("“«]+|[.,;:!?)"”»]+$/g, "");
/** ¿Se puede cortar entre `w` y `next`? No tras una palabra débil, ni tras una cifra sin puntuación (va con su unidad:
 *  «19,3 por ciento», «19.647 puntos»), ni dentro de un nombre propio («la Reserva | Federal», «IBEX | 35»). */
function cutOk(w: string, next: string): boolean {
  if (/[,;:]$/.test(w)) return true;
  const b = bare(w);
  if (WEAK.test(b) || /\d$/.test(b) || /^(de|del)$/i.test(bare(next))) return false; // «millones | de euros»
  return !(/^[A-ZÁÉÍÓÚÑÜ]/.test(b) && /^[A-ZÁÉÍÓÚÑÜ\d]/.test(bare(next)));
}

const len = (ws: { w: string }[]) => ws.reduce((n, x) => n + x.w.length, 0) + Math.max(0, ws.length - 1);

/** Parte una frase en ceil(len/max) trozos de longitud parecida; prefiere cortar tras coma si está cerca del punto ideal. */
function splitBalanced(sn: { w: string; start: number }[], max: number): { w: string; start: number }[][] {
  const total = len(sn);
  if (total <= max || sn.length < 2) return [sn];
  const parts = Math.ceil(total / max);
  const target = total / parts;
  const cuts: number[] = []; // índices de palabra donde empieza un trozo nuevo
  let acc = 0;
  const ends: number[] = []; // longitud acumulada al final de cada palabra
  for (const x of sn) {
    acc += x.w.length + (ends.length ? 1 : 0);
    ends.push(acc);
  }
  for (let k = 1; k < parts; k++) {
    const ideal = target * k;
    let best = -1,
      bestScore = Infinity;
    for (let i = cuts.at(-1) ?? 0; i < sn.length - 1; i++) {
      const d = Math.abs(ends[i]! - ideal);
      if (d > 20 || !cutOk(sn[i]!.w, sn[i + 1]!.w)) continue;
      const score = d - (/[,;:]$/.test(sn[i]!.w) ? 8 : 0) - (JOIN.test(bare(sn[i + 1]!.w)) ? 5 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0 || best + 1 <= (cuts.at(-1) ?? 0)) return greedy(sn, max);
    cuts.push(best + 1);
  }
  const out: { w: string; start: number }[][] = [];
  let from = 0;
  for (const c of [...cuts, sn.length]) {
    out.push(sn.slice(from, c));
    from = c;
  }
  return out.every((p) => p.length && len(p) <= max) ? out : greedy(sn, max);
}

function greedy(sn: { w: string; start: number }[], max: number): { w: string; start: number }[][] {
  const out: { w: string; start: number }[][] = [];
  let cur: { w: string; start: number }[] = [];
  for (const x of sn) {
    if (cur.length && len([...cur, x]) > max) {
      // retrocede hasta el último corte válido del trozo (si lo hay en su mitad final); si no, corta aquí
      let k = cur.length - 1;
      while (k > cur.length / 2 && !cutOk(cur[k]!.w, (cur[k + 1] ?? x).w)) k--;
      const keep = k > cur.length / 2 ? cur.slice(k + 1) : [];
      out.push(cur.slice(0, cur.length - keep.length));
      cur = keep;
    }
    cur.push(x);
  }
  if (cur.length) out.push(cur);
  return out;
}
