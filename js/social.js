/* Status updates, people lists, search and groups */
import { R, get, set, push, remove, onValue, query, orderByKey, limitToLast } from "./fb.js";
import { copyPhoto, h, safe, fail, toast, user, nameOf, photoOf, avatar, ago, pick, upload, notify, isVerified, tick, state, uid, ic } from "./ui.js";
import { w, s } from "./words.js";
import { feed, media, commentBox } from "./posts.js";
import { deliver } from "./chat.js";
import { writer, ask, allowed } from "./aihelp.js";

const DAY = 86400000;
const empty = text => h("p", { class: "muted center pad" }, text);
const loading = () => empty(w("Loading…"));
const followingIds = async () => (await get(R("following/" + uid()))).val() || {};

/* every registered person, found through the usernames list */
let names = null;
async function everyone() {
  if (names && Date.now() - names.at < 60000) return names.list;
  const ids = [...new Set(Object.values((await get(R("usernames"))).val() || {}).map(v => typeof v === "string" ? v : v?.uid).filter(Boolean))].slice(0, 800);
  const list = await Promise.all(ids.map(async id => [id, await user(id)]));
  names = { at: Date.now(), list };
  return list;
}

const follow = (id, on) => Promise.all([set(R(`following/${uid()}/${id}`), on || null), set(R(`followers/${id}/${uid()}`), on || null)])
  .then(() => on && notify(id, { type: "follow", message: `${nameOf(state.me)} started following you` }));

function person(id, u, mine) {
  let on = !!mine[id];
  const btn = id !== uid() && h("button", { type: "button", onclick: async () => {
    btn.disabled = true;
    try { await follow(id, !on); on = !on; paint(); } catch (e) { fail(e); }
    btn.disabled = false;
  } });
  const paint = () => { if (!btn) return; btn.className = "fbtn" + (on ? " on" : ""); btn.replaceChildren(w(on ? "Following" : "Follow")); };
  paint();
  return h("div", { class: "person" }, h("a", { href: "#/u/" + id }, avatar(photoOf(u), nameOf(u), 52),
    h("span", {}, h("b", {}, nameOf(u), isVerified(u) && tick()), u.username && h("small", {}, "@" + u.username))), btn);
}

/* ---------- followers and following ---------- */
export function followList(id, which) {
  const box = h("div", { class: "card plist" }, loading());
  Promise.all([get(R(`${which}/${id}`)), followingIds()]).then(async ([x, mine]) => {
    const rows = await Promise.all(Object.keys(x.val() || {}).map(async other => person(other, await user(other), mine)));
    box.replaceChildren(...(rows.length ? rows : [empty(w(which === "followers" ? "No followers yet" : "Not following anyone yet"))]));
  }).catch(e => { box.replaceChildren(empty(w("Could not load"))); fail(e); });
  return box;
}

/* ---------- search ---------- */
let searchTab = "all";
export function searchPage(text) {
  const q = decodeURIComponent(text || "").trim(), low = q.toLowerCase();
  const body = h("div", {});
  const input = h("input", { type: "search", value: q, placeholder: s("Search people, posts, groups") });
  const form = h("form", { class: "sbar", onsubmit: e => { e.preventDefault(); if (input.value.trim()) location.hash = "#/search/" + encodeURIComponent(input.value.trim()); } }, ic("glass"), input, h("button", {}, w("Search")));
  const people = h("div", { class: "card plist" }, loading()), groups = h("div", {}, loading());
  let posts = null;
  const head = text => h("h3", { class: "shead" }, w(text));
  function show() {
    if (!q) return body.replaceChildren(empty(w("Type a name or a word to search")));
    if ((searchTab === "all" || searchTab === "posts") && !posts) posts = feed({ search: low });
    body.replaceChildren(...[
      searchTab === "all" && head("People"), (searchTab === "all" || searchTab === "people") && people,
      searchTab === "all" && head("Groups"), (searchTab === "all" || searchTab === "groups") && groups,
      searchTab === "all" && head("Posts"), (searchTab === "all" || searchTab === "posts") && posts].filter(Boolean));
  }
  const tabs = h("div", { class: "htabs" }, [["all", "All"], ["people", "People"], ["groups", "Groups"], ["posts", "Posts"]].map(([key, name]) =>
    h("button", { type: "button", class: key === searchTab ? "on" : "", onclick: e => { searchTab = key; [...tabs.children].forEach(b => b.classList.toggle("on", b === e.currentTarget)); show(); } }, w(name))));
  show();
  if (q) {
    Promise.all([everyone(), followingIds()]).then(([list, mine]) => {
      const found = list.filter(([, u]) => (nameOf(u) + " " + (u.username || "")).toLowerCase().includes(low)).slice(0, 40);
      people.replaceChildren(...(found.length ? found.map(([id, u]) => person(id, u, mine)) : [empty(w("No one found"))]));
    }).catch(e => { people.replaceChildren(empty(w("Could not load"))); fail(e); });
    loadGroups().then(all => {
      const found = all.filter(g => (g.name + " " + (g.about || "")).toLowerCase().includes(low));
      groups.replaceChildren(...(found.length ? found.map(groupRow) : [empty(w("No groups found"))]));
    }).catch(e => { groups.replaceChildren(empty(w("Could not load"))); fail(e); });
  }
  return [form, tabs, body];
}

/* ---------- groups ---------- */
async function loadGroups() {
  const [g, m] = await Promise.all([get(R("groups")), get(R("groupMembers"))]);
  const members = m.val() || {};
  return Object.entries(g.val() || {}).map(([id, x]) => ({ ...x, id, count: Object.keys(members[id] || {}).length, joined: !!members[id]?.[uid()] }))
    .sort((a, b) => b.count - a.count);
}
const gpic = (g, size = 52) => safe(g.photoUrl) ? h("img", { class: "gpic", src: g.photoUrl, alt: "", style: `width:${size}px;height:${size}px` })
  : h("span", { class: "gpic", style: `width:${size}px;height:${size}px;font-size:${size * .42}px` }, (g.name || "G").charAt(0).toUpperCase());
function groupRow(g) {
  return h("a", { class: "card grow-row", href: "#/g/" + g.id }, gpic(g),
    h("span", {}, h("b", {}, g.name), h("small", {}, g.count + " ", w("members"), g.approval ? [" · ", w("Posts need approval")] : null)),
    h("i", {}, w(g.joined ? "Open" : "View")));
}

export function groupsPage() {
  const list = h("div", {}, loading());
  loadGroups().then(all => {
    const mine = all.filter(g => g.joined), other = all.filter(g => !g.joined);
    list.replaceChildren(...[h("h3", { class: "shead" }, w("Your groups")), ...(mine.length ? mine.map(groupRow) : [empty(w("You have not joined a group yet"))]),
      other.length && h("h3", { class: "shead" }, w("Discover groups")), ...other.map(groupRow)].filter(Boolean));
  }).catch(e => { list.replaceChildren(empty(w("Groups could not load. Publish the new database rules."))); fail(e); });
  return [h("a", { class: "solid wide block", href: "#/newgroup" }, w("Create a group")), list];
}

export function newGroup() {
  const name = h("input", { maxlength: 60, placeholder: s("Group name"), required: true });
  const about = h("textarea", { rows: 3, maxlength: 400, placeholder: s("What is this group about?") });
  const approval = h("input", { type: "checkbox", class: "switch" });
  let file = null;
  const photo = h("button", { type: "button", class: "fbtn on", onclick: async () => { file = (await pick("image/*"))[0] || null; photo.textContent = file ? "✓ " + file.name.slice(0, 24) : s("Group photo"); } }, s("Group photo"));
  const btn = h("button", { class: "solid wide" }, w("Create a group"));
  return h("form", { class: "card pad stack", onsubmit: async e => {
    e.preventDefault();
    if (name.value.trim().length < 3) return toast(s("The name is too short"));
    btn.disabled = true;
    try {
      const photoUrl = file ? (await upload(file, "image")).secure_url : "";
      const node = push(R("groups"));
      await set(node, { name: name.value.trim(), about: about.value.trim(), photoUrl, ownerUid: uid(), approval: approval.checked, createdAt: Date.now() });
      await set(R(`groupMembers/${node.key}/${uid()}`), { role: "admin", time: Date.now() });
      location.hash = "#/g/" + node.key;
    } catch (err) { btn.disabled = false; fail(err); }
  } }, name, about, writer(about, idea => ask(`Write a group description, at most 300 characters. Group name: ${name.value}. Notes: ${idea}`)), photo, h("label", { class: "srow" }, h("span", { class: "grow" }, w("Admin must approve posts")), approval), btn);
}

const sheet = (...content) => {
  const close = () => { veil.remove(); removeEventListener("hashchange", close); };
  const veil = h("div", { class: "veil", onclick: e => { if (e.target === veil) close(); } }, h("div", { class: "sheet" }, ...content));
  addEventListener("hashchange", close);
  document.body.append(veil);
  return close;
};

function shareGroup(g) {
  const url = location.origin + location.pathname + "#/g/" + g.id;
  const text = `Join my group "${g.name}" on Esar: ${url}`;
  const list = h("div", { class: "people" }, loading());
  const outside = async () => {
    try {
      if (navigator.share) await navigator.share({ title: g.name, text, url });
      else { await navigator.clipboard.writeText(url); toast(s("Link copied")); }
    } catch (e) { if (e.name !== "AbortError") fail(e); }
  };
  sheet(h("h3", {}, w("Share group")), h("button", { type: "button", class: "solid", onclick: outside }, w("Share link")), h("b", {}, w("Send to friends")), list);
  Promise.all([get(R("followers/" + uid())), followingIds()]).then(async ([f, mine]) => {
    const ids = [...new Set([...Object.keys(mine), ...Object.keys(f.val() || {})])].filter(x => x !== uid());
    const rows = await Promise.all(ids.map(async id => {
      const u = await user(id);
      const btn = h("button", { type: "button", class: "fbtn", onclick: async () => {
        btn.disabled = true;
        try { await deliver(id, { type: "text", text }, "Group invite"); btn.textContent = s("Sent"); } catch (e) { btn.disabled = false; fail(e); }
      } }, w("Send"));
      return h("div", { class: "person" }, h("a", {}, avatar(photoOf(u), nameOf(u), 40), h("span", {}, h("b", {}, nameOf(u)))), btn);
    }));
    list.replaceChildren(...(rows.length ? rows : [empty(w("Follow people to send it to them"))]));
  }).catch(fail);
}

function groupPost(g, id, p, admin, pending) {
  const base = `${pending ? "groupPending" : "groupPosts"}/${g.id}/${id}`;
  const face = h("a", { href: "#/u/" + p.authorUid }, avatar(p.photo, p.authorName, 44)), who = h("b", {}, p.authorName || "ESAR User");
  user(p.authorUid).then(u => { who.textContent = nameOf(u); face.replaceChildren(avatar(photoOf(u), nameOf(u), 44)); });
  const head = h("header", {}, face, h("div", { class: "grow" }, h("div", {}, who), h("small", { class: "muted" }, ago(p.time))),
    (admin || p.authorUid === uid()) && h("button", { type: "button", class: "icon", "aria-label": s("Delete"), onclick: () => confirm(s("Delete this post?")) && remove(R(base)).catch(fail) }, ic("trash")));
  const text = p.text && h("div", { class: "txt", dir: "auto" }, p.text);
  if (pending) return h("article", { class: "card post" }, head, text, media(p), h("div", { class: "approve" },
    h("button", { type: "button", class: "solid", onclick: () => set(R(`groupPosts/${g.id}/${id}`), p).then(() => remove(R(base)))
      .then(() => notify(p.authorUid, { type: "group", message: `Your post in ${g.name} was approved` })).catch(fail) }, w("Approve")),
    h("button", { type: "button", class: "solid ghost", onclick: () => remove(R(base)).catch(fail) }, w("Reject"))));
  const likes = p.likes || {}, liked = !!likes[uid()];
  const comments = h("section", { class: "comments", hidden: true });
  let opened = false;
  const like = h("button", { type: "button", class: "act" + (liked ? " on" : ""), onclick: () => set(R(`${base}/likes/${uid()}`), liked ? null : "❤️").catch(fail) },
    ic("heart"), h("span", {}, w("Like"), Object.keys(likes).length ? " " + Object.keys(likes).length : ""));
  return h("article", { class: "card post" }, head, text, media(p), h("div", { class: "actions" }, like,
    h("button", { type: "button", class: "act", onclick: () => { comments.hidden = !comments.hidden; if (!opened) { opened = true; commentBox(comments, id, p.authorUid); } } }, ic("bubble-o"), h("span", {}, w("Comment")))), comments);
}

function groupComposer(g, admin) {
  let file = null;
  const text = h("textarea", { rows: 2, maxlength: 4000, dir: "auto", placeholder: s("Write something to the group…") });
  const chosen = h("small", { class: "muted" });
  const attach = h("button", { type: "button", class: "fbtn on", onclick: async () => { file = (await pick("image/*,video/*"))[0] || null; chosen.textContent = file ? file.name : ""; } }, ic("image"), " ", w("Photo / Video"));
  const btn = h("button", { class: "solid" }, w("Post"));
  return h("form", { class: "card pad stack", onsubmit: async e => {
    e.preventDefault();
    const body = text.value.trim();
    if (!body && !file) return;
    btn.disabled = true;
    if (!(await allowed(body))) { btn.disabled = false; return; }
    try {
      const me = state.me || {};
      const post = { authorUid: uid(), authorName: nameOf(me), photo: copyPhoto(me), text: body, time: Date.now(), mediaType: "none", mediaUrl: "" };
      if (file) {
        toast(s("Uploading…"));
        const video = file.type.startsWith("video");
        if (file.size > 100 * 1048576) throw new Error("too big");
        const url = (await upload(file, video ? "video" : "image")).secure_url;
        Object.assign(post, video ? { mediaType: "video", mediaUrl: url, videoUrl: url, thumbUrl: url.replace("/video/upload/", "/video/upload/so_0,w_720,c_limit/").replace(/\.[a-z0-9]+$/i, ".jpg") }
          : { mediaType: "image", mediaUrl: url });
      }
      const wait = g.approval && !admin;
      await set(push(R(`${wait ? "groupPending" : "groupPosts"}/${g.id}`)), post);
      text.value = ""; file = null; chosen.textContent = "";
      if (wait) { toast(s("Sent. An admin must approve it first.")); notify(g.ownerUid, { type: "group", message: `${nameOf(me)} has a post waiting in ${g.name}` }); }
    } catch (err) { if (err.message === "too big") toast(s("The file is too big")); else fail(err); }
    btn.disabled = false;
  } }, text, writer(text, idea => ask(`Write a short social media post for the group "${g.name}" (${g.about || ""}). Idea or draft: ${idea || "a friendly post that starts a conversation"}`)), chosen, h("div", { class: "row between" }, attach, btn));
}

export function groupPage(gid) {
  const top = h("div", {}), write = h("div", {}), queue = h("div", {}), list = h("div", {}, loading());
  let g = null, members = {}, posts = [], waiting = [], composer = null, listening = false;
  const role = () => members[uid()]?.role;
  const admin = () => role() === "admin";
  function draw() {
    if (!g) return;
    const count = Object.keys(members).length;
    top.replaceChildren(h("div", { class: "card ghead" }, gpic(g, 80), h("h2", {}, g.name), h("p", { class: "muted" }, count + " ", w("members"), g.approval ? [" · ", w("Posts need approval")] : null),
      g.about && h("p", { dir: "auto" }, g.about),
      h("div", { class: "row center" },
        !role() ? h("button", { type: "button", class: "solid", onclick: () => set(R(`groupMembers/${gid}/${uid()}`), { role: "member", time: Date.now() }).catch(fail) }, w("Join group"))
          : g.ownerUid !== uid() && h("button", { type: "button", class: "solid ghost", onclick: () => confirm(s("Leave this group?")) && remove(R(`groupMembers/${gid}/${uid()}`)).catch(fail) }, w("Leave")),
        h("button", { type: "button", class: "solid ghost", onclick: () => shareGroup({ ...g, id: gid }) }, w("Share")),
        h("button", { type: "button", class: "solid ghost", onclick: showMembers }, w("Members")))));
    if (role()) { composer ||= groupComposer({ ...g, id: gid }, admin()); if (!write.firstChild) write.append(composer); } else write.replaceChildren();
    if (admin() && !listening) {
      listening = true;
      state.subs.push(onValue(R("groupPending/" + gid), x => { waiting = Object.entries(x.val() || {}); draw(); }, () => {}));
    }
    queue.replaceChildren(...(admin() && waiting.length ? [h("h3", { class: "shead" }, w("Waiting for approval"), ` (${waiting.length})`), ...waiting.map(([id, p]) => groupPost({ ...g, id: gid }, id, p, true, true))] : []));
    /* keep open comment boxes: only rebuild posts that changed */
    const keep = new Map([...list.children].map(el => [el.dataset.key, el]));
    list.replaceChildren(...(posts.length ? posts.map(([id, p]) => {
      const key = id + JSON.stringify(p.likes || {}) + admin();
      const el = keep.get(key) || groupPost({ ...g, id: gid }, id, p, admin());
      el.dataset.key = key;
      return el;
    }) : [empty(w("No posts in this group yet"))]));
  }
  async function showMembers() {
    const box = h("div", { class: "people" }, loading());
    sheet(h("h3", {}, w("Members")), box);
    const mine = await followingIds();
    const rows = await Promise.all(Object.entries(members).map(async ([id, m]) => {
      const row = person(id, await user(id), mine);
      if (m.role === "admin") row.querySelector("span:last-child").append(h("small", { class: "adm" }, w("Admin")));
      else if (g.ownerUid === uid()) row.append(h("button", { type: "button", class: "fbtn on", onclick: e => set(R(`groupMembers/${gid}/${id}/role`), "admin").then(() => e.target.remove()).catch(fail) }, w("Make admin")));
      return row;
    }));
    box.replaceChildren(...rows);
  }
  state.subs.push(
    onValue(R("groups/" + gid), x => { g = x.val(); if (g) draw(); else top.replaceChildren(empty(w("This group is not available"))); }, fail),
    onValue(R("groupMembers/" + gid), x => { members = x.val() || {}; draw(); }, fail),
    onValue(query(R("groupPosts/" + gid), orderByKey(), limitToLast(40)), x => { posts = []; x.forEach(c => { posts.push([c.key, c.val()]); }); posts.reverse(); draw(); }, fail));
  return [top, write, queue, list];
}

/* ---------- status updates (24 hours) ---------- */
export function storiesRow() {
  const row = h("div", { class: "stories" });
  const me = state.me || {};
  let groups = {};
  /* the newest status is the cover of the card; a video shows its first frame */
  const cover = (item, photo) => {
    const url = item?.type === "video" ? safe(item.mediaUrl)?.replace("/video/upload/", "/video/upload/so_0,w_360,c_limit/").replace(/\.[a-z0-9]+$/i, ".jpg") : item?.type === "text" ? "" : safe(item?.mediaUrl) || safe(photo);
    return url ? h("img", { class: "h2-cover", src: url, alt: "", loading: "lazy" }) : h("span", { class: "h2-cover words" }, item?.text || "");
  };
  const card = (label, back, pic, onclick, cls) => h("button", { type: "button", class: "h2-story " + cls, onclick }, back, h("span", { class: "h2-ring" }, pic), h("small", {}, label));
  function draw() {
    const mine = groups[uid()] || [];
    const others = Object.entries(groups).filter(([id]) => id !== uid()).sort((a, b) => b[1].at(-1).time - a[1].at(-1).time);
    const add = card(w("Your status"), cover(mine.at(-1), photoOf(me)), avatar(photoOf(me), nameOf(me), 38), () => mine.length ? view(uid(), mine) : addStatus(), mine.length ? "live" : "none");
    add.append(h("i", { class: "splus", onclick: e => { e.stopPropagation(); addStatus(); } }, "+"));
    row.replaceChildren(add, ...others.map(([id, items]) => {
      const pic = h("span", {}, avatar("", "E", 38)), name = h("span", {}, "…"), back = h("span", { class: "h2-back" }, cover(items.at(-1), ""));
      user(id).then(u => { pic.replaceChildren(avatar(photoOf(u), nameOf(u), 38)); name.textContent = nameOf(u).split(" ")[0]; });
      return card(name, back, pic, () => view(id, items), items.every(x => x.views?.[uid()]) ? "seen" : "live");
    }));
  }
  draw();
  /* only my own status and the status of people who follow me back */
  const links = new Map();
  const items = x => Object.entries(x || {}).map(([id, v]) => ({ ...v, id })).filter(v => Date.now() - v.time < DAY).sort((a, b) => a.time - b.time);
  const watch = id => onValue(R("stories/" + id), snap => {
    const list = items(snap.val());
    if (list.length) groups[id] = list; else delete groups[id];
    draw();
  }, () => {});
  const drop = id => {
    const link = links.get(id);
    if (!link) return;
    link.back(); link.story?.(); links.delete(id); delete groups[id];
  };
  const offMine = watch(uid());
  const offFollowing = onValue(R("following/" + uid()), snap => {
    const follow = snap.val() || {};
    [...links.keys()].filter(id => !follow[id]).forEach(drop);
    Object.keys(follow).filter(id => follow[id] && id !== uid() && !links.has(id)).forEach(id => {
      const link = {};
      links.set(id, link);
      link.back = onValue(R(`following/${id}/${uid()}`), back => {
        if (back.val()) { if (!link.story) link.story = watch(id); }
        else { link.story?.(); link.story = null; delete groups[id]; draw(); }
      }, () => {});
    });
    draw();
  }, () => {});
  state.subs.push(() => { offMine(); offFollowing(); [...links.keys()].forEach(drop); });
  return row;
}

function addStatus() {
  const save = async data => { await set(push(R("stories/" + uid())), { ...data, time: Date.now() }); toast(s("Status added")); };
  const sendFile = async () => {
    const file = (await pick("image/*,video/*"))[0];
    if (!file) return;
    close();
    toast(s("Uploading…"));
    const video = file.type.startsWith("video");
    try {
      if (file.size > 50 * 1048576) return toast(s("The file is too big"));
      const url = (await upload(file, video ? "video" : "image")).secure_url;
      await save({ type: video ? "video" : "image", mediaUrl: url });
    } catch (e) { fail(e); }
  };
  const text = h("textarea", { rows: 3, maxlength: 250, dir: "auto", placeholder: s("Type a status") });
  const close = sheet(h("h3", {}, w("Add status")), h("button", { type: "button", class: "solid", onclick: sendFile }, w("Photo / Video")), text,
    writer(text, idea => ask(`Write a short status, at most 200 characters. Idea: ${idea || "something positive about today"}`)),
    h("button", { type: "button", class: "solid ghost", onclick: () => { const t = text.value.trim(); if (!t) return toast(s("Type a status")); close(); save({ type: "text", text: t }).catch(fail); } }, w("Share text")));
}

function view(owner, items) {
  let i = 0, timer, video;
  const bars = h("div", { class: "sbars" }, items.map(() => h("i", {}, h("b", {})))), stage = h("div", { class: "sbody" });
  const name = h("b", {}, "…"), when = h("small", {}), foot = h("div", { class: "sfoot" });
  user(owner).then(u => { name.textContent = nameOf(u); });
  const close = () => { clearTimeout(timer); box.remove(); removeEventListener("hashchange", close); };
  const go = n => { if (n >= items.length) return close(); i = Math.max(0, n); show(); };
  function show() {
    clearTimeout(timer);
    const x = items[i];
    [...bars.children].forEach((b, n) => { b.className = n < i ? "done" : ""; b.firstChild.style.animationDuration = ""; });
    when.textContent = ago(x.time);
    const run = ms => { bars.children[i].firstChild.style.animationDuration = ms + "ms"; bars.children[i].className = "run"; timer = setTimeout(() => go(i + 1), ms); };
    video = null;
    if (x.type === "video" && safe(x.mediaUrl)) {
      video = h("video", { src: x.mediaUrl, autoplay: true, playsinline: true });
      video.onloadedmetadata = () => run(Math.min(60, video.duration || 15) * 1000);
      video.play()?.catch(() => { video.muted = true; video.play().catch(() => {}); });
      stage.replaceChildren(video);
    } else {
      stage.replaceChildren(x.type === "text" ? h("p", { dir: "auto" }, x.text) : h("img", { src: safe(x.mediaUrl), alt: "" }));
      run(6000);
    }
    if (owner === uid()) foot.replaceChildren(h("span", {}, Object.keys(x.views || {}).length + " ", w("views")),
      h("button", { type: "button", onclick: () => remove(R(`stories/${owner}/${x.id}`)).then(close).catch(fail) }, ic("trash")));
    else { foot.replaceChildren(h("a", { href: "#/messages/" + owner }, w("Reply in chat"))); set(R(`stories/${owner}/${x.id}/views/${uid()}`), Date.now()).catch(() => {}); }
  }
  stage.onclick = e => go(e.clientX < innerWidth / 3 ? i - 1 : i + 1);
  const box = h("div", { class: "sview" }, bars, h("header", {}, h("div", {}, name, when), h("button", { type: "button", "aria-label": "close", onclick: close }, ic("close"))), stage, foot);
  addEventListener("hashchange", close);
  document.body.append(box);
  show();
}
