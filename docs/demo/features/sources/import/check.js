import { post } from "../../../core/api.js";
import { el, toast } from "../../../core/dom.js";

export const stepCheck = async (IM, fresh, deep) => {
  IM.S.cancel = false;
  IM.S.running = true;
  const status = el("p", { role: "status", "aria-live": "polite" }, "Preparando…");
  const track = el("div", { class: "track" }, el("div", { class: "bar" }));
  track.firstChild.style.width = "0%"; // CSSOM: la CSP del panel no admite el atributo style
  const stop = el(
    "button",
    {
      onclick: () => {
        IM.S.cancel = true;
        stop.disabled = true;
      }
    },
    "Parar"
  );
  IM.box.replaceChildren(
    el(
      "p",
      { class: "dim" },
      "Cada feed se pide desde el servidor, de uno en uno por dominio y con tiempo máximo. Puedes parar cuando quieras: lo ya comprobado se conserva."
    ),
    track,
    status,
    el("div", { class: "dlg-actions" }, stop)
  );
  const bar = track.firstChild;
  let n = 0;
  for (let i = 0; i < fresh.length && !IM.S.cancel; i += 20) {
    const batch = fresh.slice(i, i + 20);
    status.textContent = `Comprobando ${Math.min(i + batch.length, fresh.length)} de ${fresh.length}…`;
    try {
      const r = await post("/v1/admin/feeds/import/check", {
        entries: batch.map((b) => ({ url: b.url, title: b.title, folder: b.folder })),
        deep
      });
      for (const x of r.results) IM.S.results.set(x.url, x);
      n += r.results.length;
    } catch (e) {
      toast(e.message, true);
      break;
    }
    bar.style.width = `${Math.round((n / fresh.length) * 100)}%`;
  }
  IM.S.running = false;
  IM.stepResults(fresh);
};
