/**
 * Vigilancia de la conexión de SALIDA (hacia internet) del servidor: cada petición a un servicio externo se anota como «llegó» o «no llegó».
 * Un error HTTP (429, 500…) significa que HAY conexión; solo cuentan como corte los fallos de red (DNS, reset, timeout, rechazo, TLS). Una mezcla de
 * éxitos y fallos en una ventana corta es un MICROCORTE: la persona decide cuándo volver a intentarlo (nada se reintenta solo en bucle).
 */
export type NetKind = "timeout" | "dns" | "reset" | "refused" | "tls" | "other";
export interface NetEvent {
  at: number;
  host: string;
  ok: boolean;
  kind?: NetKind;
  msg?: string;
}
export type NetState = "unknown" | "ok" | "flaky" | "offline";

const ring: NetEvent[] = [];
let seq = 0; // total de eventos anotados (sirve de marca para medir «lo que pasó durante esta operación»)
const MAX = 300;

/** ¿Es un fallo de RED? (no lo es un error HTTP, de formato ni de nuestras propias comprobaciones). Devuelve su tipo o `undefined`. */
export function classifyNetError(e: unknown): NetKind | undefined {
  const err = e as {
    name?: string;
    code?: string;
    message?: string;
    cause?: { code?: string; name?: string; message?: string };
  };
  const code = String(err?.cause?.code ?? err?.code ?? "");
  const name = String(err?.name ?? err?.cause?.name ?? "");
  const msg = String(err?.message ?? "");
  if (/^HTTP \d{3}/.test(msg) || /respondió HTTP/.test(msg)) return undefined;
  if (/ENOTFOUND|EAI_AGAIN|EAI_FAIL/.test(code)) return "dns";
  if (/ECONNREFUSED/.test(code)) return "refused";
  if (/ECONNRESET|EPIPE|UND_ERR_SOCKET|ECONNABORTED|ENETRESET|ENETUNREACH|EHOSTUNREACH|ENETDOWN/.test(code))
    return "reset";
  if (
    /ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT/.test(code) ||
    /^(TimeoutError|AbortError)$/.test(name)
  )
    return "timeout";
  if (/CERT|TLS|SSL|ERR_TLS/.test(code)) return "tls";
  if (/^fetch failed$/i.test(msg) || (name === "TypeError" && /fetch|network/i.test(msg))) return "other";
  return undefined;
}

export function noteNet(host: string, ok: boolean, err?: unknown, kind?: NetKind) {
  const k = ok ? undefined : (kind ?? classifyNetError(err) ?? "other");
  ring.push({
    at: Date.now(),
    host,
    ok,
    kind: k,
    msg: ok ? undefined : String((err as Error)?.message ?? "").slice(0, 120)
  });
  seq++;
  if (ring.length > MAX) ring.shift();
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname;
  } catch {
    return u.slice(0, 40);
  }
};

/** Ejecuta una petición externa y anota si llegó. Los errores HTTP cuentan como «llegó»; no cambia el resultado ni el error. */
export async function tracked<T>(url: string, fn: () => Promise<T>): Promise<T> {
  const host = hostOf(url);
  try {
    const r = await fn();
    noteNet(host, true);
    return r;
  } catch (e) {
    const k = classifyNetError(e);
    if (k) noteNet(host, false, e, k);
    else noteNet(host, true); // no es de red (HTTP, formato…): el servidor respondió
    throw e;
  }
}

/** Marca para medir lo ocurrido a partir de ahora (ver `netSince`). */
export const netMark = () => seq;

export interface NetDelta {
  ok: number;
  failed: number;
  kinds: Partial<Record<NetKind, number>>;
  hosts: string[];
  /** Éxitos y fallos mezclados: microcortes. */
  flaky: boolean;
}
export function netSince(mark: number): NetDelta {
  const n = Math.min(Math.max(0, seq - mark), ring.length);
  const ev = n ? ring.slice(-n) : [];
  const failed = ev.filter((e) => !e.ok);
  const kinds: NetDelta["kinds"] = {};
  for (const f of failed) kinds[f.kind!] = (kinds[f.kind!] ?? 0) + 1;
  return {
    ok: ev.length - failed.length,
    failed: failed.length,
    kinds,
    hosts: [...new Set(failed.map((f) => f.host))],
    flaky: failed.length > 0 && failed.length < ev.length
  };
}

export interface NetStatus {
  state: NetState;
  ok: number;
  failed: number;
  windowMs: number;
  lastOkAt?: number;
  lastFailAt?: number;
  lastError?: string;
  /** Fallos por tipo en la ventana. */
  kinds: Partial<Record<NetKind, number>>;
}
/**
 * Estado reciente: `offline` si los 2 últimos intentos fallaron; `flaky` (microcortes) si hubo fallos y también éxitos en la ventana;
 * `ok` si todo llegó; `unknown` si no hay datos.
 */
export function netStatus(windowMs = 10 * 60_000, now = Date.now()): NetStatus {
  const ev = ring.filter((e) => now - e.at <= windowMs);
  const failed = ev.filter((e) => !e.ok);
  const lastOk = [...ev].reverse().find((e) => e.ok);
  const lastFail = [...ev].reverse().find((e) => !e.ok);
  const last2 = ev.slice(-2);
  const kinds: NetStatus["kinds"] = {};
  for (const f of failed) kinds[f.kind!] = (kinds[f.kind!] ?? 0) + 1;
  let state: NetState = "unknown";
  if (ev.length) {
    if (!failed.length) state = "ok";
    else if (last2.length >= 2 && last2.every((e) => !e.ok)) state = "offline";
    else state = "flaky";
  }
  return {
    state,
    ok: ev.length - failed.length,
    failed: failed.length,
    windowMs,
    lastOkAt: lastOk?.at,
    lastFailAt: lastFail?.at,
    lastError: lastFail?.msg,
    kinds
  };
}

/** Solo tests. */
export function _resetNet() {
  ring.length = 0;
  seq = 0;
}
