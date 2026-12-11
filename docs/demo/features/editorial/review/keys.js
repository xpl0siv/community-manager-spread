import { keysOn } from "../../../core/prefs.js";

export const onKey = (RV, e) => {
  if (e.metaKey && e.key !== "Enter") return;
  if (document.querySelector("dialog[open]")) return;
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    RV.approve();
    return;
  }
  if (typing || e.ctrlKey || e.altKey || !keysOn()) return;
  const k = e.key.toLowerCase();
  if (k === "a") {
    e.preventDefault();
    RV.approve();
  } else if (k === "r") {
    e.preventDefault();
    RV.reject();
  } else if (k === "e") {
    e.preventDefault();
    RV.openEditor();
  } else if (k === "arrowright" || k === "s") {
    e.preventDefault();
    RV.skip();
  } else if (k === "escape" && RV.S.confirmReject) {
    RV.S.confirmReject = false;
    RV.paintBody();
  }
};
