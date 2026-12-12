/** Titular, gráfico, adhesivo, subtítulos por trozos y portada de apertura. */
import { R, r3 } from "../../domain/plan.js";
import type { N } from "../../domain/plan.js";
import { anim } from "../../../motion.js";
import { coverGroup, openerGroup } from "../../composition/opener.js";
import type { BuildProjectInput } from "../../../project.js";
import type { resolveContext } from "./context.js";
import type { artDirection } from "./direction.js";
import { joinHiddenChunks, type alignVoice } from "./captions.js";
import type { planTimeline } from "./timeline.js";
import type { planSound } from "./sound.js";
import type { placeDataChart } from "./data-chart.js";
import type { paintBadge } from "./badge.js";

export function paintTextLayers(
  i: BuildProjectInput,
  c: ReturnType<typeof resolveContext> &
    ReturnType<typeof artDirection> &
    ReturnType<typeof alignVoice> &
    ReturnType<typeof planTimeline> &
    ReturnType<typeof planSound> &
    ReturnType<typeof placeDataChart> &
    ReturnType<typeof paintBadge>
) {
  const { INTRO, P, width, pal, K, chartN, ov, duration, sfx, chunks, height, opLead } = c;
  // El titular vive en la PORTADA (los 3 primeros segundos). Después no hay zona de titular: tras la portada el lienzo solo tiene
  // barra de progreso, SUBTOP, ESCENA, SUBESCENA y pie. Sin portada (`viral.hook` desactivado) el titular se queda arriba como siempre.
  if (!INTRO) {
    const titleSize = i.title.length > 80 ? R(P.title * 0.8) : i.title.length > 55 ? R(P.title * 0.9) : P.title;
    const title: N = {
      k: "text",
      x: P.pad,
      y: P.titleTop,
      w: width - 2 * P.pad,
      st: {
        text: i.title,
        fs: titleSize,
        fw: 800,
        lh: 1.12,
        color: pal.ink,
        tw: width - 2 * P.pad,
        tsh: { dx: 0, dy: 3, b: 18, c: "rgba(0,0,0,.7)" }
      }
    };
    anim(title, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0.1);
    K.push(title);
  }
  if (chartN) K.push(chartN);
  if (ov) {
    anim(ov.node, { opacity: 0 }, { opacity: ov.opacity, duration: 0.5, ease: "power2.out" }, 0.2);
    K.push(ov.node);
  }
  if (i.sticker) {
    // sticker animado: entra con rebote, se mece y sale; ventana de ~3,4 s hacia la mitad del vídeo
    const sh = 280,
      sw = Math.round((i.sticker.width / Math.max(1, i.sticker.height)) * sh);
    const tA = r3(Math.max(2.5, Math.min(duration - 4, duration * 0.45)));
    const st: N = {
      k: "gif",
      x: width - P.pad - sw,
      y: 440,
      w: sw,
      h: sh,
      vis: [tA, r3(tA + 3.4)],
      st: { path: i.sticker.path }
    };
    anim(
      st,
      { scale: 0.2, rotation: -14, opacity: 0 },
      { scale: 1, rotation: 0, opacity: 1, duration: 0.45, ease: "back.out(2.2)" },
      tA
    );
    anim(st, undefined, { rotation: 4, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 4 }, r3(tA + 0.5));
    anim(st, undefined, { scale: 0.8, opacity: 0, duration: 0.3, ease: "power2.in" }, r3(tA + 3.1));
    K.push(st);
    sfx.push({ t: tA, k: "pop" });
  }
  // subtítulos por trozos (durante la portada del titular no se muestran: él ya es el texto inicial)
  joinHiddenChunks(chunks, INTRO ? INTRO - 0.1 : 0).forEach((ch) => {
    // durante la portada no hay subtítulos; si un trozo empieza en ella y sigue después, se muestra desde que se despeja
    const from = INTRO ? Math.max(ch.start, INTRO - 0.1) : ch.start;
    if (r3(ch.start + ch.duration) <= from + 0.3) return;
    const cap: N = {
      k: "words",
      x: P.pad,
      y: height - P.capBottom,
      w: P.capWidth,
      vis: [from, r3(ch.start + ch.duration)],
      st: {
        va: "bottom",
        fs: P.caption,
        fw: 700,
        lh: 1.22,
        tw: P.capWidth,
        balance: true,
        align: "center",
        accent: pal.a,
        tsh: { dx: 0, dy: 3, b: 14, c: "rgba(0,0,0,.85)" },
        words: ch.words.map((w) => ({ t: w.text, s: r3(w.start), e: r3(w.end) }))
      }
    };
    anim(cap, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.14, ease: "power2.out" }, from);
    K.push(cap);
  });
  // portada de apertura «disruptiva»: palabra/cifra principal enorme desde el primer fotograma y el titular por fases debajo
  // (ver coverGroup); al despejarse deja la primera escena centrada, sin solapamientos ni subtítulos encima
  if (INTRO) {
    K.push(
      coverGroup({
        title: i.title,
        width,
        height,
        pad: P.pad,
        pal,
        intro: INTRO,
        center: 0.3,
        grain: i.grain,
        t0: opLead
      })
    );
    const op = opLead ? openerGroup(i.opener!, width, height, pal) : undefined;
    if (op) {
      K.push(op);
      sfx.push({ t: 0.45, k: "hit" }, { t: 0.62, k: "whoosh" }, { t: r3(opLead + 0.05), k: "hit" });
    } else sfx.push({ t: 0.05, k: "hit" });
  }
  return {};
}
