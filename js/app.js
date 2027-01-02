import { giftsPage, giftCard } from "./gifts.js";
import { auth, R, get, set, update, onValue, query, orderByKey, limitToLast } from "./fb.js";
import { onAuthStateChanged, signOut, sendEmailVerification, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { unlock, logo, h, safe, fail, toast, user, nameOf, realName, isVerified, tick, photoOf, avatar, ago, pick, upload, notify, state, uid } from "./ui.js";
import { t, lang, setLang, LANGS } from "./i18n.js";
import { tr } from "./translate.js";
import { w, s } from "./words.js";
import { feedPrefs } from "./prefs.js";
import { feed, composer } from "./posts.js";
import { messagesView, markDelivered } from "./chat.js";
import { watchCalls } from "./calls.js";
import { presenceStart } from "./presence.js";
import { market } from "./market.js";
import { followList, searchPage, groupsPage, newGroup, groupPage, storiesRow } from "./social.js";
import { insights } from "./insights.js";
import { promote, sponsored } from "./promo.js";
import { jobs } from "./jobs.js";
import { videos } from "./videos.js";
import { music } from "./music.js";
import { startBadges, badge, opened, paint as paintBadges } from "./badges.js";
import { tagStrip, tagHeader, tagsPage } from "./tags.js";
import { liveList, liveRoom } from "./live.js";
import { pushStart, pushStop } from "./webpush.js";
import { authView, verifyView, needsVerify, isBusy } from "./auth.js";
import { assistant, aiCall } from "./assistant.js";
import { writer, aiBio } from "./aihelp.js";
import { verifyPage, finishTopup, currencySelect } from "./wallet.js";
import { esarpay, TITLES } from "./esarpay.js";
import { ready as ratesReady } from "./money.js";
import { SERVER, api } from "./api.js";
import { viewPhoto } from "./photoview.js";
import { finder } from "./finder.js";
import { payOpen, paySoon, refreshPay } from "./paygate.js";

document.head.append(h("link", { rel: "stylesheet", href: "css/app.css" }), h("link", { rel: "stylesheet", href: "css/skin.css" }));
/* wake the free server early, so calls, gifts and payments do not wait for it */
fetch(SERVER + "/robots.txt", { mode: "no-cors" }).catch(() => {});
const root = document.getElementById("app");
let unread = 0, stop = [], leave = () => Promise.resolve();
const arrived = {};

export const langSelect = () => h("select", { class: "lang", "aria-label": t("language"), onchange: e => {
  setLang(e.target.value);
  if (auth.currentUser && state.me) update(R("users/" + uid()), { language: e.target.value }).catch(() => {});
  render();
} }, LANGS.map(([c, n]) => h("option", { value: c, selected: c === lang() }, n)));

/* ---------- colours and light/dark ---------- */
const COLORS = { blue: "#2563eb", cyan: "#00808f", indigo: "#4338ca", red: "#c62835", gold: "#8f6a0a", silver: "#566173", green: "#157a4a", purple: "#7b2fbe" };
const stored = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
let color = stored("esar-green", "") ? stored("esar-color", "green") : (stored("esar-color", "blue") === "blue" ? "green" : stored("esar-color", "blue")), mode = stored("esar-mode", "light");
const dark = matchMedia("(prefers-color-scheme: dark)");
function theme(c = color, m = mode) {
  color = COLORS[c] ? c : "green"; mode = ["dark", "system"].includes(m) ? m : "light";
  try { localStorage.setItem("esar-color", color); localStorage.setItem("esar-green", "1"); localStorage.setItem("esar-mode", mode); } catch {}
  Object.assign(document.documentElement.dataset, { color, theme: mode === "system" ? (dark.matches ? "dark" : "light") : mode });
  document.querySelector('meta[name="theme-color"]').content = COLORS[color];
}
dark.addEventListener("change", () => theme());

const policy = () => h("div", { class: "card pad" }, h("h2", {}, t("privacy")), h("p", {}, t("policy")), h("p", {}, t("terms")));
const ico = name => h("i", { class: "ico " + name });
const back = fallback => h("button", { type: "button", class: "goback", "aria-label": "back", onclick: () => history.length > 1 ? history.back() : location.hash = fallback || "#/" }, "←");
const logout = () => leave().then(pushStop).then(() => signOut(auth)).then(() => location.hash = "");

/* ---------- home header ---------- */
function search() {
  const results = h("div", { class: "results", hidden: true });
  let names;
  const input = h("input", { type: "search", placeholder: s("Search people, posts, groups"), enterkeyhint: "search", onkeydown: e => { if (e.key === "Enter" && input.value.trim()) location.hash = "#/search/" + encodeURIComponent(input.value.trim()); }, oninput: async () => {
    const q = input.value.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (q.length < 2) return results.hidden = true;
    names ||= get(R("usernames")).then(x => x.val() || {}).catch(() => ({}));
    const hits = Object.entries(await names).filter(([n]) => n.includes(q)).slice(0, 8);
    const people = await Promise.all(hits.map(async ([, v]) => { const id = typeof v === "string" ? v : v.uid; return [id, await user(id)]; }));
    results.replaceChildren(...people.map(([id, u]) => h("a", { href: "#/u/" + id }, avatar(photoOf(u), nameOf(u), 32), nameOf(u))));
    results.append(h("a", { href: "#/search/" + encodeURIComponent(input.value.trim()) }, ico("glass"), w("See all results")));
    results.hidden = false;
  } });
  return h("div", { class: "search" }, ico("glass"), input, results);
}

const thumbOf = p => safe(p.thumbUrl || p.thumbnailUrl);

/* the most watched videos posted in Esar; hidden until there are some */
function trending() {
  const row = h("div", { class: "trow" });
  const box = h("section", { class: "trend", hidden: true }, h("div", { class: "thead" }, h("h2", {}, ico("flame"), w("Trending Now")), h("a", { href: "#/videos" }, w("See all"), " ›")), row);
  get(query(R("posts"), orderByKey(), limitToLast(80))).then(snap => {
    const list = [];
    snap.forEach(c => { const p = c.val(); if (safe(p.videoUrl || (p.mediaType === "video" ? p.mediaUrl : "")) && !state.hidden[c.key]) list.push([c.key, p]); });
    list.sort((a, b) => (Number(b[1].views) || 0) - (Number(a[1].views) || 0));
    row.replaceChildren(...list.slice(0, 10).map(([id, p]) => h("a", { class: "tcard", href: "#/post/" + id },
      thumbOf(p) && h("img", { src: thumbOf(p), alt: "", loading: "lazy" }), ico("play"),
      h("b", {}, p.post_text || p.title_en || p.authorName || "EsarVid"), h("small", {}, ico("eye"), " " + short(Number(p.views) || 0)))));
    box.hidden = !list.length;
  }).catch(() => {});
  return box;
}
const short = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);

let homeTab = "all";
function home() {
  const me = state.me || {};
  const holder = h("div", {}), trend = trending();
  let current;
  const tabs = h("div", { class: "htabs" }, [["all", "For You"], ["following", "Following"], ["nearby", "Nearby"]].map(([key, name]) =>
    h("button", { type: "button", "data-key": key, class: key === homeTab ? "on" : "", onclick: () => { homeTab = key; fill(); } }, w(name))), h("a", { href: "#/groups" }, w("Groups")));
  function fill() {
    [...tabs.querySelectorAll("button")].forEach(b => b.classList.toggle("on", b.dataset.key === homeTab));
    current?.stop();
    current = feed(homeTab === "all" ? {} : { [homeTab]: true });
    holder.replaceChildren(current);
  }
  fill();
  const quick = (icon, name, href) => h("a", { href }, ico(icon), h("span", {}, name));
  const round = (icon, label, href, extra) => h("a", { class: "h2-round", href, "aria-label": label, ...extra }, ico(icon));
  const chats = round("chat", w("Messages"), "#/messages", { "data-tab": "messages" });
  chats.append(h("i", { class: "badge", hidden: !unread }, String(unread)));
  return [
    h("div", { class: "h2-top" },
      h("div", { class: "h2-bar" }, logo(), h("span", { class: "h2-word" }, "ESAR"),
        round("h2plus", t("post"), "#/create"), round("glass", w("Search"), "#/search"), chats),
      h("nav", { class: "h2-tabs" }, [["house", w("Home"), "#/", "on", "home"], ["playbox", w("Videos"), "#/videos", "", "videos"], ["broadcast", "Live", "#/live", "", "live"],
        ["store", w("Market"), "#/market", "", "market"], ["bell", w("Alerts"), "#/notifications", "", "alerts"], ["h2menu", w("Menu"), "#/settings"]]
        .map(([icon, name, href, cls, key]) => h("a", { href, class: cls || "" }, ico(icon), h("span", {}, name), key ? badge(key) : null)))),
    h("main", { class: "homemain h2-main" },
      h("nav", { class: "launch" }, [["ai-spark", "ESAR AI", "#/ai", "c1"], ["pin", w("Find"), "#/find", "c6"], ["brief", w("Jobs"), "#/jobs", "c2", "jobs"], ["megaphone", w("Promote"), "#/promote", "c3"],
        ["micro", w("Music"), "#/music", "c4"], ["wallet", "EsarPay", "#/wallet", "c5"], ["gift", w("Gifts"), "#/gifts", "c3"], ["shield", w("Verify"), "#/verify", "c6"]]
        .map(([icon, name, href, cls, key]) => h("a", { href, class: cls }, h("span", {}, ico(icon)), h("small", {}, name), key ? badge(key) : null))),
      h("section", { class: "h2-box" },
        h("div", { class: "h2-say" },
          h("a", { href: "#/u/" + uid(), "aria-label": t("profile") }, avatar(photoOf(me), nameOf(me), 46)),
          h("a", { class: "h2-input", href: "#/create" }, w("What's happening in the house?")),
          h("a", { class: "h2-round", href: "#/create", "aria-label": t("post") }, ico("plane"))),
        h("div", { class: "h2-row" }, quick("image", w("Photo"), "#/create"), quick("playbox", w("Video"), "#/create"), quick("broadcast", "Live", "#/live"))),
      storiesRow(),
      tagStrip(), tabs, homeTab === "all" ? sponsored() : null, holder, trend)
  ];
}

/* ---------- profile ---------- */
function profile(id) {
  const head = h("div", { class: "prof" }), mine = id === uid();
  let u = {}, followers = {}, following = {}, editing = false, tab = "posts";
  const list = h("div", {}), gifts = mine ? giftCard() : null;
  const show = which => {
    tab = which;
    list.replaceChildren(which === "likes" ? feed({ liked: id }) : feed({ author: id, reels: which === "reels", media: which === "media"}));
    draw();
  };
  const setImage = async keys => {
    const f = (await pick("image/*"))[0];
    if (!f) return;
    toast(t("uploading"));
    try {
      const url = (await upload(f, "image")).secure_url;
      if (keys.includes("photoUrl") && u.photoLocked) { await api("/privacy/photo", { url }); u.lockedView = url; return draw(); }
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
  function followedBy() {
    const ids = Object.keys(followers);
    if (!ids.length) return null;
    const faces = h("span", { class: "faces" }), words = h("span", {});
    Promise.all(ids.slice(0, 4).map(x => user(x))).then(people => {
      faces.replaceChildren(...people.map(p => avatar(photoOf(p), nameOf(p), 34)));
      words.replaceChildren(w("Followed by"), " ", h("b", {}, nameOf(people[0])), ...(ids.length > 1 ? [` +${ids.length - 1}`] : []));
    });
    return h("div", { class: "followedby" }, faces, words);
  }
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
      } }, n, b, writer(b, (about, tone) => aiBio(n.value, about, tone), { label: "Write bio with AI", tones: true }), l, h("div", { class: "row" }, h("button", { class: "btn" }, t("done")), h("button", { type: "button", class: "btn ghost", onclick: () => { editing = false; draw(); } }, t("cancel"))));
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
          h("div", { class: "pav", onclick: e => { if (!e.target.closest("button")) viewPhoto(u); } }, avatar(photoOf(u), name, 112), mine && h("button", { class: "camdot", "aria-label": t("avatar"), onclick: () => setImage(["photoUrl", "profilePhoto", "profileImage"]) }, ico("camera"))),
          h("div", { class: "pbtns" }, mine
            ? [h("button", { class: "solid", onclick: () => { editing = true; draw(); } }, w("Edit profile")),
               h("button", { class: "circle", "aria-label": t("share"), onclick: share }, ico("up")),
               h("button", { class: "circle", "aria-label": t("logout"), onclick: logout }, ico("exit"))]
            : [h("button", { class: "solid" + (followers[uid()] ? " ghost" : ""), onclick: follow }, t(followers[uid()] ? "unfollow" : "follow")),
               h("a", { class: "circle", href: "#/messages/" + id, "aria-label": t("message") }, ico("mail")),
               h("button", { class: "circle", "aria-label": t("share"), onclick: share }, ico("up"))])),
        h("h1", {}, name, isVerified(u) && tick()),
        u.username && h("p", { class: "muted" }, "@" + u.username),
        gifts,
        h("a", { class: "getv", href: "#/find/passport/" + id }, ico("shield"), w("Trust Passport")),
        form || [bio && h("div", { class: "bio" }, tr(bio)),
          u.location && h("p", { class: "info" }, ico("pin"), u.location),
          u.joined && h("p", { class: "info" }, ico("calendar"), w("Joined"), " " + u.joined),
          mine && !isVerified(u) && h("a", { class: "getv", href: "#/verify" }, ico("shield"), w("Get verified")),
          mine && h("div", { class: "igrid" }, h("a", { class: "insbtn", href: "#/insights" }, ico("bars"), w("Insights")), h("a", { class: "insbtn", href: "#/promote" }, ico("megaphone"), w("Promote")))]),
      h("div", { class: "pcounts" }, h("a", { href: `#/u/${id}/following` }, h("b", {}, String(Object.keys(following).length)), h("span", {}, t("following"))), h("a", { href: `#/u/${id}/followers` }, h("b", {}, String(Object.keys(followers).length)), h("span", {}, t("followers")))),
      followedBy() || "",
      h("div", { class: "ptabs" }, tabBtn("posts", t("posts")), tabBtn("reels", w("Reels")), tabBtn("media", w("Media")), tabBtn("likes", w("Likes"))));
  }
  const redraw = () => { if (!editing) draw(); };
  state.subs.push(
    onValue(R("users/" + id), x => { u = x.val() || {}; redraw(); user(id, true).then(v => { if (v.lockedView && u.photoLocked) { u.lockedView = v.lockedView; redraw(); } }); }, fail),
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
    group(w("Account"), rowLink("#/settings/account", ico("person"), w("Your account")), rowLink("#/wallet", ico("wallet"), "EsarPay"), rowLink("#/gifts", ico("gift"), w("Gifts")), rowLink("#/verify", ico("shield"), w("Get verified")),
      h("label", { class: "srow" }, h("span", { class: "dot" }, ico("coin")), h("span", { class: "grow" }, w("Currency")), currencySelect())),
    group(w("Security"), rowLink("#/settings/security", ico("lock"), w("Password and security"))),
    group(w("Privacy"), rowLink("#/settings/privacy", ico("shield"), w("Privacy")), rowLink("#/settings/blocked", ico("close"), w("Blocked accounts")),
      h("label", { class: "srow" }, h("span", { class: "dot" }, ico("globe")), h("span", { class: "grow" }, t("language")), langSelect())),
    group(w("Grow and work"), rowLink("#/ai", ico("ai-spark"), "ESAR AI"), rowLink("#/find", ico("pin"), w("Find medicine and help")), rowLink("#/insights", ico("bars"), w("Insights")), rowLink("#/promote", ico("megaphone"), w("Promotion")), rowLink("#/jobs", ico("brief"), w("Jobs"))),
    group(w("Notifications"), rowLink("#/notifications", ico("bell"), w("Notifications"))),
    group(w("Preferences"), rowLink("#/settings/feed", ico("sliders"), w("Feed preferences")), rowLink("#/settings/appearance", ico("image"), w("Appearance")), rowLink("#/saved", ico("bookmark"), t("saved")), rowLink("#/music/studio", ico("micro"), w("Artist account"))),
    group(w("Help & information"), rowLink("#/settings/help", ico("mail"), w("Help and support")), rowLink("#/settings/about", ico("brief"), w("About Esar"))),
    h("button", { class: "sgroup out", onclick: logout }, t("logout"))
  ];
}

const info = (icon, name, value) => h("div", { class: "srow" }, h("span", { class: "dot" }, icon), h("div", { class: "grow" }, h("small", {}, name), h("b", {}, value || "—")));
const toggle = (name, key) => h("label", { class: "srow" }, h("span", { class: "grow" }, name),
  h("input", { type: "checkbox", class: "switch", checked: feedPrefs.get(key), onchange: e => feedPrefs.set(key, e.target.checked) }));
const inApp = () => h("div", { class: "sgroup pad" }, h("p", {}, w("Set this in the Esar app for now.")));

const person = (name, role, cc) => h("div", { class: "srow" }, h("span", { class: "who-dot" }, name.split(" ").slice(0, 2).map(x => x[0]).join("")),
  h("div", { class: "grow" }, h("b", {}, name), h("small", {}, role, " · ", w(cc === "NG" ? "Nigeria" : "Cameroon"))));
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
  privacy: ["Privacy", () => {
    const lock = h("input", { type: "checkbox", class: "switch", checked: !!state.me?.photoLocked, onchange: async () => {
      lock.disabled = true;
      try { await api("/privacy/lock", { locked: lock.checked }); toast(s("Saved")); }
      catch { lock.checked = !lock.checked; toast(s("Something went wrong. Try again.")); }
      lock.disabled = false;
    } });
    return [h("div", { class: "sgroup" }, h("label", { class: "srow" }, h("span", { class: "dot" }, ico("lock")), h("span", { class: "grow" }, w("Lock my profile picture")), lock)),
      h("p", { class: "muted" }, w("Only people you follow can view it. Others see your initial.")),
      h("a", { class: "sgroup pad", href: "#/policy" }, t("privacy"))];
  }],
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
    group(w("Founder"), person("Kome Samuel", w("Founder"), "CM")),
    group(w("Sub developers"), person("Atemkeng Trust", w("Sub developer"), "CM"), person("Ugwu Good Luck Chukwuemeka", w("Sub developer"), "NG"), person("Ekeme Rejoice", w("Sub developer"), "CM")),
    h("div", { class: "sgroup" }, info("ⓘ", w("Version"), "1.0.0")),
    h("p", { class: "muted center" }, `© ${new Date().getFullYear()} ESAR`)]]
};

function notifications() {
  const list = h("div", { class: "sgroup" }, h("p", { class: "muted center" }, w("No notifications yet")));
  state.subs.push(onValue(query(R("notifications/" + uid()), orderByKey(), limitToLast(40)), x => {
    const all = [];
    x.forEach(n => { all.push(n.val()); });
    if (all.length) list.replaceChildren(...all.reverse().map(n => h("a", { class: "srow", href: n.type === "jobs" ? "#/jobs" : n.type === "finder" ? "#/find" : n.postId ? "#/post/" + n.postId : n.senderId ? "#/u/" + n.senderId : "#/messages" },
      avatar(n.senderPhoto, n.senderName, 44), h("div", { class: "grow" }, h("b", {}, n.message || n.senderName || ""), h("small", {}, ago(n.time))))));
  }, fail));
  return list;
}

/* ---------- routing ---------- */
const titled = (title, content) => [h("header", { class: "subbar" }, back(), h("h1", {}, title)), h("main", {}, content)];
const nav = page => h("nav", { class: "dock" },
  [["home", "#/", "house", w("Home")], ["videos", "#/videos", "playbox", w("Videos")], ["live", "#/live", "broadcast", "Live"],
   ["messages", "#/messages", "mail", w("Messages")], ["profile", "#/u/" + uid(), "person", t("profile")]].map(([key, href, icon, name]) =>
    h("a", { href, class: page === key ? "on" : "", "data-tab": key }, ico(icon), h("span", {}, name),
      key === "messages" ? h("i", { class: "badge", hidden: !unread }, String(unread)) : badge(key))));

let lastPage = "#/";
export function render() {
  if (isBusy()) return;
  state.subs.splice(0).forEach(off => off());
  document.documentElement.lang = lang();
  document.documentElement.dir = ["ar", "ur"].includes(lang()) ? "rtl" : "ltr";
  const [, a = "", b = "", c = ""] = location.hash.split("/");
  if (!auth.currentUser) { root.replaceChildren(...(a === "policy" ? [h("main", {}, policy())] : authView(a))); return; }
  if (needsVerify()) { root.replaceChildren(...verifyView()); return; }
  if (!state.me) return;
  if (a === "wallet" && !payOpen()) { paySoon(); history.replaceState(null, "", location.pathname + lastPage); return render(); }
  if (a !== "wallet") lastPage = location.hash || "#/";
  let page = "other", view;
  if (a === "u" && b && (c === "followers" || c === "following")) view = titled(w(c === "followers" ? "Followers" : "Following"), followList(b, c));
  else if (a === "tag" && b) view = titled(w("Hashtag"), [tagHeader(decodeURIComponent(b).toLowerCase()), feed({ tag: decodeURIComponent(b).toLowerCase() })]);
  else if (a === "music") view = titled(w(b === "studio" ? "Artist account" : "Esar Music"), music(b, c));
  else if (a === "tags") view = titled(w("Popular hashtags"), tagsPage());
  else if (a === "search" && /^#[^#\s]+$/.test(decodeURIComponent(b || ""))) view = titled(w("Hashtag"), [tagHeader(decodeURIComponent(b).slice(1).toLowerCase()), feed({ tag: decodeURIComponent(b).slice(1).toLowerCase() })]);
  else if (a === "search") view = titled(w("Search"), searchPage(b));
  else if (a === "groups") view = titled(w("Groups"), groupsPage());
  else if (a === "newgroup") view = titled(w("Create a group"), newGroup());
  else if (a === "g" && b) view = titled(w("Group"), groupPage(b));
  else if (a === "u" && b) { if (b === uid()) page = "profile"; view = profile(b); }
  else if (a === "create") view = [h("main", { class: "creating" }, composer())];
  else if (a === "messages") { page = "messages"; view = b ? [h("main", { class: "messages" }, messagesView(b))] : titled(t("messages"), messagesView(b)); }
  else if (a === "wallet") view = titled(w(TITLES[b] || "EsarPay"), esarpay(b));
  else if (a === "find") view = titled(w("Find medicine and help"), finder(b, c));
  else if (a === "gifts") view = titled(w("Gifts"), giftsPage());
  else if (a === "verify") view = titled(w("Get verified"), verifyPage());
  else if (a === "saved") view = titled(t("saved"), feed({ saved: true }));
  else if (a === "videos") { page = "videos"; view = [h("main", { class: "watching" }, videos())]; }
  else if (a === "live") { page = "live"; view = [h("main", { class: "watching" }, b ? liveRoom(b) : liveList())]; }
  else if (a === "market") { page = "market"; view = [h("main", { class: "watching" }, market(b, c))]; }
  else if (a === "ai") view = [assistant()];
  else if (a === "aicall") view = [aiCall()];
  else if (a === "insights") view = titled(w("Insights"), insights());
  else if (a === "promote") view = titled(w("Promotion"), promote(b));
  else if (a === "jobs") view = titled(w(b === "admin" ? "Admin desk" : "Jobs"), jobs(b, c));
  else if (a === "notifications") view = titled(w("Notifications"), notifications());
  else if (a === "settings") view = PAGES[b] ? titled(w(PAGES[b][0]), PAGES[b][1]()) : titled(t("settings"), settings());
  else if (a === "post" && b) view = titled(t("post"), feed({ one: b }));
  else if (a === "policy") view = titled(t("privacy"), policy());
  else { page = "home"; view = home(); }
  const section = { videos: "videos", market: "market", jobs: "jobs", notifications: "alerts" }[a];
  if (section) opened(section);
  const chatting = a === "messages" && b, writing = a === "create" || a === "videos" || a === "live" || a === "market" || page === "home" || a === "ai" || a === "aicall";
  root.replaceChildren(...view, ...(chatting || writing ? [] : [nav(page)]), ...(a === "videos" ? [nav(page)] : []));
  paintBadges(root);
}

export async function enter() {
  stop.splice(0).forEach(off => off());
  leave = () => Promise.resolve();
  state.me = null; state.saved = {}; state.hidden = {};
  if (!auth.currentUser || isBusy()) return render();
  const me = uid();
  try {
    const late = new Promise((_, no) => setTimeout(() => no(new Error("database not answering")), 8000));
    const [p, sv, hd, fo] = await Promise.race([late, Promise.all([...["", "/savedPosts", "/hiddenPosts"].map(x => get(R("users/" + me + x))), get(R("following/" + me))])]);
    state.me = p.val() || {}; state.tags = state.me.followedTags || {}; state.saved = sv.val() || {}; state.hidden = hd.val() || {};
    feedPrefs.following(fo.val() || {}, me);
  } catch (e) { fail(e); state.me = {}; }
  refreshPay();
  leave = presenceStart(me);
  stop.push(() => leave(), watchCalls(), startBadges(me),
    onValue(R("users/" + me), x => { state.me = x.val() || {}; state.tags = state.me.followedTags || {}; unlock(me, state.me).then(v => { if (v.lockedView) state.me.lockedView = v.lockedView; }); }),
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
  await Promise.race([ratesReady(), new Promise(r => setTimeout(r, 1500))]);
  render();
  pushStart();
  finishTopup();
}

theme();
addEventListener("hashchange", () => { if (!root.querySelector(".splash")) { render(); scrollTo(0, 0); } });
/* keep the splash on screen for a moment, as the app does */
const splash = new Promise(r => setTimeout(r, 1600));
onAuthStateChanged(auth, () => splash.then(enter));
