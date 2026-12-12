import { api } from "../../core/api.js";
import { el } from "../../core/dom.js";
import * as secMod from "./sections.js";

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

  // secciones del pintado (módulo aparte)
  const CU = { providers, keyReady, items, provOf, soon };
  root.append(
    !keyReady
      ? el(
          "div",
          { class: "rv-warn", role: "alert" },
          el("strong", {}, "Falta la clave de cifrado de cuentas. "),
          "Define CREDENTIALS_ENCRYPTION_KEY (base64 de 32 bytes: openssl rand -base64 32) en .env o docker.env y reinicia; sin ella no se pueden guardar cuentas."
        )
      : "",
    secMod.connectCard(CU),
    secMod.accountsCard(CU)
  );
  return root;
}
