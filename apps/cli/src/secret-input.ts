/**
 * Lectura de secretos (tokens, claves) SIN eco en la terminal: no quedan en pantalla, en el historial del terminal ni en una grabación.
 * En una terminal real se lee en modo «raw» y se muestra un «•» por carácter; si la entrada no es una terminal (pipe, CI) se lee una línea.
 */
import readline from "node:readline/promises";

export type KeyResult = { buf: string; done?: boolean; cancel?: boolean };

/** Aplica una pulsación (o un bloque pegado) al texto acumulado. Pura: se prueba sin terminal. */
export function applyKeys(buf: string, chunk: string): KeyResult {
  let b = buf;
  for (const ch of chunk) {
    if (ch === "\r" || ch === "\n") return { buf: b, done: true };
    if (ch === "\u0003") return { buf: "", cancel: true }; // Ctrl+C
    if (ch === "\u0004") return { buf: b, done: true }; // Ctrl+D
    if (ch === "\u007f" || ch === "\b") b = [...b].slice(0, -1).join("");
    else if (ch === "\u0015")
      b = ""; // Ctrl+U: borra la línea
    else if (ch >= " ") b += ch;
  }
  return { buf: b };
}

export async function askHidden(
  prompt: string,
  io: { input: NodeJS.ReadStream; output: NodeJS.WriteStream } = { input: process.stdin, output: process.stdout }
): Promise<string> {
  const { input, output } = io;
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    const rl = readline.createInterface({ input, output, terminal: false });
    try {
      output.write(prompt);
      return (await rl.question("")).trim();
    } finally {
      rl.close();
    }
  }
  output.write(prompt);
  const wasRaw = input.isRaw;
  input.setRawMode(true);
  input.resume();
  input.setEncoding("utf8");
  try {
    return await new Promise<string>((resolve, reject) => {
      let buf = "";
      const onData = (chunk: string) => {
        const before = [...buf].length;
        const r = applyKeys(buf, chunk);
        buf = r.buf;
        if (r.cancel) {
          input.off("data", onData);
          output.write("\n");
          reject(new Error("Cancelado"));
          return;
        }
        const after = [...buf].length;
        if (after > before) output.write("•".repeat(after - before));
        else if (after < before) output.write("\b \b".repeat(before - after));
        if (r.done) {
          input.off("data", onData);
          output.write("\n");
          resolve(buf.trim());
        }
      };
      input.on("data", onData);
    });
  } finally {
    input.setRawMode(wasRaw);
    input.pause();
  }
}
