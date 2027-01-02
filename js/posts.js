import { giftSheet } from "./wallet.js";
import { R, get, set, push, remove, onValue, runTransaction, query, orderByKey, orderByChild, equalTo, limitToLast } from "./fb.js";
import { copyPhoto, h, safe, toast, fail, user, isVerified, tick, nameOf, realName, myself, photoOf, avatar, ago, pick, upload, videoInfo, notify, state, uid, ic } from "./ui.js";
import { t } from "./i18n.js";
import { tr } from "./translate.js";
import { w, s } from "./words.js";
import { feedPrefs } from "./prefs.js";
import { writer, aiCaption, allowed } from "./aihelp.js";
import { watchPost } from "./badges.js";
import { openEditor, newEdit, changed, editedUrl, ready as built } from "./editor.js";
import { soundToUse } from "./music.js";
import { linkify, tagsOf, followsAny, rank, tagSuggest, tagLine, pickFriends, tagHref } from "./tags.js";

export const REACTIONS = ["😂", "🙆", "❤️", "🔥", "✨"];
export const FEELINGS = { happy: "😊", sad: "😢", excited: "🤩", loved: "🥰", blessed: "🙏", angry: "😠" };
const asEmoji = v => REACTIONS.includes(v) ? v : "❤️";   /* the app stores true */

const textOf = p => p.post_text || p.description_en || p.title_en || p.description || p.text || "";
const authorOf = p => p.author_uid || p.authorUid || p.uid || p.userId || "";

export function media(p) {
  if (p.mediaType === "video" || p.videoUrl) {
    const src = safe(p.videoUrl || p.mediaUrl);
    return src && h("video", { class: "vid", src, poster: safe(p.thumbUrl || p.thumbnailUrl), controls: true, preload: "none", playsinline: true });
  }
  let list = Array.isArray(p.mediaUrls) ? p.mediaUrls : Object.values(p.mediaUrls || {});
  if (!list.length) list = [p.mediaUrl || p.imageUrl];
  list = list.filter(safe);
  return list.length > 0 && h("div", { class: "pics n" + Math.min(list.length, 4) },
    list.map((u, i) => h("img", { src: u, alt: "", loading: "lazy", class: i > 3 ? "more" : "", onclick: () => lightbox(u) })));
}
export function lightbox(src) {
  const box = h("div", { class: "lightbox", onclick: () => box.remove() }, h("img", { src, alt: "" }));
  document.body.append(box);
}

export function card(id, data, onGone) {
  let p = data;
  const owner = authorOf(p), mine = owner === uid();
  const react = v => set(R(`posts/${id}/likes/${uid()}`), v).then(() => {
    if (v) notify(owner, { type: "like", postId: id, message: `${nameOf(state.me)} reacted ${v} to your post` });
  }).catch(fail);

  /* head */
  const face = h("a", { href: "#/u/" + owner }, avatar(p.profileImage, p.authorName));
  const who = h("a", { class: "who", href: "#/u/" + owner }, p.authorName || p.author_name || p.username || "ESAR User");
  user(owner).then(u => {
    if (!realName(u)) return;
    who.textContent = nameOf(u); face.replaceChildren(avatar(photoOf(u), nameOf(u)));
    if (isVerified(u)) who.after(tick());
  });
  const feel = p.feeling && h("span", { class: "muted" }, ` · ${p.feelingEmoji || ""} ${FEELINGS[p.feeling.toLowerCase()] ? t(p.feeling.toLowerCase()) : p.feeling}`);
  const menu = h("div", { class: "menu", hidden: true },
    mine ? h("button", { onclick: () => location.hash = "#/promote/" + id }, "Promote") : null,
    mine ? h("button", { onclick: () => confirm(t("confirm_del")) && remove(R("posts/" + id)).then(() => onGone(id)).catch(fail) }, ic("trash"), " ", t("delete"))
      : [h("button", { onclick: () => { menu.hidden = true; giftSheet({ postId: id }); } }, ic("gift"), " ", w("Send a gift")),
         h("button", { onclick: () => { state.hidden[id] = true; set(R(`users/${uid()}/hiddenPosts/${id}`), true).catch(fail); onGone(id); } }, ic("close"), " ", t("hide_p")),
         h("button", { onclick: () => { menu.hidden = true; set(R(`reports/${id}/${uid()}`), { uid: uid(), time: Date.now() }).then(() => toast(t("reported"))).catch(fail); } }, ic("shield"), " ", t("report"))]);
  const head = h("header", {}, face,
    h("div", { class: "grow" }, h("div", {}, who, feel), h("small", { class: "muted" }, ago(p.time), p.location ? " · " + p.location : "")),
    h("button", { class: "icon", "aria-label": "menu", onclick: () => menu.hidden = !menu.hidden }, "⋮"), menu);

  const title = p.title_en && p.title_en !== textOf(p) ? tr(p.title_en, "txt title") : null;

  /* summary + actions */
  const summary = h("button", { class: "summary" }), counts = h("button", { class: "counts", onclick: () => toggle() });
  let nComments = 0;
  const likeBtn = h("button", { class: "act like" });
  const picker = h("div", { class: "picker", hidden: true }, REACTIONS.map(r => h("button", { type: "button", "aria-label": r, onclick: () => { picker.hidden = true; react(r); } }, r)));
  let hold, held = false;
  likeBtn.addEventListener("pointerdown", () => { held = false; hold = setTimeout(() => { held = true; picker.hidden = false; }, 420); });
  ["pointerup", "pointerleave", "pointercancel"].forEach(n => likeBtn.addEventListener(n, () => clearTimeout(hold)));
  likeBtn.addEventListener("contextmenu", e => { e.preventDefault(); picker.hidden = false; });
  likeBtn.addEventListener("click", () => {
    if (held) { held = false; return; }
    picker.hidden = true; react(p.likes?.[uid()] ? null : "❤️");
  });
  const saveBtn = h("button", { class: "act", onclick: () => {
    const on = !state.saved[id];
    if (on) state.saved[id] = true; else delete state.saved[id];
    set(R(`users/${uid()}/savedPosts/${id}`), on || null).catch(fail);
    paint();
  } });
  const share = async () => {
    const url = location.origin + location.pathname + "#/post/" + id;
    try {
      if (navigator.share) await navigator.share({ title: "ESAR", url });
      else { await navigator.clipboard.writeText(url); toast(t("copied")); }
      await runTransaction(R(`posts/${id}/shares`), n => (n || 0) + 1);
    } catch (e) { if (e.name !== "AbortError") fail(e); }
  };
  const comments = h("section", { class: "comments", hidden: true });
  let opened = false;
  function toggle() {
    comments.hidden = !comments.hidden;
    if (!opened) {
      opened = true; commentBox(comments, id, owner);
      runTransaction(R(`posts/${id}/views`), n => (n || 0) + 1).catch(() => {});
    }
  }
  function paint() {
    const likes = Object.entries(p.likes || {}), tally = {};
    likes.forEach(([, v]) => { const e = asEmoji(v); tally[e] = (tally[e] || 0) + 1; });
    const top = Object.keys(tally).sort((a, b) => tally[b] - tally[a]).slice(0, 3);
    summary.replaceChildren(...(likes.length ? [h("span", { class: "emo" }, top.join("")), " " + likes.length] : []));
    summary.onclick = () => toast(Object.entries(tally).map(([e, n]) => `${e} ${n}`).join("   "));
    const mineR = p.likes?.[uid()];
    likeBtn.className = "act like" + (mineR ? " on" : "");
    likeBtn.replaceChildren(mineR ? h("b", {}, asEmoji(mineR)) : h("i", { class: "ico heart" }), h("span", {}, t("like")));
    counts.textContent = [nComments ? `${nComments} 💬` : "", p.shares ? `${p.shares} ↗` : ""].filter(Boolean).join("   ");
    saveBtn.className = "act" + (state.saved[id] ? " on" : "");
    saveBtn.replaceChildren(h("i", { class: "ico bookmark" }), h("span", {}, t(state.saved[id] ? "unsave" : "save")));
  }
  state.subs.push(onValue(R("comments/" + id), s => {
    nComments = 0; s.forEach(c => { nComments += 1 + Object.keys(c.val().replies || {}).length; }); paint();
  }));

  const hit = !mine && followsAny(textOf(p));
  const el = h("article", { class: "card post", id: "p-" + id }, head, hit ? h("a", { class: "tg-why", href: tagHref(hit) }, w("You follow"), " #" + hit) : null,
    title && linkify(title), textOf(p) ? linkify(tr(textOf(p))) : null, tagLine(p), p.sound ? h("a", { class: "tg-why", href: "#/music/song/" + p.sound.id }, "♫ " + p.sound.title + " - " + p.sound.artist) : null, media(p),
    h("div", { class: "stats" }, summary, counts),
    h("div", { class: "actions" }, picker, likeBtn,
      h("button", { class: "act", onclick: toggle }, h("i", { class: "ico bubble-o" }), h("span", {}, t("comment"))),
      h("button", { class: "act", onclick: share }, h("i", { class: "ico forward" }), h("span", {}, t("share"))), saveBtn),
    comments);
  paint();
  watchPost(el);
  return { el, update: d => { p = d; paint(); }, open: () => comments.hidden && toggle() };
}

function composeComment(path, onSent, placeholder) {
  let file = null;
  const input = h("input", { placeholder, dir: "auto", maxlength: 2000 });
  const clip = h("button", { type: "button", class: "icon", "aria-label": t("photo"), onclick: async () => {
    file = (await pick("image/*"))[0] || null; clip.classList.toggle("on", !!file);
  } }, "📷");
  const send = h("button", { class: "icon send", "aria-label": t("send") }, "➤");
  return h("form", { class: "cform", onsubmit: async e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text && !file) return;
    send.disabled = true;
    if (!(await allowed(text))) { send.disabled = false; return; }
    try {
      const imageUrl = file ? (await upload(file, "image")).secure_url : "";
      const me = await myself();
      await set(push(R(path)), { uid: uid(), authorUid: uid(), username: nameOf(me), profileImage: copyPhoto(me), text, imageUrl, time: Date.now() });
      input.value = ""; file = null; clip.classList.remove("on"); onSent(text);
    } catch (err) { fail(err); }
    send.disabled = false;
  } }, avatar(photoOf(state.me), nameOf(state.me), 32), input, clip, send);
}

export function commentBox(box, postId, owner) {
  const list = h("div", {}), base = "comments/" + postId;
  const open = {};
  box.append(composeComment(base, text => notify(owner, { type: "comment", postId, preview: text.slice(0, 80), message: `${nameOf(state.me)} commented on your post` }), t("write_c")), list);
  const one = (c, path, isReply) => {
    const author = c.authorUid || c.uid, size = isReply ? 26 : 32;
    const face = h("a", { href: "#/u/" + author }, avatar(c.profileImage, c.username, size));
    const who = h("a", { class: "who", href: "#/u/" + author }, c.username || "ESAR User");
    if (author) user(author).then(u => {
      if (!realName(u)) return;
      who.textContent = nameOf(u); face.replaceChildren(avatar(photoOf(u), nameOf(u), size));
    });
    return h("div", { class: "comment" }, face,
      h("div", { class: "grow" },
        h("div", { class: "bubble" }, who, c.text ? tr(c.text) : null,
          safe(c.imageUrl) && h("img", { src: c.imageUrl, alt: "", onclick: () => lightbox(c.imageUrl) })),
        h("div", { class: "cmeta" }, h("span", {}, ago(c.time)),
          !isReply && h("button", { onclick: () => { open[path] = !open[path]; draw(); } }, t("reply")),
          (c.authorUid === uid()) && h("button", { onclick: () => confirm(t("confirm_del")) && remove(R(path)).catch(fail) }, t("delete")))));
  };
  let snapshot = [];
  const forms = {};
  function draw() {
    const active = document.activeElement;
    list.replaceChildren(...snapshot.map(([cid, c]) => {
      const path = `${base}/${cid}`;
      return h("div", {}, one(c, path, false),
        h("div", { class: "replies" },
          Object.entries(c.replies || {}).map(([rid, r]) => one(r, `${path}/replies/${rid}`, true)),
          open[path] && (forms[path] ||= composeComment(path + "/replies", () => notify(c.uid, { type: "comment", postId, message: `${nameOf(state.me)} replied to your comment` }), t("reply") + "…"))));
    }));
    if (active && list.contains(active)) active.focus();
  }
  state.subs.push(onValue(R(base), s => {
    snapshot = [];
    s.forEach(c => { snapshot.push([c.key, c.val()]); });
    snapshot = snapshot.filter(([, c]) => c.text || c.imageUrl).reverse();
    draw();
  }, fail));
}

const places = v => String(v || "").toLowerCase().split(",").map(x => x.trim()).filter(x => x.length > 2);
const near = (a, b) => places(a).some(x => places(b).includes(x));

/* A live list of posts. mode: {author, reels, onCount} | {saved:true} | {one:id} | {} */
export function feed(mode = {}) {
  const wrap = h("div", { class: "feed" }), list = h("div", {}), cards = new Map();
  const empty = h("p", { class: "muted center", hidden: true }, t("noposts"));
  const more = h("button", { class: "btn ghost wide", hidden: true }, t("more"));
  wrap.append(list, empty, more);
  let size = mode.tag || mode.sound ? 400 : mode.search ? 300 : mode.following || mode.nearby || mode.liked ? 120 : 15, off;
  wrap.stop = () => off?.();
  const nothing = mode.nearby ? (state.me?.location ? "No posts from your area yet" : "Add your location on your profile to see posts near you")
    : mode.following ? "No posts from people you follow yet" : mode.search ? "No posts found" : null;
  if (nothing) empty.replaceChildren(w(nothing));
  const gone = id => { cards.get(id)?.el.remove(); cards.delete(id); };
  function show(entries) {
    entries = entries.filter(([id, p]) => p && !state.hidden[id] && (textOf(p) || p.mediaUrl || p.videoUrl || p.mediaUrls));
    const personal = !mode.author && !mode.saved && !mode.one && !mode.liked && !mode.search && !mode.tag && !mode.sound;
    const score = p => personal ? rank(p, p.time) : p.time || 0;
    entries.sort((a, b) => score(b[1]) - score(a[1]));
    mode.onCount?.(entries.length);
    if (mode.reels) entries = entries.filter(([, p]) => p.isReel);
    if (mode.search) entries = entries.filter(([, p]) => [p.authorName, p.author_name, p.username, textOf(p), p.title_en].join(" ").toLowerCase().includes(mode.search));
    if (mode.media) entries = entries.filter(([, p]) => p.mediaUrl || p.videoUrl || p.mediaUrls);
    if (mode.liked) entries = entries.filter(([, p]) => p.likes?.[mode.liked]);
    if (mode.following) entries = entries.filter(([, p]) => feedPrefs.follows(p.author_uid || p.authorUid || p.uid) || followsAny(textOf(p)));
    if (mode.tag) entries = entries.filter(([, p]) => tagsOf(textOf(p)).includes(mode.tag));
    if (mode.sound) entries = entries.filter(([, p]) => p.sound?.id === mode.sound);
    if (mode.nearby) entries = entries.filter(([, p]) => near(p.location, state.me?.location));
    if (personal) entries = entries.filter(([, p]) => feedPrefs.allows(p));
    const keep = new Set(entries.map(e => e[0]));
    [...cards.keys()].filter(id => !keep.has(id)).forEach(gone);
    entries.forEach(([id, p], i) => {
      let c = cards.get(id);
      if (c) c.update(p); else { c = card(id, p, gone); cards.set(id, c); if (mode.one) c.open(); }
      if (list.children[i] !== c.el) list.insertBefore(c.el, list.children[i] || null);
    });
    empty.hidden = !!entries.length;
  }
  if (mode.saved) {
    Promise.all(Object.keys(state.saved).map(id => get(R("posts/" + id)).then(s => [id, s.val()]))).then(show).catch(fail);
  } else if (mode.one) {
    state.subs.push(onValue(R("posts/" + mode.one), s => show([[mode.one, s.val()]]), fail));
  } else {
    const listen = () => {
      off?.();
      const q = mode.author ? query(R("posts"), orderByChild("author_uid"), equalTo(mode.author))
        : query(R("posts"), orderByKey(), limitToLast(size));
      off = onValue(q, s => {
        const all = []; s.forEach(c => { all.push([c.key, c.val()]); });
        more.hidden = !!mode.author || all.length < size;
        show(all);
      }, fail);
      state.subs.push(off);
    };
    more.onclick = () => { size += 15; listen(); };
    listen();
  }
  return wrap;
}

/* The app's "Create post" screen */
export function composer() {
  let photos = [], video = null, feeling = "", sending = false;
  const edit = { now: newEdit() }, waitingSound = soundToUse();
  if (waitingSound) { edit.now.song = waitingSound; }
  const editRow = h("div", { class: "ed-row", hidden: true });
  const drawEdit = () => {
    editRow.hidden = !video && !edit.now.song;
    editRow.replaceChildren(...(edit.now.song ? [h("span", {}, "♫ " + edit.now.song.title + " - " + edit.now.song.artist)] : []),
      video ? h("button", { type: "button", onclick: () => openEditor(video, edit.now, e => { edit.now = e; drawEdit(); }) }, w("Edit video"))
        : h("span", { class: "muted" }, w("Now add your video")));
  };
  const friends = new Map(), friendRow = h("p", { class: "tg-picked", hidden: true });
  const drawFriends = () => {
    friendRow.hidden = !friends.size;
    friendRow.replaceChildren(...[...friends].map(([id, name]) => h("button", { type: "button", onclick: () => { friends.delete(id); drawFriends(); } }, name + "  ×")));
  };
  const me = state.me || {};
  const text = h("textarea", { placeholder: t("whats"), dir: "auto", maxlength: 5000, oninput: () => ready() });
  const preview = h("div", { class: "previews" });
  const where = h("input", { placeholder: t("location"), class: "where", maxlength: 80, hidden: true });
  const btn = h("button", { class: "postbtn", disabled: true }, t("post"));
  const files = () => video ? [video] : photos;
  const ready = () => { btn.disabled = sending || (!text.value.trim() && !files().length); };
  const draw = () => {
    preview.replaceChildren(...files().map((f, i) => h("span", { class: "thumb" },
      f === video ? h("video", { src: URL.createObjectURL(f), muted: true }) : h("img", { src: URL.createObjectURL(f), alt: "" }),
      h("button", { type: "button", onclick: () => { if (f === video) video = null; else photos.splice(i, 1); draw(); } }, "×"))));
    ready();
    drawEdit();
  };
  const tile = (ico, name, onclick) => h("button", { type: "button", class: "tile", onclick }, h("i", { class: "ico " + ico }), h("span", {}, name));
  const feelSel = h("select", { class: "cover-select", "aria-label": t("feeling"), onchange: e => { feeling = e.target.value; chosen.textContent = feeling ? `${FEELINGS[feeling]} ${t(feeling)}` : ""; } },
    h("option", { value: "" }, "—"), Object.entries(FEELINGS).map(([k, e]) => h("option", { value: k }, `${e} ${t(k)}`)));
  const chosen = h("p", { class: "muted" });
  drawEdit();
  return h("form", { class: "create", onsubmit: async e => {
    e.preventDefault();
    const body = text.value.trim();
    if (sending || (!body && !files().length)) return;
    sending = true; ready(); btn.textContent = t("uploading");
    if (!(await allowed(body))) { sending = false; btn.textContent = t("post"); ready(); return; }
    try {
      const me = await myself(), id = push(R("posts")).key, name = nameOf(me), photo = copyPhoto(me);
      const post = {
        title_en: body, title_fr: body, description_en: body, description_fr: body, post_text: body, category: "Post", time: Date.now(),
        uid: uid(), author_uid: uid(), authorUid: uid(), username: me.username || "", authorUsername: me.username || "",
        author_name: name, authorName: name, profileImage: photo, mediaUrl: "", mediaType: "none", mediaCount: 0,
        feeling, feelingEmoji: FEELINGS[feeling] || "", feelingText: feeling ? `${FEELINGS[feeling]} Feeling ${feeling}` : "", location: where.value.trim()
      };
      if (video) {
        const info = await videoInfo(video);
        if (info.duration > 90.5 || video.size > 100 * 1048576) throw new Error("video-limit");
        let url = (await upload(video, "video")).secure_url;
        const e = edit.now;
        if (changed(e)) {
          btn.textContent = s("Making your video…");
          const made = editedUrl(url, e, info.duration);
          try {
            await built(made);
            post.originalUrl = url; url = made;
            if (e.song) post.sound = { id: e.song.id, title: e.song.title, artist: e.song.artist, artistId: e.song.artistId || "" };
          } catch { if (!confirm(s("The edit could not be made. Post the video without it?"))) throw new Error("edit-cancel"); }
        }
        const thumb = url.replace("/video/upload/", "/video/upload/so_0,w_720,c_limit/").replace(/\.[a-z0-9]+$/i, ".jpg");
        Object.assign(post, { mediaType: "video", mediaUrl: url, videoUrl: url, thumbUrl: thumb, thumbnailUrl: thumb, duration: Math.round(info.duration),
          videoWidth: info.width, videoHeight: info.height, isReel: info.height > info.width, mediaCount: 1 });
      } else if (photos.length) {
        const urls = [];
        for (const f of photos) urls.push((await upload(f, "image")).secure_url);
        Object.assign(post, { mediaType: "image", mediaUrl: urls[0], mediaUrls: urls, mediaCount: urls.length });
      }
      if (friends.size) post.tags = Object.fromEntries(friends);
      await set(R("posts/" + id), post);
      if (post.sound) set(R(`songUses/${post.sound.id}/${id}`), { uid: uid(), time: Date.now() }).catch(() => {});
      friends.forEach((_, f) => notify(f, { type: "tag", postId: id, preview: body.slice(0, 80), message: `${name} tagged you in a post` }));
      get(R("followers/" + uid())).then(s => Object.keys(s.val() || {}).filter(f => !friends.has(f)).forEach(f =>
        notify(f, { type: "new_post", postId: id, preview: body.slice(0, 80), message: `${name} shared a new post` }))).catch(() => {});
      location.hash = "#/";
      return;
    } catch (err) { if (err.message === "edit-cancel") {} else if (err.message === "video-limit") toast(t("e_video")); else fail(err); }
    sending = false; btn.textContent = t("post"); ready();
  } },
    h("header", { class: "createbar" }, h("a", { href: "#/" }, t("cancel")), h("h1", {}, w("Create post")), btn),
    h("div", { class: "author" }, h("span", { class: "ring2" }, avatar(photoOf(me), nameOf(me), 56)), h("div", {}, h("b", {}, nameOf(me)), h("span", { class: "everyone" }, w("Everyone")))),
    h("div", { class: "writebox" }, text, preview), tagSuggest(text), friendRow, editRow, writer(text, aiCaption, { label: "Write caption with AI", tones: true }), chosen, where,
    h("h3", { class: "muted" }, w("Add to your post")),
    h("div", { class: "tiles" },
      tile("image", t("photo").split("/")[0], async () => { const got = await pick("image/*", true); if (got.length) { video = null; photos = photos.concat(got).slice(0, 10); draw(); } }),
      tile("video", w("Video"), async () => { const got = await pick("video/*"); if (got[0]) { video = got[0]; photos = []; draw(); openEditor(video, edit.now, e => { edit.now = e; drawEdit(); }); } }),
      h("label", { class: "tile" }, h("i", { class: "ico smile" }), h("span", {}, t("feeling")), feelSel),
      tile("micro", w("Add sound"), () => video ? openEditor(video, edit.now, e => { edit.now = e; drawEdit(); }) : (toast(s("Choose your video first, then add the sound")))),
      tile("person", w("Tag friends"), () => pickFriends(friends, drawFriends)),
      tile("pin", t("location"), () => { where.hidden = !where.hidden; if (!where.hidden) where.focus(); })),
    h("p", { class: "muted center" }, w("Share a note, photo or video with the house.")));
}
