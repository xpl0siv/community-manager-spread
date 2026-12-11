/** Biblioteca de clips de vídeo autorizados. */
import { api } from "../core/api.js";
import { el, table, toast } from "../core/dom.js";
import { ago, when } from "../core/format.js";
import { ui } from "../core/state.js";

export async function clips() {
  const root = el("div", { class: "card" });
  const paintList = async () => {
    const r = await api("/v1/admin/clips");
    const file = el("input", { type: "file", accept: "video/mp4,video/quicktime,video/webm", "aria-label": "Vídeo" });
    const origin = el("input", {
      type: "text",
      class: "fm-search",
      maxlength: 80,
      placeholder: "Origen: autor o fuente (p. ej. Mi canal)",
      "aria-label": "Origen del clip"
    });
    const lic = el(
      "select",
      { "aria-label": "Licencia" },
      el("option", { value: "" }, "Licencia…"),
      r.licenses.map((l) => el("option", { value: l }, l))
    );
    const cat = el(
      "select",
      { "aria-label": "Categoría" },
      r.categories.map((c) => el("option", { value: c }, c === "any" ? "cualquier tema" : c))
    );
    cat.value = "any";
    const msg = el("p", { class: "dim", role: "status" });
    const send = el(
      "button",
      {
        class: "on",
        onclick: async () => {
          const f = file.files && file.files[0];
          msg.textContent = "";
          if (!f) return (msg.textContent = "Elige un vídeo (MP4, MOV o WebM, hasta 40 MB).");
          if (!lic.value || origin.value.trim().length < 3)
            return (msg.textContent = "Indica el origen y la licencia: solo se admiten clips con permiso.");
          if (f.size > 40 * 1024 * 1024) return (msg.textContent = "El vídeo pesa más de 40 MB.");
          send.disabled = true;
          msg.textContent = "Subiendo y preparando el clip…";
          try {
            const q = new URLSearchParams({ origin: origin.value.trim(), license: lic.value, category: cat.value });
            const res = await fetch(`/v1/admin/clips?${q}`, {
              method: "POST",
              headers: { "x-api-key": ui.key, "content-type": f.type || "video/mp4" },
              body: f
            });
            const j = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(j.message || j.error || `HTTP ${res.status}`);
            toast("Clip guardado");
            await paintList();
          } catch (e) {
            msg.textContent = e.message;
            send.disabled = false;
          }
        }
      },
      "Subir clip"
    );
    root.replaceChildren(
      el("h2", {}, "Clips de vídeo autorizados"),
      el(
        "p",
        { class: "dim" },
        "Sube solo clips propios o con permiso/licencia libre. Entran en las escenas de solo icono (hasta ≈ 60 % del vídeo) y el pie cita el origen. El sistema nunca descarga vídeos de redes sociales. Para usar también stock (Pixabay/NASA) activa CLIPS_ENABLED."
      ),
      el("div", { class: "row" }, file, origin, lic, cat, send),
      msg,
      r.clips.length
        ? table(
            ["Origen", "Licencia", "Categoría", "Vía", "Alta", ""],
            r.clips.map((c) => [
              c.origin,
              c.license,
              c.category === "any" ? "cualquiera" : c.category,
              c.via,
              el("span", { title: when(c.addedAt) }, ago(c.addedAt)),
              el(
                "button",
                {
                  onclick: async () => {
                    await api(`/v1/admin/clips/${c.id}`, { method: "DELETE" });
                    toast("Clip borrado");
                    await paintList();
                  }
                },
                "Borrar"
              )
            ])
          )
        : el("p", { class: "dim" }, "Aún no hay clips en la biblioteca.")
    );
  };
  await paintList();
  return root;
}
