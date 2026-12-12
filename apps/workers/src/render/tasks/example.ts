import { exampleInstruments, fetchOhlc } from "@cms/market";
import type { BuildProjectInput } from "@cms/renderer";
import { resolveInside } from "@cms/storage";
import { msg, type Tutorial, type WarnLog } from "../shared.js";

export interface ExampleTaskInput {
  id: string;
  tutorial: Tutorial;
  log: WarnLog;
  root: string;
  marketFetch?: typeof fetch;
}

/** Tutorial con «ejemplo real»: velas diarias de verdad del valor elegido (solo motor nativo). Si no llegan, se ilustra como siempre y se avisa. */
export async function prepareExample(inp: ExampleTaskInput): Promise<BuildProjectInput["realExample"]> {
  const wanted = inp.tutorial?.example;
  const ins = wanted ? exampleInstruments().find((x) => x.id === wanted) : undefined;
  if (!ins) return undefined;
  try {
    const s = await fetchOhlc(ins, 120, { fetch: inp.marketFetch, cacheDir: resolveInside(inp.root, "market") });
    return {
      ticker: s.ticker,
      name: s.name,
      source: s.source,
      asOf: s.asOf,
      candles: s.candles.map(({ o, h, l, c, v }) => ({ o, h, l, c, v }))
    };
  } catch (e) {
    inp.log.warn({ id: inp.id }, `ejemplo real omitido (${msg(e)}): se usan velas de ilustración`);
    return undefined;
  }
}
