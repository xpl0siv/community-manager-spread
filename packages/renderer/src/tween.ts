/** Animaciones del plan nativo compartidas por las escenas de conceptos y del dossier. */
import { round3 as r3 } from "@cms/domain/num";
import type { N, Tw } from "./native/domain/plan.js";

/** Añade una interpolación de la propiedad `p` de `f` a `t`, que empieza en `at` y dura `d` segundos. */
export function tw(n: N, p: string, f: number | undefined, t: number, at: number, d: number, e = "none") {
  (n.tw ??= []).push({ p, f, t, at: r3(at), d: r3(d), e } as Tw);
}

/** Latido continuo: escala hasta `amp` y vuelve, cada `period` s, entre `from` y `to` (nada se queda quieto mucho rato). */
export function pulse(n: N, from: number, to: number, amp = 1.3, period = 0.9) {
  for (let t = from; t + period <= to + 0.01; t += period) {
    tw(n, "s", 1, amp, t, period / 2, "power1.out");
    tw(n, "s", amp, 1, t + period / 2, period / 2, "power1.in");
  }
}
