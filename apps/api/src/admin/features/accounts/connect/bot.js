import { post } from "../../../core/api.js";
import { el } from "../../../core/dom.js";

// ---- Telegram: token de bot, no OAuth ----
export const botView = (CB, close) => {
  const tok = el("input", { id: "tg-t", type: "password", autocomplete: "off", placeholder: "123456789:AAH…" }),
    chat = el("input", { id: "tg-c", type: "text", placeholder: "-1001234567890 o @micanal" }),
    list = el("div", { role: "radiogroup", "aria-label": "Chats encontrados" });
  const find = el(
    "button",
    {
      onclick: async () => {
        CB.say("Buscando…");
        try {
          const r = await post("/v1/admin/oauth/telegram/check", { botToken: tok.value.trim() });
          CB.say(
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
          CB.say(e.message, true);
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
          CB.say(`✔ Conectado: ${r.accounts[0].label}. Esta cuenta ya está activa.`);
        } catch (e) {
          CB.say(e.message, true);
        }
      }
    },
    "Guardar cuenta"
  );
  return el(
    "div",
    {},
    CB.head,
    el("div", { class: "vm-f" }, el("label", { for: "tg-t", class: "vm-l" }, "Token del bot"), tok),
    el("div", { class: "row" }, find),
    list,
    el("div", { class: "vm-f" }, el("label", { for: "tg-c", class: "vm-l" }, "Chat (id numérico o @canal)"), chat),
    CB.status,
    el("div", { class: "dlg-actions" }, el("button", { onclick: () => close(true) }, "Cerrar"), save)
  );
};
