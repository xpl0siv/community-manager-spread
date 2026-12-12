import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { Readable } from "node:stream";
import tls from "node:tls";
import { egress, egressConfig } from "./egress.js";
import type { IncomingMessage } from "node:http";

/**
 * Escudo SSRF para todo lo que el servidor descarga de una URL ajena (feeds, noticias, imágenes).
 *
 * Amenaza: una URL «pública» (un RSS importado, una noticia) que redirige (open redirect) o cuyo DNS cambia («rebinding») hacia la red interna
 * o los metadatos de la nube (169.254.169.254, localhost, redes Docker…). Capas:
 *  1. `isPrivateAddress`: lista completa de direcciones no públicas, también IPv6 (mapeadas en hexadecimal, NAT64, 6to4, Teredo…).
 *  2. `pinnedFetch`: la dirección se valida EN EL MOMENTO DE CONECTAR (no antes), así que la IP comprobada es la IP usada: no hay carrera DNS.
 *  3. `fetchFollowing`: redirecciones manuales, una a una, con la misma validación en cada salto: solo https, puerto 443, sin credenciales,
 *     máximo de saltos y el recorrido queda registrado (`chain`) para avisar de saltos a otro sitio.
 */

const V4 = (ip: string): number[] => ip.split(".").map(Number);

function privateV4(ip: string): boolean {
  const [a = 0, b = 0, c = 0] = V4(ip);
  return (
    a === 0 || // «esta red»
    a === 10 ||
    a === 127 ||
    a >= 224 || // multicast, reservado y broadcast
    (a === 100 && b >= 64 && b <= 127) || // CGNAT (incluye 100.100.100.200, metadatos de Alibaba)
    (a === 169 && b === 254) || // enlace local y metadatos de AWS/GCP/Azure
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

/** Expande una IPv6 válida a sus 8 grupos de 16 bits (admite la cola IPv4 «::ffff:1.2.3.4»). */
function groups6(ip: string): number[] | undefined {
  let s = ip.toLowerCase().split("%")[0]!;
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) {
    const [a = 0, b = 0, c = 0, d = 0] = V4(tail[1]!);
    s = s.slice(0, -tail[1]!.length) + ((a << 8) | b).toString(16) + ":" + ((c << 8) | d).toString(16);
  }
  const [head = "", rest] = s.split("::");
  const h = head ? head.split(":") : [];
  const t = rest === undefined ? [] : rest ? rest.split(":") : [];
  const fill = rest === undefined ? 0 : 8 - h.length - t.length;
  if (fill < 0 || (rest === undefined && h.length !== 8)) return undefined;
  const all = [...h, ...Array(fill).fill("0"), ...t].map((x) => parseInt(x, 16));
  return all.length === 8 && all.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? all : undefined;
}

const v4of = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

/** true si la dirección NO es un destino público seguro. Una cadena que no es una IP válida también se rechaza. */
export function isPrivateAddress(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) return privateV4(ip);
  if (v !== 6) return true;
  const g = groups6(ip);
  if (!g) return true;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g;
  if (g.every((x) => x === 0) || (g.slice(0, 7).every((x) => x === 0) && g7 === 1)) return true; // :: y ::1
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0))
    return privateV4(v4of(g6, g7)); // ::ffff:a.b.c.d y ::a.b.c.d
  if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return privateV4(v4of(g6, g7)); // NAT64 64:ff9b::/96
  if (g0 === 0x2002) return privateV4(v4of(g1, g2)); // 6to4: lleva una IPv4 dentro
  if (g0 === 0x2001 && g1 === 0) return true; // Teredo
  if (g0 === 0x100 && g1 === 0 && g2 === 0 && g3 === 0) return true; // descarte 100::/64
  if (g0 === 0x2001 && g1 === 0xdb8) return true; // documentación
  if ((g0 & 0xfe00) === 0xfc00) return true; // únicas locales fc00::/7
  if ((g0 & 0xffc0) === 0xfe80) return true; // enlace local fe80::/10
  if ((g0 & 0xffc0) === 0xfec0) return true; // site-local (obsoleta)
  return (g0 & 0xff00) === 0xff00; // multicast
}

export type Resolver = (host: string) => Promise<string[]>;
export const systemResolver: Resolver = (host) =>
  new Promise((resolve, reject) =>
    dnsLookup(host, { all: true }, (err, list) => (err ? reject(err) : resolve(list.map((r) => r.address))))
  );

/**
 * Función `lookup` para `https.request`: resuelve y valida en el momento de conectar. Si CUALQUIER respuesta es no pública, se rechaza
 * todo el nombre (un atacante puede mezclar una IP pública y una privada para ganar la carrera).
 */
export function guardedLookup(
  isAllowed: (ip: string) => boolean = (ip) => !isPrivateAddress(ip),
  resolve: Resolver = systemResolver
) {
  return (host: string, opts: { all?: boolean } | undefined, cb: (...a: any[]) => void): void => {
    resolve(host).then(
      (addrs) => {
        if (!addrs.length || !addrs.every(isAllowed)) return cb(new Error("La URL apunta a una dirección no pública"));
        const list = addrs.map((address) => ({ address, family: net.isIP(address) }));
        if (opts?.all) cb(null, list);
        else cb(null, list[0]!.address, list[0]!.family);
      },
      (e: Error) => cb(e)
    );
  };
}

export interface PinnedOptions {
  /** Solo para tests: qué direcciones se aceptan al conectar (por defecto, las públicas). */
  isAllowed?: (ip: string) => boolean;
  ca?: string;
  /** Solo para tests: resolvedor de nombres para el camino con proxy. */
  resolve?: Resolver;
  /** Solo para tests: proxy de salida (por defecto, `EGRESS_PROXY_URL`). */
  proxy?: URL | null;
}

type Init = { headers?: Record<string, string>; signal?: AbortSignal };

function toResponse(res: IncomingMessage): Response {
  const headers = new Headers();
  for (const [k, v] of Object.entries(res.headers))
    for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) headers.append(k, x);
  const status = res.statusCode ?? 502;
  const nullBody = status === 204 || status === 205 || status === 304 || (status >= 300 && status < 400);
  if (nullBody) res.resume();
  return new Response(nullBody ? null : (Readable.toWeb(res) as ReadableStream), {
    status: status < 200 ? 502 : status,
    headers
  });
}

/** Abre un túnel CONNECT por el proxy hasta una IP YA VALIDADA (nunca se le pasa el nombre: el proxy no vuelve a resolver). */
function tunnel(proxy: URL, ip: string, port: string, signal?: AbortSignal): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const target = `${net.isIP(ip) === 6 ? `[${ip}]` : ip}:${port}`;
    const headers: Record<string, string> = { host: target };
    if (proxy.username)
      headers["proxy-authorization"] =
        `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString("base64")}`;
    const req = http.request({
      host: proxy.hostname,
      port: proxy.port || 80,
      method: "CONNECT",
      path: target,
      headers,
      signal
    });
    req.on("connect", (res, socket) => {
      if (res.statusCode === 200) return resolve(socket);
      socket.destroy();
      reject(new Error(`El proxy de salida rechazó la conexión (HTTP ${res.statusCode})`));
    });
    req.on("error", (e) => reject(new Error(`No se pudo usar el proxy de salida: ${e.message}`)));
    req.end();
  });
}

/**
 * `fetch` mínimo (GET, sin seguir redirecciones, sin compresión) cuya conexión valida la IP al conectar. Con `EGRESS_PROXY_URL` la conexión
 * va por el proxy, pero la IP se resuelve y valida AQUÍ y es la que se pide al proxy (no hay ventana de rebinding en el proxy); el certificado
 * se verifica contra el nombre original. Si el proxy está configurado y falla, no hay conexión directa de reserva.
 */
export function createPinnedFetch(p: PinnedOptions = {}): typeof fetch {
  const isAllowed = p.isAllowed ?? ((ip: string) => !isPrivateAddress(ip));
  const lookup = guardedLookup(p.isAllowed);
  const resolve = p.resolve ?? systemResolver;
  return (async (input: URL | string, init?: Init): Promise<Response> => {
    const u = new URL(String(input));
    if (u.protocol !== "https:") throw new Error("Solo se permiten URLs https");
    const host = u.hostname.replace(/^\[|\]$/g, "");
    const proxy = p.proxy === undefined ? egressConfig().proxy : (p.proxy ?? undefined);
    let createConnection: (() => net.Socket) | undefined;
    if (proxy) {
      const addrs = net.isIP(host) ? [host] : await resolve(host);
      if (!addrs.length || !addrs.every(isAllowed)) throw new Error("La URL apunta a una dirección no pública");
      const ip = addrs.find((a) => net.isIP(a) === 4) ?? addrs[0]!;
      const sock = await tunnel(proxy, ip, u.port || "443", init?.signal);
      const secure = tls.connect({ socket: sock, servername: net.isIP(host) ? undefined : host, ca: p.ca });
      createConnection = () => secure;
    }
    return new Promise<Response>((res, rej) => {
      const req = https.request(
        {
          hostname: host,
          port: u.port || 443,
          path: `${u.pathname}${u.search}`,
          method: "GET",
          headers: { ...init?.headers, "accept-encoding": "identity", host: u.host },
          ...(createConnection ? { createConnection } : { lookup: lookup as never, ca: p.ca }),
          signal: init?.signal
        },
        (r) => res(toResponse(r))
      );
      req.on("error", rej);
      req.end();
    });
  }) as unknown as typeof fetch;
}
export const pinnedFetch = createPinnedFetch();

let override: typeof fetch | undefined;
/** SOLO PARA TESTS: sustituye el cliente de conexión por uno simulado (sin red). Llamar sin argumentos lo restaura. */
export function setFetchOverrideForTests(f?: typeof fetch): void {
  override = f;
}

// ---------- redirecciones ----------
/** Dominio «del sitio» (eTLD+1 aproximado): `www.a.com` y `feeds.a.com` son el mismo sitio; `a.com` y `b.com` no. */
export function siteOf(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, "").split(".");
  const second = new Set(["co", "com", "org", "net", "gov", "edu", "ac"]);
  const n = parts.length >= 3 && parts[parts.length - 1]!.length === 2 && second.has(parts[parts.length - 2]!) ? 3 : 2;
  return parts.slice(-n).join(".");
}

export type Check = (raw: string) => Promise<URL>;
export interface FollowOptions {
  fetch?: typeof fetch;
  /** Valida cada URL antes de pedirla (esquema, credenciales, DNS público). */
  check: Check;
  headers: Record<string, string>;
  timeoutMs: number;
  maxHops?: number;
  /** false: los rechazos 403/429 de este servidor no lo ponen en pausa (APIs de miniaturas con su propio control de concurrencia). */
  pause?: boolean;
}
export interface Followed {
  res: Response;
  /** Dirección de la que viene la respuesta. */
  finalUrl: string;
  /** Todas las direcciones visitadas, en orden (la primera es la pedida). */
  chain: string[];
  /** Host final si la redirección salió a OTRO sitio (señal típica de open redirect); undefined si no. */
  crossSite?: string;
}

/**
 * GET con redirecciones manuales: cada salto se valida igual que la primera URL, solo https y puerto 443, sin bucles ni cadenas largas.
 * Una URL que redirige a la red interna, a una IP, a `http://` o a otro puerto falla con un mensaje claro.
 */
export async function fetchFollowing(url: string, o: FollowOptions): Promise<Followed> {
  const f = o.fetch ?? override ?? pinnedFetch;
  const max = o.maxHops ?? 4;
  const chain: string[] = [];
  let current = url;
  for (let hop = 0; hop <= max; hop++) {
    const u = await o.check(current);
    if (u.port && u.port !== "443") throw new Error("Puerto no permitido (solo 443)");
    if (chain.includes(u.href)) throw new Error("Bucle de redirecciones");
    chain.push(u.href);
    egress.before(u.hostname, egressConfig());
    const res = await f(u, { redirect: "manual", headers: o.headers, signal: AbortSignal.timeout(o.timeoutMs) });
    if (o.pause !== false) egress.after(u.hostname, res.status);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel().catch(() => undefined);
      if (!loc) throw new Error("Redirección sin destino");
      const next = new URL(loc, u);
      if (next.protocol !== "https:") throw new Error("Redirige a una URL que no es https (no se sigue por seguridad)");
      current = next.href;
      continue;
    }
    const first = new URL(chain[0]!).hostname;
    const last = u.hostname;
    return { res, finalUrl: u.href, chain, crossSite: siteOf(first) === siteOf(last) ? undefined : last };
  }
  throw new Error("Demasiadas redirecciones");
}
