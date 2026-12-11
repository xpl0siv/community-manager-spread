/**
 * Ley de potencia de la audiencia (idea de «Zero to One», P. Thiel, cap. 7 y 11): unos pocos vídeos y UN canal suelen traer casi todas
 * las vistas, así que conviene repetir lo que funciona y concentrarse en el canal dominante en vez de repartir el esfuerzo.
 * Solo cálculo sobre métricas reales: sin muestra suficiente no se concluye nada (se dice).
 */
export interface PowerLawItem {
  title: string;
  platform: string;
  views?: number;
  shares?: number;
}
export interface PowerLawReport {
  videos: number;
  totalViews: number;
  /** Fracción de las vistas que se lleva el mejor vídeo. */
  topShare?: number;
  /** Fracción de las vistas del 20 % mejor de los vídeos (al menos 1). */
  top20Share?: number;
  /** El mejor vídeo supera a todos los demás juntos («el mejor vale más que el resto del fondo»). */
  bestBeatsRest: boolean;
  best?: { title: string; platform: string; views: number };
  /** Vistas por red, de más a menos, con su fracción del total. */
  channels: { platform: string; views: number; share: number; videos: number }[];
  /** Vídeo que más se comparte por cada 1000 vistas (el bucle viral: quien lo ve lo envía). */
  mostShared?: { title: string; platform: string; per1000: number };
  notes: string[];
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const pct = (x: number) => `${Math.round(x * 100)} %`;

export function powerLaw(items: PowerLawItem[], MIN = 5): PowerLawReport {
  const seen = items.filter((i) => typeof i.views === "number" && i.views >= 0) as (PowerLawItem & { views: number })[];
  const sorted = [...seen].sort((a, b) => b.views - a.views);
  const total = sorted.reduce((a, i) => a + i.views, 0);
  const notes: string[] = [];
  const by = new Map<string, { views: number; videos: number }>();
  for (const i of sorted) {
    const c = by.get(i.platform) ?? { views: 0, videos: 0 };
    by.set(i.platform, { views: c.views + i.views, videos: c.videos + 1 });
  }
  const channels = [...by]
    .map(([platform, c]) => ({ platform, ...c, share: total ? r3(c.views / total) : 0 }))
    .sort((a, b) => b.views - a.views);
  const rep: PowerLawReport = { videos: sorted.length, totalViews: total, bestBeatsRest: false, channels, notes };
  if (sorted.length < MIN || total === 0) {
    notes.push(
      `Ley de potencia: pocos datos (${sorted.length} vídeos con vistas; hacen falta ${MIN}). Publica más antes de sacar conclusiones.`
    );
    return rep;
  }
  const best = sorted[0]!;
  const k = Math.max(1, Math.round(sorted.length * 0.2));
  rep.topShare = r3(best.views / total);
  rep.top20Share = r3(sorted.slice(0, k).reduce((a, i) => a + i.views, 0) / total);
  rep.bestBeatsRest = best.views >= total - best.views;
  rep.best = { title: best.title, platform: best.platform, views: best.views };
  if (rep.bestBeatsRest)
    notes.push(
      `«${best.title}» trae más vistas que todos los demás juntos (${pct(rep.topShare)}). Haz más vídeos de ese tema y con ese gancho.`
    );
  else if (rep.top20Share >= 0.6)
    notes.push(
      `El ${pct(k / sorted.length)} mejor de los vídeos se lleva el ${pct(rep.top20Share)} de las vistas: repite sus temas y descarta los que no despegan.`
    );
  else
    notes.push(
      `Las vistas están repartidas (el mejor 20 % suma el ${pct(rep.top20Share)}): aún no hay un tema ganador claro; prueba ganchos más arriesgados.`
    );
  const lead = channels[0]!;
  if (channels.length >= 2 && lead.share >= 0.6)
    notes.push(
      `${lead.platform} da el ${pct(lead.share)} de las vistas: un canal domina. Concéntrate en él antes de repartir esfuerzo entre redes.`
    );
  else if (channels.length >= 2)
    notes.push(`Ningún canal domina todavía (el primero, ${lead.platform}, da el ${pct(lead.share)}).`);
  const shared = sorted
    .filter((i) => typeof i.shares === "number" && i.views >= 100)
    .map((i) => ({ title: i.title, platform: i.platform, per1000: r3((i.shares! / i.views) * 1000) }))
    .sort((a, b) => b.per1000 - a.per1000);
  if (shared.length) {
    rep.mostShared = shared[0];
    notes.push(
      `El más compartido es «${shared[0]!.title}» (${shared[0]!.per1000} veces por cada 1000 vistas): lo que se comparte es lo que crece solo.`
    );
  }
  return rep;
}
