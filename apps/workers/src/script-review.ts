import { assessScript, hookProblems, weakSentences, type ArticleInput } from "@cms/ai";
import { pruneScript, scriptProblems, type ScriptProblem } from "@cms/dossier";

/**
 * El guion VUELVE al modelo: un modelo pequeño mezcla datos, inventa o «razona» de más. Tras escribirlo se comprueba (determinista) qué frases
 * traen cifras o fechas que el informe no respalda y cuáles apenas se apoyan en él; el modelo recibe esa lista y reescribe (hasta 2 rondas).
 * Lo que aun así no se pueda contrastar (cifras/fechas) se OMITE y se sigue. Nunca bloquea: sin modelo o si falla, solo se omite.
 */
export interface ReviewAnalysis {
  script: string;
  /** Titular del vídeo: la primera frase del guion tiene que cumplir su promesa (gancho). */
  title?: string | null;
  notes?: string[];
  reviewReasons?: string[];
  needsHumanReview?: boolean;
  scenes?: { anchor?: string | null }[];
  language?: string | null;
}
export interface ReviewOptions {
  source: ArticleInput;
  /** Problemas duros (cifras desmentidas o sin verificar, fechas fuera de los datos). Vacío = solo la comprobación léxica. */
  problems?: (script: string) => ScriptProblem[];
  /** Reescritura con el modelo local; si falta, no hay rondas (solo omisión). */
  rewrite?: (script: string, warnings: string[]) => Promise<string>;
  /** Para la omisión final de lo duro. */
  prune?: Parameters<typeof pruneScript>[1];
  maxRounds?: number;
  log?: (msg: string) => void;
}
export interface ReviewResult {
  rounds: number;
  rewritten: boolean;
  omitted: string[];
}

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

export async function reviewScript(a: ReviewAnalysis, o: ReviewOptions): Promise<ReviewResult> {
  const text = `${o.source.title}\n${o.source.content}`;
  const original = a.script;
  const issuesOf = (script: string) => [
    ...(o.problems?.(script) ?? []).map((p) => `${p.reason}: «${p.sentence}»`),
    ...weakSentences(script, text).map((s) => `Frase que el informe no respalda con claridad: «${s}»`),
    // el gancho cumple la promesa del titular desde la primera frase (lo que prometen la portada y el titular se ve y se oye ya)
    ...(a.title ? hookProblems(a.title, script) : [])
  ];
  let rounds = 0;
  let script = a.script;
  if (o.rewrite) {
    for (; rounds < (o.maxRounds ?? 2); rounds++) {
      const issues = issuesOf(script);
      if (!issues.length) break;
      try {
        const next = (await o.rewrite(script, issues.slice(0, 8))).trim();
        if (words(next) < 12 || next === script) break; // inservible o igual que antes: no se insiste
        script = next;
      } catch (e) {
        o.log?.(`revisión del guion: el modelo no pudo reescribir (${(e as Error).message.slice(0, 120)})`);
        break;
      }
    }
  }
  const rewritten = script !== original;
  a.script = script;
  // lo duro que siga sin poder contrastarse se omite
  let omitted: string[] = [];
  if (o.prune) {
    const r = pruneScript(a.script, o.prune);
    if (r.tooShort) {
      (a.reviewReasons ??= []).push(
        "Contraste: hay cifras o fechas sin verificar y el guion quedaría demasiado corto al omitirlas; revísalo."
      );
      a.needsHumanReview = true;
    } else if (r.omitted.length) {
      a.script = r.script;
      omitted = r.omitted;
    }
  }
  if (rewritten || omitted.length) {
    // los avisos dependían del guion anterior: se recalculan con las mismas reglas que en el editor
    const a2 = assessScript(o.source, a.script, { targetLanguage: a.language ?? undefined });
    a.reviewReasons = [...a2.reasons, ...(a.reviewReasons ?? []).filter((r) => r.startsWith("Contraste:"))];
    a.notes = a2.notes;
    if (a.reviewReasons.length) a.needsHumanReview = true;
    else if (rewritten) a.needsHumanReview = false;
    // las escenas se anclan a frases literales del guion: si ya no están, la escena se coloca por orden
    const low = a.script.toLowerCase();
    for (const sc of a.scenes ?? []) if (sc.anchor && !low.includes(sc.anchor.toLowerCase())) sc.anchor = undefined;
    if (rewritten)
      (a.notes ??= []).push(
        `Guion revisado por el modelo local (${rounds} ronda${rounds === 1 ? "" : "s"}): se corrigieron frases sin respaldo.`
      );
    for (const x of omitted.slice(0, 4))
      (a.notes ??= []).push(`Omitido del guion por no poder contrastarse: «${x.slice(0, 140)}»`);
  }
  return { rounds, rewritten, omitted };
}

export { scriptProblems };
