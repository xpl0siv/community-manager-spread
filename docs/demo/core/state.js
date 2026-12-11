/** Estado de la sesión del panel (clave, sección actual, ruta) y almacenamiento de la clave. */

export const store = {
  get: () => {
    try {
      return sessionStorage.getItem("cms-key") || "";
    } catch {
      return "";
    }
  },
  set: (v) => {
    try {
      v ? sessionStorage.setItem("cms-key", v) : sessionStorage.removeItem("cms-key");
    } catch {
      /* sin almacenamiento */
    }
  }
};

/** Estado de la sesión del panel (antes, variables globales del script). */
export const ui = {
  key: store.get(),
  toastTimer: undefined,
  tab: "revision",
  curHash: "",
  loadedBuild: undefined,
  staleWarned: false,
  loginError: "",
  lastShown: "",
  firstRender: true
};
