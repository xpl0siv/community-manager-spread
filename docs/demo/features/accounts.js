/** Cuentas de las redes y el asistente «Conectar con…». */
import { act, api, post } from "../core/api.js";
import { confirmDialog, dialog, el, table, toast } from "../core/dom.js";
import { render } from "../core/router.js";

/** Plantilla del canal «porquecae»: bolsa + noticias asociadas, con datos reales del día del render. */
export const CONTEXT_TEMPLATE_PORQUECAE = `Canal «porquecae»: datos de bolsa junto con las noticias asociadas.
- Cada vídeo contrasta la subida o la bajada de un valor (acción, índice, criptomoneda…) con las noticias que lo explican.
- Abre con el movimiento del valor y lo que lo ha provocado; después da el contexto de la noticia y cierra con lo que viene o lo que está en juego.
- El vídeo lleva un gráfico con datos reales del día del render: el guion NUNCA inventa ni calcula cifras de cotización; solo usa las que figuran en la noticia y remite al gráfico («según los datos de cierre»).
- Tono sobrio e informativo, sin recomendaciones de inversión ni promesas de rentabilidad.`;

/** Contexto predeterminado de una cuenta: instrucción fija para el guion de la IA y duración objetivo. Devuelve true si se guardó algo. */
export function contextDialog(a) {
  return api(`/v1/admin/accounts/${a.id}/context`)
    .then((cur) =>
      dialog(
        `Contexto de ${a.platform} · ${a.label}`,
        (close) => {
          const ta = el("textarea", {
            rows: 9,
            maxlength: 1500,
            placeholder: "Describe cómo debe ser cada vídeo de esta cuenta (enfoque, orden, tono)…",
            "aria-label": "Instrucción fija para el guion"
          });
          ta.value = cur.text;
          const sec = el("input", {
            type: "number",
            min: 20,
            max: 90,
            step: 1,
            "aria-label": "Duración objetivo en segundos"
          });
          sec.value = String(cur.seconds);
          const def = el("input", { type: "checkbox" });
          def.checked = cur.default;
          const count = el("span", { class: "dim" });
          const upd = () => {
            count.textContent = `${ta.value.length}/1500 · guion de ≈ ${Math.round(Number(sec.value || 40) * 2.8)} palabras`;
          };
          ta.addEventListener("input", upd);
          sec.addEventListener("input", upd);
          upd();
          const msg = el("p", { class: "dim", role: "status" });
          const save = async () => {
            try {
              await api(`/v1/admin/accounts/${a.id}/context`, {
                method: "PUT",
                body: JSON.stringify({ text: ta.value, seconds: Math.round(Number(sec.value)), default: def.checked })
              });
              toast("Contexto guardado");
              close(true);
            } catch (e) {
              msg.textContent = e.message;
              msg.className = "rv-warn";
            }
          };
          return el(
            "div",
            {},
            el(
              "p",
              { class: "dim" },
              "Instrucción fija para la IA al escribir el guion de los vídeos nuevos. La veracidad siempre manda: no inventa cifras ni hechos que la noticia no diga."
            ),
            el(
              "div",
              { class: "row" },
              el(
                "button",
                {
                  onclick: () => {
                    ta.value = CONTEXT_TEMPLATE_PORQUECAE;
                    sec.value = "40";
                    upd();
                  }
                },
                "Usar plantilla «porquecae»"
              )
            ),
            ta,
            count,
            el(
              "label",
              { class: "vm-f" },
              el("span", { class: "vm-l" }, "Duración objetivo del vídeo (segundos, 20-90)"),
              sec
            ),
            el(
              "label",
              { class: "tt-chk" },
              def,
              el("span", {}, "Usar como predeterminado en los vídeos nuevos"),
              el("span", { class: "dim" }, " · solo una cuenta puede serlo")
            ),
            msg,
            el(
              "div",
              { class: "dlg-actions" },
              el("button", { onclick: () => close(false) }, "Cancelar"),
              el(
                "button",
                {
                  class: "no",
                  onclick: async () => {
                    try {
                      await api(`/v1/admin/accounts/${a.id}/context`, { method: "DELETE" });
                      toast("Contexto quitado");
                      close(true);
                    } catch (e) {
                      msg.textContent = e.message;
                    }
                  }
                },
                "Quitar"
              ),
              el("button", { class: "on", onclick: save }, "Guardar")
            )
          );
        },
        { wide: true }
      )
    )
    .catch((e) => {
      toast(e.message, true);
      return false;
    });
}

/** Asistente «Conectar con…»: guía con enlaces → credenciales de la app → permiso en la red → cuenta creada. */
export function connectWizard(p, reconnectLabel) {
  let poll = null;
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copiado");
    } catch {
      toast("No se pudo copiar: selecciónalo a mano", true);
    }
  };
  const g = p.guide;
  const result = dialog(
    `Conectar ${p.name}`,
    (close) => {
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
              ? [
                  " ",
                  el("a", { href: st.link.url, target: "_blank", rel: "noopener noreferrer" }, `${st.link.label} ↗`)
                ]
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
            : el(
                "div",
                { class: w.level === "warn" ? "rv-warn" : "dim" },
                `${w.level === "warn" ? "⚠" : "ℹ"} ${w.text}`
              )
        ),
        el("h3", {}, "Pasos"),
        stepsList,
        check
      );

      // ---- Telegram: token de bot, no OAuth ----
      if (p.kind === "bot") {
        const tok = el("input", { id: "tg-t", type: "password", autocomplete: "off", placeholder: "123456789:AAH…" }),
          chat = el("input", { id: "tg-c", type: "text", placeholder: "-1001234567890 o @micanal" }),
          list = el("div", { role: "radiogroup", "aria-label": "Chats encontrados" });
        const find = el(
          "button",
          {
            onclick: async () => {
              say("Buscando…");
              try {
                const r = await post("/v1/admin/oauth/telegram/check", { botToken: tok.value.trim() });
                say(
                  `Bot @${r.bot} correcto.${r.chats.length ? " Elige el chat:" : " No hay chats recientes: escribe un mensaje en el canal y vuelve a buscar, o pon el id a mano."}`
                );
                list.replaceChildren(
                  ...r.chats.map((c) =>
                    el(
                      "label",
                      { class: "rv-t" },
                      el("input", {
                        type: "radio",
                        name: "tgc",
                        onchange: () => {
                          chat.value = String(c.id);
                        }
                      }),
                      el("strong", {}, c.name),
                      el("span", { class: "dim" }, `${c.type} · ${c.id}`)
                    )
                  )
                );
              } catch (e) {
                say(e.message, true);
              }
            }
          },
          "Buscar chats"
        );
        const save = el(
          "button",
          {
            class: "on",
            onclick: async () => {
              try {
                const r = await post("/v1/admin/oauth/telegram", {
                  botToken: tok.value.trim(),
                  chatId: chat.value.trim()
                });
                say(`✔ Conectado: ${r.accounts[0].label}. Esta cuenta ya está activa.`);
              } catch (e) {
                say(e.message, true);
              }
            }
          },
          "Guardar cuenta"
        );
        return el(
          "div",
          {},
          head,
          el("div", { class: "vm-f" }, el("label", { for: "tg-t", class: "vm-l" }, "Token del bot"), tok),
          el("div", { class: "row" }, find),
          list,
          el(
            "div",
            { class: "vm-f" },
            el("label", { for: "tg-c", class: "vm-l" }, "Chat (id numérico o @canal)"),
            chat
          ),
          status,
          el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(true) }, "Cerrar"), save)
        );
      }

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

      const start = async () => {
        say("Abriendo la ventana de la red…");
        try {
          const r = await post("/v1/admin/oauth/start", {
            platform: p.id,
            ...(label.value.trim() ? { label: label.value.trim() } : {})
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
              say("Conexión cancelada: configura el relé https (OAUTH_RELAY_URL) y vuelve a pulsar «Conectar».", true);
              return;
            }
          }
          window.open(r.url, "_blank", "noopener,noreferrer,width=520,height=760");
          say(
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
          clearInterval(poll);
          let asking = false; // sin solapes si una consulta tarda más que el intervalo
          poll = setInterval(async () => {
            if (asking) return;
            if (Date.now() - t0 > 600000) {
              clearInterval(poll);
              say("Se agotó el tiempo: vuelve a pulsar «Conectar».", true);
              return;
            }
            asking = true;
            try {
              const s = await api(`/v1/admin/oauth/status/${r.state}`);
              if (s.status === "done") {
                clearInterval(poll);
                say(
                  `✔ Conectado: ${s.accounts.map((a) => a.label).join(", ")}. Nace desactivada: actívala en la lista cuando quieras publicar.`
                );
                connectBtn.disabled = true;
              } else if (s.status === "error") {
                clearInterval(poll);
                say(s.error, true);
              } else if (s.status === "choose") {
                clearInterval(poll);
                choose(r.state, s.choices);
              }
            } catch (e) {
              clearInterval(poll);
              say(e.message, true);
            } finally {
              asking = false;
            }
          }, 1500);
        } catch (e) {
          say(e.message, true);
        }
      };
      const choose = (state, choices) => {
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
        say(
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
                    say(
                      `✔ Conectado: ${r.accounts.map((a) => a.label).join(", ")}. Nacen desactivadas: actívalas en la lista.`
                    );
                  } catch (e) {
                    say(e.message, true);
                  }
                }
              },
              "Vincular lo marcado"
            )
          )
        );
      };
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
          ? el(
              "label",
              { class: "row", for: "cn-pub" },
              pub,
              "Mi app es pública (no tiene secreto): borrar el guardado"
            )
          : null,
        el("div", { class: "row" }, saveBtn),
        el("h3", {}, "Conectar"),
        el("div", { class: "vm-f" }, el("label", { for: "cn-label", class: "vm-l" }, "Nombre de la cuenta"), label),
        status,
        el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(true) }, "Cerrar"), connectBtn)
      );
    },
    { wide: true }
  );
  return result.then((v) => {
    clearInterval(poll);
    return v;
  });
}

export async function cuentas() {
  const [{ providers, keyReady }, { items }] = await Promise.all([
    api("/v1/admin/oauth/providers"),
    api("/v1/admin/accounts")
  ]);
  const root = el("div", {});
  const byPlatform = {
    youtube: "youtube",
    facebook: "meta",
    instagram: "meta",
    linkedin: "linkedin",
    x: "x",
    tiktok: "tiktok",
    telegram: "telegram"
  };
  const provOf = (platform) => providers.find((p) => p.id === byPlatform[platform]);
  const soon = (iso) => {
    if (!iso) return null;
    const d = Math.round((new Date(iso).getTime() - Date.now()) / 86400000);
    return d;
  };

  root.append(
    !keyReady
      ? el(
          "div",
          { class: "rv-warn", role: "alert" },
          el("strong", {}, "Falta la clave de cifrado de cuentas. "),
          "Define CREDENTIALS_ENCRYPTION_KEY (base64 de 32 bytes: openssl rand -base64 32) en .env o docker.env y reinicia; sin ella no se pueden guardar cuentas."
        )
      : "",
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
        providers.map((p) =>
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
              { class: "on", disabled: keyReady ? null : "", onclick: () => connectWizard(p).then(() => render()) },
              p.accounts.length ? "Añadir o reconectar" : "Conectar"
            )
          )
        )
      )
    ),
    el(
      "div",
      { class: "card" },
      el("h2", {}, "Cuentas conectadas"),
      items.length
        ? table(
            ["Red", "Cuenta", "Estado", "Caduca", "Acciones"],
            items.map((a) => {
              const prov = provOf(a.platform),
                exp = soon(a.config?.expiresAt);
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
    )
  );
  return root;
}
