/** Efectos de sonido del montaje. */
import { r3 } from "../../domain/plan.js";
import { anim } from "../../../motion.js";
import type { BuildProjectInput } from "../../../project.js";
import type { artDirection } from "./direction.js";
import type { paintBackdrop } from "./backdrop.js";
import type { planTimeline } from "./timeline.js";

export function planSound(
  i: BuildProjectInput,
  c: ReturnType<typeof artDirection> & ReturnType<typeof paintBackdrop> & ReturnType<typeof planTimeline>
) {
  const { viral, planned, duration, bgGroup } = c;
  const sfx: { t: number; k: "whoosh" | "pop" | "hit" }[] = [];
  if (viral.punch) {
    // «zoom punch»: un pequeño golpe de cámara en cada cambio de escena y, si pasan > 3,2 s, uno extra cada ~2,6 s
    const marks: number[] = planned.map((s) => s.start);
    for (let k = 0; k < marks.length; k++) {
      const next = marks[k + 1] ?? duration;
      for (let x = marks[k]! + 2.6; x < next - 1.0; x += 2.6) marks.push(r3(x));
    }
    marks.sort((a, b) => a - b);
    for (const m of marks) {
      anim(bgGroup, undefined, { scale: 1.035, duration: 0.3, ease: "power2.out" }, r3(m));
      anim(bgGroup, undefined, { scale: 1, duration: 0.55, ease: "power2.inOut" }, r3(m + 0.3));
    }
  }
  planned.forEach((s, n) => {
    if (n > 0) sfx.push({ t: r3(Math.max(0, s.start - 0.05)), k: "whoosh" });
  });
  return { sfx };
}
