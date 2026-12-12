import { el, toast } from "../../core/dom.js";

export const closeDrawer = (FM) => {
  const was = FM.S.open;
  FM.S.open = null;
  FM.drawer.classList.remove("on");
  FM.drawer.setAttribute("aria-hidden", "true");
  if (was) {
    try {
      FM.drawerOpener?.focus?.();
    } catch {
      /* ya no existe */
    }
  }
};

export const openDrawer = (FM, r) => {
  const first = !FM.S.open;
  if (first) FM.drawerOpener = document.activeElement;
  FM.S.open = r.id;
  FM.drawer.setAttribute("aria-hidden", "false");
  FM.drawer.classList.add("on");
  const kv = (k, v) => el("div", { class: "kv" }, el("span", { class: "dim" }, k), el("span", {}, v));
  FM.drawer.replaceChildren(
    el(
      "div",
      { class: "row" },
      el("h2", {}, r.title),
      el("button", { class: "ghost", "aria-label": "Cerrar", onclick: FM.closeDrawer }, "✕")
    ),
    el(
      "div",
      { class: "row" },
      FM.gradeBadge(r.grade),
      el("span", { class: "dim" }, r.grade ? FM.GR[r.grade] : "Sin validar")
    ),
    el("code", { class: "fm-url" }, r.url),
    el(
      "div",
      { class: "row" },
      el(
        "button",
        {
          onclick: () => {
            try {
              navigator.clipboard.writeText(r.url);
              toast("URL copiada");
            } catch {
              toast("No se pudo copiar");
            }
          }
        },
        "Copiar URL"
      ),
      el("a", { class: "btn", href: r.url, target: "_blank", rel: "noopener noreferrer" }, "Abrir")
    ),
    el(
      "div",
      { class: "fm-kvs" },
      kv("Idioma", r.lang || "?"),
      kv("País", r.country || "—"),
      kv("Categoría", r.category),
      kv("Origen", r.source),
      kv("Entradas", r.items ?? "—"),
      kv("Con texto completo", r.fullText ?? "—"),
      kv("Última entrada", FM.days(r.newestDays)),
      kv("Texto", r.text || "—")
    ),
    el("div", { class: "dim" }, "Grupos"),
    el(
      "div",
      { class: "row" },
      r.groups.map((g) => el("span", { class: "tag" }, g))
    ),
    el(
      "div",
      { class: "row fm-actions" },
      el(
        "button",
        { class: r.subscribed ? "no" : "ok", onclick: () => FM.subscribe([r.id], r.subscribed ? "remove" : "add") },
        r.subscribed ? "Quitar de n8n" : "Suscribir a n8n"
      ),
      el("button", { onclick: () => FM.validate([r.id]) }, "Validar ahora")
    )
  );
  if (first) FM.drawer.querySelector("button")?.focus();
};
