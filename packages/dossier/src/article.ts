import { INSTRUMENTS, normName, type Instrument, type SeriesFull } from "@cms/market";
import { rankInstruments } from "./build.js";
import { companyCandidates } from "./candidates.js";
import { buildChecks, contrastBlock, ownData, type Check } from "./contrast.js";
import { pool } from "./topic.js";

export interface ArticleContrast {
  /** Texto para anteponer al artículo antes de que el modelo escriba el guion. Vacío si no hay nada que contrastar. */
  block: string;
  checks: Check[];
}

/**
 * Contraste de CUALQUIER artículo (no solo del formato de bolsa): si nombra valores, índices o criptomonedas se descargan sus series y se
 * comprueba cada cifra. Sin instrumentos o sin red devuelve vacío y el flujo sigue como siempre. Nunca lanza.
 */
export async function contrastArticle(
  a: { title: string; content: string; url: string; published?: string; source?: string },
  deps: {
    series: (i: Instrument, days: number) => Promise<SeriesFull>;
    lookup?: (name: string) => Promise<Instrument | undefined>;
  }
): Promise<ArticleContrast> {
  try {
    const hit = { title: a.title, url: a.url, source: a.source, published: a.published, text: a.content };
    const extra: Instrument[] = [];
    if (deps.lookup) {
      const catalog = new Set(INSTRUMENTS.flatMap((i) => i.aliases.map(normName)));
      const names = companyCandidates([hit], (k) => catalog.has(k), 2);
      for (const i of await pool(names, 2, async (n) => deps.lookup!(n).catch(() => undefined)))
        if (i && !extra.some((x) => x.id === i.id)) extra.push(i);
    }
    const ranked = rankInstruments([hit], extra).slice(0, 3);
    if (!ranked.length) return { block: "", checks: [] };
    const got: { i: Instrument; s: SeriesFull }[] = [];
    await pool(ranked, 2, async ({ i }) => {
      try {
        got.push({ i, s: await deps.series(i, 120) });
      } catch {
        /* sin serie no se contrasta ese valor */
      }
    });
    const checks = buildChecks(got, [hit]);
    return {
      block: contrastBlock(
        checks,
        got.map(({ s }) => ownData(s))
      ),
      checks
    };
  } catch {
    return { block: "", checks: [] };
  }
}
