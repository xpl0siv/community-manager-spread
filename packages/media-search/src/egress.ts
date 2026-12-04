/**
 * Salida a Internet hacia URLs AJENAS (feeds, noticias, imágenes): quién nos ve y cuánto pedimos.
 *
 *  - `EGRESS_PROXY_URL` (http://[usuario:clave@]host:puerto): todo el tráfico hacia URLs ajenas sale por ese proxy (p. ej. el proxy HTTP de un
 *    contenedor VPN). Si está definida y falla, NO se cae a conexión directa: el servidor ajeno nunca ve tu IP por un descuido.
 *  - `OUTBOUND_USER_AGENT`: identificación neutra para URLs ajenas (por defecto sin enlace al repositorio ni a tu usuario).
 *  - Límites: peticiones por hora, hosts nuevos por hora y pausa creciente de un host que contesta 403/429 (no parecer un escáner).
 */
export interface EgressConfig {
  proxy?: URL;
  userAgent: string;
  maxPerHour: number;
  maxNewHostsPerHour: number;
}

export const NEUTRAL_USER_AGENT = "Mozilla/5.0 (compatible; FeedReader/1.0)";

const posInt = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : d;
};

/** Lee la configuración del entorno (se llama en cada petición: se puede cambiar sin reiniciar los tests). Lanza si el proxy no es válido. */
export function egressConfig(env: NodeJS.ProcessEnv = process.env): EgressConfig {
  let proxy: URL | undefined;
  const raw = env.EGRESS_PROXY_URL?.trim();
  if (raw) {
    try {
      proxy = new URL(raw);
    } catch {
      throw new Error("EGRESS_PROXY_URL no es una URL válida (usa http://host:puerto)");
    }
    if (proxy.protocol !== "http:")
      throw new Error("EGRESS_PROXY_URL debe empezar por http:// (proxy HTTP con CONNECT)");
  }
  return {
    proxy,
    userAgent: env.OUTBOUND_USER_AGENT?.trim() || NEUTRAL_USER_AGENT,
    maxPerHour: posInt(env.EGRESS_MAX_PER_HOUR, 1500),
    maxNewHostsPerHour: posInt(env.EGRESS_MAX_NEW_HOSTS_PER_HOUR, 400)
  };
}
export const outboundUserAgent = () => egressConfig().userAgent;

const HOUR = 3_600_000;
const PAUSE_BASE = 10 * 60_000;
const PAUSE_MAX = 6 * HOUR;

/** Contadores en memoria (por proceso: API y workers llevan los suyos; se reinician con el servicio). */
export class EgressGuard {
  private hits: number[] = [];
  private hosts = new Map<string, number>();
  private penalty = new Map<string, { n: number; until: number }>();

  /** Lanza si hay que frenar; si no, cuenta la petición. */
  before(host: string, cfg: EgressConfig, now = Date.now()): void {
    const h = host.toLowerCase();
    const p = this.penalty.get(h);
    if (p && p.until > now)
      throw new Error(
        `Servidor en pausa por exceso de rechazos (403/429): reintento en ${Math.ceil((p.until - now) / 60_000)} min`
      );
    this.hits = this.hits.filter((t) => now - t < HOUR);
    for (const [k, t] of this.hosts) if (now - t >= HOUR) this.hosts.delete(k);
    if (this.hits.length >= cfg.maxPerHour)
      throw new Error(`Límite de peticiones salientes por hora alcanzado (${cfg.maxPerHour}); espera un rato`);
    if (!this.hosts.has(h) && this.hosts.size >= cfg.maxNewHostsPerHour)
      throw new Error(`Demasiados servidores distintos en la última hora (${cfg.maxNewHostsPerHour}); espera un rato`);
    this.hits.push(now);
    this.hosts.set(h, this.hosts.get(h) ?? now);
  }

  /** Registra el resultado: dos 403/429 seguidos pausan el host (10 min, el doble cada vez, hasta 6 h); un éxito lo perdona. */
  after(host: string, status: number, now = Date.now()): void {
    const h = host.toLowerCase();
    if (status === 403 || status === 429) {
      // el primer rechazo se tolera (la descarga reintenta una vez tras esperar); desde el segundo seguido, pausa creciente
      const n = (this.penalty.get(h)?.n ?? 0) + 1;
      this.penalty.set(h, { n, until: n < 2 ? now : now + Math.min(PAUSE_BASE * 2 ** (n - 2), PAUSE_MAX) });
    } else if (status >= 200 && status < 400) this.penalty.delete(h);
  }
  reset(): void {
    this.hits = [];
    this.hosts.clear();
    this.penalty.clear();
  }
}
export const egress = new EgressGuard();
