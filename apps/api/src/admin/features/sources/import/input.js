import { post } from "../../../core/api.js";
import { el, toast } from "../../../core/dom.js";

export const stepInput = (IM, close) => {
  const ta = el("textarea", {
    rows: 9,
    maxlength: 1000000,
    placeholder: "https://ejemplo.com/rss\nhttps://otro.com/feed.xml\n…o pega aquí el contenido de un archivo OPML",
    "aria-label": "Lista de feeds (URLs o contenido OPML)"
  });
  const file = el("input", {
    type: "file",
    accept: ".opml,.xml,.txt,text/*",
    class: "sr",
    id: "imp-file",
    "aria-label": "Elegir un archivo OPML o de texto"
  });
  file.addEventListener("change", async () => {
    const f = file.files[0];
    if (!f) return;
    if (f.size > 1000000) return toast("El archivo supera 1 MB", true);
    ta.value = await f.text();
  });
  const go = el(
    "button",
    {
      class: "on",
      onclick: async () => {
        if (!ta.value.trim()) return toast("Pega una lista o elige un archivo", true);
        go.disabled = true;
        try {
          const r = await post("/v1/admin/feeds/import/preview", { text: ta.value });
          IM.S.items = r.items;
          IM.S.meta = r;
          IM.stepPreview();
        } catch (e) {
          toast(e.message, true);
          go.disabled = false;
        }
      }
    },
    "Analizar la lista"
  );
  IM.box.replaceChildren(
    el(
      "p",
      { class: "dim" },
      "Acepta un archivo OPML (el formato estándar de los lectores RSS: Feedly, Inoreader, NetNewsWire…, con extensión .opml) o texto con una URL por línea. Antes de guardar nada se comprueba cada feed."
    ),
    ta,
    el(
      "div",
      { class: "row" },
      el(
        "label",
        {
          class: "btn",
          for: "imp-file",
          tabindex: "0",
          onkeydown: (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              file.click();
            }
          }
        },
        "⬆ Elegir archivo OPML"
      ),
      file,
      go
    ),
    el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(false) }, "Cancelar"))
  );
  ta.focus();
};
