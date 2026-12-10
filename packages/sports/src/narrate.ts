import type { PreviewData } from "./preview.js";
import type { RecapData } from "./recap.js";

/**
 * Noticia comentada a partir de los datos: el guion lo escribe ESTE código con plantillas y las cifras salen de la fuente (resumen) o de la
 * estimación propia (previa); nada lo inventa un modelo. Cada frase solo afirma lo que los datos permiten comprobar. VAR, polémicas y
 * lesiones NO aparecen: las fuentes no los traen.
 */
export interface Brief {
  title: string;
  script: string;
  /** Datos concretos que usa el guion (para que quien revisa los compruebe). */
  facts: string[];
}
const pct = (n: number) => `${n} %`;
const num = (n: number) => String(n).replace(".", ",");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function narratePreview(p: PreviewData): Brief {
  const facts: string[] = [];
  const ms = p.matches;
  const first = (s: string) => s;
  const parts: string[] = [
    `Previa de ${p.league}: estas son las probabilidades de los próximos partidos según una estimación propia, que no son cuotas.`
  ];
  // el favorito más claro (mayor probabilidad de victoria de cualquiera de los dos)
  const fav = ms
    .map((m) =>
      m.pHome >= m.pAway
        ? { team: m.home, rival: m.away, p: m.pHome, home: true }
        : { team: m.away, rival: m.home, p: m.pAway, home: false }
    )
    .sort((a, b) => b.p - a.p)[0];
  if (fav) {
    parts.push(
      `El favorito más claro es ${fav.team}, que ${fav.home ? "recibe a" : "visita a"} ${fav.rival} con un ${pct(fav.p)} de probabilidad de ganar.`
    );
    facts.push(`${fav.team} ${pct(fav.p)}`);
  }
  // el partido más igualado: menor diferencia entre local y visitante
  const even = [...ms].sort((a, b) => Math.abs(a.pHome - a.pAway) - Math.abs(b.pHome - b.pAway))[0];
  if (even && even !== ms.find((m) => m.home === fav?.team || m.away === fav?.team)) {
    parts.push(
      even.pDraw !== undefined
        ? `El más igualado es ${even.home} contra ${even.away}: ${pct(even.pHome)} para el local, ${pct(even.pDraw)} de empate y ${pct(even.pAway)} para el visitante.`
        : `El más igualado es ${even.home} contra ${even.away}: ${pct(even.pHome)} para el local y ${pct(even.pAway)} para el visitante.`
    );
    facts.push(`${even.home}-${even.away} ${even.pHome}/${even.pDraw ?? "-"}/${even.pAway}`);
  }
  // los partidos de los que habla la noticia (si los hay) y el resto, hasta dos más
  const said = new Set([
    fav && (fav.home ? `${fav.team}|${fav.rival}` : `${fav.rival}|${fav.team}`),
    even && `${even.home}|${even.away}`
  ]);
  for (const m of [...ms]
    .sort((a, b) => Number(b.main) - Number(a.main))
    .filter((m) => !said.has(`${m.home}|${m.away}`))
    .slice(0, 2)) {
    parts.push(
      m.pDraw !== undefined
        ? `En ${m.home} contra ${m.away}, el local parte con un ${pct(m.pHome)}, el empate suma un ${pct(m.pDraw)} y el visitante tiene un ${pct(m.pAway)}${m.xgHome !== undefined ? `; el modelo espera ${num(m.xgHome)} goles del local y ${num(m.xgAway ?? 0)} del visitante` : ""}.`
        : `En ${m.home} contra ${m.away}, el local parte con un ${pct(m.pHome)} y el visitante con un ${pct(m.pAway)}.`
    );
    facts.push(`${m.home}-${m.away} ${m.pHome}/${m.pDraw ?? "-"}/${m.pAway}`);
  }
  parts.push(
    p.kind === "football"
      ? "Ojo: el modelo solo mira los goles a favor y en contra y la ventaja de campo, sin lesiones ni alineaciones, así que es una previa orientativa. ¿Quién creéis que acierta más, el modelo o vosotros?"
      : "Ojo: el modelo solo mira la diferencia de puntos y la ventaja de campo, sin lesiones ni descansos, así que es una previa orientativa. ¿Quién creéis que acierta más, el modelo o vosotros?"
  );
  return {
    title: first(`Previa de ${p.league}: las probabilidades de la jornada`).slice(0, 100),
    script: parts.join(" "),
    facts
  };
}

export function narrateRecap(r0: RecapData): Brief {
  const r = { ...r0, league: r0.league.replace(" · ", ", ") };
  const ms = r.matches;
  const facts: string[] = [];
  const parts: string[] = [];
  const total = ms.reduce((s, m) => s + m.homeScore + m.awayScore, 0);
  const hw = ms.filter((m) => m.homeScore > m.awayScore).length,
    aw = ms.filter((m) => m.awayScore > m.homeScore).length,
    dr = ms.length - hw - aw;
  if (r.kind === "football") {
    parts.push(
      `Resumen de la jornada de ${r.league}: ${plural(ms.length, "partido", "partidos")} y ${plural(total, "gol", "goles")}, una media de ${num(Math.round((total / ms.length) * 10) / 10)} por partido.`
    );
    parts.push(
      `Los locales ganaron ${plural(hw, "partido", "partidos")}, los visitantes ${aw} y hubo ${plural(dr, "empate", "empates")}.`
    );
  } else {
    parts.push(
      `Resumen de la jornada de ${r.league}: ${plural(ms.length, "partido", "partidos")} con una media de ${num(Math.round((total / ms.length) * 10) / 10)} puntos por encuentro.`
    );
    parts.push(`Los locales ganaron ${plural(hw, "partido", "partidos")} y los visitantes ${aw}.`);
  }
  facts.push(`${ms.length} partidos`, `${total} ${r.kind === "football" ? "goles" : "puntos"}`);
  const big = [...ms].sort((a, b) => Math.abs(b.homeScore - b.awayScore) - Math.abs(a.homeScore - a.awayScore))[0];
  if (big && big.homeScore !== big.awayScore) {
    const homeWon = big.homeScore > big.awayScore;
    parts.push(
      `La mayor diferencia fue para ${homeWon ? big.home : big.away}, que ganó ${homeWon ? `${big.homeScore} a ${big.awayScore}` : `${big.awayScore} a ${big.homeScore}`} ${homeWon ? `a ${big.away}` : `en la cancha de ${big.home}`}.`
    );
    facts.push(`${big.home} ${big.homeScore}-${big.awayScore} ${big.away}`);
  }
  if (r.kind === "football") {
    const most = [...ms].sort((a, b) => b.homeScore + b.awayScore - (a.homeScore + a.awayScore))[0];
    if (most && most !== big && most.homeScore + most.awayScore >= 4)
      parts.push(
        `El partido con más goles fue ${most.home} contra ${most.away}: ${most.homeScore} a ${most.awayScore}, ${plural(most.homeScore + most.awayScore, "gol", "goles")} en total.`
      );
    const reds = ms.reduce((s, m) => s + m.events.filter((e) => e.kind === "red").length, 0);
    if (reds)
      parts.push(
        reds === 1 ? "Se vio una tarjeta roja en la jornada." : `Se vieron ${reds} tarjetas rojas en la jornada.`
      );
    // máximo goleador de la jornada (goles normales y de penalti; no en propia puerta)
    const gl = new Map<string, number>();
    for (const m of ms)
      for (const e of m.events) if (e.kind === "goal" || e.kind === "pen") gl.set(e.who, (gl.get(e.who) ?? 0) + 1);
    const top = [...gl.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 2) {
      parts.push(`El que más marcó fue ${top[0]}, con ${plural(top[1], "gol", "goles")}.`);
      facts.push(`${top[0]} ${top[1]} goles`);
    }
  } else {
    const lead = ms
      .map((m) => ({
        m,
        v: /(\d{1,3}) pts/.exec(m.leaders ?? "")?.[1],
        who: /^(.*) \d{1,3} pts/.exec(m.leaders ?? "")?.[1]
      }))
      .filter((x) => x.v && x.who)
      .sort((a, b) => Number(b.v) - Number(a.v))[0];
    if (lead) {
      parts.push(`El máximo anotador fue ${lead.who}, con ${lead.v} puntos.`);
      facts.push(`${lead.who} ${lead.v} pts`);
    }
  }
  const main = ms.filter((m) => m.main).slice(0, 2);
  for (const m of main) parts.push(`${m.home} ${m.homeScore}, ${m.away} ${m.awayScore}.`);
  parts.push("Y tú, ¿qué resultado te ha sorprendido más de la jornada? Te leemos en los comentarios.");
  return { title: `Resumen de la jornada de ${r.league}`.slice(0, 100), script: parts.join(" "), facts };
}
