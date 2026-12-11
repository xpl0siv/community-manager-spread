/** Cliente de la API (x-api-key) y acciones con aviso. */
import { toast } from "./dom.js";
import { netUi } from "./net.js";
import { render } from "./router.js";
import { store, ui } from "./state.js";

export async function api(path, opts = {}) {
  let r;
  try {
    r = await fetch(path, {
      ...opts,
      headers: { "x-api-key": ui.key, ...(opts.body ? { "content-type": "application/json" } : {}) }
    });
  } catch (e) {
    // sin respuesta del servidor del panel: corte o microcorte de la conexión (no un error de la aplicación)
    netUi.offline();
    throw new Error("Sin conexión con el servidor del panel (¿microcorte?). Pulsa «Reintentar» cuando vuelva.", {
      cause: e
    });
  }
  netUi.ok();
  if (r.status === 401) {
    ui.key = "";
    store.set("");
    ui.loginError = "La clave no es correcta o ya no es válida.";
    render();
    throw new Error("Clave incorrecta");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || `HTTP ${r.status}`);
  return j;
}

export const post = (path, body) => api(path, { method: "POST", body: JSON.stringify(body ?? {}) });

export async function act(fn, ok) {
  try {
    await fn();
    toast(ok);
    await render();
  } catch (e) {
    toast(e.message, true);
  }
}
