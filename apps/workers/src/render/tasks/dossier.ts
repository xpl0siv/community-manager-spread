import type { Config } from "@cms/config";
import { INSTRUMENTS, fetchSeries, type Instrument, type SeriesFull } from "@cms/market";
import { refreshDossier, type Dossier } from "@cms/dossier";
import { resolveInside } from "@cms/storage";
import { msg, type Analysis, type WarnLog } from "../shared.js";

export interface DossierTaskInput {
  id: string;
  a: Analysis;
  /** Formato de bolsa activo (solo motor nativo); si no, no hay nada que recalcular. */
  dossierWanted: boolean;
  config: Pick<Config, "TWELVEDATA_API_KEY">;
  log: WarnLog;
  root: string;
  dossierSeries?: (i: Instrument, days: number) => Promise<SeriesFull>;
}

/** Instrumento de un valor del dossier: el del catálogo o, si se halló por búsqueda al crearlo, reconstruido desde lo guardado. */
function instrumentOf(t: Dossier["tickers"][number]): Instrument | undefined {
  return (
    INSTRUMENTS.find((x) => x.id === t.id) ??
    // símbolo validado por el contrato
    (t.symbol && t.provider
      ? {
          id: t.id,
          ticker: t.ticker,
          name: t.name,
          kind: "stock",
          provider: t.provider,
          symbol: t.symbol,
          currency: t.currency,
          aliases: [],
          mark: { glyph: t.ticker }
        }
      : undefined)
  );
}

/** Datos del día del render para el dossier: se recalculan precios, cambio desde el primer hecho, balance y veredicto con la serie de hoy. */
export async function prepareDossier(o: DossierTaskInput): Promise<Dossier | undefined> {
  const { a } = o;
  if (!o.dossierWanted || !a?.dossier) return undefined;
  const base = a.dossier as unknown as Dossier;
  const get =
    o.dossierSeries ??
    ((i: Instrument, days: number) =>
      fetchSeries(i, days, {
        twelveDataKey: o.config.TWELVEDATA_API_KEY || undefined,
        cacheDir: resolveInside(o.root, "market"),
        cacheMinutes: 60
      }));
  const fresh = new Map<string, SeriesFull>();
  await Promise.all(
    base.tickers.map(async (t) => {
      const ins = instrumentOf(t);
      if (!ins) return;
      try {
        fresh.set(t.id, await get(ins, 400));
      } catch (e) {
        o.log.warn({ id: o.id }, `bolsa: se usan los precios guardados de ${t.ticker} (${msg(e)})`);
      }
    })
  );
  return refreshDossier(base, fresh);
}
