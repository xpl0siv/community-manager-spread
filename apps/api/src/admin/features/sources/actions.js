import { api, post } from "../../core/api.js";
import { el, toast } from "../../core/dom.js";

export const act = async (FM, fn, ok) => {
  try {
    const r = await fn();
    if (ok) toast(ok);
    await FM.load();
    return r;
  } catch (e) {
    toast(e.message, true);
  }
};

export const subscribe = (FM, ids, action, max) =>
  FM.act(
    () => post("/v1/admin/feeds/subscribe", { ids, action, ...(max ? { maxItems: max } : {}) }),
    action === "add" ? "Suscrito" : action === "remove" ? "Suscripción quitada" : "Guardado"
  );

export const validate = (FM, ids) => {
  toast(`Validando ${ids.length} feed(s)…`);
  return FM.act(() => post("/v1/admin/feeds/check", { ids, deep: true }), "Validación terminada");
};

export const load = async (FM) => {
  FM.holder.classList.add("busy");
  try {
    FM.S.data = await api(`/v1/admin/feeds?${FM.qs()}`);
    FM.S.page = FM.S.data.page;
    FM.paint();
    if (FM.S.open) {
      const r = FM.S.data.items.find((x) => x.id === FM.S.open);
      if (r) FM.openDrawer(r);
    }
  } catch (e) {
    FM.holder.replaceChildren(el("p", { class: "FAILED" }, e.message));
  } finally {
    FM.holder.classList.remove("busy");
  }
};
