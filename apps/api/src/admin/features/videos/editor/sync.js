import { api, post } from "../../../core/api.js";
import { toast } from "../../../core/dom.js";

export const save = async (ED, id, regen) => {
  const c = ED.changes();
  if (!Object.keys(c).length && !regen) return toast("No hay cambios");
  ED.S.busy = true;
  ED.paint();
  try {
    if (Object.keys(c).length) await api(`/v1/admin/videos/${id}`, { method: "PATCH", body: JSON.stringify(c) });
    if (regen) {
      await post(`/v1/admin/videos/${id}/regenerate`);
      toast("Regenerando el vídeo…");
    } else toast("Cambios guardados");
    ED.d = await api(`/v1/admin/videos/${id}`);
    ED.fresh();
    ED.S.results = null;
    ED.S.openPicker = -1;
    if (ED.d.busy) ED.poll();
  } catch (e) {
    toast(e.message, true);
  } finally {
    ED.S.busy = false;
    ED.paint();
  }
};

// una consulta lenta no se solapa con la siguiente (evita el aviso «Vídeo regenerado» duplicado)
export const poll = (ED, VS, id) => {
  clearInterval(VS.timer);
  VS.timer = setInterval(async () => {
    if (ED.polling) return;
    ED.polling = true;
    try {
      const n = await api(`/v1/admin/videos/${id}`);
      if (!n.busy) {
        clearInterval(VS.timer);
        ED.d = n;
        ED.fresh();
        toast(n.error ? "El render falló: " + n.error : "Vídeo regenerado");
        ED.paint();
      } else if (!ED.d.busy) {
        ED.d = n;
        ED.paint();
      }
    } catch {
      /* reintenta */
    } finally {
      ED.polling = false;
    }
  }, 2500);
};

export const decide = async (ED, id, decision) => {
  try {
    await post(`/v1/articles/${id}/video-decision`, { decision, decidedBy: "admin-panel" });
    ED.d = await api(`/v1/admin/videos/${id}`);
    ED.fresh();
    toast(decision === "approve" ? "Vídeo aprobado" : "Vídeo rechazado");
  } catch (e) {
    toast(e.message, true);
  }
  ED.paint();
};
