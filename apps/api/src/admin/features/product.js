/** Guion de producto (vídeos sobre el propio producto). */
import { post } from "../core/api.js";
import { el, toast } from "../core/dom.js";

/** «Guion de producto» (skill «Vídeo de producto viral»): formulario → documento de rodaje escena por escena
 * para grabar a mano. No pasa por el pipeline de noticias: solo genera texto, no crea vídeos ni publica nada. */
export async function producto() {
  const S = { busy: false };
  const field = (label, node) => el("label", { class: "vm-f" }, el("span", { class: "vm-l" }, label), node);
  const f = {
    product: el("textarea", { rows: 3, maxlength: 2000, placeholder: "Nombre y qué es (y precio si aporta)" }),
    audience: el("input", { type: "text", maxlength: 500, placeholder: "A quién va dirigido" }),
    transformation: el("textarea", {
      rows: 2,
      maxlength: 1000,
      placeholder: "Antes → después que aporta el producto"
    }),
    goal: el(
      "select",
      {},
      [
        ["Reels orgánico", "Reels orgánico (Instagram)"],
        ["TikTok orgánico", "TikTok orgánico"],
        ["Anuncio UGC (Meta Ads)", "Anuncio UGC (Meta Ads)"],
        ["Demostración de producto", "Demostración de producto"],
        ["Testimonio", "Testimonio"]
      ].map(([v, l]) => el("option", { value: v }, l))
    ),
    seconds: el(
      "select",
      {},
      [15, 30, 60].map((n) => el("option", { value: n }, `${n} segundos`))
    ),
    cast: el("input", {
      type: "text",
      maxlength: 300,
      placeholder: "Quién sale en el vídeo",
      value: "La persona que graba (estilo UGC)"
    }),
    tone: el(
      "select",
      {},
      [
        ["Natural, cercano", "Natural, cercano"],
        ["Enérgico", "Enérgico"],
        ["Con humor", "Con humor"],
        ["Emocional", "Emocional"],
        ["Premium, aspiracional", "Premium, aspiracional"]
      ].map(([v, l]) => el("option", { value: v }, l))
    )
  };
  const out = el("div", { class: "ps-out", "aria-live": "polite" });
  const btn = el("button", { class: "ok" }, "Generar guion");
  btn.addEventListener("click", async () => {
    if (S.busy) return;
    const missing = [
      ["Producto", f.product],
      ["Público objetivo", f.audience],
      ["Transformación", f.transformation],
      ["Quién aparece", f.cast]
    ].find(([, n]) => !n.value.trim());
    if (missing) return toast(`Falta «${missing[0]}»`, true);
    S.busy = true;
    btn.disabled = true;
    out.replaceChildren(el("p", { class: "dim" }, "Generando… el modelo puede tardar hasta un minuto."));
    try {
      const r = await post("/v1/admin/product-script", {
        product: f.product.value,
        audience: f.audience.value,
        transformation: f.transformation.value,
        goal: f.goal.value,
        seconds: Number(f.seconds.value),
        cast: f.cast.value,
        tone: f.tone.value
      });
      const copy = el("button", { class: "ghost" }, "Copiar");
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(r.script);
          toast("Copiado");
        } catch {
          toast("No se pudo copiar: selecciónalo a mano", true);
        }
      });
      out.replaceChildren(
        el(
          "div",
          { class: "ps-head" },
          el("h2", {}, "Documento de rodaje"),
          copy,
          el(
            "span",
            { class: "dim" },
            r.stats ? `${r.stats.outputTokens} tokens · ${Math.round(r.stats.totalMs / 1000)} s` : ""
          )
        ),
        el("pre", {}, r.script)
      );
      toast("Guion generado");
    } catch (e) {
      out.replaceChildren(el("p", { class: "FAILED", role: "alert" }, e.message));
      toast(e.message, true);
    } finally {
      S.busy = false;
      btn.disabled = false;
    }
  });
  return el(
    "div",
    { class: "ps" },
    el(
      "div",
      { class: "card" },
      el(
        "p",
        { class: "dim" },
        "Skill «Vídeo de producto viral»: genera un documento de rodaje (guion escena por escena, dos ganchos, CTA, lista de tomas y consejos) para grabar a mano. No crea vídeos ni publica nada."
      ),
      el(
        "div",
        { class: "ps-grid" },
        field("Producto", f.product),
        field("Público objetivo", f.audience),
        field("Transformación (antes → después)", f.transformation),
        field("Objetivo del vídeo", f.goal),
        field("Duración", f.seconds),
        field("Quién aparece", f.cast),
        field("Tono", f.tone)
      ),
      el("div", { class: "row" }, btn)
    ),
    out
  );
}
