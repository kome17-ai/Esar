import { auth, R, get, set, update, onValue, query, orderByChild, equalTo } from "./fb.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { logo, h, safe, fail, toast, user, nameOf, realName, photoOf, avatar, pick, upload, notify, state, uid } from "./ui.js";
import { t, lang, setLang, LANGS } from "./i18n.js";
import { tr } from "./translate.js";
import { feed, composer } from "./posts.js";
import { messagesView } from "./chat.js";
import { authView, verifyView, needsVerify, isBusy } from "./auth.js";

const root = document.getElementById("app");
let unread = 0, stop = [];

export const langSelect = () => h("select", { class: "lang", "aria-label": t("language"), onchange: e => {
  setLang(e.target.value);
  if (auth.currentUser && state.me) update(R("users/" + uid()), { language: e.target.value }).catch(() => {});
  render();
} }, LANGS.map(([c, n]) => h("option", { value: c, selected: c === lang() }, n)));

const COLORS = { blue: "#1668e3", cyan: "#00808f", indigo: "#4338ca", red: "#c62835", gold: "#8f6a0a", silver: "#566173", green: "#157a4a", purple: "#7b2fbe" };
const stored = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
let color = stored("esar-color", "blue"), mode = stored("esar-mode", "light");
function theme(c = color, m = mode) {
  color = COLORS[c] ? c : "blue"; mode = m === "dark" ? "dark" : "light";
  try { localStorage.setItem("esar-color", color); localStorage.setItem("esar-mode", mode); } catch {}
  Object.assign(document.documentElement.dataset, { color, theme: mode });
  document.querySelector('meta[name="theme-color"]').content = COLORS[color];
}

export const footer = () => h("footer", {},
  h("div", { class: "brand" }, "ESAR"),
  h("nav", {}, h("a", { href: "#/" }, t("home")), h("a", { href: "#/messages" }, t("messages")), h("a", { href: "#/settings" }, t("settings")), h("a", { href: "#/policy" }, t("privacy"))),
  langSelect(), h("small", {}, "© " + new Date().getFullYear() + " ESAR"));

const policy = () => h("div", { class: "card pad" }, h("h2", {}, t("privacy")), h("p", {}, t("policy")), h("p", {}, t("terms")));

function search() {
  const results = h("div", { class: "results", hidden: true });
  let names;
  const input = h("input", { type: "search", placeholder: "🔍 " + t("search"), oninput: async () => {
    const q = input.value.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (q.length < 2) return results.hidden = true;
    names ||= get(R("usernames")).then(s => s.val() || {}).catch(() => ({}));
    const hits = Object.entries(await names).filter(([n]) => n.includes(q)).slice(0, 8);
    const people = await Promise.all(hits.map(async ([, v]) => { const id = typeof v === "string" ? v : v.uid; return [id, await user(id)]; }));
    results.replaceChildren(...people.map(([id, u]) => h("a", { href: "#/u/" + id, onclick: () => { results.hidden = true; input.value = ""; } }, avatar(photoOf(u), nameOf(u), 32), nameOf(u))));
    results.hidden = !people.length;
  } });
  return h("div", { class: "search" }, input, results);
}

function shell(page, content) {
  const tab = (href, icon, key) => h("a", { href, class: page === key ? "on" : "", title: t(key), "data-tab": key },
    h("b", {}, icon), h("span", {}, t(key)), key === "messages" && h("i", { class: "badge", hidden: !unread }, String(unread)));
  return [
    h("div", { class: "top" },
      h("a", { class: "brand", href: "#/" }, logo(), h("span", {}, "ESAR")),
      search(), h("div", { class: "right" }, langSelect())),
    h("nav", { class: "tabs" }, tab("#/", "⌂", "home"), tab("#/messages", "✉", "messages"), tab("#/saved", "★", "saved"), tab("#/u/" + uid(), "☺", "profile"), tab("#/settings", "⚙", "settings")),
    h("main", { class: page }, content),
    footer()
  ];
}

function profile(id) {
  const head = h("div", { class: "card profile" }), mine = id === uid();
  let u = {}, followers = {}, following = {}, editing = false;
  const setImage = async keys => {
    const f = (await pick("image/*"))[0];
    if (!f) return;
    toast(t("uploading"));
    try {
      const url = (await upload(f, "image")).secure_url;
      await update(R("users/" + uid()), Object.fromEntries(keys.map(k => [k, url])));
    } catch (e) { fail(e); }
  };
  function draw() {
    const name = nameOf(u), cover = safe(u.coverUrl || u.coverPhoto), bio = u.bio || u.description;
    const follow = () => {
      const on = followers[uid()] ? null : true;
      Promise.all([set(R(`following/${uid()}/${id}`), on), set(R(`followers/${id}/${uid()}`), on)])
        .then(() => on && notify(id, { type: "follow", message: `${nameOf(state.me)} started following you` })).catch(fail);
    };
    let form = null;
    if (editing) {
      const n = h("input", { value: u.fullname || name, maxlength: 60, placeholder: t("fullname"), required: true });
      const b = h("textarea", { rows: 3, maxlength: 300, placeholder: t("bio") }, bio || "");
      const l = h("input", { value: u.location || "", maxlength: 60, placeholder: t("location") });
      form = h("form", { class: "stack", onsubmit: e => {
        e.preventDefault();
        const v = n.value.trim();
        if (v.replace(/[^\p{L}\p{N}]/gu, "").length < 3) return toast(t("e_name"));
        editing = false;
        update(R("users/" + uid()), { fullname: v, profileName: v, bio: b.value.trim(), description: b.value.trim(), location: l.value.trim() }).catch(fail);
      } }, n, b, l, h("div", { class: "row" }, h("button", { class: "btn" }, t("done")), h("button", { type: "button", class: "btn ghost", onclick: () => { editing = false; draw(); } }, t("cancel"))));
    }
    head.replaceChildren(
      h("div", { class: "cover", style: cover ? `background-image:url("${encodeURI(cover)}")` : null },
        mine && h("button", { class: "chip", onclick: () => setImage(["coverUrl", "coverPhoto"]) }, "📷 " + t("cover"))),
      h("div", { class: "phead" }, h("div", { class: "pav" }, avatar(photoOf(u), name, 108),
        mine && h("button", { class: "icon", "aria-label": t("avatar"), onclick: () => setImage(["photoUrl", "profilePhoto", "profileImage"]) }, "📷")),
        h("h1", {}, name),
        h("p", { class: "muted" }, `${Object.keys(followers).length} ${t("followers")} · ${Object.keys(following).length} ${t("following")}`),
        bio && !editing ? tr(bio) : null,
        u.location && !editing ? h("p", { class: "muted" }, "📍 " + u.location) : null,
        form || h("div", { class: "row center" }, mine
          ? h("button", { class: "btn ghost", onclick: () => { editing = true; draw(); } }, "✎ " + t("edit"))
          : [h("button", { class: "btn" + (followers[uid()] ? " ghost" : ""), onclick: follow }, t(followers[uid()] ? "unfollow" : "follow")),
             h("a", { class: "btn ghost", href: "#/messages/" + id }, "✉ " + t("message"))])));
  }
  const redraw = () => { if (!editing) draw(); };
  state.subs.push(
    onValue(R("users/" + id), s => { u = s.val() || {}; user(id, true); redraw(); }, fail),
    onValue(R("followers/" + id), s => { followers = s.val() || {}; redraw(); }),
    onValue(R("following/" + id), s => { following = s.val() || {}; redraw(); }));
  draw();
  return [head, mine ? composer() : null, h("h3", {}, t("posts")), feed({ author: id })];
}

function settings() {
  const swatches = h("div", { class: "swatches" }, Object.entries(COLORS).map(([name, hex]) => h("button", {
    type: "button", class: name === color ? "on" : "", style: "background:" + hex, "aria-label": name, "data-pick": name,
    onclick: e => { theme(name); [...swatches.children].forEach(x => x.classList.toggle("on", x === e.currentTarget)); }
  })));
  return h("div", { class: "card pad stack" }, h("h2", {}, t("settings")),
    h("label", {}, t("language"), langSelect()),
    h("b", {}, t("theme")), swatches,
    h("select", { "aria-label": t("theme"), class: "mode", onchange: e => theme(color, e.target.value) },
      h("option", { value: "light", selected: mode === "light" }, "☀ " + t("light")), h("option", { value: "dark", selected: mode === "dark" }, "☾ " + t("dark"))),
    h("p", { class: "muted" }, auth.currentUser.email || ""),
    h("button", { class: "btn ghost", onclick: () => signOut(auth).then(() => location.hash = "") }, t("logout")));
}

export function render() {
  if (isBusy()) return;
  state.subs.splice(0).forEach(off => off());
  document.documentElement.lang = lang();
  document.documentElement.dir = ["ar", "ur"].includes(lang()) ? "rtl" : "ltr";
  const [, a = "", b = ""] = location.hash.split("/");
  if (!auth.currentUser) { root.replaceChildren(...(a === "policy" ? [h("main", {}, policy()), footer()] : authView(a))); return; }
  if (needsVerify()) { root.replaceChildren(...verifyView()); return; }
  if (!state.me) return;
  let page = "home", content;
  if (a === "u" && b) { page = b === uid() ? "profile" : "other"; content = profile(b); }
  else if (a === "messages") { page = "messages"; content = messagesView(b); }
  else if (a === "saved") { page = "saved"; content = [h("h2", {}, t("saved")), feed({ saved: true })]; }
  else if (a === "settings") { page = "settings"; content = settings(); }
  else if (a === "post" && b) { page = "single"; content = feed({ one: b }); }
  else if (a === "policy") { page = "policy"; content = policy(); }
  else content = [composer(), feed()];
  root.replaceChildren(...shell(page, content));
}

/* Gives an account with no name one, and puts the real name on my posts that were saved as "ESAR User". */
async function repairName(me) {
  const u = (await get(R("users/" + me))).val();
  if (!u) return;
  let name = realName(u);
  if (!name) {
    name = auth.currentUser.displayName || (auth.currentUser.email || "").split("@")[0];
    if (!name) return;
    await update(R("users/" + me), { fullname: name, profileName: name });
  }
  const posts = (await get(query(R("posts"), orderByChild("authorUid"), equalTo(me)))).val() || {};
  for (const [id, p] of Object.entries(posts)) {
    if ((p.authorUid || p.author_uid) !== me || (p.authorName || p.author_name) !== "ESAR User") continue;
    await update(R("posts/" + id), { authorName: name, author_name: name, profileImage: p.profileImage || photoOf(u) });
  }
}

export async function enter() {
  stop.splice(0).forEach(off => off());
  state.me = null; state.saved = {}; state.hidden = {};
  if (!auth.currentUser || isBusy()) return render();
  const me = uid();
  try {
    const late = new Promise((_, no) => setTimeout(() => no(new Error("database not answering")), 8000));
    const [p, s, hd] = await Promise.race([late, Promise.all(["", "/savedPosts", "/hiddenPosts"].map(x => get(R("users/" + me + x))))]);
    state.me = p.val() || {}; state.saved = s.val() || {}; state.hidden = hd.val() || {};
  } catch (e) { fail(e); state.me = {}; }
  repairName(me).catch(e => console.warn("name repair", e));
  stop.push(
    onValue(R("users/" + me), s => { state.me = s.val() || {}; }),
    onValue(R("chats/" + me), s => {
      unread = 0; s.forEach(c => { unread += Number(c.val().unreadCount) || 0; });
      const b = document.querySelector('[data-tab="messages"] .badge');
      if (b) { b.hidden = !unread; b.textContent = unread; }
    }));
  render();
}

theme();
addEventListener("hashchange", () => { if (!root.querySelector(".splash")) { render(); scrollTo(0, 0); } });
/* keep the splash on screen for a moment, as the app does */
const splash = new Promise(r => setTimeout(r, 1600));
onAuthStateChanged(auth, () => splash.then(enter));
