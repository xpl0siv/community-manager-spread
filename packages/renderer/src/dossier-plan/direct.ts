/** Director del dossier: orden de escenas y logotipos. */
import type { N } from "../native.js";
import { selectConcepts } from "../concepts.js";
import type { DossierIn, DossierSceneOpts, DossierTickerIn, Part, Scene } from "./types.js";
import { pulse, r3, text, tw } from "./kit.js";
import { allocate, commonDays } from "./layout.js";
import { spokenDates } from "./dates.js";
import { candleScene, tickerScene, zoomTicker } from "./ticker.js";
import { balance, phraseScene, rankingBars, rankingTop, verdict } from "./closing.js";
import { hook } from "./hook.js";
import { compareScene, eventsScene } from "./compare.js";

/**
 * Logotipo en una tarjeta de frase: centrado en el hueco entre el texto de la tarjeta y los subtítulos, entra con un pequeño «pop» ≈ 1,4 s
 * después de la tarjeta y se va ≈ 1 s antes de que acabe; debajo, el crédito («Logotipo: asml.com»).
 */
function addLogo(g: N, logo: NonNullable<DossierIn["logo"]>, o: DossierSceneOpts, a: number, b: number) {
  const { W, H, pal } = o;
  const body = (g.kids ?? []).find((n) => n.k === "text" && Number(n.st?.fs) >= 50);
  const fs = Number(body?.st?.fs ?? 58),
    len = String(body?.st?.text ?? "").length;
  const lines = Math.max(1, Math.ceil((len * fs * 0.52) / (W - 150)));
  const bodyBottom = (body?.y ?? H * 0.3) + lines * fs * 1.18;
  const zoneTop = bodyBottom + 60,
    zoneBot = H * 0.66 - 50; // los subtítulos empiezan hacia el 67 % de la altura
  const w = Math.min(560, W * 0.55, Math.max(120, (zoneBot - zoneTop - 40) * logo.aspect));
  const h = w / logo.aspect;
  const y = zoneTop + Math.max(0, (zoneBot - zoneTop - h - 40) / 2);
  const node: N = { k: "svg", x: W / 2 - w / 2, y, w, h, ox: 0.5, oy: 0.5, st: { svg: logo.svg } };
  const credit = text(W / 2, y + h + 18, `Logotipo: ${logo.source}`, 24, 600, pal.dim);
  const tIn = a + Math.min(1.4, (b - a) * 0.25),
    tOut = b - Math.min(1, (b - a) * 0.2);
  tw(node, "op", 0, 1, tIn, 0.3, "power2.out");
  tw(node, "s", 0.82, 1, tIn, 0.55, "back.out(2.2)");
  pulse(node, tIn + 0.8, tOut - 0.2, 1.025, 1.4);
  tw(node, "op", 1, 0, tOut, 0.35, "power2.in");
  tw(credit, "op", 0, 1, tIn + 0.2, 0.3);
  tw(credit, "op", 1, 0, tOut, 0.35);
  g.kids!.push(node, credit);
}

/**
 * EL DIRECTOR DE BOLSA. El reparto por pesos deja escenas de 15-20 s con el mismo cuadro (los gráficos no cambian mientras la voz sigue):
 * ninguna escena aguanta más de `maxScene` s (9,5 por defecto). Si una parte pasa del tope, se parte así, sin inventar datos:
 *  - un gráfico de una serie → su vista ampliada a las últimas sesiones (datos reales recalculados) y, si aún sobra, frases clave;
 *  - cualquier otra parte → la parte (≤ 8,5 s) y, con el resto, tarjetas con la narración literal de ese tramo (el cierre las lleva ANTES
 *    del veredicto, que siempre es lo último).
 * Cada subescena tiene entre 3 y 9,5 s; el total no cambia.
 */
/** ¿El texto nombra este valor (por su nombre o su símbolo)? */
function names(t: DossierTickerIn, text: string): boolean {
  const s = text.toLowerCase();
  // nombre, símbolo, nombre sin paréntesis («IPC (México)» → «IPC») y lo que va entre paréntesis («México»)
  const forms = [
    t.name,
    t.ticker,
    ...[t.name, t.ticker].flatMap((x) => [
      x.replace(/\s*\(.*?\)/g, ""),
      ...[...x.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]!)
    ])
  ];
  return forms.some((x) => x && x.length >= 3 && s.includes(x.trim().toLowerCase()));
}

export function directDossier(parts: Part[], d: DossierIn, o: DossierSceneOpts): { parts: Part[]; spans: number[] } {
  const max = o.maxScene ?? 9.5;
  const base = allocate(
    parts.map((p) => p.weight),
    o.duration
  );
  // el gráfico de un valor se queda mientras la voz hable de fechas que contiene (hasta su última fecha narrada); lo que viene después
  // (balance, veredicto…) se reparte el tiempo restante, con su mínimo de 3 s
  const tickOf = (p: Part) =>
    p.name.startsWith("ticker:") ? d.tickers.find((t) => `ticker:${t.ticker}` === p.name) : undefined;
  for (let k = 0; k < parts.length - 1; k++) {
    const tick = tickOf(parts[k]!);
    if (!tick) continue;
    const start = base.slice(0, k).reduce((x, y) => x + y, 0),
      end = start + base[k]!;
    const limit = o.duration - 3 * (parts.length - 1 - k);
    // también mientras la voz lo nombra; se corta en cuanto nombra OTRO valor del dossier (le toca a su gráfico)
    let lastEnd = -Infinity,
      open = false;
    const ordered = [...(o.phrases ?? [])]
      .sort((x, y) => x.start - y.start)
      .filter((p) => p.start >= start - 0.2 && p.end <= limit);
    // si más adelante la voz pasa a OTRO valor, todo lo que se dice hasta entonces sigue siendo de este (frases con cifras sin su nombre)
    const handOver = ordered.findIndex(
      (p) => !names(tick, p.text) && d.tickers.some((t) => t !== tick && names(t, p.text))
    );
    for (const [i, p] of ordered.entries()) {
      const own = names(tick, p.text);
      if (!own && d.tickers.some((t) => t !== tick && names(t, p.text))) break;
      if (handOver >= 0 && i < handOver && lastEnd > -Infinity) {
        lastEnd = p.end;
        open = !/[.!?…]\s*$/.test(p.text.trim());
        continue;
      }
      // la frase que siguió a una que lo nombraba sin cerrar la oración («…el S&P 500 cayó un» + «2,9 %.») también cuenta
      if (own || spokenDates(tick, [p]).length || (open && lastEnd >= p.start - 0.3)) lastEnd = p.end;
      open = lastEnd === p.end && !/[.!?…]\s*$/.test(p.text.trim());
    }
    if (!(lastEnd > end)) continue;
    const newEnd = Math.min(limit, lastEnd + 0.4);
    base[k] = r3(newEnd - start);
    allocate(
      parts.slice(k + 1).map((p) => p.weight),
      o.duration - newEnd
    ).forEach((x, j) => (base[k + 1 + j] = x));
  }
  const out: { part: Part; span: number }[] = [];
  // frases enteras del tramo (sin cortar a mitad), hasta ≈ 150 caracteres
  // lo que SE ESTÁ DICIENDO en el tramo (también la frase que empezó un poco antes): si solo contaran las que empiezan dentro, la tarjeta
  // enseñaría la frase siguiente mientras la voz aún dice la anterior
  const phrasesIn = (a: number, b: number) => {
    let acc = "";
    for (const c of (o.phrases ?? []).filter((c) => c.start < b - 0.5 && c.end > a + 1)) {
      const next = `${acc} ${c.text}`.replace(/\s+/g, " ").trim();
      if (acc && next.length > 150) break;
      acc = next;
    }
    return acc;
  };
  let t0 = 0;
  parts.forEach((p, k) => {
    const span = base[k]!;
    const a = t0;
    t0 += span;
    if (span <= max) return void out.push({ part: p, span });
    const isLast = p.name === "verdict";
    const tick = p.name.startsWith("ticker:") ? d.tickers.find((t) => `ticker:${t.ticker}` === p.name) : undefined;
    const zoom = tick ? zoomTicker(tick) : undefined;
    const pieces: { part: Part; span: number }[] = [];
    // la parte original ocupa su primer tramo (≤ 7 s); el verdict va al final y sus tarjetas, antes
    const own = Math.min(8.5, span / 2);
    const rest = span - own;
    const nf = Math.max(1, Math.ceil(rest / 9));
    const fill = rest / nf;
    const mk = (name: string, build: (a2: number, b2: number) => Scene): Part => ({ name, weight: 1, build });
    const fillers: { part: Part; span: number }[] = [];
    const cards = { n: 0 };
    let cursor = isLast ? a : a + own;
    let ownExtra = 0;
    for (let f = 0; f < nf; f++) {
      const fa = cursor,
        fb = cursor + fill;
      cursor = fb;
      const txt = phrasesIn(fa, fb);
      // la vista ampliada no sirve si la voz habla de un año anterior a su primer punto (p. ej. «en 2008» sobre los últimos 115 meses)
      const zoomFits = (z: DossierTickerIn) =>
        !(txt.match(/\b(?:19|20)\d{2}\b/g) ?? []).some((y) => Number(y) < Number(z.dates[0]!.slice(0, 4)));
      // ¿la voz nombra en este tramo fechas que están en el gráfico? entonces se sigue viendo el gráfico (con sus marcas), no una tarjeta
      const namesChart = !!tick && spokenDates(tick, [{ start: fa, end: fb, text: txt }]).length > 0;
      if (f === 0 && zoom && zoomFits(zoom))
        fillers.push({ part: mk(`${p.name}:zoom`, (x, y) => tickerScene(zoom, 0, o, x, y)), span: fill });
      else if ((f === 0 && zoom) || namesChart) {
        if (!fillers.length)
          ownExtra += fill; // contiguo a la escena: se alarga el gráfico completo, que sí incluye esas fechas
        else if (fillers.at(-1)!.part.name.endsWith(":sigue"))
          fillers.at(-1)!.span += fill; // un solo tramo: no vuelve a dibujar la línea
        else fillers.push({ part: mk(`${p.name}:sigue`, (x, y) => tickerScene(tick!, 0, o, x, y)), span: fill });
        continue;
      } else if (txt) {
        // numeración «n/total» solo entre las tarjetas de frase que de verdad salen (la escena se construye después)
        const idx = ++cards.n;
        fillers.push({
          part: mk(`${p.name}:frase`, (x, y) => phraseScene(o, x, y, txt, idx, cards.n)),
          span: fill
        });
      } else {
        fillers.length = cards.n = 0; // sin narración ni vista ampliada que mostrar no se parte: repetir el mismo cuadro no ayudaría
        break;
      }
    }
    if (!fillers.length) return void out.push({ part: p, span });
    if (isLast) pieces.push(...fillers, { part: p, span: own + ownExtra });
    else pieces.push({ part: p, span: own + ownExtra }, ...fillers);
    out.push(...pieces);
  });
  return { parts: out.map((x) => x.part), spans: out.map((x) => r3(x.span)) };
}

/** Todas las escenas del dossier repartidas en `duration` segundos. */
export function dossierScenes(
  d: DossierIn,
  o: DossierSceneOpts
): { scenes: N[]; times: { name: string; start: number; end: number }[] } {
  const parts0: Part[] = [];
  const add = (name: string, weight: number, build: Part["build"]) => parts0.push({ name, weight, build });
  if (d.hook.value) add("hook", 1.1, (a, b) => hook(d, o, a, b));
  selectConcepts(`${o.script ?? ""} ${d.headline}`, o.concepts).forEach((pat, k) =>
    add(k ? `candles:${pat.kind}` : "candles", 1.6, (a, b) => candleScene(o, a, b, pat))
  );
  if (d.ranking && d.ranking.all.length >= 3) {
    add("ranking", 1.8, (a, b) => rankingBars(d, o, a, b));
    if (d.ranking.up.length) add("up", 1.1, (a, b) => rankingTop(d, o, a, b, "up"));
    if (d.ranking.down.length) add("down", 1.1, (a, b) => rankingTop(d, o, a, b, "down"));
  }
  if (d.comparison && d.comparison.rows.length) add("events", 2.2, (a, b) => eventsScene(d, o, a, b));
  d.tickers.forEach((t, k) => add(`ticker:${t.ticker}`, 2, (a, b) => tickerScene(t, k, o, a, b)));
  if (d.tickers.length >= 2 && commonDays(d) >= 8) add("compare", 2, (a, b) => compareScene(d, o, a, b));
  if (d.balance.length) add("balance", 1.5, (a, b) => balance(d, o, a, b));
  add("verdict", 1.2, (a, b) => verdict(d, o, a, b));
  const { parts, spans } = directDossier(parts0, d, o);
  let t = 0;
  const scenes: N[] = [];
  const times: { name: string; start: number; end: number }[] = [];
  let logoDone = !d.logo;
  parts.forEach((p, k) => {
    const a = t,
      b = k === parts.length - 1 ? o.duration : t + spans[k]!;
    const s = p.build(a, b);
    // el logotipo de la empresa, en la primera tarjeta de frase (justo tras el gancho), en el hueco entre su texto y el subtítulo
    if (!logoDone && p.name.endsWith(":frase") && b - a >= 3) {
      logoDone = true;
      addLogo(s.group, d.logo!, o, a, b);
    }
    // movimiento de cámara constante: zoom lento (entra / sale alternando) para que ningún plano esté quieto
    tw(s.group, "s", k % 2 === 0 ? 1 : 1.045, k % 2 === 0 ? 1.045 : 1, a, b - a);
    // salida suave al cambiar de escena
    tw(s.group, "op", undefined as unknown as number, 0, b - 0.25, 0.25);
    scenes.push(s.group);
    times.push({ name: p.name, start: r3(a), end: r3(b) });
    t = b;
  });
  return { scenes, times };
}
