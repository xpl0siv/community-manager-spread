import { api, post } from "../../../core/api.js";
import { el, toast } from "../../../core/dom.js";
import { deepLink, render } from "../../../core/router.js";
import { ui } from "../../../core/state.js";

export const platforms = (RV, set) =>
  [...new Set(RV.S.d.targets.filter((t) => set.has(t.accountId)).map((t) => t.platform))].join(", ");

export const patch = async (RV, c) => {
  if (Object.keys(c).length) await api(`/v1/admin/videos/${RV.S.cur}`, { method: "PATCH", body: JSON.stringify(c) });
};

export const scriptChanges = (RV) => {
  const c = {};
  if (RV.S.draft.title !== RV.S.d.title) c.title = RV.S.draft.title;
  if (RV.S.draft.script !== RV.S.d.script) c.script = RV.S.draft.script;
  return c;
};

export const videoChanges = (RV) => {
  const c = {};
  if (RV.S.draft.description !== RV.S.d.description) c.description = RV.S.draft.description;
  const h = RV.S.draft.hashtags.split(/[\s,#]+/).filter(Boolean);
  if (JSON.stringify(h) !== JSON.stringify(RV.S.d.hashtags)) c.hashtags = h;
  return c;
};

export const run = async (RV, fn, flash) => {
  if (RV.S.sending) return;
  RV.S.sending = true;
  RV.S.flash = null;
  RV.paintBody();
  try {
    await fn();
    await RV.advance(flash);
  } catch (e) {
    toast(e.message, true);
    RV.S.sending = false;
    RV.paintBody();
    return;
  }
  RV.S.sending = false;
  RV.paintBody();
};

export const approve = (RV) => {
  const it = RV.S.q.items.find((x) => x.id === RV.S.cur);
  if (!it || !RV.S.d) return;
  if (it.kind === "script")
    return RV.run(
      async () => {
        await RV.patch(RV.scriptChanges());
        await post(`/v1/articles/${RV.S.cur}/decision`, {
          decision: "approve",
          decidedBy: "admin-panel",
          voice: RV.S.draft.voice
        });
      },
      { ok: true, text: "Guion aprobado: se está generando la voz y el vídeo." }
    );
  const sel = RV.S.targets,
    where = RV.platforms(sel);
  const ttBad = RV.S.tt.problem(sel);
  if (ttBad) {
    RV.S.tt.box.scrollIntoView?.({ block: "center" });
    return toast(`TikTok: ${ttBad}`, true);
  }
  return RV.run(
    async () => {
      await RV.patch(RV.videoChanges());
      await post(`/v1/articles/${RV.S.cur}/video-decision`, {
        decision: "approve",
        decidedBy: "admin-panel",
        accountIds: [...sel],
        ...RV.S.tt.payload(sel)
      });
    },
    { ok: true, text: sel.size ? `Aprobado: se publica en ${where}.` : "Aprobado sin publicar." }
  );
};

export const reject = (RV) => {
  if (!RV.S.d) return;
  if (!RV.S.confirmReject) {
    RV.S.confirmReject = true;
    RV.paintBody();
    return;
  }
  const it = RV.S.q.items.find((x) => x.id === RV.S.cur);
  return RV.run(
    () =>
      post(`/v1/articles/${RV.S.cur}/${it.kind === "script" ? "decision" : "video-decision"}`, {
        decision: "reject",
        decidedBy: "admin-panel"
      }),
    { ok: false, text: "Rechazado." }
  );
};

export const skip = async (RV) => {
  if (RV.S.q.items.length < 2) return;
  RV.S.skipped = [...RV.S.skipped.filter((x) => x !== RV.S.cur), RV.S.cur];
  RV.S.flash = null;
  RV.body.classList.add("out");
  await new Promise((r) => setTimeout(r, 140));
  await RV.select(RV.order()[0].id);
  RV.body.classList.remove("out");
};

// Al pasar al editor completo: primero se guardan los cambios pendientes (no se pierde lo escrito) y se recuerda de dónde vienes
// para ofrecer «Volver a la revisión» directamente en este mismo vídeo.
export const openEditor = async (RV) => {
  if (!RV.S.d || RV.S.sending) return;
  const it = RV.S.q.items.find((x) => x.id === RV.S.cur);
  try {
    await RV.patch(it?.kind === "script" ? RV.scriptChanges() : RV.videoChanges());
  } catch (e) {
    return toast(`No se pudo guardar antes de abrir el editor: ${e.message}`, true);
  }
  deepLink.video = RV.S.cur;
  deepLink.back = { id: RV.S.cur };
  ui.tab = "videos";
  render({ focus: true });
};

export const actions = (RV, it) => {
  const dis = RV.S.sending;
  const videoNoTargets = it.kind === "video" && !RV.S.targets.size;
  const ttBad = it.kind === "video" ? RV.S.tt.problem(RV.S.targets) : "";
  return el(
    "div",
    { class: "rv-actions" },
    el(
      "button",
      { class: "rv-go", disabled: dis || !!ttBad, title: ttBad ? `TikTok: ${ttBad}` : null, onclick: RV.approve },
      it.kind === "script"
        ? "Aprobar y renderizar"
        : videoNoTargets
          ? "Aprobar sin publicar"
          : `Aprobar y publicar en ${RV.platforms(RV.S.targets) || RV.S.targets.size}`,
      el("kbd", {}, "A")
    ),
    el(
      "button",
      { class: RV.S.confirmReject ? "no on" : "no", disabled: dis, onclick: RV.reject },
      RV.S.confirmReject ? "Confirmar: rechazar" : "Rechazar",
      el("kbd", {}, "R")
    ),
    el(
      "button",
      { disabled: dis, onclick: RV.openEditor },
      it.kind === "script" ? "Editor completo" : "Editar y regenerar",
      el("kbd", {}, "E")
    ),
    el(
      "button",
      { class: "ghost", disabled: dis || RV.S.q.items.length < 2, onclick: RV.skip },
      "Saltar",
      el("kbd", {}, "→")
    )
  );
};
