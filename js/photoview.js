import { h, toast, avatar, nameOf, photoOf, state, safe } from "./ui.js";
import { w, s } from "./words.js";

document.addEventListener("contextmenu", e => { if (e.target.closest?.(".av, .pav, .photoview")) e.preventDefault(); });
document.addEventListener("dragstart", e => { if (e.target.closest?.(".av")) e.preventDefault(); });

export function viewPhoto(u) {
  const url = safe(photoOf(u));
  if (!url) return u.photoLocked ? toast(s("This profile picture is locked")) : null;
  const close = () => { veil.remove(); removeEventListener("hashchange", close); };
  const mark = Array.from({ length: 24 }, () => h("span", {}, nameOf(state.me)));
  const veil = h("div", { class: "photoview", onclick: close },
    h("div", { class: "pv-img", role: "img", "aria-label": nameOf(u), style: `background-image:url("${encodeURI(url)}")` }),
    h("div", { class: "pv-mark" }, mark), h("b", {}, nameOf(u)), h("button", { type: "button", class: "pv-close" }, w("Close")));
  addEventListener("hashchange", close);
  document.body.append(veil);
}
