import { api } from "./api.js";
import { t, lang } from "./i18n.js";
import { R, get, push, set, auth } from "./fb.js";

export const state = { me: null, saved: {}, hidden: {}, subs: [] };
export const uid = () => auth.currentUser.uid;

/* DOM builder. Text is always added as text nodes, never as HTML. */
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
  return e;
}
export const LOGO = "https://res.cloudinary.com/dtdohzvu/image/upload/v1798349479/grok_1794582794142_ftm6bq.png";
export const logo = () => h("img", { class: "logo", src: LOGO, alt: "", onerror: e => { if (!e.target.src.endsWith("assets/logo.png")) e.target.src = "assets/logo.png"; } });
export const safe = u => (typeof u === "string" && u.startsWith("https://")) ? u : "";
export function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg; el.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), 3500);
}
export const fail = e => { console.error(e); toast(t("e_gen")); };

/* People are re-read after 30 s, and an empty answer is never remembered, so a new or changed name shows up. */
const users = {};
export function user(id, fresh) {
  const c = users[id];
  if (!fresh && c && Date.now() - c.at < 30000) return c.p;
  const p = get(R("users/" + id)).then(s => unlock(id, s.val() || {})).catch(() => ({}));
  users[id] = { p, at: Date.now() };
  p.then(u => { if (!realName(u)) delete users[id]; });
  return p;
}
export const realName = u => [u?.fullname, u?.name, u?.profileName, u?.username].find(n => n && n !== "ESAR User") || "";
export const nameOf = u => realName(u) || "ESAR User";
/* my own record, read just before writing my name onto a post or comment */
export async function myself() {
  const u = await user(uid(), true);
  if (realName(u)) state.me = u;
  return state.me || {};
}
export const copyPhoto = u => safe(u.photoUrl || u.profilePhoto || u.profileImage);
export const photoOf = u => copyPhoto(u) || safe(u.lockedView);
export async function unlock(id, u) {
  if (!u.photoLocked) return u;
  try { return { ...u, lockedView: (await api("/privacy/photo?uid=" + encodeURIComponent(id))).url }; }
  catch { return u; }
}

export function avatar(url, name, size = 40) {
  const s = `width:${size}px;height:${size}px;font-size:${size * .42}px`;
  return safe(url) ? h("img", { class: "av", src: url, alt: name || "", style: s, loading: "lazy" })
    : h("span", { class: "av", style: s }, (name || "E").trim().charAt(0).toUpperCase());
}

export function ago(ms) {
  if (!ms) return "";
  const s = (ms - Date.now()) / 1000, f = new Intl.RelativeTimeFormat(lang(), { numeric: "auto", style: "short" });
  if (Math.abs(s) < 60) return f.format(0, "second");
  if (Math.abs(s) < 3600) return f.format(Math.round(s / 60), "minute");
  if (Math.abs(s) < 86400) return f.format(Math.round(s / 3600), "hour");
  if (Math.abs(s) < 604800) return f.format(Math.round(s / 86400), "day");
  return new Date(ms).toLocaleDateString(lang(), { day: "numeric", month: "short", year: "numeric" });
}

export function pick(accept, multiple) {
  return new Promise(done => {
    const i = h("input", { type: "file", accept, multiple });
    i.onchange = () => done([...i.files]);
    i.click();
  });
}

async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = h("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, "image/jpeg", .75));
}

export async function upload(file, kind) {
  const body = new FormData();
  body.append("file", kind === "image" ? await shrink(file) : file);
  body.append("upload_preset", "esar_upload");
  const r = await fetch(`https://api.cloudinary.com/v1_1/dtdohzvu/${kind === "image" ? "image" : kind === "auto" ? "auto" : "video"}/upload`, { method: "POST", body });
  if (!r.ok) throw new Error("upload " + r.status);
  return r.json();
}

export function videoInfo(file) {
  return new Promise((ok, no) => {
    const v = document.createElement("video");
    v.preload = "metadata"; v.src = URL.createObjectURL(file);
    v.onloadedmetadata = () => ok({ duration: v.duration, width: v.videoWidth, height: v.videoHeight });
    v.onerror = no;
  });
}

export function notify(to, data) {
  if (!to || to === uid()) return;
  const name = nameOf(state.me);
  return set(push(R("notifications/" + to)), { senderId: uid(), senderName: name, senderPhoto: copyPhoto(state.me), time: Date.now(), ...data }).catch(() => {});
}
export const isVerified = u => u?.verified === true || u?.isVerified === true;
export const tick = () => h("i", { class: "tick", title: "✓" }, "✓");

/* a drawn icon; its shape lives in css/app.css */
export const ic = name => h("span", { class: "ico " + name, "aria-hidden": "true" });
