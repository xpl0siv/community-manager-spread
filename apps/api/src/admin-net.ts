import type { FastifyInstance } from "fastify";
import { netStatus, tracked, type NetKind, type NetStatus } from "@cms/netwatch";

/** Solo tests: sustituye la red de las sondas. */
export const netProbeDeps: { fetch?: typeof fetch } = {};

/** Servicios externos que usa el panel (noticias, mercado, referencia): una sonda por cada uno. */
const TARGETS: { name: string; url: string }[] = [
  { name: "Noticias (Bing)", url: "https://www.bing.com/news/search?q=ibex&format=rss" },
  {
    name: "Mercado (Yahoo Finance)",
    url: "https://query1.finance.yahoo.com/v8/finance/chart/%5EIBEX?range=5d&interval=1d"
  },
  { name: "Referencia (Wikipedia)", url: "https://es.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json" }
];
export interface ProbeResult {
  name: string;
  ok: boolean;
  ms: number;
  /** HTTP si llegó, o el tipo de fallo de red. */
  detail: string;
  kind?: NetKind;
}

export async function probeNet(): Promise<ProbeResult[]> {
  const f = netProbeDeps.fetch ?? fetch;
  return Promise.all(
    TARGETS.map(async (t): Promise<ProbeResult> => {
      const t0 = Date.now();
      try {
        const res = await tracked(t.url, () =>
          f(t.url, {
            headers: { "user-agent": "Mozilla/5.0 (compatible; media-factory)" },
            signal: AbortSignal.timeout(6000)
          })
        );
        await res.body?.cancel().catch(() => undefined);
        // cualquier respuesta HTTP significa que hay conexión (un 429 o 403 no es un corte)
        return { name: t.name, ok: true, ms: Date.now() - t0, detail: `HTTP ${res.status}` };
      } catch (e) {
        const msg = (e as Error).message ?? "";
        const code = (e as { cause?: { code?: string } }).cause?.code ?? (e as Error).name;
        return { name: t.name, ok: false, ms: Date.now() - t0, detail: `${code || "error"}: ${msg}`.slice(0, 120) };
      }
    })
  );
}

export function registerAdminNet(app: FastifyInstance) {
  /** Estado reciente de la conexión de salida; con `?probe=1` además comprueba ahora mismo cada servicio. */
  app.get<{ Querystring: { probe?: string } }>(
    "/v1/admin/net/status",
    async (req): Promise<{ status: NetStatus; probe?: ProbeResult[] }> => {
      const probe = req.query.probe === "1" ? await probeNet() : undefined;
      return { status: netStatus(), ...(probe ? { probe } : {}) };
    }
  );
}
