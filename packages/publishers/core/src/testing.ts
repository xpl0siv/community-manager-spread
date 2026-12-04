/** `fetch` simulado para los tests de los adaptadores: se registran rutas y se inspeccionan las llamadas. */
export interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}
export type Handler = (call: Call) => Response | Promise<Response>;

export function fakeFetch(routes: [RegExp | string, Handler][]): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const f = (async (input: URL | string | Request, init: RequestInit = {}) => {
    const url = String(input);
    const method = (init.method ?? "GET").toUpperCase();
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((v, k) => {
      headers[k] = v;
    });
    let body: unknown = init.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        /* texto o formulario */
      }
    }
    const call = { method, url, headers, body };
    calls.push(call);
    const key = `${method} ${url}`;
    for (const [pattern, handler] of routes) {
      if (typeof pattern === "string" ? key === pattern || key.startsWith(pattern) : pattern.test(key))
        return handler(call);
    }
    throw new Error(`fetch simulado: sin ruta para ${key}`);
  }) as typeof fetch;
  return { fetch: f, calls };
}

export const json = (b: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", ...headers } });
