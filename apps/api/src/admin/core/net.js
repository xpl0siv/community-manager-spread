/** Estado de la conexión y comprobación de red. */
import { api } from "./api.js";
import { bar, dialog, el } from "./dom.js";
import { render } from "./router.js";

/**
 * Conexión: aviso global y control manual. Detecta (1) que el navegador pierde la red o el servidor del panel no responde (microcortes) y (2) que
 * vuelve. Nada se reintenta solo en bucle: la persona decide cuándo «Reintentar». El estado se oculta solo al primer éxito.
 */
export const NET_KIND = {
  timeout: "tiempo agotado",
  dns: "no resuelve nombres (DNS)",
  reset: "conexión cortada",
  refused: "conexión rechazada",
  tls: "error TLS",
  other: "fallo de red"
};

export const netUi = (() => {
  const bar = el("div", { id: "netbar", class: "netbar", role: "status", "aria-live": "polite", hidden: "" });
  document.body.append(bar);
  let kind = "ok";
  const show = (k, text, ...btns) => {
    kind = k;
    bar.className = `netbar ${k}`;
    bar.replaceChildren(el("span", {}, text), ...btns);
    bar.hidden = false;
  };
  const retryBtn = (cls = "on") =>
    el(
      "button",
      {
        class: cls,
        onclick: () => {
          bar.hidden = true;
          kind = "ok";
          if (typeof render === "function") render();
        }
      },
      "Reintentar"
    );
  const closeBtn = () =>
    el("button", { class: "ghost", "aria-label": "Cerrar aviso de conexión", onclick: () => (bar.hidden = true) }, "✕");
  return {
    offline: () =>
      show(
        "offline",
        "⚠ Sin conexión con el servidor del panel (¿microcorte?). Cuando creas que vuelve, pulsa «Reintentar».",
        retryBtn("ghost"),
        closeBtn()
      ),
    back: () =>
      show(
        "back",
        "La conexión parece haber vuelto. Pulsa «Reintentar» para rehacer lo que falló.",
        retryBtn("on"),
        closeBtn()
      ),
    ok: () => {
      if (kind === "offline") bar.hidden = true;
    }
  };
})();

/** Comprueba AHORA cada servicio externo (noticias, mercado, referencia) desde el servidor y lo muestra. */
export const checkNet = () =>
  dialog("Comprobar conexión", (close) => {
    const out = el("div", { class: "net-probe", role: "status" }, el("p", { class: "dim" }, "Comprobando…"));
    const run = async () => {
      out.replaceChildren(el("p", { class: "dim" }, "Comprobando…"));
      try {
        const r = await api("/v1/admin/net/status?probe=1");
        const st = r.status;
        out.replaceChildren(
          ...r.probe.map((p) =>
            el("div", { class: p.ok ? "dim" : "rv-warn" }, `${p.ok ? "✓" : "✗"} ${p.name} · ${p.ms} ms · ${p.detail}`)
          ),
          el(
            "p",
            { class: "dim" },
            st.state === "flaky"
              ? `En los últimos ${Math.round(st.windowMs / 60000)} min hubo ${st.failed} fallo(s) de red y ${st.ok} petición(es) correctas: microcortes.`
              : st.state === "offline"
                ? "Los últimos intentos fallaron: sin conexión desde el servidor."
                : "Sin fallos de red recientes."
          )
        );
      } catch (e) {
        out.replaceChildren(el("p", { class: "rv-warn" }, `No se pudo preguntar al servidor: ${e.message}`));
      }
    };
    run();
    return el(
      "div",
      {},
      out,
      el(
        "div",
        { class: "row" },
        el("button", { class: "on", onclick: run }, "Volver a comprobar"),
        el("button", { onclick: () => close() }, "Cerrar")
      )
    );
  });

/** Aviso en línea cuando durante una operación fallaron peticiones de red: dice cuántas, deja recrear y comprobar la conexión. */
export const netNotice = (net, again, label) =>
  net && net.failed > 0
    ? el(
        "div",
        { class: "rv-warn net-note", role: "status" },
        el("strong", {}, "⚠ Conexión inestable: "),
        `${net.failed} de ${net.ok + net.failed} peticiones a internet fallaron (${Object.entries(net.kinds || {})
          .map(([k, n]) => `${NET_KIND[k] || k}${n > 1 ? ` ×${n}` : ""}`)
          .join(", ")}). Lo encontrado puede estar incompleto. Cuando creas que vuelve la conexión, pulsa «${label}».`,
        el(
          "div",
          { class: "row" },
          again ? el("button", { class: "on", onclick: again }, label) : null,
          el("button", { onclick: checkNet }, "Comprobar conexión")
        )
      )
    : null;
