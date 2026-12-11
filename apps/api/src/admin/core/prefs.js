/** Preferencias del usuario (tema, atajos). */
import { $, toast } from "./dom.js";

export const prefs = (() => {
  const p = { keys: true, theme: "dark" };
  try {
    Object.assign(p, JSON.parse(localStorage.getItem("cms-prefs") || "{}"));
  } catch {
    /* sin almacenamiento */
  }
  return p;
})();

export const savePrefs = () => {
  try {
    localStorage.setItem("cms-prefs", JSON.stringify(prefs));
  } catch {
    /* sin almacenamiento */
  }
};

export const applyPrefs = () => {
  if (prefs.theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = prefs.theme;
  const k = $("#btn-keys"),
    t = $("#btn-theme");
  k.setAttribute("aria-pressed", String(prefs.keys));
  k.textContent = `Atajos: ${prefs.keys ? "sí" : "no"}`;
  t.textContent = `Tema: ${{ auto: "auto", light: "claro", dark: "oscuro" }[prefs.theme]}`;
};

/** Los atajos de una sola tecla se pueden desactivar (WCAG 2.1.4). */
export const keysOn = () => prefs.keys;

export const cycleTheme = () => {
  prefs.theme = { auto: "light", light: "dark", dark: "auto" }[prefs.theme];
  savePrefs();
  applyPrefs();
  toast(`Tema: ${{ auto: "automático (el del sistema)", light: "claro", dark: "oscuro" }[prefs.theme]}`);
};

export const toggleKeys = () => {
  prefs.keys = !prefs.keys;
  savePrefs();
  applyPrefs();
  toast(prefs.keys ? "Atajos de una tecla activados" : "Atajos de una tecla desactivados");
};
