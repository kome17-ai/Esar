import { R, set, get, push, update, onValue, runTransaction, query, orderByChild, limitToLast } from "./fb.js";
import { h, safe, fail, toast, user, nameOf, photoOf, avatar, ago, pick, upload, videoInfo, notify, state, uid } from "./ui.js";
import { t } from "./i18n.js";
import { tr } from "./translate.js";
import { w, s as str } from "./words.js";
import { lightbox } from "./posts.js";
import { player, recorder, stopPlaying } from "./voice.js";
import { startCall } from "./calls.js";

const chatId = (a, b) => a < b ? `${a}_${b}` : `${b}_${a}`;

/* one short line that stands for a message */
const kindOf = m => m.type === "image" ? "📷 Photo" : m.type === "video" ? "🎥 Video" : m.type === "voice" ? "🎤 Voice" : String(m.text || "").slice(0, 120);

function summary(id, owner, peer, last, time, unread) {
  const path = `chats/${owner}/${id}`;
  update(R(path), { otherUser: peer, lastMessage: last, time }).catch(fail);
  if (unread) runTransaction(R(path + "/unreadCount"), n => (Number(n) || 0) + 1).catch(() => {});
}

/* writes a message into the chat with "to", uploading its file first if there is one */
async function deliver(to, msg, preview, file, kind) {
  const id = chatId(uid(), to), node = push(R("messages/" + id)), time = Date.now();
  await set(node, { senderId: uid(), time, uploadStatus: file ? "uploading" : "sent", ...msg });
  if (file) {
    try {
      let url = (await upload(file, kind)).secure_url;
      /* phones record in different formats; .m4a plays on the app and on every browser */
      if (msg.type === "voice") url = url.replace(/\.[a-z0-9]+$/i, ".m4a");
      /* older app versions have no video bubble, so the link is kept as text too */
      await update(node, { mediaUrl: url, uploadStatus: "sent", ...(msg.type === "video" ? { text: url } : {}) });
    } catch (e) { await update(node, { uploadStatus: "failed" }); throw e; }
  }
  summary(id, uid(), to, preview, time, false);
  summary(id, to, uid(), preview, time, true);
  notify(to, { type: "conversation", conversationId: id, preview, message: `${nameOf(state.me)} sent you a message` });
}

/* a panel that slides up from the bottom */
function sheet(...content) {
  const panel = h("div", { class: "sheet" }, ...content);
  const veil = h("div", { class: "veil", onclick: e => { if (e.target === veil) close(); } }, panel);
  const close = () => { veil.remove(); removeEventListener("hashchange", close); };
  addEventListener("hashchange", close);
  document.body.append(veil);
  return close;
}

/* choose who to forward a message to: recent chats, people you follow, or search */
function forwardSheet(m) {
  const chosen = new Set(), list = h("div", { class: "people" });
  const send = h("button", { class: "solid wide", disabled: true }, w("Forward"));
  const rows = new Map();
  const add = async id => {
    if (!id || id === uid()) return null;
    if (!rows.has(id)) rows.set(id, user(id).then(u => {
      const box = h("input", { type: "checkbox", onchange: e => {
        if (e.target.checked && chosen.size >= 5) { e.target.checked = false; return toast(str("Up to 5 people at a time")); }
        e.target.checked ? chosen.add(id) : chosen.delete(id);
        send.disabled = !chosen.size;
      } });
      return { name: nameOf(u).toLowerCase(), el: h("label", {}, avatar(photoOf(u), nameOf(u), 42), h("span", { class: "grow" }, nameOf(u)), box) };
    }));
    return rows.get(id);
  };
  let known = [], names, turn = 0;
  const show = items => {
    const els = items.filter(Boolean).map(x => x.el);
    list.replaceChildren(...(els.length ? els : [h("p", { class: "muted center" }, w("No one found"))]));
  };
  const find = h("input", { type: "search", placeholder: str("Search people"), oninput: async () => {
    const mine = ++turn, q = find.value.trim().toLowerCase(), key = q.replace(/[^a-z0-9]/g, "");
    let items = (await Promise.all(known.map(add))).filter(x => x && x.name.includes(q));
    if (key.length >= 2) {
      names ||= get(R("usernames")).then(x => x.val() || {}).catch(() => ({}));
      const more = Object.entries(await names).filter(([n]) => n.includes(key)).slice(0, 8).map(([, v]) => typeof v === "string" ? v : v.uid).filter(id => !known.includes(id));
      items = items.concat(await Promise.all(more.map(add)));
    }
    if (mine === turn) show([...new Set(items)]);
  } });
  const close = sheet(h("h3", {}, w("Forward to")), find, list, send);
  send.addEventListener("click", async () => {
    send.disabled = true;
    const copy = { type: m.type || "text", text: m.text || "", forwarded: true, ...(m.mediaUrl ? { mediaUrl: m.mediaUrl } : {}) };
    const preview = m.type === "image" ? "Photo" : m.type === "video" ? "Video" : m.type === "voice" ? "Voice message" : m.text || "";
    try {
      await Promise.all([...chosen].map(to => deliver(to, copy, preview)));
      close(); toast(str("Forwarded"));
    } catch (e) { send.disabled = false; fail(e); }
  });
  Promise.all([get(R("chats/" + uid())), get(R("following/" + uid()))]).then(async ([c, f]) => {
    const recent = Object.values(c.val() || {}).sort((a, b) => (b.time || 0) - (a.time || 0)).map(x => x.otherUser);
    known = [...new Set([...recent, ...Object.keys(f.val() || {})])].filter(id => id && id !== uid()).slice(0, 40);
    const items = await Promise.all(known.map(add));
    if (!turn) show(items);
  }).catch(fail);
}

export function messagesView(other) {
  const list = h("div", { class: "chatlist" }), pane = h("div", { class: "thread" });
  const box = h("div", { class: "card chats" + (other ? " open" : "") }, h("aside", {}, h("h2", {}, t("messages")), list), pane);
  state.subs.push(onValue(R("chats/" + uid()), s => {
    const rows = [];
    s.forEach(c => { rows.push([c.key, c.val()]); });
    rows.sort((a, b) => (b[1].time || 0) - (a[1].time || 0));
    list.replaceChildren(...(rows.length ? rows.filter(([, c]) => c.otherUser).map(([, c]) => {
      const name = h("b", {}, "…"), pic = h("span", {}, avatar("", "E", 46));
      user(c.otherUser).then(u => { name.textContent = nameOf(u); pic.replaceChildren(avatar(photoOf(u), nameOf(u), 46)); });
      return h("a", { class: "chatrow" + (c.otherUser === other ? " on" : ""), href: "#/messages/" + c.otherUser }, pic,
        h("span", { class: "grow" }, name, h("small", { class: "muted" }, c.lastMessage || "")),
        h("small", { class: "muted" }, ago(c.time), c.unreadCount > 0 && c.otherUser !== other ? h("i", { class: "badge" }, String(c.unreadCount)) : null));
    }) : [h("p", { class: "muted center" }, t("nochats"))]));
  }, fail));
  if (other && other !== uid()) thread(pane, other);
  return box;
}

function thread(pane, other) {
  const id = chatId(uid(), other), base = "messages/" + id;
  const name = h("a", { class: "who", href: "#/u/" + other }), pic = h("span", {});
  user(other).then(u => { name.textContent = nameOf(u); pic.replaceChildren(avatar(photoOf(u), nameOf(u))); });
  let translate = false, rows = [], replying = null, otherName = "";
  user(other).then(u => { otherName = nameOf(u); if (rows.length) draw(false); });
  const tbtn = h("button", { class: "chip", "aria-label": t("translate"), onclick: () => { translate = !translate; tbtn.classList.toggle("on", translate); draw(); } }, "🌐");
  const callBtn = (video, label, icon) => h("button", { type: "button", class: "icon", "aria-label": str(label), onclick: () => startCall(other, video) }, icon);
  const log = h("div", { class: "log" }), players = new Map();
  const replyBar = h("div", { class: "replybar", hidden: true });
  const who = sender => sender === uid() ? w("You") : otherName;

  const stopReply = () => { replying = null; replyBar.hidden = true; };
  const reply = m => {
    replying = { id: m.key, senderId: m.senderId, text: kindOf(m) };
    replyBar.replaceChildren(h("div", { class: "quote grow" }, h("b", {}, who(m.senderId)), h("span", {}, replying.text)),
      h("button", { type: "button", class: "icon", "aria-label": "close", onclick: stopReply }, "×"));
    replyBar.hidden = false;
    input.focus();
  };
  const actions = m => {
    const item = (label, fn) => h("button", { type: "button", onclick: () => { close(); fn(); } }, label);
    const close = sheet(item(["↩ ", w("Reply")], () => reply(m)), item(["➦ ", w("Forward")], () => forwardSheet(m)),
      m.text && m.type !== "video" ? item(["⧉ ", w("Copy")], () => navigator.clipboard.writeText(m.text).then(() => toast(t("copied"))).catch(fail)) : null);
  };
  /* swipe a message sideways to reply; hold it for more */
  const gestures = (el, m) => {
    let x0 = null, y0 = 0, dx = 0, hold;
    const reset = () => { clearTimeout(hold); x0 = null; dx = 0; el.style.transform = ""; el.classList.remove("armed"); };
    el.addEventListener("pointerdown", e => {
      if (e.button > 0 || e.target.closest("video,button,.wave,.quote")) return;
      x0 = e.clientX; y0 = e.clientY; dx = 0;
      hold = setTimeout(() => { reset(); actions(m); }, 480);
    });
    el.addEventListener("pointermove", e => {
      if (x0 === null) return;
      const x = e.clientX - x0, y = e.clientY - y0;
      if (Math.abs(x) > 8 || Math.abs(y) > 8) clearTimeout(hold);
      if (Math.abs(x) <= 12 || Math.abs(x) < Math.abs(y) * 1.3) return;
      dx = Math.max(-90, Math.min(90, x));
      el.style.transform = `translateX(${dx}px)`;
      el.classList.toggle("armed", Math.abs(dx) >= 56);
    });
    el.addEventListener("pointerup", () => { const go = Math.abs(dx) >= 56; reset(); if (go) reply(m); });
    el.addEventListener("pointercancel", reset);
    el.addEventListener("contextmenu", e => { e.preventDefault(); reset(); actions(m); });
  };
  const jump = key => {
    const el = [...log.children].find(x => x.dataset.key === key);
    if (!el) return toast(str("That message is no longer here"));
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1200);
  };

  const bubble = m => {
    const mine = m.senderId === uid(), url = safe(m.mediaUrl);
    let body;
    if (m.uploadStatus === "uploading") body = h("em", {}, t("uploading"));
    else if (m.type === "image" && url) body = h("img", { src: url, alt: "", draggable: "false", onclick: () => lightbox(url) });
    else if (m.type === "video" && url) body = h("video", { src: url, controls: true, preload: "metadata", playsinline: true });
    else if (m.type === "voice" && url) {
      /* kept between redraws so a playing note is not reset */
      if (!players.has(m.key + url)) players.set(m.key + url, player(url, m.duration, m.key));
      body = players.get(m.key + url);
    }
    else body = translate && !mine ? tr(m.text || "") : h("div", { class: "txt", dir: "auto" }, m.text || "⚠");
    const quote = m.replyTo?.text && h("button", { type: "button", class: "quote", onclick: () => jump(m.replyTo.id) },
      h("b", {}, who(m.replyTo.senderId)), h("span", {}, m.replyTo.text));
    const el = h("div", { class: "msg" + (mine ? " mine" : ""), "data-key": m.key },
      h("div", { class: "bubble" }, m.forwarded && h("i", { class: "fwd" }, "➦ ", w("Forwarded")), quote, body), h("small", { class: "muted" }, ago(m.time)));
    gestures(el, m);
    return el;
  };
  function draw(toEnd = true) {
    const top = log.scrollTop;
    log.replaceChildren(...rows.map(bubble));
    log.scrollTop = toEnd ? log.scrollHeight : top;
  }

  async function send(msg, preview, file, kind) {
    const quoted = replying;
    stopReply();
    await deliver(other, quoted ? { ...msg, replyTo: quoted } : msg, preview, file, kind);
  }

  const input = h("input", { placeholder: t("typemsg"), dir: "auto", maxlength: 4000 });
  const attach = h("button", { type: "button", class: "icon", "aria-label": t("photo"), onclick: async () => {
    for (const f of await pick("image/*,video/*", true)) {
      const video = f.type.startsWith("video");
      try {
        if (video) { const i = await videoInfo(f); if (i.duration > 90.5 || f.size > 100 * 1048576) { toast(t("e_video")); continue; } }
        await send({ type: video ? "video" : "image", mediaUrl: "" }, video ? "Video" : "Photo", f, video ? "video" : "image");
      } catch (e) { fail(e); }
    }
  } }, "📎");

  const sendBtn = h("button", { class: "icon send", "aria-label": t("send") }, "➤");
  let mic;
  pane.append(h("header", {}, h("a", { class: "icon back", href: "#/messages", "aria-label": "back" }, "‹"), pic, h("div", { class: "grow" }, name), callBtn(false, "Voice call", "📞"), callBtn(true, "Video call", "📹"), tbtn), log, replyBar,
    h("form", { class: "cform", onsubmit: e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      mic.swap();
      send({ type: "text", text }, text).catch(err => { input.value = text; mic.swap(); fail(err); });
    } }, attach, input, sendBtn));
  mic = recorder(pane.querySelector(".cform"), input, sendBtn, (file, ms) =>
    send({ type: "voice", mediaUrl: "", duration: ms }, "Voice message", file, "video").catch(fail));
  state.subs.push(() => { mic.cancel(); stopPlaying(); });

  state.subs.push(onValue(query(R(base), orderByChild("time"), limitToLast(200)), s => {
    const before = rows.at(-1)?.key, first = !rows.length;
    rows = []; s.forEach(m => { rows.push({ ...m.val(), key: m.key }); });
    draw(first || rows.at(-1)?.key !== before);
    if (rows.some(m => m.senderId === other)) set(R(`chats/${uid()}/${id}/unreadCount`), 0).catch(() => {});
  }, fail));
}
