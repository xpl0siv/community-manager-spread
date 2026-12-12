import { api, post } from "../../../core/api.js";
import { confirmDialog, el } from "../../../core/dom.js";

export const start = async (CW, p, poll) => {
  CW.say("Abriendo la ventana de la red…");
  try {
    const r = await post("/v1/admin/oauth/start", {
      platform: p.id,
      ...(CW.label.value.trim() ? { label: CW.label.value.trim() } : {})
    });
    if (r.insecureRedirect) {
      // no se abre TikTok a ciegas: con una app Web (https obligatorio) acabaría en «client_key» sin explicación
      const goOn = await confirmDialog(
        r.redirectProblem === "https_loopback"
          ? "https hacia tu equipo no puede funcionar"
          : "La Redirect URI no es https",
        r.redirectProblem === "https_loopback"
          ? `Se enviaría «${r.redirectUri}», pero el panel solo habla http (no tiene certificado): aunque TikTok la aceptara, el navegador no podría abrirla. Quita OAUTH_REDIRECT_BASE de docker.env o .env, pon OAUTH_RELAY_URL (la dirección de docs/oauth.html en GitHub Pages), reinicia y registra esa dirección en TikTok (plataforma Web).`
          : `Se enviaría «${r.redirectUri}». Si tu app de TikTok es Web (su Login Kit te pide direcciones https), TikTok la rechazará con un error «client_key». Configura OAUTH_RELAY_URL en docker.env o .env (la dirección de docs/oauth.html en GitHub Pages), reinicia y registra esa misma dirección en TikTok. Continúa solo si tu app es de tipo Desktop.`,
        "Continuar igualmente"
      );
      if (!goOn) {
        CW.say("Conexión cancelada: configura el relé https (OAUTH_RELAY_URL) y vuelve a pulsar «Conectar».", true);
        return;
      }
    }
    window.open(r.url, "_blank", "noopener,noreferrer,width=520,height=760");
    CW.say(
      el(
        "span",
        {},
        el("span", { class: "vm-spin" }),
        " Esperando a que aceptes los permisos en la otra ventana… (si no se abrió, ",
        el("a", { href: r.url, target: "_blank", rel: "noopener noreferrer" }, "ábrela aquí ↗"),
        ")",
        r.clientKeyHint
          ? el(
              "div",
              { class: "dim" },
              `Se envió ${p.fields?.idLabel || "la clave"}: ${r.clientKeyHint}. Si la red dice que no reconoce la clave, comprueba que es esa.`
            )
          : null,
        r.redirectUri
          ? el(
              "div",
              { class: "dim" },
              `Redirect URI enviada: ${r.redirectUri} (debe estar registrada tal cual en la red).`
            )
          : null,
        r.scopes ? el("div", { class: "dim" }, `Permisos pedidos: ${r.scopes.join(", ")}.`) : null,
        ...(r.warnings || []).map((w) => el("div", { class: "rv-warn" }, `⚠ ${w}`))
      )
    );
    const t0 = Date.now();
    clearInterval(poll.id);
    let asking = false; // sin solapes si una consulta tarda más que el intervalo
    poll.id = setInterval(async () => {
      if (asking) return;
      if (Date.now() - t0 > 600000) {
        clearInterval(poll.id);
        CW.say("Se agotó el tiempo: vuelve a pulsar «Conectar».", true);
        return;
      }
      asking = true;
      try {
        const s = await api(`/v1/admin/oauth/status/${r.state}`);
        if (s.status === "done") {
          clearInterval(poll.id);
          CW.say(
            `✔ Conectado: ${s.accounts.map((a) => a.label).join(", ")}. Nace desactivada: actívala en la lista cuando quieras publicar.`
          );
          CW.connectBtn.disabled = true;
        } else if (s.status === "error") {
          clearInterval(poll.id);
          CW.say(s.error, true);
        } else if (s.status === "choose") {
          clearInterval(poll.id);
          CW.choose(r.state, s.choices);
        }
      } catch (e) {
        clearInterval(poll.id);
        CW.say(e.message, true);
      } finally {
        asking = false;
      }
    }, 1500);
  } catch (e) {
    CW.say(e.message, true);
  }
};

export const choose = (CW, state, choices) => {
  const rows = choices.map((c) => {
    const fb = el("input", { type: "checkbox", id: `fb-${c.pageId}`, checked: "" }),
      ig = c.instagram ? el("input", { type: "checkbox", id: `ig-${c.pageId}`, checked: "" }) : null;
    return {
      c,
      fb,
      ig,
      node: el(
        "div",
        { class: "rv-t on" },
        el("strong", {}, c.name),
        el("label", { for: `fb-${c.pageId}` }, fb, " Facebook"),
        c.instagram
          ? el("label", { for: `ig-${c.pageId}` }, ig, ` Instagram @${c.instagram.username}`)
          : el("span", { class: "dim" }, "sin Instagram profesional vinculado")
      )
    };
  });
  CW.say(
    el(
      "div",
      {},
      el("strong", {}, "Elige qué vincular"),
      rows.map((r) => r.node),
      el(
        "button",
        {
          class: "on",
          onclick: async () => {
            try {
              const r = await post(`/v1/admin/oauth/${state}/select`, {
                selection: rows
                  .filter((x) => x.fb.checked || x.ig?.checked)
                  .map((x) => ({ pageId: x.c.pageId, facebook: x.fb.checked, instagram: !!x.ig?.checked }))
              });
              CW.say(
                `✔ Conectado: ${r.accounts.map((a) => a.label).join(", ")}. Nacen desactivadas: actívalas en la lista.`
              );
            } catch (e) {
              CW.say(e.message, true);
            }
          }
        },
        "Vincular lo marcado"
      )
    )
  );
};
