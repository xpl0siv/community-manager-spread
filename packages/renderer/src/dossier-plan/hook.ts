/** Gancho del dossier. */
import type { N } from "../native.js";
import type { DossierIn, DossierSceneOpts, Scene } from "./types.js";
import { sceneGroup } from "./layout.js";
import { R, cur, enter, numFmt, pulse, sgn, text, tw } from "./kit.js";
import { MES } from "./dates.js";

/** «×136», «+51 %», «−8,5 %» → prefijo, número (para el contador) y sufijo. Sin número, todo es prefijo. */
export function splitHookValue(v: string): { pre: string; num?: number; dec: number; suf: string } {
  const m = /^(\D*?)(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)(.*)$/.exec(v.trim());
  if (!m) return { pre: v, dec: 0, suf: "" };
  const raw = m[2]!;
  const dec = raw.includes(",") ? raw.split(",")[1]!.length : 0;
  return { pre: m[1]!, num: Number(raw.replace(/\./g, "").replace(",", ".")), dec, suf: m[3]! };
}

/**
 * Corta el titular del gancho en líneas equilibradas SIN separar lo que va junto: número + unidad («8,69 €», «51 %») y las palabras de una o
 * dos letras con la siguiente («A 1.185 €», «DE 8,69 €»). Elige el corte con la línea más larga más corta (1, 2 o 3 líneas).
 */
export function hookLines(h: string, maxChars: number): string[] {
  const units: string[] = [];
  for (const t of h.split(/\s+/).filter(Boolean)) {
    if (units.length && /^(?:€|\$|%|pb)$/i.test(t)) units[units.length - 1] += ` ${t}`;
    else units.push(t);
  }
  const u: string[] = [];
  for (let i = 0; i < units.length; i++) {
    if (/^\p{L}{1,2}$/u.test(units[i]!) && i + 1 < units.length) {
      u.push(`${units[i]} ${units[i + 1]}`);
      i++;
    } else u.push(units[i]!);
  }
  const join = (xs: string[]) => xs.join(" ");
  if (join(u).length <= maxChars || u.length < 2) return [join(u)];
  let best: string[] = [join(u)];
  let score = Infinity;
  const tryCut = (cuts: number[]) => {
    const ls: string[] = [];
    let s0 = 0;
    for (const c of [...cuts, u.length]) {
      ls.push(join(u.slice(s0, c)));
      s0 = c;
    }
    const mx = Math.max(...ls.map((l) => l.length));
    const sc = (mx > maxChars ? 10_000 : 0) + ls.length * 100 + mx; // primero que quepa, luego menos líneas, luego la más equilibrada
    if (sc < score) [score, best] = [sc, ls];
  };
  for (let i = 1; i < u.length; i++) {
    tryCut([i]);
    for (let j = i + 1; j < u.length; j++) tryCut([i, j]);
  }
  return best;
}

/**
 * Gancho (primer fotograma del vídeo = miniatura): UN foco, la cifra. Bloque medido de arriba abajo (la `y` de un texto es su borde
 * SUPERIOR) con huecos fijos y centrado en la zona segura, por encima de los subtítulos: kicker → titular (líneas equilibradas, sin
 * palabras colgando) → cifra que cuenta (×1 → ×136) y remata con un golpe → frase final con la pregunta en el color de acento.
 */
export function hook(d: DossierIn, o: DossierSceneOpts, a: number, b: number): Scene {
  const { W, H, pal } = o;
  const g = sceneGroup(W, H, a, b);
  const up = d.hook.tone === "up";
  const col = up ? pal.good : pal.bad;
  const fsKick = 34,
    lhHead = 1.06,
    fsSub = 52;
  const twHead = W - 180;
  // el titular baja de tamaño hasta caber en ≤ 3 líneas sin cortar unidades
  const fit = (fs: number) => {
    const cpl = Math.max(8, Math.floor(twHead / (fs * 0.58)));
    const ls = hookLines(d.headline, cpl);
    return { fs, ls, ok: ls.length <= 3 && ls.every((l) => l.length <= cpl) };
  };
  // primero DOS líneas (bajando el tamaño si hace falta) y solo si no caben, tres: «MUSK 2025–2026: / TESLA, XAI Y SPACEX», no «… / TESLA, / …»
  const sizes = [92, 84, 76, 68, 60].map(fit);
  const pick = sizes.find((x) => x.ok && x.ls.length <= 2) ?? sizes.find((x) => x.ok) ?? fit(60);
  const fsHead = pick.fs,
    headLines = pick.ls;
  const lines = headLines.length;
  const v = d.hook.value ? splitHookValue(d.hook.value) : undefined;
  const valFs = v ? (d.hook.value.length <= 4 ? 330 : d.hook.value.length <= 6 ? 290 : 230) : 0;
  // la frase final en UNA fila si cabe; si no, partida en líneas centradas (la pregunta, en su propia línea)
  const qAt = d.hook.text.lastIndexOf("¿");
  const subParts = qAt > 0 ? [d.hook.text.slice(0, qAt).trim(), d.hook.text.slice(qAt)] : [d.hook.text];
  const subW = (t: string, k: number) => [...t].length * (k ? fsSub * 1.12 : fsSub) * 0.55;
  const subStack = subParts.reduce((x, t, k) => x + subW(t, k), 0) + 14 > W - 140;
  const subLines: { t: string; k: number }[] = subStack
    ? subParts.flatMap((t, k) =>
        hookLines(t, Math.max(10, Math.floor((W - 140) / ((k ? fsSub * 1.12 : fsSub) * 0.55)))).map((l) => ({
          t: l,
          k
        }))
      )
    : [];
  const GAP_K = 26,
    GAP_V = 64,
    GAP_S = 30;
  const hKick = fsKick * 1.12,
    hHead = lines * fsHead * lhHead,
    hVal = valFs,
    hSub = !d.hook.text ? 0 : subStack ? fsSub * 1.15 * (subLines.length + 0.12) + 10 : fsSub * 1.15;
  const block = hKick + GAP_K + hHead + (v ? GAP_V + hVal + (hSub ? GAP_S + hSub : 0) : 0);
  // zona segura: debajo de la barra de progreso y por encima de la interfaz de las redes (≈ 74 %; durante el gancho no hay subtítulo)
  // con serie, el bloque sube para dejar debajo el gráfico de la subida; sin ella, centrado
  const top = Math.max(H * 0.15, (d.tickers[0] ? H * 0.4 : H * 0.46) - block / 2);
  const yKick = top,
    yHead = yKick + hKick + GAP_K,
    yVal = yHead + hHead + GAP_V,
    ySub = yVal + hVal + GAP_S;

  const t0 = d.tickers[0];
  // cinta de cotizaciones arriba (estilo terminal): SOLO cifras de la serie del dossier, desfilando de derecha a izquierda
  if (t0) {
    const peak = Math.max(...t0.points);
    const pd = t0.dates[t0.points.indexOf(peak)]!;
    const items = [
      `${t0.ticker} ${numFmt(t0.last, t0.last >= 100 ? 0 : 2)} ${cur(t0.currency)}`,
      `${sgn(t0.sincePct)} DESDE ${MES[Number(t0.dates[0]!.slice(5, 7)) - 1]!.toUpperCase()} ${t0.dates[0]!.slice(0, 4)}`,
      `MÁX. ${numFmt(peak, peak >= 100 ? 0 : 2)} ${cur(t0.currency)} (${MES[Number(pd.slice(5, 7)) - 1]!.toUpperCase()} ${pd.slice(0, 4)})`,
      `${sgn(t0.fromPeakPct)} DESDE EL MÁXIMO`
    ];
    const line = `${items.join("   •   ")}   •   `;
    const fsT = 30,
      bandH = 64,
      bandY = H * 0.09; // por debajo de las pestañas de TikTok/Reels
    const approxW = line.length * fsT * 0.62;
    const tape = text(0, (bandH - fsT * 1.12) / 2, line + line + line, fsT, 800, pal.a, { ha: "left", ls: 0.06 });
    tw(tape, "x", 0, -approxW, a, Math.max(1, b - a), "none"); // desfile continuo durante todo el gancho
    const band: N = {
      k: "group",
      x: 0,
      y: bandY,
      w: W,
      h: bandH,
      st: { clip: true },
      kids: [{ k: "rect", x: 0, y: 0, w: W, h: bandH, st: { fill: "rgba(0,0,0,.55)" } }, tape]
    };
    tw(band, "op", 0, 1, a, 0.2);
    g.kids!.push(band);
  }
  const kicker = text(W / 2, yKick, d.kicker, fsKick, 800, pal.a, {
    ls: 0.16,
    tsh: { dx: 0, dy: 0, b: 20, c: `${pal.a}44` }
  });
  enter(kicker, a, 0.3, -18); // baja desde arriba; todo entra en < 0,4 s: el primer fotograma ya cuenta la historia
  g.kids!.push(kicker);
  // TITULAR EN ESTILO VIRAL: palabra a palabra (rebote escalonado), blanco con sombra DURA (sin desenfoque) y la cifra de llegada en un
  // marcador del color de acento con el texto oscuro, ligeramente inclinado como una pegatina
  const HARD = { dx: 0, dy: 6, b: 0, c: "rgba(0,0,0,.6)" };
  const isNum = (w: string) => /^[+−-]?\d[\d.,]*$/.test(w);
  const isUnit = (w: string) => /^(?:€|\$|%|pb)$/i.test(w);
  const lineToks = headLines.map((ln) => {
    const ws = ln.split(" ");
    const out: { t: string; fig: boolean }[] = [];
    for (let i = 0; i < ws.length; i++) {
      if (isNum(ws[i]!) && i + 1 < ws.length && isUnit(ws[i + 1]!)) {
        out.push({ t: `${ws[i]} ${ws[i + 1]}`, fig: true });
        i++;
      } else out.push({ t: ws[i]!, fig: isNum(ws[i]!) });
    }
    return out;
  });
  // solo se marca la ÚLTIMA cifra (la de llegada: «A 1.185 €»); con una sola cifra, esa
  const figs = lineToks.flatMap((l, li) => l.map((t, ti) => ({ li, ti, fig: t.fig }))).filter((x) => x.fig);
  const mark = figs.at(-1);
  let wk = 0;
  lineToks.forEach((toks, li) => {
    const kids: N[] = toks.map((tk, ti) => {
      const at = a + 0.05 + wk++ * 0.06;
      if (mark && mark.li === li && mark.ti === ti) {
        const lab: N = {
          k: "label",
          x: 0,
          y: 0,
          w: 0,
          h: 0,
          ox: 0.5,
          oy: 0.5,
          st: {
            text: tk.t,
            fs: fsHead,
            fw: 900,
            color: pal.bg0,
            fill: pal.a,
            rad: 14,
            px: 18,
            py: 2,
            sh: [{ dx: 0, dy: 8, b: 0, c: "rgba(0,0,0,.45)" }]
          }
        };
        tw(lab, "rot", -2.5, -2.5, a, 0.01);
        tw(lab, "op", 0, 1, at + 0.1, 0.15);
        tw(lab, "s", 0.5, 1.1, at + 0.1, 0.22, "power3.out");
        tw(lab, "s", 1.1, 1, at + 0.32, 0.25, "back.out(3)");
        return lab;
      }
      const w: N = {
        k: "text",
        x: 0,
        y: 0,
        w: 0,
        st: { text: tk.t, fs: fsHead, fw: 900, lh: lhHead, ls: -0.015, color: "#ffffff", ha: "left", tsh: HARD }
      };
      tw(w, "op", 0, 1, at, 0.16, "power2.out");
      tw(w, "y", 26, 0, at, 0.32, "back.out(2.2)");
      return w;
    });
    g.kids!.push({
      k: "hrow",
      x: W / 2,
      y: yHead + li * fsHead * lhHead,
      w: 0,
      h: fsHead,
      st: { gap: R(fsHead * 0.27) },
      kids
    });
  });
  if (v) {
    // halo detrás de la cifra: se enciende con el golpe y queda como luz de fondo
    const R0 = valFs * 1.7;
    const halo: N = {
      k: "radial",
      x: W / 2 - R0,
      y: yVal + hVal / 2 - R0,
      w: R0 * 2,
      h: R0 * 2,
      st: {
        fill: {
          rad: {
            s: [
              [0, `${col}5c`],
              [0.45, `${col}1f`],
              [1, "rgba(0,0,0,0)"]
            ]
          }
        }
      }
    };
    tw(halo, "op", 0, 1, a + 0.2, 0.5, "power2.out");
    tw(halo, "s", 0.4, 1, a + 0.2, 1.3, "power3.out");
    g.kids!.push(halo);
    const st = { fs: valFs, fw: 900, lh: 1, ls: -0.03, color: col, tsh: { dx: 0, dy: 0, b: 54, c: `${col}cc` } };
    let countEnd = a + 0.25;
    let valNode: N;
    if (v.num !== undefined) {
      // un solo contador con su prefijo y sufijo («×1 → ×136»): crece desde el centro (grow), sin saltar de lado mientras cuenta
      valNode = {
        k: "counter",
        x: 560,
        y: 0,
        w: 0,
        h: valFs,
        st: { ...st, ha: "center", grow: "center", dec: v.dec, dsep: ",", gsep: ".", pre: v.pre.trim(), suf: v.suf }
      };
      const from = v.pre.includes("×") ? 1 : 0;
      countEnd = a + 0.2 + 1.05;
      tw(valNode, "val", from, v.num, a + 0.2, 1.05, "power3.out"); // cuenta rápido al principio y frena al llegar
    } else valNode = { k: "text", x: 560, y: 0, w: 0, st: { ...st, text: d.hook.value, ha: "center" } };
    // la serie REAL en el hueco de abajo, dibujándose como gráfico de área (línea en el color secundario y punto vivo en el precio de hoy):
    // el gancho ya «es» bolsa y enseña la subida sin tapar la cifra
    const cTop = ySub + hSub + 70,
      cBot = H * 0.8;
    if (t0 && t0.points.length >= 3 && cBot - cTop >= 200) {
      const cw0 = W - 120;
      // el viewBox con la MISMA proporción que la caja (el motor respeta la proporción y, si no, la serie no llega al borde)
      const VW = 1000,
        VH = R((VW * (cBot - cTop)) / cw0),
        lo = Math.min(...t0.points),
        hi = Math.max(...t0.points),
        n = t0.points.length;
      const P = t0.points.map(
        (p, k) => [(k / (n - 1)) * VW, 16 + (1 - (p - lo) / (hi - lo || 1)) * (VH - 32)] as const
      );
      const pts = P.map(([x, y]) => `${R(x)},${R(y)}`).join(" ");
      const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal.b}" stop-opacity=".38"/><stop offset="1" stop-color="${pal.b}" stop-opacity="0"/></linearGradient></defs>`;
      const svgOf = (inner: string) =>
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none">${defs}${inner}</svg>`;
      const cw = W - 120,
        chh = cBot - cTop;
      const layer = (inner: string): N => ({
        k: "group",
        x: 60,
        y: cTop,
        w: cw,
        h: chh,
        st: { clip: true },
        kids: [{ k: "svg", x: 0, y: 0, w: cw, h: chh, st: { svg: svgOf(inner) } }]
      });
      const area = layer(`<polygon points="${pts} ${VW},${VH} 0,${VH}" fill="url(#g)"/>`);
      const line = layer(
        `<polyline points="${pts}" fill="none" stroke="${pal.b}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>`
      );
      for (const l of [area, line]) {
        tw(l, "op", 0, 1, a + 0.1, 0.25);
        tw(l, "clipR", 100, 0, a + 0.1, 1.15, "power2.inOut"); // se dibuja a la vez que cuenta la cifra
      }
      const [lx, ly] = P[n - 1]!;
      const dot: N = {
        k: "rect",
        x: 60 + (lx / VW) * cw - 12,
        y: cTop + (ly / VH) * chh - 12,
        w: 24,
        h: 24,
        st: { fill: pal.b, bw: 4, bc: "#ffffff", radp: 50 }
      };
      tw(dot, "op", 0, 1, a + 1.25, 0.2);
      pulse(dot, a + 1.5, b - 0.3, 1.5, 0.8);
      g.kids!.push(area, line, dot);
    }
    const box: N = { k: "group", x: W / 2 - 560, y: yVal, w: 1120, h: valFs, ox: 0.5, oy: 0.5, kids: [valNode] };
    tw(box, "op", 0.35, 1, a + 0.05, 0.2, "power2.out");
    tw(box, "s", 0.8, 1, a + 0.05, 0.5, "back.out(2)");
    // golpe al llegar a la cifra final
    tw(box, "s", 1, 1.12, countEnd, 0.12, "power2.out");
    tw(box, "s", 1.12, 1, countEnd + 0.12, 0.35, "back.out(3)");
    pulse(box, countEnd + 0.6, b - 0.3, 1.035, 1.2); // respira mientras se lee
    g.kids!.push(box);
    // barrido de luz sobre la cifra justo después del golpe
    const sweep: N = {
      k: "group",
      x: W / 2 - 560,
      y: yVal - 20,
      w: 1120,
      h: valFs + 40,
      st: { clip: true },
      kids: [
        {
          k: "rect",
          x: -260,
          y: -valFs * 0.3,
          w: 150,
          h: valFs * 1.6,
          st: {
            fill: {
              lin: {
                a: 90,
                s: [
                  [0, "rgba(255,255,255,0)"],
                  [0.5, "rgba(255,255,255,.38)"],
                  [1, "rgba(255,255,255,0)"]
                ]
              }
            }
          },
          tw: [
            { p: "rot", f: 18, t: 18, at: 0, d: 0.01, e: "none" },
            { p: "x", f: 0, t: 1500, at: +(countEnd + 0.12).toFixed(3), d: 0.55, e: "power2.inOut" }
          ]
        }
      ]
    };
    g.kids!.push(sweep);
    // destello y sacudida de cámara al llegar a la cifra final («slam»)
    const flash: N = { k: "rect", x: 0, y: 0, w: W, h: H, st: { fill: "#ffffff" } };
    tw(flash, "op", 0, 0, a, 0.01);
    tw(flash, "op", 0, 0.16, countEnd, 0.04, "power2.out");
    tw(flash, "op", 0.16, 0, countEnd + 0.04, 0.16, "power2.out");
    g.kids!.push(flash);
    for (const [f, t, at, du] of [
      [0, 14, 0, 0.04],
      [14, -10, 0.04, 0.05],
      [-10, 6, 0.09, 0.05],
      [6, 0, 0.14, 0.08]
    ] as const)
      tw(g, "x", f, t, countEnd + at, du, "power1.out");
    if (d.hook.text) {
      // la pregunta final («¿Cómo?») en el color de acento, el resto en blanco
      const subSt = (t: string, k: number) => ({
        text: t,
        fs: k ? R(fsSub * 1.12) : fsSub,
        fw: k ? 900 : 800,
        lh: 1.15,
        color: k ? pal.a : "#ffffff",
        tsh: { dx: 0, dy: 4, b: 0, c: "rgba(0,0,0,.6)" }
      });
      if (subStack) {
        let yy = ySub;
        subLines.forEach(({ t, k }, j) => {
          const node = text(W / 2, yy, t, Number(subSt(t, k).fs), k ? 900 : 800, k ? pal.a : "#ffffff", {
            tw: W - 140,
            lh: 1.15,
            tsh: { dx: 0, dy: 4, b: 0, c: "rgba(0,0,0,.6)" }
          });
          enter(node, countEnd - 0.2 + j * 0.12, 0.4, 20);
          g.kids!.push(node);
          yy += Number(subSt(t, k).fs) * 1.15 + (subLines[j + 1] && subLines[j + 1]!.k !== k ? 10 : 0);
        });
        return { group: g, start: a, end: b };
      }
      const subKids: N[] = subParts.map((t, k) => ({
        k: "text",
        x: 0,
        y: 0,
        w: 0,
        st: {
          text: t,
          fs: k ? R(fsSub * 1.12) : fsSub,
          fw: k ? 900 : 800,
          lh: 1.15,
          color: k ? pal.a : "#ffffff",
          ha: "left",
          tsh: { dx: 0, dy: 4, b: 0, c: "rgba(0,0,0,.6)" }
        }
      }));
      const sub: N = { k: "hrow", x: W / 2, y: ySub, w: 0, h: fsSub, st: { gap: 14 }, kids: subKids };
      enter(sub, countEnd - 0.2, 0.4, 20);
      g.kids!.push(sub);
    }
  }
  return { group: g, start: a, end: b };
}
