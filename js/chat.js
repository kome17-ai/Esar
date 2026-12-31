import { R, set, get, push, update, onValue, runTransaction, query, orderByChild, limitToLast } from "./fb.js";
import { onDisconnect } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { stickerPanel } from "./stickers.js";
import { h, safe, fail, toast, user, nameOf, photoOf, avatar, ago, pick, upload, ic, videoInfo, notify, state, uid } from "./ui.js";
import { isOnline } from "./presence.js";
import { t, lang } from "./i18n.js";
import { tr } from "./translate.js";
import { w, s as str } from "./words.js";
import { lightbox } from "./posts.js";
import { linkify } from "./tags.js";
import { player, recorder, stopPlaying } from "./voice.js";
import { startCall } from "./calls.js";
import { aiReplies } from "./aihelp.js";

const chatId = (a, b) => a < b ? `${a}_${b}` : `${b}_${a}`;

/* one short line that stands for a message */
const kindOf = m => m.sticker ? "Sticker" : m.type === "image" ? "Photo" : m.type === "video" ? "Video" : m.type === "voice" ? "Voice message" : String(m.text || "").slice(0, 120);
const kindIcon = { "Sticker": "smile", "Photo": "image", "Video": "video", "Voice message": "micro" };
const plain = text => String(text || "").replace(/^(📷|🎥|🎤) /, "");

/* what the other side is doing right now: "typing" or "recording", gone after a few quiet seconds */
const doing = t => !t || Math.abs(Date.now() - (t.at || 0)) > 30000 ? "" : t.kind === "recording" ? str("recording audio…") : str("typing…");

/* messages the database has not confirmed yet show a clock */
const waiting = new Set();

const clockTime = ms => ms ? new Date(ms).toLocaleTimeString(lang(), { hour: "2-digit", minute: "2-digit" }) : "";
function dayName(ms) {
  const d = new Date(ms || Date.now()), today = new Date(), before = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return str("Today");
  if (d.toDateString() === before.toDateString()) return str("Yesterday");
  return d.toLocaleDateString(lang(), { day: "numeric", month: "long", year: "numeric" });
}

/* clock, one tick (sent), two ticks (arrived), two blue ticks (seen) */
function ticks(m, answered) {
  const [kind, label] = m.uploadStatus === "failed" ? ["failed", "Not sent"]
    : waiting.has(m.key) || m.uploadStatus === "uploading" ? ["clock", "Sending"]
    : m.seen || answered ? ["two seen", "Seen"]
    : m.delivered ? ["two", "Delivered"] : ["one", "Sent"];
  return h("span", { class: "rcpt " + kind, role: "img", "aria-label": str(label), title: str(label) });
}

/* tells the other side their messages reached this phone */
export async function markDelivered(id) {
  const snap = await get(query(R("messages/" + id), orderByChild("time"), limitToLast(30)));
  const changes = {}, now = Date.now();
  snap.forEach(n => { const m = n.val(); if (m.senderId !== uid() && !m.delivered && m.uploadStatus !== "uploading") changes[n.key + "/delivered"] = now; });
  if (Object.keys(changes).length) await update(R("messages/" + id), changes);
}

function summary(id, owner, peer, last, time, unread) {
  const path = `chats/${owner}/${id}`;
  update(R(path), { otherUser: peer, lastMessage: last, time }).catch(fail);
  if (unread) runTransaction(R(path + "/unreadCount"), n => (Number(n) || 0) + 1).catch(() => {});
}

/* writes a message into the chat with "to", uploading its file first if there is one */
export async function deliver(to, msg, preview, file, kind) {
  const id = chatId(uid(), to), node = push(R("messages/" + id)), time = Date.now();
  waiting.add(node.key);
  await set(node, { senderId: uid(), time, uploadStatus: file ? "uploading" : "sent", ...msg });
  waiting.delete(node.key);
  dispatchEvent(new Event("esar-sent"));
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
    const copy = { ...(m.sticker ? { sticker: true } : {}), type: m.type || "text", text: m.text || "", forwarded: true, ...(m.mediaUrl ? { mediaUrl: m.mediaUrl } : {}) };
    const preview = m.sticker ? "Sticker" : m.type === "image" ? "Photo" : m.type === "video" ? "Video" : m.type === "voice" ? "Voice message" : m.text || "";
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

const groupLink = text => {
  const found = String(text || "").match(/#\/g\/([-\w]+)/);
  return found && h("a", { class: "glink", href: "#/g/" + found[1] }, w("Open group"));
};

export function messagesView(other) {
  const list = h("div", { class: "chatlist" }), pane = h("div", { class: "thread" });
  const active = h("div", { class: "activenow", hidden: true }), strip = h("div", {});
  active.append(h("small", { class: "muted" }, w("Active now")), strip);
  const find = h("input", { type: "search", placeholder: str("Search messages"), oninput: () => filter() });
  const filter = () => { const q = find.value.trim().toLowerCase(); [...list.children].forEach(r => r.hidden = !!q && !r.textContent.toLowerCase().includes(q)); };
  const online = new Map(), watched = new Set(), raw = new Map();
  const refresh = id => {
    if (!isOnline(raw.get(id))) { online.get(id)?.remove(); online.delete(id); }
    else if (!online.has(id)) user(id).then(u => {
      if (online.has(id) || !isOnline(raw.get(id))) return;
      const el = h("a", { href: "#/messages/" + id }, avatar(photoOf(u), nameOf(u), 54), h("span", {}, nameOf(u).split(" ")[0]));
      online.set(id, el); strip.append(el); active.hidden = false;
    });
    active.hidden = !online.size;
  };
  const ticker = setInterval(() => raw.forEach((_, id) => refresh(id)), 20000);
  state.subs.push(() => clearInterval(ticker));
  const watch = id => {
    if (watched.has(id)) return;
    watched.add(id);
    state.subs.push(onValue(R(`users/${id}/presence/on`), x => { raw.set(id, x.val()); refresh(id); }, () => {}));
  };
  const box = h("div", { class: "card chats" + (other ? " open" : "") }, h("aside", {}, h("h2", {}, t("messages")),
    h("label", { class: "msearchbar" }, h("i", { class: "ico glass" }), find), active, list), pane);
  state.subs.push(onValue(R("chats/" + uid()), s => {
    const rows = [];
    s.forEach(c => { rows.push([c.key, c.val()]); });
    rows.sort((a, b) => (b[1].time || 0) - (a[1].time || 0));
    list.replaceChildren(...(rows.length ? rows.filter(([, c]) => c.otherUser).map(([, c]) => {
      watch(c.otherUser);
      const name = h("b", {}, "…"), pic = h("span", {}, avatar("", "E", 54));
      user(c.otherUser).then(u => { name.textContent = nameOf(u); pic.replaceChildren(avatar(photoOf(u), nameOf(u), 54)); filter(); });
      return h("a", { class: "chatrow" + (c.otherUser === other ? " on" : ""), href: "#/messages/" + c.otherUser }, pic,
        h("span", { class: "grow" }, name, h("small", { class: "muted last" + (doing(c.typing) ? " busy" : "") }, doing(c.typing) || (kindIcon[c.lastMessage] ? [ic(kindIcon[c.lastMessage]), str(c.lastMessage)] : c.lastMessage === "This message was deleted" ? str(c.lastMessage) : c.lastMessage || ""))),
        h("small", { class: "muted" }, ago(c.time), c.unreadCount > 0 && c.otherUser !== other ? h("i", { class: "badge" }, String(c.unreadCount)) : null));
    }) : [h("p", { class: "muted center" }, t("nochats"))]));
  }, fail));
  if (other && other !== uid()) thread(pane, other);
  return box;
}

function thread(pane, other) {
  const id = chatId(uid(), other), base = "messages/" + id;
  const name = h("a", { class: "who", href: "#/u/" + other }), pic = h("span", {});
  const state_ = h("small", { class: "presence" });
  user(other).then(u => { name.textContent = nameOf(u); pic.replaceChildren(avatar(photoOf(u), nameOf(u))); });
  let translate = false, rows = [], replying = null, otherName = "";
  user(other).then(u => { otherName = nameOf(u); if (rows.length) draw(false); });
  const tbtn = h("button", { type: "button", class: "icon", "aria-label": t("translate"), onclick: () => { translate = !translate; tbtn.classList.toggle("on", translate); draw(false); } }, ic("globe"));
  const callBtn = (video, label, icon) => h("button", { type: "button", class: "icon", "aria-label": str(label), onclick: () => startCall(other, video) }, ic(icon));
  const log = h("div", { class: "log" }), players = new Map();
  const replyBar = h("div", { class: "replybar", hidden: true });
  /* smart replies: the last messages are sent to ESAR AI only when the button is tapped */
  const suggest = h("div", { class: "ai-suggest", hidden: true });
  let suggestedFor = "";
  const offer = () => {
    const last = rows.at(-1), show = !!last && last.senderId === other && !last.deleted && !!last.text;
    suggest.hidden = !show;
    if (!show || suggestedFor === last.key) return;
    suggestedFor = last.key;
    const button = h("button", { type: "button", onclick: async () => {
      button.disabled = true;
      try {
        const items = await aiReplies(rows.filter(m => m.text && !m.deleted).slice(-8).map(m => ({ mine: m.senderId === uid(), text: m.text })));
        if (suggestedFor !== last.key) return;
        if (!items.length) { button.disabled = false; return; }
        suggest.replaceChildren(...items.map(text => h("button", { type: "button", dir: "auto", onclick: () => { input.value = text; input.dispatchEvent(new Event("input", { bubbles: true })); input.focus(); } }, text)));
      } catch (e) { toast(e.message); button.disabled = false; }
    } }, ic("ai-spark"), w("Suggest replies"));
    suggest.replaceChildren(button);
  };
  const who = sender => sender === uid() ? w("You") : otherName;

  const stopReply = () => { replying = null; replyBar.hidden = true; };
  const reply = m => {
    replying = { id: m.key, senderId: m.senderId, text: kindOf(m) };
    replyBar.replaceChildren(h("div", { class: "quote grow" }, h("b", {}, who(m.senderId)), h("span", {}, str(replying.text))),
      h("button", { type: "button", class: "icon", "aria-label": "close", onclick: stopReply }, ic("close")));
    replyBar.hidden = false;
    input.focus();
  };
  const removeForMe = m => update(R(`${base}/${m.key}/deletedFor`), { [uid()]: true }).catch(fail);
  /* the text stays so that older app versions also show that it was deleted */
  async function removeForAll(m) {
    const gone = "This message was deleted", last = rows.at(-1)?.key === m.key;
    await update(R(`${base}/${m.key}`), { deleted: true, type: "text", text: gone, mediaUrl: null, duration: null, replyTo: null, forwarded: null });
    if (last) await Promise.all([uid(), other].map(owner => update(R(`chats/${owner}/${id}`), { lastMessage: gone })));
  }
  const askDelete = m => {
    const item = (label, fn) => h("button", { type: "button", onclick: () => { close(); fn(); } }, label);
    const close = sheet(h("h3", {}, w("Delete message?")),
      m.senderId === uid() && !m.deleted && m.uploadStatus !== "uploading" ? item([ic("trash"), w("Delete for everyone")], () => removeForAll(m).catch(fail)) : null,
      item([ic("trash"), w("Delete for me")], () => removeForMe(m)),
      item([ic("close"), w("Cancel")], () => {}));
  };
  const actions = m => {
    if (m.deleted) return askDelete(m);
    const item = (label, fn) => h("button", { type: "button", onclick: () => { close(); fn(); } }, label);
    const close = sheet(item([ic("reply"), w("Reply")], () => reply(m)), item([ic("forward"), w("Forward")], () => forwardSheet(m)),
      m.text && m.type !== "video" ? item([ic("copy"), w("Copy")], () => navigator.clipboard.writeText(m.text).then(() => toast(t("copied"))).catch(fail)) : null,
      item([ic("trash"), w("Delete")], () => askDelete(m)));
  };
  /* swipe a message sideways to reply; hold it for more */
  const gestures = (el, m) => {
    let x0 = null, y0 = 0, dx = 0, hold;
    const reset = () => { clearTimeout(hold); x0 = null; dx = 0; el.style.transform = ""; el.classList.remove("armed"); };
    el.addEventListener("pointerdown", e => {
      if (e.button > 0 || e.target.closest("a,video,button,.wave,.quote")) return;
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
    el.addEventListener("pointerup", () => { const go = Math.abs(dx) >= 56; reset(); if (go && !m.deleted) reply(m); });
    el.addEventListener("pointercancel", reset);
    el.addEventListener("contextmenu", e => { e.preventDefault(); reset(); actions(m); });
  };
  const jump = key => {
    const el = [...log.children].find(x => x.dataset.key === key);
    if (!el) return toast(str("That message is no longer here"));
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1200);
  };

  /* the small photo with a microphone that sits beside a voice note */
  const face = sender => {
    const pic = h("span", {}, avatar("", "E", 42));
    user(sender).then(u => pic.replaceChildren(avatar(photoOf(u), nameOf(u), 42)));
    return h("span", { class: "vface" }, pic, ic("micro"));
  };
  const bubble = (m, answered) => {
    const mine = m.senderId === uid(), url = safe(m.mediaUrl);
    let body, kind = "text";
    if (m.deleted) { kind = "gone"; body = h("em", {}, w("This message was deleted")); }
    else if (m.uploadStatus === "uploading") body = h("em", {}, t("uploading"));
    else if (m.type === "image" && url) { kind = m.sticker ? "sticker" : "media"; body = h("img", { src: url, alt: "", draggable: "false", onclick: () => m.sticker || lightbox(url) }); }
    else if (m.type === "video" && url) { kind = "media"; body = h("video", { src: url, controls: true, preload: "metadata", playsinline: true }); }
    else if (m.type === "voice" && url) {
      kind = "audio";
      /* kept between redraws so a playing note is not reset */
      if (!players.has(m.key + url)) players.set(m.key + url, player(url, m.duration, m.key, face(m.senderId)));
      body = players.get(m.key + url);
    }
    else body = translate && !mine ? linkify(tr(m.text || "")) : h("span", { class: "txt", dir: "auto" }, linkify(h("span", {}, m.text || "⚠")), groupLink(m.text));
    const quote = m.replyTo?.text && h("button", { type: "button", class: "quote", onclick: () => jump(m.replyTo.id) },
      h("b", {}, who(m.replyTo.senderId)), h("span", {}, str(rows.some(x => x.key === m.replyTo.id && x.deleted) ? "This message was deleted" : plain(m.replyTo.text))));
    const meta = h("span", { class: "meta" }, clockTime(m.time), mine && !m.deleted ? ticks(m, answered) : null);
    const el = h("div", { class: "msg" + (mine ? " mine" : ""), "data-key": m.key },
      h("div", { class: "bubble " + kind }, m.forwarded && h("i", { class: "fwd" }, ic("forward"), w("Forwarded")), quote, body, meta));
    gestures(el, m);
    return el;
  };
  function draw(toEnd = true) {
    const top = log.scrollTop, els = [];
    /* anything sent before their latest reply has been read */
    const reply = rows.reduce((t, m) => m.senderId === other ? Math.max(t, m.time || 0) : t, 0);
    let day = "", last = "";
    for (const m of rows) {
      const d = dayName(m.time);
      if (d !== day) { els.push(h("div", { class: "day" }, d)); day = d; last = ""; }
      const el = bubble(m, (m.time || 0) < reply);
      if (m.senderId !== last) el.classList.add("first");
      last = m.senderId;
      els.push(el);
    }
    log.replaceChildren(h("div", { class: "private" }, ic("lock"), h("span", {}, w("Private chat between you and"), " " + (otherName || "…") + ". ", w("Other Esar users can't open it."))), ...els);
    offer();
    log.scrollTop = toEnd ? log.scrollHeight : top;
  }

  /* what is on screen has been seen */
  const markSeen = () => {
    if (document.visibilityState !== "visible") return;
    const changes = {}, now = Date.now();
    for (const m of rows) if (m.senderId === other && !m.seen && m.uploadStatus !== "uploading") {
      changes[m.key + "/seen"] = now;
      if (!m.delivered) changes[m.key + "/delivered"] = now;
    }
    if (Object.keys(changes).length) update(R(base), changes).catch(() => {});
    if (rows.some(m => m.senderId === other)) set(R(`chats/${uid()}/${id}/unreadCount`), 0).catch(() => {});
  };
  const sent = () => draw(false);
  addEventListener("esar-sent", sent);
  document.addEventListener("visibilitychange", markSeen);
  state.subs.push(() => { removeEventListener("esar-sent", sent); document.removeEventListener("visibilitychange", markSeen); });

  async function send(msg, preview, file, kind) {
    const quoted = replying;
    stopReply();
    await deliver(other, quoted ? { ...msg, replyTo: quoted } : msg, preview, file, kind);
  }

  const input = h("input", { placeholder: t("typemsg"), dir: "auto", maxlength: 4000 });
  const sendPicked = async files => {
    for (const f of files) {
      const video = f.type.startsWith("video");
      try {
        if (video) { const i = await videoInfo(f); if (i.duration > 90.5 || f.size > 100 * 1048576) { toast(t("e_video")); continue; } }
        await send({ type: video ? "video" : "image", mediaUrl: "" }, video ? "Video" : "Photo", f, video ? "video" : "image");
      } catch (e) { fail(e); }
    }
  };
  const lens = h("input", { type: "file", accept: "image/*,video/*", capture: "environment", hidden: true, onchange: () => { sendPicked([...lens.files]); lens.value = ""; } });
  const camBtn = h("button", { type: "button", class: "icon camb", "aria-label": str("Camera"), onclick: () => lens.click() }, ic("camera"));
  const attach = h("button", { type: "button", class: "icon", "aria-label": t("photo"), onclick: async () => sendPicked(await pick("image/*,video/*", true)) }, ic("clip"));

  const stickers = stickerPanel(url => send({ type: "image", sticker: true, mediaUrl: url }, "Sticker"));
  const stickerBtn = h("button", { type: "button", class: "icon", "aria-label": str("Stickers"), onclick: () => { input.blur(); stickers.toggle(); } }, ic("smile"));
  input.addEventListener("focus", () => stickers.panel.hidden = true);

  /* tell the other side that I am typing or recording, only in a chat that already exists */
  const mine = R(`chats/${other}/${id}/typing`);
  let told = 0, telling = "", quiet, hold;
  const tell = kind => {
    if (!rows.length) return;
    clearTimeout(quiet);
    if (!kind) { clearInterval(hold); if (telling) set(mine, null).catch(() => {}); telling = ""; told = 0; return; }
    if (kind !== telling || Date.now() - told > 2500) {
      if (!telling) onDisconnect(mine).remove().catch?.(() => {});
      telling = kind; told = Date.now();
      set(mine, { kind, at: told }).catch(() => {});
    }
    if (kind === "typing") quiet = setTimeout(() => tell(""), 4000);
  };
  input.addEventListener("input", () => tell(input.value.trim() ? "typing" : ""));
  const recordingNow = on => { clearInterval(hold); if (!on) return tell(""); tell("recording"); hold = setInterval(() => tell("recording"), 3000); };
  state.subs.push(() => tell(""));

  const sendBtn = h("button", { class: "icon send", "aria-label": t("send") }, ic("plane"));
  let mic;
  pane.append(h("header", {}, h("a", { class: "icon back", href: "#/messages", "aria-label": "back" }, ic("back")), pic, h("div", { class: "grow" }, name, state_), callBtn(true, "Video call", "video"), callBtn(false, "Voice call", "phone"), tbtn), log, suggest, replyBar, stickers.panel,
    h("form", { class: "cform", onsubmit: e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      tell("");
      mic.swap();
      send({ type: "text", text }, text).catch(err => { input.value = text; mic.swap(); fail(err); });
    } }, h("div", { class: "pill" }, stickerBtn, input, attach, camBtn, lens), sendBtn));
  mic = recorder(pane.querySelector(".cform"), input, sendBtn, (file, ms) =>
    send({ type: "voice", mediaUrl: "", duration: ms }, "Voice message", file, "video").catch(fail), recordingNow);
  state.subs.push(() => { mic.cancel(); stopPlaying(); });

  let presence = {}, busy = null, fade;
  const showPresence = () => {
    state_.classList.toggle("busy", !!doing(busy));
    if (doing(busy)) return state_.textContent = doing(busy);
    const live = isOnline(presence.on), at = Number(presence.last) || 0;
    state_.classList.toggle("live", live);
    state_.textContent = live ? str("Online")
      : !at ? "" : `${str("Last seen")} ${[str("Today"), str("Yesterday")].includes(dayName(at)) ? dayName(at).toLowerCase() : dayName(at)}, ${clockTime(at)}`;
  };
  state.subs.push(onValue(R(`chats/${uid()}/${id}/typing`), x => {
    busy = x.val(); clearTimeout(fade); showPresence();
    if (busy) fade = setTimeout(() => { busy = null; showPresence(); }, 8000);
  }, () => {}));
  const again = setInterval(showPresence, 20000);
  state.subs.push(() => clearInterval(again));
  state.subs.push(onValue(R(`users/${other}/presence`), x => { presence = x.val() || {}; showPresence(); }, () => {}));
  state.subs.push(onValue(query(R(base), orderByChild("time"), limitToLast(200)), s => {
    const before = rows.at(-1)?.key, first = !rows.length;
    rows = []; s.forEach(m => { const v = m.val(); if (!v.deletedFor?.[uid()]) rows.push({ ...v, key: m.key }); });
    draw(first || rows.at(-1)?.key !== before);
    markSeen();
  }, fail));
}
