export interface Cue { start: number; end: number; text: string }
export interface CaptionChunk { text: string; start: number; duration: number }

const weight = (ch: string) => (",;:".includes(ch) ? 4 : 1); // las comas y los dos puntos llevan pausa
const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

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

  constructor(script: string, cues: Cue[], private readonly totalSec: number) {
    this.text = normalize(script);
    this.prefix = [0];
    for (const ch of this.text) this.prefix.push((this.prefix.at(-1) ?? 0) + weight(ch));
    this.cues = cues.filter((c) => c.end > c.start && normalize(c.text)).sort((a, b) => a.start - b.start);
    const joinedLen = this.cues.map((c) => normalize(c.text)).join(" ").length;
    this.usable = this.cues.length > 0 && this.text.length > 0 && Math.abs(joinedLen - this.text.length) / this.text.length <= 0.2;
    let acc = 0;
    for (const c of this.cues) {
      for (const ch of normalize(c.text)) acc += weight(ch);
      this.cueEnds.push(acc);
      acc += 1; // espacio entre cues
    }
  }

  get usesCues(): boolean { return this.usable; }
  get endSec(): number { return this.usable ? this.cues.at(-1)!.end : this.totalSec; }

  at(pos: number): number {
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
  find(needles: string[]): number | undefined {
    const low = this.text.toLowerCase();
    const hits = needles.map((n) => low.indexOf(n.toLowerCase())).filter((i) => i >= 0);
    return hits.length ? this.at(Math.min(...hits)) : undefined;
  }
}

/** Reparte el guion en subtítulos (≤ maxChars) cuyos inicios siguen el audio real. */
export function alignCaptions(script: string, cues: Cue[], totalSec: number, maxChars = 80): { chunks: CaptionChunk[]; timeline: SpeechTimeline } {
  const tl = new SpeechTimeline(script, cues, totalSec);
  const words: { w: string; start: number }[] = [];
  let pos = 0;
  for (const w of tl.text.split(" ").filter(Boolean)) { words.push({ w, start: pos }); pos += w.length + 1; }

  // 1) frases; 2) las que no caben en maxChars se parten en trozos equilibrados (mejor tras una coma).
  const sentences: { w: string; start: number }[][] = [];
  let sent: { w: string; start: number }[] = [];
  for (const word of words) {
    sent.push(word);
    if (/[.!?…]["»”')\]]*$/.test(word.w)) { sentences.push(sent); sent = []; }
  }
  if (sent.length) sentences.push(sent);

  const raw: { text: string; start: number }[] = [];
  for (const sn of sentences) {
    for (const part of splitBalanced(sn, maxChars)) raw.push({ text: part.map((x) => x.w).join(" "), start: part[0]!.start });
  }

  const end = tl.endSec + 0.4;
  const chunks = raw.map((c, i) => {
    const start = tl.at(c.start);
    const next = raw[i + 1] ? tl.at(raw[i + 1]!.start) : end;
    return { text: c.text, start: +start.toFixed(3), duration: +Math.max(0.25, next - start).toFixed(3) };
  });
  return { chunks, timeline: tl };
}

const len = (ws: { w: string }[]) => ws.reduce((n, x) => n + x.w.length, 0) + Math.max(0, ws.length - 1);

/** Parte una frase en ceil(len/max) trozos de longitud parecida; prefiere cortar tras coma si está cerca del punto ideal. */
function splitBalanced(sn: { w: string; start: number }[], max: number): { w: string; start: number }[][] {
  const total = len(sn);
  if (total <= max || sn.length < 2) return [sn];
  const parts = Math.ceil(total / max);
  const target = total / parts;
  const cuts: number[] = []; // índices de palabra donde empieza un trozo nuevo
  let acc = 0; const ends: number[] = []; // longitud acumulada al final de cada palabra
  for (const x of sn) { acc += x.w.length + (ends.length ? 1 : 0); ends.push(acc); }
  for (let k = 1; k < parts; k++) {
    const ideal = target * k;
    let best = -1, bestScore = Infinity;
    for (let i = (cuts.at(-1) ?? 0); i < sn.length - 1; i++) {
      const d = Math.abs(ends[i]! - ideal);
      if (d > 14) continue;
      const score = d - (/[,;:]$/.test(sn[i]!.w) ? 8 : 0);
      if (score < bestScore) { bestScore = score; best = i; }
    }
    if (best < 0 || best + 1 <= (cuts.at(-1) ?? 0)) return greedy(sn, max);
    cuts.push(best + 1);
  }
  const out: { w: string; start: number }[][] = [];
  let from = 0;
  for (const c of [...cuts, sn.length]) { out.push(sn.slice(from, c)); from = c; }
  return out.every((p) => p.length && len(p) <= max) ? out : greedy(sn, max);
}

function greedy(sn: { w: string; start: number }[], max: number): { w: string; start: number }[][] {
  const out: { w: string; start: number }[][] = []; let cur: { w: string; start: number }[] = [];
  for (const x of sn) {
    if (cur.length && len([...cur, x]) > max) { out.push(cur); cur = []; }
    cur.push(x);
  }
  if (cur.length) out.push(cur);
  return out;
}
