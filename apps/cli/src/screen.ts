import readline from "node:readline";
import { compose, STAGES, type ScreenState, type StageIndex, type Style } from "./tui.js";

/**
 * Terminal de posición fija: búfer alternativo + redibujado completo ~10 fps. Sin TTY (tests, tuberías) cae a un modo plano que
 * imprime líneas y lee con readline, para que el mismo flujo funcione sin pantalla interactiva.
 */
export class Screen {
  readonly st: Style;
  readonly interactive: boolean;
  private s: ScreenState = { tick: 0, status: "", urls: "", stage: -1, panel: [], logs: [], prompt: "", input: "" };
  private timer?: NodeJS.Timeout;
  private waiter?: (data: string) => void;
  private rl?: readline.Interface;
  private frames: string[];
  onQuit: () => void = () => process.exit(0);

  constructor(o: { color: boolean; fancy: boolean }) {
    this.interactive =
      !!process.stdout.isTTY && !!process.stdin.isTTY && typeof process.stdin.setRawMode === "function";
    this.st = { color: o.color && this.interactive, fancy: o.fancy };
    this.frames = o.fancy ? ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] : ["|", "/", "-", "\\"];
  }
  get spin() {
    return this.frames[this.s.tick % this.frames.length]!;
  }
  get width() {
    return process.stdout.columns ?? 100;
  }
  get height() {
    return process.stdout.rows ?? 30;
  }
  /** Filas disponibles para el panel principal (para paginar tablas). */
  get panelRows() {
    return Math.max(4, this.height - 6 - (this.height >= 26 ? 5 : 3) - 3 - 3);
  }

  start() {
    if (this.interactive) {
      process.stdout.write("\x1b[?1049h\x1b[2J");
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (d: string) => this.onData(d));
      process.stdout.on("resize", () => {
        process.stdout.write("\x1b[2J");
        this.draw();
      });
      this.timer = setInterval(() => {
        this.s.tick++;
        this.draw();
      }, 100);
      this.timer.unref();
      this.draw();
    } else this.rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.interactive) {
      try {
        process.stdin.setRawMode(false);
      } catch {
        /* ya cerrado */
      }
      process.stdout.write("\x1b[?25h\x1b[?1049l");
    }
    this.rl?.close();
  }

  // ---- estado ----
  set(p: Partial<ScreenState>) {
    Object.assign(this.s, p);
    this.draw();
  }
  setStage(i: StageIndex | -1) {
    if (this.s.stage !== i) {
      this.s.stage = i;
      if (!this.interactive && i >= 0) {
        const g = STAGES[i as StageIndex]!;
        console.log(`[${g.key}] ${g.name}`);
      }
    }
  }
  panel(lines: string[]) {
    this.s.panel = lines;
    if (!this.interactive) for (const l of lines) console.log(l);
    else this.draw();
  }
  log(line: string) {
    this.s.logs.push(line);
    if (this.s.logs.length > 200) this.s.logs.splice(0, 100);
    if (!this.interactive) console.log(line);
  }
  busy(label?: string) {
    this.s.busy = label;
    if (!this.interactive && label) console.log(`  ${label}`);
  }

  // ---- entrada ----
  private onData(d: string) {
    if (d === "\x03") {
      this.onQuit();
      return;
    }
    this.waiter?.(d);
  }
  /** Una sola tecla de las permitidas (Enter = `def`). Sin Enter: la UI no se mueve. */
  async key(prompt: string, allowed: string, def?: string): Promise<string> {
    const set = allowed.toLowerCase(),
      any = allowed === "*";
    if (!this.interactive) {
      const a = (await new Promise<string>((r) => this.rl!.question(`${prompt} `, r))).trim().toLowerCase()[0] ?? "";
      return any ? a || (def ?? "") : set.includes(a) && a ? a : (def ?? "");
    }
    this.s.prompt = `${prompt} `;
    this.s.input = "";
    this.draw();
    return new Promise((resolve) => {
      this.waiter = (d) => {
        const first = d.startsWith("\x1b") ? d : ([...d][0] ?? "");
        const k = first === "\r" || first === "\n" ? (def ?? "") : first.toLowerCase();
        if (any && d !== "\x1b[A" && !d.startsWith("\x1b")) {
          this.waiter = undefined;
          this.s.prompt = "";
          this.s.input = "";
          this.draw();
          resolve(k || "\r");
        } else if (k && k.length === 1 && set.includes(k)) {
          this.waiter = undefined;
          this.s.prompt = "";
          this.s.input = "";
          this.draw();
          resolve(k);
        } else if (d === "\x1b") {
          this.waiter = undefined;
          this.s.prompt = "";
          this.draw();
          resolve(def ?? "");
        }
      };
    });
  }
  /** Línea de texto en la última fila (Enter acepta, Esc cancela → ""). */
  async line(prompt: string): Promise<string> {
    if (!this.interactive) return (await new Promise<string>((r) => this.rl!.question(`${prompt} `, r))).trim();
    this.s.prompt = `${prompt} `;
    this.s.input = "";
    this.draw();
    return new Promise((resolve) => {
      this.waiter = (d) => {
        if (d === "\x1b") {
          this.waiter = undefined;
          this.s.prompt = "";
          this.s.input = "";
          this.draw();
          resolve("");
          return;
        }
        if (d.startsWith("\x1b")) return; // flechas y otras secuencias
        // un bloque puede traer varias teclas (pegado, o «texto + Enter» llegados juntos): se procesan una a una
        for (const ch of d) {
          if (ch === "\r" || ch === "\n") {
            const v = this.s.input.trim();
            this.waiter = undefined;
            this.s.prompt = "";
            this.s.input = "";
            this.draw();
            resolve(v);
            return;
          }
          if (ch === "\x7f" || ch === "\b") this.s.input = [...this.s.input].slice(0, -1).join("");
          else if (ch >= " ") this.s.input += ch;
        }
        this.draw();
      };
    });
  }

  /**
   * Texto de varias líneas (pegado o escrito): los saltos de línea se conservan; termina con una línea que sea solo «.» (y Enter);
   * Esc cancela (→ ""). `label` se muestra en la fila de entrada junto al nº de caracteres y el final de lo escrito.
   */
  async multiline(label: string, max = 100_000): Promise<string> {
    if (!this.interactive) {
      const out: string[] = [];
      for (;;) {
        const l = await new Promise<string>((r) => this.rl!.question(out.length ? "" : `${label} `, r));
        if (l.trim() === ".") break;
        out.push(l);
        if (out.length > 5000) break;
      }
      return out.join("\n").trim();
    }
    let buf = "";
    const show = () => {
      // oxlint-disable-next-line unicorn/no-useless-spread -- buf es un string: el spread lo parte en caracteres (sin él no hay .map)
      const tail = [...buf.slice(-38)].map((c) => (c === "\n" ? "¶" : c)).join("");
      this.s.prompt = `${label} (${buf.length} car.) …`;
      this.s.input = tail;
      this.draw();
    };
    show();
    return new Promise((resolve) => {
      const done = (v: string) => {
        this.waiter = undefined;
        this.s.prompt = "";
        this.s.input = "";
        this.draw();
        resolve(v);
      };
      this.waiter = (d) => {
        if (d === "\x1b") return done("");
        if (d.startsWith("\x1b")) return;
        for (const ch of d.replace(/\r\n?/g, "\n")) {
          if (ch === "\n") {
            const nl = buf.lastIndexOf("\n"),
              last = buf.slice(nl + 1);
            if (last.trim() === ".") return done(buf.slice(0, nl < 0 ? 0 : nl).trim());
            if (buf.length < max) buf += "\n";
          } else if (ch === "\x7f" || ch === "\b") buf = buf.slice(0, -1);
          else if (ch >= " " || ch === "\t") {
            if (buf.length < max) buf += ch;
          }
        }
        show();
      };
    });
  }

  draw() {
    if (!this.interactive) return;
    const rows = this.height,
      cols = this.width;
    const lines = compose(this.s, cols, rows, this.st, this.frames);
    let buf = "\x1b[?25l";
    lines.forEach((l, i) => {
      buf += `\x1b[${i + 1};1H\x1b[2K${l}`;
    });
    const last = lines[lines.length - 1] ?? "";
    // cursor visible al final de la línea de entrada solo mientras se espera texto
    buf += this.waiter
      ? `\x1b[${rows};${Math.min(cols, [...last.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")].length + 1)}H\x1b[?25h`
      : "";
    process.stdout.write(buf);
  }
}
