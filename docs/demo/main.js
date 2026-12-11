/** Arranque del panel: avisos de red, ruta inicial, atajos y primer pintado (en el mismo orden que antes). */
import { $ } from "./core/dom.js";
import { netUi } from "./core/net.js";
import { cycleTheme, toggleKeys } from "./core/prefs.js";
import { deepLink, render, routeOf } from "./core/router.js";
import { store, ui } from "./core/state.js";
import { openHelp, openPalette } from "./shell/navigation.js";

window.addEventListener("offline", () => netUi.offline());
window.addEventListener("online", () => netUi.back());
{
  const r = routeOf(location.hash);
  if (r) {
    ui.tab = r.t;
    deepLink.video = r.id;
  }
}
window.addEventListener("hashchange", () => {
  // Atrás/Adelante o enlace pegado
  if (location.hash === ui.curHash || !ui.key) return;
  const r = routeOf(location.hash);
  if (!r) return;
  ui.tab = r.t;
  deepLink.video = r.id;
  ui.curHash = location.hash;
  render({ focus: true });
});
$("#logout").addEventListener("click", () => {
  ui.key = "";
  store.set("");
  ui.loginError = "";
  render({ focus: true });
});
$("#btn-theme").addEventListener("click", cycleTheme);
$("#btn-keys").addEventListener("click", toggleKeys);
$("#btn-help").addEventListener("click", openHelp);
$("#btn-palette").addEventListener("click", openPalette);
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && ui.key) {
    e.preventDefault();
    openPalette();
    return;
  }
  const typing =
    ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) || document.querySelector("dialog[open]");
  if (e.key === "?" && !typing && ui.key) {
    e.preventDefault();
    openHelp();
  }
});
render();
