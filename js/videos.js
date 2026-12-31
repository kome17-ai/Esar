import { giftSheet } from "./wallet.js";
/* EsarVid: every video posted in Esar, one per screen, as in the app. */
import { R, get, set, onValue, runTransaction } from "./fb.js";
import { h, safe, toast, fail, user, nameOf, realName, photoOf, avatar, notify, state, uid, ic } from "./ui.js";
import { t } from "./i18n.js";
import { w, s } from "./words.js";
import { feedPrefs } from "./prefs.js";
import { commentBox } from "./posts.js";
import { linkify, tagLine, rank } from "./tags.js";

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
  return all.sort((a, b) => rank({ post_text: b.text }, b.time) - rank({ post_text: a.text }, a.time));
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

  const rail = h("div", { class: "vx-rail" });
  const act = (icon, label, count, fn, cls = "") => h("button", { type: "button", class: cls, "aria-label": label, onclick: fn }, h("span", {}, ic(icon)), h("small", {}, count));
  const share = async () => {
    const url = x.post ? location.origin + location.pathname + "#/post/" + x.id : x.url;
    try {
      if (navigator.share) await navigator.share({ title: "ESAR", url });
      else { await navigator.clipboard.writeText(url); toast(t("copied")); }
      if (x.post) { await runTransaction(R(`posts/${x.id}/shares`), n => (n || 0) + 1); x.p.shares = (Number(x.p.shares) || 0) + 1; paint(); }
    } catch (e) { if (e.name !== "AbortError") fail(e); }
  };
  /* comments open over the video, so it keeps playing */
  let drawer = null, comments = 0;
  const openComments = () => {
    if (!drawer) {
      const body = h("div", { class: "vx-body" });
      drawer = h("div", { class: "vx-drawer", hidden: true },
        h("header", {}, h("b", {}, t("comment")), h("button", { type: "button", "aria-label": "close", onclick: () => drawer.hidden = true }, ic("close"))), body);
      el.append(drawer);
      commentBox(body, x.id, x.owner);
    }
    drawer.hidden = false;
  };
  let owner = null;
  if (x.owner) {
    const pic = h("a", { href: "#/u/" + x.owner }, avatar(x.photo, x.name, 48));
    const plus = h("button", { type: "button", class: "vplus", hidden: true, "aria-label": t("follow"), onclick: () => {
      plus.hidden = true;
      Promise.all([set(R(`following/${uid()}/${x.owner}`), true), set(R(`followers/${x.owner}/${uid()}`), true)])
        .then(() => notify(x.owner, { type: "follow", message: `${nameOf(state.me)} started following you` })).catch(fail);
    } }, "+");
    owner = h("div", { class: "vowner" }, pic, plus);
    if (x.owner !== uid()) get(R(`following/${uid()}/${x.owner}`)).then(f => plus.hidden = !!f.val()).catch(() => {});
    user(x.owner).then(u => { if (realName(u)) pic.replaceChildren(avatar(photoOf(u), nameOf(u), 48)); });
  }
  /* a video posted on its own in EsarVid keeps its likes in another place */
  const likePath = x.post ? `posts/${x.id}/likes` : `esarVidVideoLikes/${x.id}`;
  let likes = x.post ? x.p.likes || {} : {};
  const disc = h("span", { class: "vx-disc" }, avatar(x.photo, x.name, 26));
  const paint = () => {
    const liked = !!likes[uid()], saved = !!state.saved[x.id];
    const like = act("heart", t("like"), short(Object.keys(likes).length), () => {
      likes = { ...likes };
      if (liked) delete likes[uid()]; else likes[uid()] = "❤️";
      if (x.post) x.p.likes = likes;
      paint();
      set(R(`${likePath}/${uid()}`), liked ? null : x.post ? "❤️" : true).then(() => {
        if (!liked && x.post && x.owner !== uid()) notify(x.owner, { type: "like", postId: x.id, message: `${nameOf(state.me)} reacted ❤️ to your post` });
      }).catch(fail);
    }, "like" + (liked ? " on" : ""));
    const buttons = [like];
    if (x.post) buttons.push(
      act("chat", t("comment"), short(comments), openComments),
      act("bookmark", t("save"), "", () => {
        if (saved) delete state.saved[x.id]; else state.saved[x.id] = true;
        set(R(`users/${uid()}/savedPosts/${x.id}`), saved ? null : true).catch(fail);
        paint();
      }, "save" + (saved ? " on" : "")));
    if (x.post && x.owner && x.owner !== uid()) buttons.push(act("gift", s("Gift"), "", () => giftSheet({ postId: x.id }), "gift"));
    rail.replaceChildren(...(owner ? [owner] : []), ...buttons, act("share", t("share"), short(Number(x.p.shares ?? x.p.shareCount) || 0), share), disc);
  };
  paint();
  /* counts are fetched when the video first comes on screen */
  let watching = false;
  const seenNow = () => {
    if (watching) return;
    watching = true;
    if (x.post) state.subs.push(onValue(R("comments/" + x.id), snap => {
      comments = 0; snap.forEach(c => { comments += 1 + Object.keys(c.val().replies || {}).length; }); paint();
    }));
    else get(R(likePath)).then(v => { likes = v.val() || {}; paint(); }).catch(() => {});
  };

  const who = h("b", { dir: "auto" }, x.name);
  const sound_ = h("span", {}, x.name), song = x.p.sound;
  if (x.owner) user(x.owner).then(u => { if (realName(u)) who.textContent = sound_.textContent = nameOf(u); });
  const caption = x.text ? h("p", { dir: "auto", onclick: () => caption.classList.toggle("open") }, x.text) : null;
  if (caption) linkify(caption);
  const views = Number(x.p.views) || 0;
  const el = h("section", { class: "slide" }, video, paused, rail,
    h("div", { class: "vx-info" },
      x.owner ? h("a", { class: "vx-who", href: "#/u/" + x.owner }, who) : h("span", { class: "vx-who" }, who),
      caption, x.post ? tagLine(x.p, "tg-with vx-with") : null,
      h("div", { class: "vx-meta" }, song ? h("a", { class: "vx-sound", href: "#/music/song/" + song.id }, "♫ " + song.title + " - " + song.artist)
          : h("span", { class: "vx-sound" }, "♫ ", w("original sound"), " - ", sound_),
        views ? h("span", { class: "vx-views" }, ic("eye"), short(views)) : null)),
    h("div", { class: "vline" }, line));
  return { el, video, x, seenNow };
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
    if (e.isIntersecting) slides.find(x => x.el === e.target)?.seenNow();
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
