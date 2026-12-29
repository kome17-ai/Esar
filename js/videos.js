/* EsarVid: every video posted in Esar, one per screen, as in the app. */
import { R, get, set, runTransaction } from "./fb.js";
import { h, safe, toast, fail, user, nameOf, realName, photoOf, avatar, notify, state, uid, ic } from "./ui.js";
import { t } from "./i18n.js";
import { w, s } from "./words.js";
import { feedPrefs } from "./prefs.js";

let sound = true;
const seen = new Set();
const short = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);

/* videos come from ordinary posts and from the app's EsarVid uploads */
async function load() {
  const [posts, extra] = await Promise.all([
    get(R("posts")).then(x => x.val() || {}),
    get(R("esarVidVideos")).then(x => x.val() || {}).catch(() => ({}))
  ]);
  const all = [];
  for (const [id, p] of Object.entries(posts)) {
    const url = safe(p.videoUrl || (p.mediaType === "video" ? p.mediaUrl : ""));
    if (url && !state.hidden[id] && feedPrefs.allows(p)) all.push({ id, post: true, p, url, owner: p.author_uid || p.authorUid || p.uid || p.userId || "",
      name: p.authorName || p.author_name || p.username || "ESAR", photo: p.profileImage,
      text: p.post_text || p.description || p.title || "", poster: safe(p.thumbUrl || p.thumbnailUrl), time: p.time || 0 });
  }
  for (const [id, v] of Object.entries(extra)) {
    const url = safe(v.videoUrl || v.mediaUrl || v.url);
    if (url && !all.some(x => x.url === url)) all.push({ id, post: false, p: v, url, owner: v.ownerUid || v.uploaderUid || v.uid || "",
      name: v.channelName || v.authorName || "EsarVid", photo: v.channelPhoto || v.profileImage,
      text: v.title || v.description || "", poster: safe(v.thumbnailUrl || v.thumbUrl), time: v.timestamp || v.time || 0 });
  }
  return all.sort((a, b) => b.time - a.time);
}

function slide(x, play) {
  const video = h("video", { src: x.url, poster: x.poster, loop: true, playsinline: true, preload: "none" });
  const paused = h("span", { class: "vpause" }, ic("play"));
  const line = h("i", {});
  video.ontimeupdate = () => {
    line.style.width = (video.currentTime / (video.duration || 1) * 100) + "%";
    if (x.post && video.currentTime > 2 && !seen.has(x.id)) { seen.add(x.id); runTransaction(R(`posts/${x.id}/views`), n => (n || 0) + 1).catch(() => {}); }
  };
  video.onplay = () => paused.hidden = true;
  video.onpause = () => paused.hidden = false;
  video.onclick = () => video.paused ? play(video) : video.pause();

  const rail = h("div", { class: "rail" });
  const act = (icon, label, text, fn) => h("button", { type: "button", "aria-label": label, onclick: fn }, ic(icon), h("small", {}, text));
  const share = async () => {
    const url = x.post ? location.origin + location.pathname + "#/post/" + x.id : x.url;
    try {
      if (navigator.share) await navigator.share({ title: "ESAR", url });
      else { await navigator.clipboard.writeText(url); toast(t("copied")); }
      if (x.post) await runTransaction(R(`posts/${x.id}/shares`), n => (n || 0) + 1);
    } catch (e) { if (e.name !== "AbortError") fail(e); }
  };
  let owner = null;
  if (x.owner) {
    const pic = h("a", { href: "#/u/" + x.owner }, avatar(x.photo, x.name, 46));
    const plus = h("button", { type: "button", class: "vplus", hidden: true, "aria-label": t("follow"), onclick: () => {
      plus.hidden = true;
      Promise.all([set(R(`following/${uid()}/${x.owner}`), true), set(R(`followers/${x.owner}/${uid()}`), true)])
        .then(() => notify(x.owner, { type: "follow", message: `${nameOf(state.me)} started following you` })).catch(fail);
    } }, "+");
    owner = h("div", { class: "vowner" }, pic, plus);
    if (x.owner !== uid()) get(R(`following/${uid()}/${x.owner}`)).then(f => plus.hidden = !!f.val()).catch(() => {});
    user(x.owner).then(u => { if (realName(u)) pic.replaceChildren(avatar(photoOf(u), nameOf(u), 46)); });
  }
  const paint = () => {
    const likes = x.p.likes || {}, liked = !!likes[uid()], saved = !!state.saved[x.id];
    const buttons = [];
    if (x.post) {
      const like = act("heart", t("like"), short(Object.keys(likes).length), () => {
        const on = !liked;
        x.p.likes = { ...likes };
        if (on) x.p.likes[uid()] = "❤️"; else delete x.p.likes[uid()];
        paint();
        set(R(`posts/${x.id}/likes/${uid()}`), on ? "❤️" : null).then(() => {
          if (on && x.owner !== uid()) notify(x.owner, { type: "like", postId: x.id, message: `${nameOf(state.me)} reacted ❤️ to your post` });
        }).catch(fail);
      });
      like.classList.toggle("on", liked);
      const keep = act("bookmark", t("save"), s("Save"), () => {
        if (saved) delete state.saved[x.id]; else state.saved[x.id] = true;
        set(R(`users/${uid()}/savedPosts/${x.id}`), saved ? null : true).catch(fail);
        paint();
      });
      keep.classList.toggle("on", saved);
      buttons.push(like, act("chat", t("comment"), t("comment"), () => location.hash = "#/post/" + x.id), keep);
    }
    rail.replaceChildren(...(owner ? [owner] : []), ...buttons, act("share", t("share"), t("share"), share));
  };
  paint();

  const face = h("span", {}, avatar(x.photo, x.name, 40)), who = h("b", {}, x.name);
  const sound_ = h("span", {}, x.name);
  if (x.owner) user(x.owner).then(u => { if (!realName(u)) return; who.textContent = sound_.textContent = nameOf(u); face.replaceChildren(avatar(photoOf(u), nameOf(u), 40)); });
  const caption = h("p", { dir: "auto", onclick: () => caption.classList.toggle("open") }, x.text);
  const el = h("section", { class: "slide" }, video, paused, rail,
    h("div", { class: "vinfo" },
      x.owner ? h("a", { href: "#/u/" + x.owner }, face, who) : h("span", { class: "vby" }, face, who),
      caption, h("small", { class: "sound" }, "♫ ", w("original sound"), " - ", sound_), x.p.views ? h("small", {}, short(Number(x.p.views) || 0) + " ", w("Views")) : null),
    h("div", { class: "vline" }, line));
  return { el, video, x, who };
}

export function videos() {
  const scroller = h("div", { class: "vscroll" }), note = h("p", { class: "vnote" }, s("Loading…"));
  let all = [], slides = [], tab = "all", following = null, current = null, gone = false;
  const play = video => {
    video.muted = !sound;
    video.play().catch(e => { if (e.name !== "NotAllowedError") return; video.muted = true; paintSound(false); video.play().catch(() => {}); });
  };
  const watcher = new IntersectionObserver(entries => entries.forEach(e => {
    const v = e.target.querySelector("video");
    if (e.isIntersecting) { current = v; v.preload = "auto"; play(v); } else v.pause();
  }), { root: scroller, threshold: .6 });

  const soundBtn = h("button", { type: "button", class: "vtool", "aria-label": "sound", onclick: () => {
    paintSound(!sound);
    if (current) { current.muted = !sound; current.play().catch(() => {}); }
  } });
  function paintSound(on) { sound = on; soundBtn.replaceChildren(ic(on ? "volume" : "volumeoff")); }
  paintSound(sound);

  const show = () => {
    watcher.disconnect();
    slides.forEach(x => x.video.pause());
    const q = find.value.trim().toLowerCase();
    const list = all.filter(x => (tab === "all" || following?.[x.owner]) && (!q || (x.name + " " + x.text).toLowerCase().includes(q)));
    slides = list.map(x => slide(x, play));
    note.hidden = !!list.length;
    note.textContent = s(tab === "all" || q ? "No videos yet" : "No videos from people you follow yet");
    scroller.replaceChildren(...slides.map(x => x.el));
    scroller.scrollTop = 0;
    slides.forEach(x => watcher.observe(x.el));
  };

  const find = h("input", { type: "search", class: "vfind", hidden: true, placeholder: s("Search videos"), oninput: () => show() });
  const tabBtn = (key, label) => h("button", { type: "button", class: tab === key ? "on" : "", onclick: e => {
    tab = key;
    [...e.currentTarget.parentNode.children].forEach(b => b.classList.toggle("on", b === e.currentTarget));
    show();
  } }, w(label));
  const top = h("header", { class: "vtop" }, h("b", {}, "EsarVid"),
    h("nav", {}, tabBtn("following", "Following"), tabBtn("all", "For you")),
    h("button", { type: "button", class: "vtool", "aria-label": "search", onclick: () => { find.hidden = !find.hidden; if (find.hidden) { find.value = ""; show(); } else find.focus(); } }, ic("glass")),
    soundBtn);

  Promise.all([load(), get(R("following/" + uid())).then(x => x.val() || {})]).then(([list, f]) => {
    if (gone) return;
    all = list; following = f; show();
  }).catch(e => { note.textContent = s("Videos could not load"); fail(e); });
  state.subs.push(() => { gone = true; watcher.disconnect(); slides.forEach(x => x.video.pause()); });

  return h("div", { class: "vids" }, scroller, note, top, find);
}
