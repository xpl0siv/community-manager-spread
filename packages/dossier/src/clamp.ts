import type { Dossier } from "./types.js";

/**
 * Ajusta TODOS los textos y listas del dossier a los límites del contrato (`DossierData`): una frase larga, una fuente con nombre enorme o
 * demasiados avisos no pueden dejar el dossier inválido (antes: «dossier_invalid» al crear el vídeo). Recorta con «…» y no toca las cifras.
 */
const SYMBOL = /^[A-Z0-9^][A-Z0-9.\-=/^]{0,15}$/;
const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, Math.max(0, n - 1)).trimEnd()}…`);
const opt = (s: string | undefined, n: number) => (s === undefined ? undefined : cut(s, n));

export function clampDossier(d: Dossier): Dossier {
  return {
    ...d,
    topic: cut(d.topic, 200),
    kicker: cut(d.kicker, 60),
    headline: cut(d.headline, 80),
    hook: { ...d.hook, value: cut(d.hook.value, 12), text: cut(d.hook.text, 80) },
    tickers: d.tickers.slice(0, 4).map((t) => ({
      ...t,
      id: cut(t.id, 20),
      ticker: cut(t.ticker, 20),
      name: cut(t.name, 60),
      proxy: opt(t.proxy, 60),
      // un símbolo raro no invalida el dossier: solo se pierde poder refrescar ese valor el día del render (se usan los precios guardados)
      ...(t.symbol && SYMBOL.test(t.symbol) ? {} : { symbol: undefined, provider: undefined }),
      source: cut(t.source, 40),
      events: t.events.slice(0, 6).map((e) => ({
        ...e,
        excerpt: cut(e.excerpt, 300),
        source: cut(e.source, 120),
        url: cut(e.url, 500),
        label: cut(e.label, 40),
        note: opt(e.note, 200)
      }))
    })),
    comparison: d.comparison
      ? {
          ...d.comparison,
          title: cut(d.comparison.title, 80),
          ticker: cut(d.comparison.ticker, 20),
          name: cut(d.comparison.name, 60),
          currency: cut(d.comparison.currency, 8),
          kind: cut(d.comparison.kind, 12),
          summary: cut(d.comparison.summary, 400),
          rows: d.comparison.rows.slice(0, 4).map((r) => ({
            ...r,
            label: cut(r.label, 80),
            source: cut(r.source, 120),
            url: cut(r.url, 500),
            excerpt: cut(r.excerpt, 300)
          }))
        }
      : undefined,
    checks: (d.checks ?? []).slice(0, 12).map((c) => ({
      ...c,
      ticker: cut(c.ticker, 20),
      name: cut(c.name, 60),
      excerpt: cut(c.excerpt, 400),
      source: cut(c.source, 120),
      url: cut(c.url, 500),
      said: cut(c.said, 40),
      real: cut(c.real, 200)
    })),
    own: (d.own ?? []).slice(0, 6).map((x) => cut(x, 300)),
    balance: d.balance.slice(0, 6).map((r) => ({
      ...r,
      label: cut(r.label, 80),
      text: cut(r.text, 300),
      source: opt(r.source, 120)
    })),
    verdict: { text: cut(d.verdict.text, 300) },
    sources: d.sources.slice(0, 12).map((s) => ({
      ...s,
      title: cut(s.title, 300),
      url: cut(s.url, 500),
      source: cut(s.source, 120)
    })),
    warnings: d.warnings.slice(0, 20).map((w) => cut(w, 300))
  };
}
