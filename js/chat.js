import { R, set, push, update, onValue, runTransaction, query, orderByChild, limitToLast } from "./fb.js";
import { h, safe, fail, toast, user, nameOf, photoOf, avatar, ago, pick, upload, videoInfo, notify, state, uid } from "./ui.js";
import { t } from "./i18n.js";
import { tr } from "./translate.js";
import { lightbox } from "./posts.js";

const chatId = (a, b) => a < b ? `${a}_${b}` : `${b}_${a}`;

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
  let translate = false, rows = [];
  const tbtn = h("button", { class: "chip", onclick: () => { translate = !translate; tbtn.classList.toggle("on", translate); draw(); } }, "🌐 " + t("translate"));
  const log = h("div", { class: "log" });

  const bubble = m => {
    const mine = m.senderId === uid(), url = safe(m.mediaUrl);
    let body;
    if (m.uploadStatus === "uploading") body = h("em", {}, t("uploading"));
    else if (m.type === "image" && url) body = h("img", { src: url, alt: "", onclick: () => lightbox(url) });
    else if (m.type === "video" && url) body = h("video", { src: url, controls: true, preload: "metadata", playsinline: true });
    else if (m.type === "voice" && url) body = h("audio", { src: url, controls: true, preload: "none" });
    else body = translate && !mine ? tr(m.text || "") : h("div", { class: "txt", dir: "auto" }, m.text || "⚠");
    return h("div", { class: "msg" + (mine ? " mine" : "") }, h("div", { class: "bubble" }, body), h("small", { class: "muted" }, ago(m.time)));
  };
  function draw() { log.replaceChildren(...rows.map(bubble)); log.scrollTop = log.scrollHeight; }

  const summary = (owner, peer, last, time, unread) => {
    const path = `chats/${owner}/${id}`;
    update(R(path), { otherUser: peer, lastMessage: last, time }).catch(fail);
    if (unread) runTransaction(R(path + "/unreadCount"), n => (Number(n) || 0) + 1).catch(() => {});
  };
  async function send(msg, preview, file, kind) {
    const node = push(R(base)), time = Date.now();
    const m = { senderId: uid(), time, uploadStatus: file ? "uploading" : "sent", ...msg };
    await set(node, m);
    if (file) {
      try {
        const url = (await upload(file, kind)).secure_url;
        /* older app versions have no video bubble, so the link is kept as text too */
        await update(node, { mediaUrl: url, uploadStatus: "sent", ...(msg.type === "video" ? { text: url } : {}) });
      } catch (e) { await update(node, { uploadStatus: "failed" }); throw e; }
    }
    summary(uid(), other, preview, time, false);
    summary(other, uid(), preview, time, true);
    notify(other, { type: "conversation", conversationId: id, preview, message: `${nameOf(state.me)} sent you a message` });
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

  pane.append(h("header", {}, h("a", { class: "icon back", href: "#/messages", "aria-label": "back" }, "‹"), pic, h("div", { class: "grow" }, name), tbtn), log,
    h("form", { class: "cform", onsubmit: e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      send({ type: "text", text }, text).catch(err => { input.value = text; fail(err); });
    } }, attach, input, h("button", { class: "icon send", "aria-label": t("send") }, "➤")));

  state.subs.push(onValue(query(R(base), orderByChild("time"), limitToLast(200)), s => {
    rows = []; s.forEach(m => { rows.push(m.val()); });
    draw();
    if (rows.some(m => m.senderId === other)) set(R(`chats/${uid()}/${id}/unreadCount`), 0).catch(() => {});
  }, fail));
}
