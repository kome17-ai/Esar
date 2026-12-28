import { auth, R, get, set, update, onValue, query, orderByKey, limitToLast } from "./fb.js";
import { onAuthStateChanged, signOut, sendEmailVerification, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { logo, h, safe, fail, toast, user, nameOf, realName, isVerified, tick, photoOf, avatar, ago, pick, upload, notify, state, uid } from "./ui.js";
import { t, lang, setLang, LANGS } from "./i18n.js";
import { tr } from "./translate.js";
import { w, s } from "./words.js";
import { feedPrefs } from "./prefs.js";
import { feed, composer } from "./posts.js";
import { messagesView, markDelivered } from "./chat.js";
import { watchCalls } from "./calls.js";
import { insights } from "./insights.js";
import { videos } from "./videos.js";
import { liveList, liveRoom } from "./live.js";
import { pushStart, pushStop } from "./webpush.js";
import { authView, verifyView, needsVerify, isBusy } from "./auth.js";

document.head.append(h("link", { rel: "stylesheet", href: "css/app.css" }));
const root = document.getElementById("app");
let unread = 0, stop = [];
const arrived = {};

export const langSelect = () => h("select", { class: "lang", "aria-label": t("language"), onchange: e => {
  setLang(e.target.value);
  if (auth.currentUser && state.me) update(R("users/" + uid()), { language: e.target.value }).catch(() => {});
  render();
} }, LANGS.map(([c, n]) => h("option", { value: c, selected: c === lang() }, n)));

/* ---------- colours and light/dark ---------- */
const COLORS = { blue: "#2563eb", cyan: "#00808f", indigo: "#4338ca", red: "#c62835", gold: "#8f6a0a", silver: "#566173", green: "#157a4a", purple: "#7b2fbe" };
const stored = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
let color = stored("esar-color", "blue"), mode = stored("esar-mode", "light");
const dark = matchMedia("(prefers-color-scheme: dark)");
function theme(c = color, m = mode) {
  color = COLORS[c] ? c : "blue"; mode = ["dark", "system"].includes(m) ? m : "light";
  try { localStorage.setItem("esar-color", color); localStorage.setItem("esar-mode", mode); } catch {}
  Object.assign(document.documentElement.dataset, { color, theme: mode === "system" ? (dark.matches ? "dark" : "light") : mode });
  document.querySelector('meta[name="theme-color"]').content = COLORS[color];
}
dark.addEventListener("change", () => theme());

export const footer = () => h("footer", {},
  h("div", { class: "brand" }, "ESAR"),
  h("nav", {}, h("a", { href: "#/" }, t("home")), h("a", { href: "#/messages" }, t("messages")), h("a", { href: "#/settings" }, t("settings")), h("a", { href: "#/policy" }, t("privacy"))),
  langSelect(), h("small", {}, "© " + new Date().getFullYear() + " ESAR"));

const policy = () => h("div", { class: "card pad" }, h("h2", {}, t("privacy")), h("p", {}, t("policy")), h("p", {}, t("terms")));
const ico = name => h("i", { class: "ico " + name });
const back = fallback => h("button", { type: "button", class: "goback", "aria-label": "back", onclick: () => history.length > 1 ? history.back() : location.hash = fallback || "#/" }, "←");
const logout = () => pushStop().then(() => signOut(auth)).then(() => location.hash = "");

/* ---------- home header ---------- */
function search() {
  const results = h("div", { class: "results", hidden: true });
  let names;
  const input = h("input", { type: "search", placeholder: s("Search the house"), oninput: async () => {
    const q = input.value.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (q.length < 2) return results.hidden = true;
    names ||= get(R("usernames")).then(x => x.val() || {}).catch(() => ({}));
    const hits = Object.entries(await names).filter(([n]) => n.includes(q)).slice(0, 8);
    const people = await Promise.all(hits.map(async ([, v]) => { const id = typeof v === "string" ? v : v.uid; return [id, await user(id)]; }));
    results.replaceChildren(...people.map(([id, u]) => h("a", { href: "#/u/" + id }, avatar(photoOf(u), nameOf(u), 32), nameOf(u))));
    results.hidden = !people.length;
  } });
  return h("div", { class: "search" }, ico("glass"), input, results);
}

function home() {
  const me = state.me || {};
  return [
    h("div", { class: "hometop" },
      h("div", { class: "bar1" }, logo(), h("span", { class: "word" }, "ESAR"),
        h("a", { class: "round", href: "#/notifications", "aria-label": s("Notifications") }, ico("bell")),
        h("a", { class: "me", href: "#/u/" + uid(), "aria-label": t("profile") }, avatar(photoOf(me), nameOf(me), 50))),
      search()),
    h("main", {},
      h("div", { class: "card quick" }, h("a", { class: "say", href: "#/create" }, t("whats")), h("a", { class: "pv", href: "#/create" }, ico("image"), w("Photo / Video"))),
      h("h2", { class: "latest" }, w("Latest from the house")),
      feed()),
    h("a", { class: "fab", href: "#/create", "aria-label": s("Create post") }, "+")
  ];
}

/* ---------- profile ---------- */
function profile(id) {
  const head = h("div", { class: "prof" }), mine = id === uid();
  let u = {}, followers = {}, following = {}, editing = false, tab = "posts", nPosts = 0;
  const count = h("b", {}, "0"), list = h("div", {});
  const show = which => {
    tab = which;
    list.replaceChildren(feed({ author: id, reels: which === "reels", onCount: n => { nPosts = n; count.textContent = String(n); } }));
    draw();
  };
  const setImage = async keys => {
    const f = (await pick("image/*"))[0];
    if (!f) return;
    toast(t("uploading"));
    try {
      const url = (await upload(f, "image")).secure_url;
      await update(R("users/" + uid()), Object.fromEntries(keys.map(k => [k, url])));
    } catch (e) { fail(e); }
  };
  const share = async () => {
    const url = location.origin + location.pathname + "#/u/" + id;
    try {
      if (navigator.share) await navigator.share({ title: "ESAR", url });
      else { await navigator.clipboard.writeText(url); toast(t("copied")); }
    } catch (e) { if (e.name !== "AbortError") fail(e); }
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
    const stat = (value, text) => h("div", {}, value, h("span", {}, text));
    const tabBtn = (key, text) => h("button", { type: "button", class: tab === key ? "on" : "", onclick: () => show(key) }, text);
    head.replaceChildren(
      h("div", { class: "cover", style: cover ? `background-image:url("${encodeURI(cover)}")` : null },
        back(),
        mine && h("a", { class: "over end", href: "#/settings", "aria-label": t("settings") }, ico("sliders")),
        mine && h("button", { class: "over cam", "aria-label": t("cover"), onclick: () => setImage(["coverUrl", "coverPhoto"]) }, ico("camera"))),
      h("div", { class: "pbody" },
        h("div", { class: "prow" },
          h("div", { class: "pav" }, avatar(photoOf(u), name, 112), mine && h("button", { class: "camdot", "aria-label": t("avatar"), onclick: () => setImage(["photoUrl", "profilePhoto", "profileImage"]) }, ico("camera"))),
          h("div", { class: "pbtns" }, mine
            ? [h("button", { class: "solid", onclick: () => { editing = true; draw(); } }, w("Edit profile")),
               h("button", { class: "circle", "aria-label": t("share"), onclick: share }, ico("up")),
               h("button", { class: "circle", "aria-label": t("logout"), onclick: logout }, ico("exit"))]
            : [h("button", { class: "solid" + (followers[uid()] ? " ghost" : ""), onclick: follow }, t(followers[uid()] ? "unfollow" : "follow")),
               h("a", { class: "circle", href: "#/messages/" + id, "aria-label": t("message") }, ico("mail")),
               h("button", { class: "circle", "aria-label": t("share"), onclick: share }, ico("up"))])),
        h("h1", {}, name, isVerified(u) && tick()),
        u.username && h("p", { class: "muted" }, "@" + u.username),
        form || [bio && h("div", { class: "bio" }, tr(bio)),
          u.location && h("p", { class: "info" }, ico("pin"), u.location),
          u.joined && h("p", { class: "info" }, ico("calendar"), w("Joined"), " " + u.joined),
          mine && h("a", { class: "insbtn", href: "#/insights" }, ico("bars"), w("Insights"))]),
      h("div", { class: "pstats" }, stat(count, t("posts")), stat(h("b", {}, String(Object.keys(followers).length)), t("followers")), stat(h("b", {}, String(Object.keys(following).length)), t("following"))),
      h("div", { class: "ptabs" }, tabBtn("posts", t("posts")), tabBtn("reels", w("Reels"))));
  }
  const redraw = () => { if (!editing) draw(); };
  state.subs.push(
    onValue(R("users/" + id), x => { u = x.val() || {}; user(id, true); redraw(); }, fail),
    onValue(R("followers/" + id), x => { followers = x.val() || {}; redraw(); }),
    onValue(R("following/" + id), x => { following = x.val() || {}; redraw(); }));
  show("posts");
  return [head, h("main", { class: "profile-feed" }, list)];
}

/* ---------- settings, laid out like the app ---------- */
const rowLink = (href, icon, name, extra) => h("a", { class: "srow", href }, h("span", { class: "dot" }, icon), h("span", { class: "grow" }, name), extra, h("span", { class: "chev" }, "›"));
const group = (name, ...rows) => [h("h3", { class: "gname" }, name), h("div", { class: "sgroup" }, ...rows)];

function settings() {
  const me = state.me || {};
  return [
    h("a", { class: "sgroup who-card", href: "#/u/" + uid() }, avatar(photoOf(me), nameOf(me), 64), h("div", { class: "grow" }, h("b", {}, nameOf(me)), h("small", {}, auth.currentUser.email || "")), h("span", { class: "chev" }, "›")),
    group(w("Account"), rowLink("#/settings/account", "👤", w("Your account"))),
    group(w("Security"), rowLink("#/settings/security", "🔒", w("Password and security"))),
    group(w("Privacy"), rowLink("#/settings/privacy", "🛡️", w("Privacy")), rowLink("#/settings/blocked", "🚫", w("Blocked accounts")),
      h("label", { class: "srow" }, h("span", { class: "dot" }, "🌐"), h("span", { class: "grow" }, t("language")), langSelect())),
    group(w("Notifications"), rowLink("#/notifications", "🔔", w("Notifications"))),
    group(w("Preferences"), rowLink("#/settings/feed", "📰", w("Feed preferences")), rowLink("#/settings/appearance", "◐", w("Appearance")), rowLink("#/saved", "★", t("saved"))),
    group(w("Help & information"), rowLink("#/settings/help", "?", w("Help and support")), rowLink("#/settings/about", "ⓘ", w("About Esar"))),
    h("button", { class: "sgroup out", onclick: logout }, t("logout"))
  ];
}

const info = (icon, name, value) => h("div", { class: "srow" }, h("span", { class: "dot" }, icon), h("div", { class: "grow" }, h("small", {}, name), h("b", {}, value || "—")));
const toggle = (name, key) => h("label", { class: "srow" }, h("span", { class: "grow" }, name),
  h("input", { type: "checkbox", class: "switch", checked: feedPrefs.get(key), onchange: e => feedPrefs.set(key, e.target.checked) }));
const inApp = () => h("div", { class: "sgroup pad" }, h("p", {}, w("Set this in the Esar app for now.")));

const PAGES = {
  account: ["Your account", () => {
    const me = state.me || {};
    return [h("div", { class: "sgroup" }, info("N", t("fullname"), nameOf(me)), info("@", w("Username"), me.username && "@" + me.username), info("✉", t("email"), auth.currentUser.email),
      info("☎", t("phone"), me.phone), info("⌖", t("location"), me.location), info("★", w("Joined"), me.joined), info("B", t("bio"), me.bio || me.description)),
      h("div", { class: "sgroup" }, info("文", t("language"), (LANGS.find(x => x[0] === lang()) || [])[1]), info("ID", w("Account type"), w("Standard account")),
        info("✓", w("Email verification"), w(auth.currentUser.emailVerified || me.emailVerified ? "Email verified" : "Not verified")), info("#", w("Account ID"), uid()))];
  }],
  security: ["Password and security", () => {
    const user = auth.currentUser, ok = user.emailVerified || state.me?.emailVerified;
    return [h("div", { class: "sgroup" }, info("✉", t("email"), user.email), info("✓", w("Email verification"), w(ok ? "Email verified" : "Not verified"))),
      !ok && h("button", { class: "wide solid", onclick: () => sendEmailVerification(user).then(() => toast(t("checkmail"))).catch(fail) }, t("resend")),
      h("button", { class: "wide solid", onclick: () => sendPasswordResetEmail(auth, user.email).then(() => toast(t("reset_sent"))).catch(fail) }, w("Change password")),
      h("button", { class: "wide solid ghost", onclick: logout }, t("logout"))];
  }],
  privacy: ["Privacy", () => [inApp(), h("a", { class: "sgroup pad", href: "#/policy" }, t("privacy"))]],
  blocked: ["Blocked accounts", () => inApp()],
  help: ["Help and support", () => inApp()],
  feed: ["Feed preferences", () => {
    const only = (value, name) => h("label", { class: "srow" }, h("input", { type: "radio", name: "who", checked: !!feedPrefs.get("following") === value, onchange: () => feedPrefs.set("following", value) }), h("span", { class: "grow" }, name));
    return [h("div", { class: "sgroup" }, toggle(w("Videos"), "video"), toggle(w("Text posts"), "text"), toggle(w("Images"), "image")),
      h("div", { class: "sgroup" }, only(true, w("Following only")), only(false, w("For you")))];
  }],
  appearance: ["Appearance", () => {
    const radio = (value, name) => h("label", { class: "srow" }, h("input", { type: "radio", name: "mode", checked: mode === value, onchange: () => theme(color, value) }), h("span", { class: "grow" }, name));
    const swatches = h("div", { class: "swatches" }, Object.entries(COLORS).map(([name, hex]) => h("button", {
      type: "button", class: name === color ? "on" : "", style: "background:" + hex, "aria-label": name, "data-pick": name,
      onclick: e => { theme(name); [...swatches.children].forEach(x => x.classList.toggle("on", x === e.currentTarget)); }
    })));
    return [group(t("theme"), radio("light", t("light")), radio("dark", t("dark")), radio("system", w("System default"))), h("div", { class: "sgroup pad" }, swatches)];
  }],
  about: ["About Esar", () => [
    h("div", { class: "sgroup pad center about" }, logo(), h("h2", {}, "ESAR"), h("p", {}, w("Connect. Discover. Share."))),
    h("div", { class: "sgroup pad" }, h("p", {}, w("ESAR is a social space to share moments, connect with friends, and discover what's happening."))),
    h("div", { class: "sgroup" }, info("ⓘ", w("Version"), "1.0.0")),
    h("p", { class: "muted center" }, `© ${new Date().getFullYear()} ESAR`)]]
};

function notifications() {
  const list = h("div", { class: "sgroup" }, h("p", { class: "muted center" }, w("No notifications yet")));
  state.subs.push(onValue(query(R("notifications/" + uid()), orderByKey(), limitToLast(40)), x => {
    const all = [];
    x.forEach(n => { all.push(n.val()); });
    if (all.length) list.replaceChildren(...all.reverse().map(n => h("a", { class: "srow", href: n.postId ? "#/post/" + n.postId : n.senderId ? "#/u/" + n.senderId : "#/messages" },
      avatar(n.senderPhoto, n.senderName, 44), h("div", { class: "grow" }, h("b", {}, n.message || n.senderName || ""), h("small", {}, ago(n.time))))));
  }, fail));
  return list;
}

/* ---------- routing ---------- */
const titled = (title, content) => [h("header", { class: "subbar" }, back(), h("h1", {}, title)), h("main", {}, content)];
const nav = page => h("nav", { class: "dock" },
  h("a", { href: "#/", class: page === "home" ? "on" : "" }, ico("house"), h("span", {}, w("House"))),
  h("a", { href: "#/videos", class: page === "videos" ? "on" : "" }, ico("video"), h("span", {}, "EsarVid")),
  h("a", { href: "#/live", class: page === "live" ? "on" : "" }, ico("broadcast"), h("span", {}, "Live")),
  h("a", { href: "#/messages", class: page === "messages" ? "on" : "", "data-tab": "messages" }, ico("mail"), h("span", {}, t("message")), h("i", { class: "badge", hidden: !unread }, String(unread))));

export function render() {
  if (isBusy()) return;
  state.subs.splice(0).forEach(off => off());
  document.documentElement.lang = lang();
  document.documentElement.dir = ["ar", "ur"].includes(lang()) ? "rtl" : "ltr";
  const [, a = "", b = ""] = location.hash.split("/");
  if (!auth.currentUser) { root.replaceChildren(...(a === "policy" ? [h("main", {}, policy()), footer()] : authView(a))); return; }
  if (needsVerify()) { root.replaceChildren(...verifyView()); return; }
  if (!state.me) return;
  let page = "other", view;
  if (a === "u" && b) view = profile(b);
  else if (a === "create") view = [h("main", { class: "creating" }, composer())];
  else if (a === "messages") { page = "messages"; view = b ? [h("main", { class: "messages" }, messagesView(b))] : titled(t("messages"), messagesView(b)); }
  else if (a === "saved") view = titled(t("saved"), feed({ saved: true }));
  else if (a === "videos") { page = "videos"; view = [h("main", { class: "watching" }, videos())]; }
  else if (a === "live") { page = "live"; view = [h("main", { class: "watching" }, b ? liveRoom(b) : liveList())]; }
  else if (a === "insights") view = titled(w("Insights"), insights());
  else if (a === "notifications") view = titled(w("Notifications"), notifications());
  else if (a === "settings") view = PAGES[b] ? titled(w(PAGES[b][0]), PAGES[b][1]()) : titled(t("settings"), settings());
  else if (a === "post" && b) view = titled(t("post"), feed({ one: b }));
  else if (a === "policy") view = titled(t("privacy"), policy());
  else { page = "home"; view = home(); }
  const chatting = a === "messages" && b, writing = a === "create" || a === "videos" || a === "live";
  root.replaceChildren(...view, ...(chatting || writing ? [] : [footer(), nav(page)]), ...(a === "videos" ? [nav(page)] : []));
}

export async function enter() {
  stop.splice(0).forEach(off => off());
  state.me = null; state.saved = {}; state.hidden = {};
  if (!auth.currentUser || isBusy()) return render();
  const me = uid();
  try {
    const late = new Promise((_, no) => setTimeout(() => no(new Error("database not answering")), 8000));
    const [p, sv, hd, fo] = await Promise.race([late, Promise.all([...["", "/savedPosts", "/hiddenPosts"].map(x => get(R("users/" + me + x))), get(R("following/" + me))])]);
    state.me = p.val() || {}; state.saved = sv.val() || {}; state.hidden = hd.val() || {};
    feedPrefs.following(fo.val() || {}, me);
  } catch (e) { fail(e); state.me = {}; }
  stop.push(watchCalls(),
    onValue(R("users/" + me), x => { state.me = x.val() || {}; }),
    onValue(R("following/" + me), x => feedPrefs.following(x.val() || {}, me)),
    onValue(R("chats/" + me), x => {
      unread = 0; x.forEach(c => {
        const n = Number(c.val().unreadCount) || 0;
        unread += n;
        if (n && arrived[c.key] !== c.val().time) { arrived[c.key] = c.val().time; markDelivered(c.key).catch(() => {}); }
      });
      const b = document.querySelector('[data-tab="messages"] .badge');
      if (b) { b.hidden = !unread; b.textContent = unread; }
    }));
  render();
  pushStart();
}

theme();
addEventListener("hashchange", () => { if (!root.querySelector(".splash")) { render(); scrollTo(0, 0); } });
/* keep the splash on screen for a moment, as the app does */
const splash = new Promise(r => setTimeout(r, 1600));
onAuthStateChanged(auth, () => splash.then(enter));
