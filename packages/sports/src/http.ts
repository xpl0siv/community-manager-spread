/**
 * La clave gratuita de TheSportsDB limita las ráfagas (HTTP 429): este envoltorio espera y reintenta (hasta 2 veces) antes de rendirse,
 * así un marcador o una tabla no se pierden por pedir varias cosas seguidas.
 */
export function retrying(f: typeof fetch, waitMs = 2500): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    for (let n = 0; ; n++) {
      const res = await f(input, init);
      if (res.status !== 429 || n >= 2) return res;
      await new Promise((r) => setTimeout(r, waitMs * (n + 1)));
    }
  }) as typeof fetch;
}
