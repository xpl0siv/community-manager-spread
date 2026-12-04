/** Formato legible de los logs JSON (pino) de la API y los workers, para mostrarlos en una sola terminal. */
const C = {
  dim: "\x1b[2m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  green: "\x1b[32m",
  cyan: "\x1b[36m",
  magenta: "\x1b[35m",
  bold: "\x1b[1m",
  off: "\x1b[0m"
};
const SKIP = new Set([
  "level",
  "time",
  "pid",
  "hostname",
  "msg",
  "reqId",
  "correlationId",
  "req",
  "res",
  "responseTime"
]);
const NOISE = new Set(["incoming request", "request completed"]);

export interface FormatOptions {
  color?: boolean;
  verbose?: boolean;
}

/** Devuelve la línea formateada, o undefined si es ruido (peticiones HTTP correctas). */
export function formatLog(tag: string, raw: string, o: FormatOptions = {}): string | undefined {
  const col = (c: string, s: string) => (o.color === false ? s : `${c}${s}${C.off}`);
  const line = raw.replace(/\r?\n$/, "");
  if (!line.trim()) return undefined;
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(line);
  } catch {
    return `${col(C.dim, tag.padEnd(7))} ${line}`;
  }
  const msg = String(j.msg ?? "");
  const status = (j.res as { statusCode?: number } | undefined)?.statusCode;
  if (!o.verbose && NOISE.has(msg) && (status === undefined || status < 400)) return undefined;
  const level = Number(j.level ?? 30);
  const icon = level >= 50 ? col(C.red, "✗") : level >= 40 ? col(C.yellow, "⚠") : col(C.green, "•");
  const t = typeof j.time === "number" ? new Date(j.time).toTimeString().slice(0, 8) : "        ";
  const extras = Object.entries(j)
    .filter(([k, v]) => !SKIP.has(k) && v !== undefined && v !== null)
    .map(
      ([k, v]) =>
        `${k}=${k === "id" || k === "jobId" ? String(v).slice(0, 8) : typeof v === "object" ? JSON.stringify(v) : String(v)}`
    );
  const req = j.req as { method?: string; url?: string } | undefined;
  const text = msg || (req ? `${req.method} ${req.url}` : "");
  const body = level >= 50 ? col(C.red, text) : level >= 40 ? col(C.yellow, text) : text;
  return `${col(C.dim, t)} ${col(tag === "api" ? C.cyan : C.magenta, tag.padEnd(7))} ${icon} ${body}${extras.length ? col(C.dim, `  ${extras.join(" ")}`) : ""}`;
}
