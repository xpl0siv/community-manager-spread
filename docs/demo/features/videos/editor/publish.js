import { api, post } from "../../../core/api.js";
import { el, toast } from "../../../core/dom.js";
import { go } from "../../../core/router.js";
import { ttKit } from "../../shared.js";

/** Publicar un vídeo ya aprobado en las cuentas que elijas (también las conectadas después). */
export const PUB_ES = () => ({
  PUBLISHED: "Publicado",
  PROCESSING: "Publicando…",
  UNKNOWN: "Por comprobar",
  FAILED: "Falló",
  PENDING: "Pendiente",
  CANCELLED: "No enviado"
});

export const publishCard = (ED, id) => {
  if (!ED.d.video || !["RENDERED", "AWAITING_VIDEO_REVIEW"].includes(ED.d.status)) return null;
  const accs = ED.d.accounts || [];
  const stOf = (id) => ED.d.targets.find((t) => t.accountId === id)?.status;
  const pick = new Set();
  const go = el("button", { class: "ok", disabled: "" }, "Publicar ahora");
  const tt = ttKit({
    accs,
    ids: () => pick,
    video: ED.d.video,
    watermark: ED.d.watermark,
    onChange: () => {
      const bad = tt.problem(pick);
      go.disabled = !pick.size || !!bad;
      go.title = bad || "";
      go.textContent = pick.size ? `Publicar ahora en ${pick.size} cuenta(s)` : "Publicar ahora";
    }
  });
  const rows = accs.map((a) => {
    const st = stOf(a.id),
      done = ["PUBLISHED", "PROCESSING", "UNKNOWN"].includes(st),
      can = a.enabled && !done && ED.d.canPublish;
    const cb = el("input", { type: "checkbox", id: `pub-${a.id}`, disabled: can ? null : "" });
    // todavía sin aprobar: se muestran marcadas (y atenuadas) las cuentas que se publicarán al aprobar
    if (!can && a.enabled && st === "PENDING") cb.checked = true;
    cb.addEventListener("change", () => {
      cb.checked ? pick.add(a.id) : pick.delete(a.id);
      if (cb.checked && a.platform === "tiktok") tt.loadCreator(a.id);
      tt.refresh();
    });
    return el(
      "label",
      { class: "rv-t", for: `pub-${a.id}` },
      cb,
      el("strong", {}, a.platform),
      el("span", { class: "dim rv-name", title: a.label }, a.label),
      st ? el("span", { class: `tag ${st}` }, ED.PUB_ES[st] || st) : null,
      !a.enabled ? el("span", { class: "dim" }, "desactivada: actívala en «Cuentas»") : null
    );
  });
  go.addEventListener("click", async () => {
    go.disabled = true;
    try {
      const r = await post(`/v1/admin/videos/${id}/publish`, {
        accountIds: [...pick],
        ...tt.payload(pick)
      });
      ED.d = await api(`/v1/admin/videos/${id}`);
      ED.fresh();
      toast(
        r.queued.length
          ? `Enviado a ${r.queued.length} cuenta(s). El estado se actualiza en «Publicaciones».`
          : "No se envió nada (ya estaba publicado o en curso)."
      );
    } catch (e) {
      toast(e.message, true);
    }
    ED.paint();
  });
  return el(
    "div",
    { class: "card" },
    el("h2", {}, "Publicar en tus cuentas"),
    !ED.d.canPublish
      ? el(
          "p",
          { class: "dim" },
          "Las cuentas marcadas son las que se publicarán al aprobar; se cambian en «Revisión» o, ya aprobado, aquí (botón «Aprobar para publicar»)."
        )
      : null,
    accs.length
      ? el("div", { class: "rv-targets" }, rows)
      : el("p", { class: "dim" }, "No hay cuentas conectadas. Conéctalas en «Cuentas»."),
    tt.box,
    ED.d.canPublish && accs.length ? go : null
  );
};
