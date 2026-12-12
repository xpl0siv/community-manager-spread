import { api } from "../../../core/api.js";
import { dialog, el, toast } from "../../../core/dom.js";
import * as botMod from "./bot.js";
import * as startMod from "./start.js";

/** Asistente «Conectar con…»: guía con enlaces → credenciales de la app → permiso en la red → cuenta creada. */
export function connectWizard(p, reconnectLabel) {
  const poll = { id: null };
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copiado");
    } catch {
      toast("No se pudo copiar: selecciónalo a mano", true);
    }
  };
  const g = p.guide;
  const result = dialog(`Conectar ${p.name}`, (close) => wizardBody({ p, reconnectLabel, g, copy, poll, close }), {
    wide: true
  });
  return result.then((v) => {
    clearInterval(poll.id);
    return v;
  });
}

/** Cuerpo del asistente; recibe un objeto (más de 5 valores: ver docs/CONVENTIONS.md §4). */
const wizardBody = ({ p, reconnectLabel, g, copy, poll, close }) => {
  const status = el("div", { "aria-live": "polite", class: "cn-status" });
  const say = (node, bad) => {
    status.replaceChildren(
      ...(node ? [el("div", { class: bad ? "rv-warn" : "rv-fix", role: bad ? "alert" : "status" }, node)] : [])
    );
  };
  const stepsList = el(
    "ol",
    { class: "cn-steps" },
    g.steps.map((st) =>
      el(
        "li",
        {},
        st.text,
        st.link
          ? [" ", el("a", { href: st.link.url, target: "_blank", rel: "noopener noreferrer" }, `${st.link.label} ↗`)]
          : null
      )
    )
  );
  const check = el(
    "details",
    { class: "cn-det" },
    el("summary", {}, "Qué está comprobado y qué no"),
    g.verified.length
      ? el(
          "div",
          {},
          el("strong", {}, "Comprobado en la documentación oficial"),
          el(
            "ul",
            {},
            g.verified.map((x) => el("li", {}, `✔ ${x}`))
          )
        )
      : null,
    g.unverified.length
      ? el(
          "div",
          {},
          el("strong", {}, "No comprobado (puede requerir ajustes)"),
          el(
            "ul",
            {},
            g.unverified.map((x) => el("li", {}, `⚠ ${x}`))
          )
        )
      : null,
    el("p", { class: "dim" }, "Nada de esto se ha probado todavía contra la red real.")
  );
  const head = el(
    "div",
    {},
    el("p", {}, g.summary),
    el(
      "p",
      { class: "dim" },
      `Tiempo estimado: ≈ ${g.minutes} min · `,
      el("a", { href: g.docs.url, target: "_blank", rel: "noopener noreferrer" }, `${g.docs.label} ↗`)
    ),
    g.warnings.map((w) =>
      w.title
        ? el(
            "details",
            { class: w.level === "warn" ? "rv-warn rv-fold" : "rv-fold dim" },
            el("summary", {}, `${w.level === "warn" ? "⚠" : "ℹ"} ${w.title}`),
            el("p", {}, w.text)
          )
        : el("div", { class: w.level === "warn" ? "rv-warn" : "dim" }, `${w.level === "warn" ? "⚠" : "ℹ"} ${w.text}`)
    ),
    el("h3", {}, "Pasos"),
    stepsList,
    check
  );

  // ---- Telegram: token de bot, no OAuth ----
  const botView = () => botMod.botView(CB, close);
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const CB = { say, head, status };
  if (p.kind === "bot") return botView();

  // ---- OAuth ----
  const f = p.fields,
    idIn = el("input", {
      id: "cn-id",
      type: "text",
      autocomplete: "off",
      value: p.clientId || "",
      spellcheck: "false"
    });
  const secIn = el("input", {
    id: "cn-sec",
    type: "password",
    autocomplete: "new-password",
    placeholder: p.hasSecret ? "•••••••• (guardado; escribe uno nuevo para cambiarlo)" : ""
  });
  const pub = f.secret === "optional" ? el("input", { id: "cn-pub", type: "checkbox" }) : null;
  const label = el("input", {
    id: "cn-label",
    type: "text",
    maxlength: 60,
    value: reconnectLabel || "",
    placeholder: "(opcional) nombre de la cuenta"
  });
  const connectBtn = el(
    "button",
    { class: "on", disabled: p.configured ? null : "", onclick: () => start() },
    `Conectar con ${p.name}`
  );
  const saveBtn = el(
    "button",
    {
      onclick: async () => {
        try {
          const r = await api(`/v1/admin/oauth/apps/${p.id}`, {
            method: "PUT",
            body: JSON.stringify({
              clientId: idIn.value.trim(),
              ...(secIn.value.trim() ? { clientSecret: secIn.value.trim() } : {}),
              ...(pub?.checked ? { clearSecret: true } : {})
            })
          });
          secIn.value = "";
          p.configured = true;
          p.hasSecret = r.hasSecret;
          connectBtn.disabled = false;
          say("✔ Credenciales guardadas (cifradas). Ya puedes pulsar «Conectar».");
        } catch (e) {
          say(e.message, true);
        }
      }
    },
    "Guardar credenciales"
  );

  const start = () => startMod.start(CW, p, poll);
  const choose = (state, choices) => startMod.choose(CW, state, choices);
  // contexto de la vista: lo que usan sus piezas (módulos de esta carpeta)
  const CW = { say, label, connectBtn, choose };
  return el(
    "div",
    {},
    head,
    el("h3", {}, "URL de redirección"),
    el("p", { class: "dim" }, "Regístrala tal cual (debe coincidir exactamente) en la consola de la red:"),
    el(
      "div",
      { class: "row" },
      el("code", { class: "fm-url" }, p.redirectUri),
      el("button", { onclick: () => copy(p.redirectUri) }, "Copiar")
    ),
    el("h3", {}, "Credenciales de tu app"),
    el("div", { class: "vm-f" }, el("label", { for: "cn-id", class: "vm-l" }, f.idLabel), idIn),
    el(
      "div",
      { class: "vm-f" },
      el(
        "label",
        { for: "cn-sec", class: "vm-l" },
        f.secretLabel,
        f.secret === "optional" ? el("span", { class: "dim" }, " · opcional") : null
      ),
      secIn
    ),
    pub
      ? el("label", { class: "row", for: "cn-pub" }, pub, "Mi app es pública (no tiene secreto): borrar el guardado")
      : null,
    el("div", { class: "row" }, saveBtn),
    el("h3", {}, "Conectar"),
    el("div", { class: "vm-f" }, el("label", { for: "cn-label", class: "vm-l" }, "Nombre de la cuenta"), label),
    status,
    el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(true) }, "Cerrar"), connectBtn)
  );
};
