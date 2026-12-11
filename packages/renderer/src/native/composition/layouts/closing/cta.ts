import { R } from "../../../domain/plan.js";
import type { SceneLayout } from "../context.js";

/** Escena «cta». */
export const sceneCta: SceneLayout = (x) => {
  const { pal, W, H, sc, c, cx } = x;
  {
 {
        // cierre 3/3 · LLAMADA A LA ACCIÓN: pregunta que abre el debate + «guárdalo / compártelo»
        const q = c.add({
          k: "label",
          x: cx,
          y: H * 0.3,
          w: 0,
          st: {
            text: sc.text ?? "",
            fs: c.fs(0.075),
            fw: 800,
            color: "#04110d",
            py: 26,
            px: 40,
            rad: 44,
            fill: pal.a,
            ha: "center",
            fixedw: W * 0.94,
            align: "center",
            sh: [{ dx: 0, dy: 18, b: 40, c: "rgba(0,0,0,.45)" }]
          }
        });
        // la etiqueta va bajo la caja según sus líneas (≈ 0,55 del cuerpo por carácter): un cierre de 3 líneas no la pisa
        const qFs = c.fs(0.075),
          perLine = Math.max(8, Math.floor((W * 0.94 - 80) / (qFs * 0.55))),
          qLines = Math.max(2, Math.ceil((sc.text ?? "").length / perLine));
        const sv = c.add({
          k: "label",
          x: cx,
          y: H * 0.3 + Math.max(c.fs(0.3), R((qLines + 0.9) * qFs * 1.25 + 52 + c.fs(0.06))),
          w: 0,
          st: {
            text: sc.label ?? "",
            fs: c.fs(0.05),
            fw: 700,
            color: "#ffffff",
            py: 14,
            px: 34,
            radp: 50,
            bw: 3,
            bc: pal.a,
            fill: "rgba(6,12,24,.78)",
            ha: "center"
          }
        });
        c.from(
          q,
          { scale: 0.6, opacity: 0 },
          { scale: 1, opacity: 1, duration: c.du(0.5), ease: "back.out(2.4)" },
          0.1
        );
        c.to(q, { scale: 1.03, duration: c.du(0.5), ease: "sine.inOut", yoyo: true, repeat: 3 }, 0.7);
        c.from(sv, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: c.du(0.45), ease: "power3.out" }, 0.45);
        return;
      }
  }
};
