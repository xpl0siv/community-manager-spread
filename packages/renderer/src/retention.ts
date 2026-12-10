/**
 * Retención REAL: cruza la curva de audiencia que da cada red (YouTube: audienceWatchRatio; Facebook: retention graph) con la línea de
 * tiempo del vídeo (escenas, clips y subtítulos guardados al renderizar). Solo cálculo: nada se estima ni se inventa; sin curva no hay informe.
 */
export interface RetentionPoint {
  /** Fracción del vídeo (0..1). */
  at: number;
  /** Fracción de la audiencia que sigue viendo (puede ser > 1 si se revisiona). */
  ratio: number;
}
export interface VideoTimeline {
  scenes: { layout: string; start: number; end: number; clip?: boolean }[];
  captions: { start: number; duration: number; text?: string }[];
}
export interface SceneRetention {
  n: number;
  layout: string;
  clip: boolean;
  start: number;
  end: number;
  /** Audiencia al empezar y al acabar la escena. */
  from: number;
  to: number;
  /** Audiencia perdida por segundo durante la escena (fracción/s). */
  dropPerSec: number;
  /** dropPerSec / media del vídeo: > 1,5 = la escena pierde gente más deprisa que el resto. */
  rel: number;
  text: string;
}
export interface RetentionReport {
  durationSec: number;
  /** Audiencia a los 3 s (el gancho). */
  hook3s: number;
  /** Audiencia al 95 % del vídeo. */
  end: number;
  avgDropPerSec: number;
  scenes: SceneRetention[];
  /** Los 3 tramos de 1 s con más fuga (sin contar los 2 últimos segundos) y lo que se decía. */
  leaks: { t: number; drop: number; layout: string; text: string }[];
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Audiencia en el segundo `t` (interpolación lineal de la curva). */
export function retentionAt(curve: RetentionPoint[], durationSec: number, t: number): number {
  const at = Math.min(1, Math.max(0, t / durationSec));
  const c = [...curve].sort((a, b) => a.at - b.at);
  if (at <= c[0]!.at) return c[0]!.ratio;
  for (let k = 1; k < c.length; k++) {
    const a = c[k - 1]!,
      b = c[k]!;
    if (at <= b.at) return a.ratio + ((b.ratio - a.ratio) * (at - a.at)) / (b.at - a.at || 1);
  }
  return c[c.length - 1]!.ratio;
}

const said = (tl: VideoTimeline, a: number, b: number) =>
  tl.captions
    .filter((c) => c.start < b && c.start + c.duration > a && c.text)
    .map((c) => c.text!)
    .join(" ")
    .slice(0, 140);

export function analyzeRetention(
  curve: RetentionPoint[],
  durationSec: number,
  tl: VideoTimeline
): RetentionReport | undefined {
  if (curve.length < 2 || !(durationSec > 0)) return undefined;
  const R = (t: number) => retentionAt(curve, durationSec, t);
  const usable = Math.max(1, durationSec * 0.95);
  const avg = Math.max(1e-6, (R(0) - R(usable)) / usable);
  const scenes = tl.scenes.map((s, n): SceneRetention => {
    const len = Math.max(0.5, s.end - s.start);
    const from = R(s.start),
      to = R(s.end);
    const dropPerSec = (from - to) / len;
    return {
      n,
      layout: s.layout,
      clip: !!s.clip,
      start: r3(s.start),
      end: r3(s.end),
      from: r3(from),
      to: r3(to),
      dropPerSec: r3(dropPerSec),
      rel: r3(dropPerSec / avg),
      text: said(tl, s.start, s.end)
    };
  });
  const wins: { t: number; drop: number }[] = [];
  for (let t = 0; t + 1 <= durationSec - 2; t += 0.5) wins.push({ t, drop: R(t) - R(t + 1) });
  wins.sort((a, b) => b.drop - a.drop);
  const leaks: RetentionReport["leaks"] = [];
  for (const w of wins) {
    if (leaks.length >= 3 || w.drop <= 0) break;
    if (leaks.some((l) => Math.abs(l.t - w.t) < 1.5)) continue;
    const sc = tl.scenes.find((s) => s.start <= w.t + 0.5 && w.t + 0.5 < s.end);
    leaks.push({ t: w.t, drop: r3(w.drop), layout: sc?.layout ?? "?", text: said(tl, w.t, w.t + 1) });
  }
  return {
    durationSec,
    hook3s: r3(R(Math.min(3, durationSec))),
    end: r3(R(usable)),
    avgDropPerSec: r3(avg),
    scenes,
    leaks
  };
}

export interface RetentionInsights {
  videos: number;
  hook3s?: number;
  /** Por tipo de escena: fuga relativa media (1 = media del vídeo) y cuántas escenas lo sostienen. */
  byLayout: { layout: string; rel: number; n: number }[];
  clip: { withClip?: number; withoutClip?: number; nWith: number; nWithout: number };
  /** Conclusiones con suficiente muestra (≥ MIN escenas); el resto se dice como «pocos datos». */
  notes: string[];
}

/** Agrega varios informes. Sin muestra suficiente no se concluye nada (se dice). Primera y última escena aparte: siempre pierden más. */
export function aggregateRetention(reports: RetentionReport[], MIN = 5): RetentionInsights {
  const mid = reports.flatMap((r) => r.scenes.slice(1, -1));
  const mean = (xs: number[]) => (xs.length ? r3(xs.reduce((a, b) => a + b, 0) / xs.length) : undefined);
  const groups = new Map<string, number[]>();
  for (const s of mid) groups.set(s.layout, [...(groups.get(s.layout) ?? []), s.rel]);
  const byLayout = [...groups]
    .map(([layout, xs]) => ({ layout, rel: mean(xs)!, n: xs.length }))
    .sort((a, b) => b.rel - a.rel);
  const w = mid.filter((s) => s.clip).map((s) => s.rel),
    wo = mid.filter((s) => !s.clip).map((s) => s.rel);
  const notes: string[] = [];
  if (!reports.length)
    notes.push(
      "Aún no hay curvas de retención: hace falta publicar en YouTube o Facebook y esperar a que haya vistas."
    );
  for (const g of byLayout.filter((g) => g.n >= MIN)) {
    if (g.rel >= 1.3)
      notes.push(
        `Las escenas «${g.layout}» pierden audiencia un ${Math.round((g.rel - 1) * 100)} % más deprisa que la media (${g.n} escenas).`
      );
    if (g.rel <= 0.7) notes.push(`Las escenas «${g.layout}» retienen mejor que la media (${g.n} escenas).`);
  }
  if (w.length >= MIN && wo.length >= MIN) {
    const d = mean(w)! - mean(wo)!;
    notes.push(
      Math.abs(d) < 0.15
        ? `Con clip y sin clip retienen parecido (${w.length} vs ${wo.length} escenas).`
        : `Las escenas con clip pierden audiencia ${d < 0 ? "más despacio" : "más deprisa"} que las de iconos (${w.length} vs ${wo.length} escenas).`
    );
  } else if (reports.length)
    notes.push(
      `Clip vs iconos: pocos datos (${w.length} con clip, ${wo.length} sin clip; hacen falta ${MIN} de cada).`
    );
  return {
    videos: reports.length,
    hook3s: mean(reports.map((r) => r.hook3s)),
    byLayout,
    clip: { withClip: mean(w), withoutClip: mean(wo), nWith: w.length, nWithout: wo.length },
    notes
  };
}
