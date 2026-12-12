import { act, post } from "../../core/api.js";
import { confirmDialog, el, table } from "../../core/dom.js";
import { render } from "../../core/router.js";
import { connectWizard } from "./connect/view.js";
import { contextDialog } from "./context.js";

/** Tarjeta «Conectar una cuenta»: una fila por red. */
export const connectCard = (CU) =>
  el(
    "div",
    { class: "card" },
    el("h2", {}, "Conectar una cuenta"),
    el(
      "p",
      { class: "dim" },
      "Elige la red y sigue los pasos: en cada una verás los enlaces exactos y qué copiar. Las cuentas nuevas nacen desactivadas. Las integraciones se han probado con un servidor simulado, todavía no con las redes reales."
    ),
    el(
      "div",
      { class: "cn-grid" },
      CU.providers.map((p) =>
        el(
          "div",
          { class: "cn-card" },
          el("h3", {}, p.name),
          el("p", { class: "dim" }, p.guide.summary),
          el(
            "div",
            { class: "row" },
            p.kind === "oauth"
              ? el(
                  "span",
                  { class: `tag ${p.configured ? "PUBLISHED" : ""}` },
                  p.configured ? "App configurada" : "App sin configurar"
                )
              : null,
            el("span", { class: "tag" }, `${p.accounts.length} cuenta(s)`),
            el("span", { class: "dim" }, `≈ ${p.guide.minutes} min`)
          ),
          el(
            "button",
            { class: "on", disabled: CU.keyReady ? null : "", onclick: () => connectWizard(p).then(() => render()) },
            p.accounts.length ? "Añadir o reconectar" : "Conectar"
          )
        )
      )
    )
  );

/** Tarjeta «Cuentas conectadas»: tabla con acciones. */
export const accountsCard = (CU) =>
  el(
    "div",
    { class: "card" },
    el("h2", {}, "Cuentas conectadas"),
    CU.items.length
      ? table(
          ["Red", "Cuenta", "Estado", "Caduca", "Acciones"],
          CU.items.map((a) => {
            const prov = CU.provOf(a.platform),
              exp = CU.soon(a.config?.expiresAt);
            return [
              a.platform,
              el(
                "span",
                {},
                a.label,
                a.context
                  ? el(
                      "span",
                      {
                        class: `tag ${a.context.default ? "PUBLISHED" : ""}`,
                        title: a.context.default
                          ? "Su contexto se aplica a los vídeos nuevos"
                          : "Tiene contexto guardado (no es el predeterminado)"
                      },
                      a.context.default ? `Contexto · ${a.context.seconds} s` : "Contexto guardado"
                    )
                  : null
              ),
              el("span", { class: `tag ${a.enabled ? "PUBLISHED" : ""}` }, a.enabled ? "Activa" : "Desactivada"),
              exp === null
                ? "—"
                : el("span", { class: exp < 14 ? "FAILED" : "" }, exp < 0 ? "caducada" : `en ${exp} días`),
              el(
                "span",
                { class: "row" },
                el(
                  "button",
                  {
                    "aria-label": `${a.enabled ? "Desactivar" : "Activar"} la cuenta ${a.platform} ${a.label}`,
                    onclick: async () => {
                      if (
                        a.enabled &&
                        !(await confirmDialog(
                          "¿Desactivar la cuenta?",
                          `Dejarás de publicar en ${a.platform} · ${a.label} y se cancelarán sus envíos pendientes.`,
                          "Desactivar"
                        ))
                      )
                        return;
                      act(
                        () => post(`/v1/admin/accounts/${a.id}/enabled`, { enabled: !a.enabled }),
                        a.enabled ? "Cuenta desactivada" : "Cuenta activada"
                      );
                    }
                  },
                  a.enabled ? "Desactivar" : "Activar"
                ),
                prov
                  ? el(
                      "button",
                      {
                        "aria-label": `Reconectar ${a.platform} ${a.label}`,
                        onclick: () => connectWizard(prov, a.label).then(() => render())
                      },
                      "Reconectar"
                    )
                  : null,
                el(
                  "button",
                  {
                    "aria-label": `Contexto predeterminado de ${a.platform} ${a.label}`,
                    onclick: () => contextDialog(a).then((saved) => saved && render())
                  },
                  "Contexto"
                ),
                el(
                  "button",
                  {
                    class: "no",
                    "aria-label": `Desconectar ${a.platform} ${a.label}`,
                    onclick: async () => {
                      if (
                        await confirmDialog(
                          "¿Desconectar la cuenta?",
                          `Se desactivará ${a.platform} · ${a.label} y se BORRARÁN sus credenciales guardadas. Para revocar el acceso del todo, hazlo también en la configuración de la propia red.`,
                          "Desconectar"
                        )
                      )
                        act(() => post(`/v1/admin/accounts/${a.id}/disconnect`), "Cuenta desconectada");
                    }
                  },
                  "Desconectar"
                )
              )
            ];
          }),
          "Cuentas de redes sociales"
        )
      : el("p", { class: "dim" }, "Todavía no hay cuentas conectadas. Elige una red arriba.")
  );
