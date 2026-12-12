import { api } from "../../../core/api.js";
import { toast } from "../../../core/dom.js";
import { badge } from "../../../core/router.js";
import { ttKit } from "../../shared/index.js";

export const order = (RV) => {
  const it = RV.S.q.items;
  return [...it.filter((x) => !RV.S.skipped.includes(x.id)), ...it.filter((x) => RV.S.skipped.includes(x.id))];
};

export const idxOf = (RV) =>
  Math.max(
    0,
    RV.order().findIndex((x) => x.id === RV.S.cur)
  );

export const loadQueue = async (RV) => {
  if (RV.S.focus) {
    // modo «publicación individual»: UNA sola petición (noticia + cola filtrada + progreso estimado); antes eran dos
    const r = await api(`/v1/admin/follow/${RV.S.focus}`).catch(() => null);
    if (r) {
      RV.S.q = r.q;
      RV.S.fs = r.fs;
      RV.S.progress = r.progress;
    } else {
      RV.S.fs = null;
      RV.S.q = RV.S.q || { items: [], processing: [], accounts: [], publications: {} };
    }
    return;
  }
  RV.S.q = await api("/v1/admin/queue");
  badge(RV.S.q.items.length);
};

/** Habilita o no «Aprobar y publicar» según lo que falte en la pantalla de TikTok (sin repintar la tarjeta: no se pierde el foco). */
export const syncApprove = (RV) => {
  const b = typeof RV.body !== "undefined" ? RV.body.querySelector(".rv-go") : null;
  if (!b) return;
  const it = RV.S.q?.items.find((x) => x.id === RV.S.cur);
  const bad = it?.kind === "video" && RV.S.tt ? RV.S.tt.problem(RV.S.targets) : "";
  b.disabled = !!RV.S.sending || !!bad;
  b.title = bad ? `TikTok: ${bad}` : "";
};

export const loadDetail = async (RV) => {
  RV.S.d = await api(`/v1/admin/videos/${RV.S.cur}`);
  RV.S.draft = {
    title: RV.S.d.title,
    script: RV.S.d.script,
    description: RV.S.d.description,
    hashtags: RV.S.d.hashtags.join(" "),
    voice: RV.S.d.voice || "alvaro"
  };
  RV.S.targets = new Set(RV.S.d.targets.filter((t) => t.enabled && t.status === "PENDING").map((t) => t.accountId));
  // pantalla de publicación de TikTok (la misma que en «Vídeos»): si TikTok está marcado, hay que elegir a mano privacidad, permisos y consentimiento
  RV.S.tt = ttKit({
    accs: RV.S.d.accounts || [],
    ids: () => RV.S.targets,
    video: RV.S.d.video,
    watermark: RV.S.d.watermark,
    onChange: () => RV.syncApprove()
  });
  for (const a of RV.S.d.accounts || [])
    if (RV.S.targets.has(a.id) && a.platform === "tiktok") RV.S.tt.loadCreator(a.id);
  RV.S.tt.refresh();
  RV.S.confirmReject = false;
  RV.S.fix = null;
  RV.S.hint = "";
};

export const select = async (RV, id) => {
  RV.S.cur = id;
  RV.S.d = null;
  if (id) {
    try {
      await RV.loadDetail();
    } catch (e) {
      toast(e.message, true);
    }
  }
  RV.paintBody();
  RV.paintHead();
};

export const advance = async (RV, flash) => {
  RV.body.classList.add("out");
  await new Promise((r) => setTimeout(r, 160));
  await RV.loadQueue();
  RV.S.flash = flash || null;
  const o = RV.order();
  await RV.select(o[0]?.id || null);
  RV.body.classList.remove("out");
};
