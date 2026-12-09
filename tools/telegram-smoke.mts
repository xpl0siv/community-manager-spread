// Prueba real del contrato de Telegram que usa el bot de n8n: mensaje con botones → pulsación → respuesta.
// Uso: BOT_TELEGRAM=<token> [TELEGRAM_OWNER_CHAT=<id>] npm run telegram:smoke
// Las claves salen SOLO del entorno; nunca se imprimen ni se guardan. No usa n8n ni la API del proyecto.
import { randomUUID } from "node:crypto";

const token = process.env.BOT_TELEGRAM;
if (!token) throw new Error("Falta BOT_TELEGRAM en el entorno");
const api = async (method: string, body: Record<string, unknown> = {}) => {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(40_000)
  });
  const j = (await res.json()) as { ok: boolean; result: any; description?: string };
  if (!j.ok) throw new Error(`${method}: ${(j.description ?? res.status).toString().replaceAll(token, "***")}`);
  return j.result;
};

// Mismo patrón que valida el workflow: solo acc|reg|dis:<uuid>.
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const BUTTON = new RegExp(`^(acc|reg|dis):(${UUID})$`, "i");

let owner = process.env.TELEGRAM_OWNER_CHAT;
if (!owner) {
  const ups = await api("getUpdates", { allowed_updates: ["message"] });
  owner = String(ups.find((u: any) => u.message?.chat?.type === "private")?.message.chat.id ?? "");
}
if (!owner) throw new Error("Escribe /start al bot o define TELEGRAM_OWNER_CHAT");

const id = randomUUID();
const sent = await api("sendMessage", {
  chat_id: owner,
  text: "🧪 Prueba del bot interactivo (no hay vídeo real). Pulsa un botón en 60 s.",
  reply_markup: {
    inline_keyboard: [
      [
        { text: "✅ Aceptar y publicar", callback_data: `acc:${id}` },
        { text: "🔁 Cambiar", callback_data: `reg:${id}` },
        { text: "🗑 Descartar", callback_data: `dis:${id}` }
      ]
    ]
  }
});

let offset = 0;
const until = Date.now() + 60_000;
let result = "TIMEOUT";
while (Date.now() < until && result === "TIMEOUT") {
  const ups = await api("getUpdates", { offset, timeout: 10, allowed_updates: ["callback_query"] });
  for (const u of ups) {
    offset = u.update_id + 1;
    const cb = u.callback_query;
    if (!cb || String(cb.message?.chat?.id) !== owner) continue; // otros chats: se ignoran
    const m = BUTTON.exec(String(cb.data ?? ""));
    if (!m || m[2] !== id) continue;
    await api("answerCallbackQuery", { callback_query_id: cb.id, text: `Recibido: ${m[1]}` });
    await api("editMessageReplyMarkup", {
      chat_id: owner,
      message_id: sent.message_id,
      reply_markup: { inline_keyboard: [] }
    });
    result = `OK:${m[1]}`;
  }
}
console.log(
  result === "TIMEOUT" ? "TIMEOUT: nadie pulsó un botón" : `PASS botón recibido y validado (${result.slice(3)})`
);
process.exit(result === "TIMEOUT" ? 1 : 0);
