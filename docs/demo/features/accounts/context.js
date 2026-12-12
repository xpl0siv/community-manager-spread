import { api } from "../../core/api.js";
import { dialog, el, toast } from "../../core/dom.js";

/** Plantilla del canal «porquecae»: bolsa + noticias asociadas, con datos reales del día del render. */
export const CONTEXT_TEMPLATE_PORQUECAE = `Canal «porquecae»: datos de bolsa junto con las noticias asociadas.
- Cada vídeo contrasta la subida o la bajada de un valor (acción, índice, criptomoneda…) con las noticias que lo explican.
- Abre con el movimiento del valor y lo que lo ha provocado; después da el contexto de la noticia y cierra con lo que viene o lo que está en juego.
- El vídeo lleva un gráfico con datos reales del día del render: el guion NUNCA inventa ni calcula cifras de cotización; solo usa las que figuran en la noticia y remite al gráfico («según los datos de cierre»).
- Tono sobrio e informativo, sin recomendaciones de inversión ni promesas de rentabilidad.`;

/** Contexto predeterminado de una cuenta: instrucción fija para el guion de la IA y duración objetivo. Devuelve true si se guardó algo. */
export function contextDialog(a) {
  return api(`/v1/admin/accounts/${a.id}/context`)
    .then((cur) =>
      dialog(
        `Contexto de ${a.platform} · ${a.label}`,
        (close) => {
          const ta = el("textarea", {
            rows: 9,
            maxlength: 1500,
            placeholder: "Describe cómo debe ser cada vídeo de esta cuenta (enfoque, orden, tono)…",
            "aria-label": "Instrucción fija para el guion"
          });
          ta.value = cur.text;
          const sec = el("input", {
            type: "number",
            min: 20,
            max: 90,
            step: 1,
            "aria-label": "Duración objetivo en segundos"
          });
          sec.value = String(cur.seconds);
          const def = el("input", { type: "checkbox" });
          def.checked = cur.default;
          const count = el("span", { class: "dim" });
          const upd = () => {
            count.textContent = `${ta.value.length}/1500 · guion de ≈ ${Math.round(Number(sec.value || 40) * 2.8)} palabras`;
          };
          ta.addEventListener("input", upd);
          sec.addEventListener("input", upd);
          upd();
          const msg = el("p", { class: "dim", role: "status" });
          const save = async () => {
            try {
              await api(`/v1/admin/accounts/${a.id}/context`, {
                method: "PUT",
                body: JSON.stringify({ text: ta.value, seconds: Math.round(Number(sec.value)), default: def.checked })
              });
              toast("Contexto guardado");
              close(true);
            } catch (e) {
              msg.textContent = e.message;
              msg.className = "rv-warn";
            }
          };
          return el(
            "div",
            {},
            el(
              "p",
              { class: "dim" },
              "Instrucción fija para la IA al escribir el guion de los vídeos nuevos. La veracidad siempre manda: no inventa cifras ni hechos que la noticia no diga."
            ),
            el(
              "div",
              { class: "row" },
              el(
                "button",
                {
                  onclick: () => {
                    ta.value = CONTEXT_TEMPLATE_PORQUECAE;
                    sec.value = "40";
                    upd();
                  }
                },
                "Usar plantilla «porquecae»"
              )
            ),
            ta,
            count,
            el(
              "label",
              { class: "vm-f" },
              el("span", { class: "vm-l" }, "Duración objetivo del vídeo (segundos, 20-90)"),
              sec
            ),
            el(
              "label",
              { class: "tt-chk" },
              def,
              el("span", {}, "Usar como predeterminado en los vídeos nuevos"),
              el("span", { class: "dim" }, " · solo una cuenta puede serlo")
            ),
            msg,
            el(
              "div",
              { class: "dlg-actions" },
              el("button", { onclick: () => close(false) }, "Cancelar"),
              el(
                "button",
                {
                  class: "no",
                  onclick: async () => {
                    try {
                      await api(`/v1/admin/accounts/${a.id}/context`, { method: "DELETE" });
                      toast("Contexto quitado");
                      close(true);
                    } catch (e) {
                      msg.textContent = e.message;
                    }
                  }
                },
                "Quitar"
              ),
              el("button", { class: "on", onclick: save }, "Guardar")
            )
          );
        },
        { wide: true }
      )
    )
    .catch((e) => {
      toast(e.message, true);
      return false;
    });
}
