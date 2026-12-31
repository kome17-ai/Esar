/* Esar Live: the same "esarLives" records and LiveKit rooms as the Android app. */
import { auth, R, get, set, update, onValue, query, orderByChild, equalTo } from "./fb.js";
import { onDisconnect } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { h, safe, toast, fail, user, nameOf, photoOf, avatar, state, uid, ic } from "./ui.js";
import { w, s } from "./words.js";
import { LIVEKIT_URL, loadSdk } from "./calls.js";
import { fxRoom, fxSheet } from "./fx.js";
import { giftSheet, showGift, giftName } from "./wallet.js";

const TOKEN_URL = "https://esar-notify-server.onrender.com/livekit/token";
const MAX_AGE = 12 * 3600 * 1000;
const EMOJI = ["❤️", "🔥", "😂", "👏"];
const short = n => n >= 1000 ? (n / 1000).toFixed(1) + "K" : String(n || 0);
const handle = (u, fallback) => "@" + String(u?.username || fallback || "esar").replace(/[@\s]/g, "").toLowerCase();
const running = d => d && d.status === "live" && (!d.createdAt || Date.now() - d.createdAt < MAX_AGE);

async function liveToken(liveId) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 40000);
  try {
    const r = await fetch(TOKEN_URL, { method: "POST", signal: stop.signal, headers: { "content-type": "text/plain" },
      body: JSON.stringify({ idToken: await auth.currentUser.getIdToken(), liveId }) });
    if (!r.ok) throw new Error("token " + r.status);
    return (await r.json()).token;
  } finally { clearTimeout(timer); }
}

/* ---------- who is live now ---------- */
export function liveList() {
  const grid = h("div", { class: "lgrid" }), count = h("p", {}, s("Loading…"));
  const go = h("button", { type: "button", class: "golive", onclick: goLiveSheet }, ic("video"), w("Go live"));
  state.subs.push(onValue(query(R("esarLives"), orderByChild("status"), equalTo("live")), snap => {
    const list = [];
    snap.forEach(c => { const d = c.val(); if (running(d) && (d.hostUid || d.channelId)) list.push({ ...d, id: c.key }); });
    list.sort((a, b) => (b.viewerCount || 0) - (a.viewerCount || 0) || (b.createdAt || 0) - (a.createdAt || 0));
    count.textContent = !list.length ? s("No one live yet") : list.length + " " + s("live now");
    grid.replaceChildren(...(list.length ? list.map((x, i) => {
      const host = x.hostUid || x.channelId;
      const pic = h("span", { class: "lpic" }, avatar(x.hostPhoto || x.channelAvatar, x.hostName || "E", 76));
      const at = h("small", {}, handle(null, x.hostUsername || x.hostName));
      user(host).then(u => { at.textContent = handle(u, nameOf(u)); pic.replaceChildren(avatar(photoOf(u), nameOf(u), 76)); });
      return h("a", { class: "lcard c" + i % 4, href: "#/live/" + x.id },
        h("span", { class: "lbadge" }, "● LIVE"), h("span", { class: "leyes" }, ic("eye"), short(x.viewerCount)),
        pic, h("b", { dir: "auto" }, x.title || "Esar Live"), at);
    }) : [h("p", { class: "lempty" }, w("Be the first. Tap Go live and your followers will see you here."))]));
  }, e => { count.textContent = s("Couldn't load lives"); fail(e); }));
  return h("div", { class: "lives" },
    h("header", {}, h("a", { class: "lback", href: "#/", "aria-label": "back" }, ic("back")), h("div", {}, h("h1", {}, "Esar Live"), count)),
    grid, go);
}

function goLiveSheet() {
  const input = h("input", { placeholder: s("What is your live about?"), maxlength: 80, dir: "auto" });
  const chips = h("div", { class: "lchips" }, ["Chatting", "Football talk", "Q&A", "Music", "Just hanging out"]
    .map(c => h("button", { type: "button", onclick: () => input.value = s(c) }, w(c))));
  const start = h("button", { type: "button", class: "golive wide" }, w("Start live"));
  const veil = h("div", { class: "veil", onclick: e => { if (e.target === veil) close(); } },
    h("div", { class: "sheet" }, h("h3", {}, w("Go live")), input, chips, start));
  const close = () => { veil.remove(); removeEventListener("hashchange", close); };
  addEventListener("hashchange", close);
  document.body.append(veil);
  start.onclick = async () => {
    start.disabled = true;
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      media.getTracks().forEach(t => t.stop());
    } catch { start.disabled = false; return toast(s("Allow the camera and microphone to go live")); }
    try {
      const me = uid(), u = await user(me);
      /* close any live of mine that was left open */
      const old = await get(query(R("esarLives"), orderByChild("hostUid"), equalTo(me)));
      const ended = [];
      old.forEach(c => { if (c.val().hostUid === me && c.val().status === "live") ended.push(update(R("esarLives/" + c.key), { status: "ended", endedAt: Date.now() })); });
      await Promise.all(ended);
      const id = [...crypto.getRandomValues(new Uint8Array(6))].map(n => n.toString(16).padStart(2, "0")).join("");
      await set(R("esarLives/" + id), { liveId: id, hostUid: me, channelId: me, hostName: nameOf(u), hostUsername: u?.username || "", hostPhoto: photoOf(u) || "",
        title: input.value.trim() || "Esar Live", status: "live", createdAt: Date.now(),
        totalViews: 0, peakViewers: 0, viewerCount: 1, totalComments: 0, totalReactions: 0, totalGifts: 0, totalCoins: 0 });
      close();
      location.hash = "#/live/" + id;
    } catch (e) { start.disabled = false; fail(e); }
  };
}

/* ---------- inside a live ---------- */
export function liveRoom(id) {
  const stage = h("div", { class: "stage" }), floats = h("div", { class: "floats" }), comments = h("div", { class: "lcomments" });
  const status = h("p", { class: "lstatus" }, s("Connecting…")), viewers = h("span", { class: "leyes" }, ic("eye"), "1");
  const requests = h("div", { class: "requests" }), tools = h("div", { class: "ltools" });
  const hostName = h("b", {}, ""), title = h("small", {}, "");
  const ask = h("button", { type: "button", class: "ask", hidden: true }, w("Ask to join"));
  const hear = h("button", { type: "button", class: "hear", hidden: true }, ic("volume"), w("Tap for sound"));
  const input = h("input", { placeholder: s("Say something…"), dir: "auto", maxlength: 300 });
  const gifting = h("button", { type: "button", class: "giftbtn", hidden: true, "aria-label": s("Send a gift"), onclick: () => giftSheet({ liveId: id }, box) }, ic("gift"));
  const box = h("div", { class: "liveroom" }, stage, floats, comments,
    h("header", {}, h("div", { class: "grow" }, hostName, title), h("span", { class: "lbadge" }, "LIVE"), viewers,
      h("button", { type: "button", class: "lclose", "aria-label": "close", onclick: () => leave() }, ic("close"))),
    status, ask, hear, requests,
    h("div", { class: "lreacts" }, tools, EMOJI.map(e => h("button", { type: "button", "aria-label": e, onclick: () => react(e) }, e)), gifting),
    h("form", { class: "lsay", onsubmit: e => { e.preventDefault(); say(); } }, input, h("button", { "aria-label": s("Send") }, ic("plane"))));

  let room = null, host = false, me = null, myName = "Guest", gone = false, asked = false, onStage = false, over = false;
  const stats = { totalReactions: 0, totalComments: 0, totalViews: 1, peakViewers: 1, viewerCount: 1 };
  const tiles = new Map(), pending = new Map(), offs = [];
  let saveTimer = null, fx = null;

  /* only the host writes the numbers, at most once a second */
  const save = () => { if (host && !over && !saveTimer) saveTimer = setTimeout(() => { saveTimer = null; if (!over) update(R("esarLives/" + id), stats).catch(() => {}); }, 1000); };

  const float = emoji => {
    for (let i = 0; i < 6; i++) {
      const el = h("span", { style: `right:${10 + Math.random() * 60}px;animation-delay:${i * 90}ms` }, emoji);
      floats.append(el);
      setTimeout(() => el.remove(), 3600);
    }
  };
  const comment = (name, text) => {
    comments.append(h("p", { dir: "auto" }, h("b", {}, name), text));
    while (comments.children.length > 40) comments.firstChild.remove();
  };
  const send = (data, reliable) => room?.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(data)), { reliable }).catch?.(() => {});
  function react(emoji) { if (!room) return; stats.totalReactions++; float(emoji); send({ type: "reaction", emoji }, false); save(); }
  function say() {
    const text = input.value.trim();
    if (!text || !room) return;
    input.value = ""; stats.totalComments++;
    comment(myName, text); send({ type: "comment", name: myName, text }, true); save();
  }

  const layout = () => stage.style.setProperty("--cols", tiles.size < 3 ? 1 : Math.ceil(Math.sqrt(tiles.size)));
  const drop = key => { tiles.get(key)?.remove(); tiles.delete(key); layout(); };
  const tile = (key, name, track, local) => {
    let el = tiles.get(key);
    if (!el) {
      el = h("div", { class: "vtile" }, h("video", { autoplay: true, playsinline: true }), h("span", {}, name));
      tiles.set(key, el); stage.append(el);
    }
    const video = el.firstChild;
    video.muted = true; /* the sound plays through its own element */
    video.classList.toggle("mirror", !!local);
    track.attach(video);
    layout();
  };

  const drawRequests = () => requests.replaceChildren(...[...pending].map(([who, name]) => h("div", {}, h("b", {}, name), h("small", {}, w("wants to join")),
    h("button", { type: "button", class: "yes", onclick: () => decide(who, true) }, w("Accept")),
    h("button", { type: "button", onclick: () => decide(who, false) }, w("Decline")))));
  const decide = (who, accept) => { send({ type: "joinDecision", id: who, accept }, true); pending.delete(who); drawRequests(); };

  async function goOnStage() {
    const lp = room.localParticipant, LK = window.LivekitClient;
    try {
      await lp.setMicrophoneEnabled(true);
      await lp.setCameraEnabled(true);
    } catch { toast(s("Allow the camera and microphone to go live")); return false; }
    onStage = true; ask.hidden = true;
    const camera = () => lp.getTrackPublication(LK.Track.Source.Camera)?.videoTrack;
    let muted = false, camOff = false, front = true;
    /* with effects on, my tile shows the drawn picture instead of the plain camera */
    const show = () => {
      if (camOff) return;
      if (!fx?.video) { const t = camera(); if (t) tile("local", myName + " (" + s("You") + ")", t, front); return; }
      let el = tiles.get("local");
      if (el?.firstChild !== fx.video.view) {
        drop("local");
        el = h("div", { class: "vtile" }, fx.video.view, h("span", {}, myName + " (" + s("You") + ")"));
        tiles.set("local", el); stage.append(el); layout();
      }
    };
    fx?.stop();
    fx = fxRoom(() => room, { front: () => front, onVideo: () => { drop("local"); show(); } });
    const tool = (icon, label, fn) => h("button", { type: "button", "aria-label": label, onclick: fn }, ic(icon));
    const mic = tool("micro", "mute", async () => { muted = !muted; mic.replaceChildren(ic(muted ? "mute" : "micro")); await fx.mute(muted).catch(() => {}); });
    const cam = tool("video", "camera", async () => { camOff = !camOff; cam.replaceChildren(ic(camOff ? "videooff" : "video")); await fx.cameraOn(!camOff).catch(() => {}); if (camOff) drop("local"); else show(); });
    const flip = tool("flip", "switch camera", async () => {
      front = !front;
      await (fx.video ? fx.video.flip() : camera()?.restartTrack({ facingMode: front ? "user" : "environment" }))?.catch(() => { front = !front; });
      show();
    });
    const magic = tool("fxwand", "effects", () => fxSheet(fx, { host: box }));
    tools.replaceChildren(magic, mic, cam, flip);
    show();
    return true;
  }

  function count() {
    if (!room) return;
    stats.viewerCount = 1 + room.remoteParticipants.size;
    stats.peakViewers = Math.max(stats.peakViewers, stats.viewerCount);
    viewers.lastChild.textContent = short(stats.viewerCount);
    save();
  }

  function shut() {
    clearTimeout(saveTimer);
    offs.splice(0).forEach(off => off());
    fx?.stop(); fx = null;
    room?.disconnect(); room = null;
  }
  function finished() {
    over = true; shut();
    const row = (label, n) => h("div", {}, w(label), h("b", {}, short(n)));
    box.replaceChildren(h("div", { class: "lended" }, h("h2", {}, w("Live ended")),
      host ? [row("Total views", stats.totalViews), row("Peak viewers", stats.peakViewers), row("Reactions", stats.totalReactions), row("Comments", stats.totalComments)]
        : h("p", {}, w("This live has ended")),
      h("a", { class: "golive", href: "#/live" }, w("Done"))));
  }
  const endRecord = () => update(R("esarLives/" + id), { ...stats, status: "ended", endedAt: Date.now() }).catch(() => {});
  function leave() {
    if (host && !over) {
      if (!confirm(s("End your live?"))) return;
      endRecord(); return finished();
    }
    location.hash = "#/live";
  }
  const closing = () => { if (host && !over) { over = true; endRecord(); } };
  addEventListener("pagehide", closing);
  state.subs.push(() => { gone = true; closing(); removeEventListener("pagehide", closing); shut(); });

  (async () => {
    const data = (await get(R("esarLives/" + id))).val();
    if (gone) return;
    if (!running(data)) return finished();
    host = data.hostUid === uid();
    me = await user(uid());
    myName = nameOf(me);
    hostName.textContent = data.hostName || "Esar"; title.textContent = data.title || "";
    user(data.hostUid || data.channelId).then(u => hostName.textContent = nameOf(u));
    await loadSdk();
    const token = await liveToken(id);
    if (gone) return;
    const LK = window.LivekitClient, r = new LK.Room({ adaptiveStream: true, dynacast: true });
    r.on(LK.RoomEvent.TrackSubscribed, (track, pub, p) => {
      if (track.kind === "video") tile(p.identity, p.name || "Guest", track, false);
      else box.append(track.attach());
    });
    r.on(LK.RoomEvent.TrackUnsubscribed, (track, pub, p) => { track.detach().forEach(el => { if (el.tagName === "AUDIO") el.remove(); }); if (track.kind === "video") drop(p.identity); });
    r.on(LK.RoomEvent.TrackMuted, (pub, p) => { if (pub.kind === "video" && p !== r.localParticipant) tiles.get(p.identity)?.classList.add("off"); });
    r.on(LK.RoomEvent.TrackUnmuted, (pub, p) => tiles.get(p.identity)?.classList.remove("off"));
    r.on(LK.RoomEvent.ParticipantConnected, () => { stats.totalViews++; count(); });
    r.on(LK.RoomEvent.ParticipantDisconnected, p => { drop(p.identity); pending.delete(p.identity); drawRequests(); count(); });
    r.on(LK.RoomEvent.AudioPlaybackStatusChanged, () => hear.hidden = r.canPlaybackAudio);
    r.on(LK.RoomEvent.Disconnected, () => { status.hidden = false; status.textContent = s("Connection lost"); });
    r.on(LK.RoomEvent.DataReceived, (payload, from) => {
      let m; try { m = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
      if (m.type === "reaction") { stats.totalReactions++; float(String(m.emoji).slice(0, 4)); save(); }
      else if (m.type === "comment") { stats.totalComments++; comment(String(from?.name || m.name || "Guest").slice(0, 60), String(m.text || "").slice(0, 300)); save(); }
      else if (m.type === "joinRequest" && host && from) { pending.set(from.identity, String(from.name || m.name || "Guest").slice(0, 60)); drawRequests(); }
      else if (m.type === "joinDecision" && asked && m.id === r.localParticipant.identity) {
        asked = false;
        if (m.accept) { status.hidden = true; goOnStage(); }
        else { status.textContent = s("Request declined"); ask.hidden = false; }
      }
    });
    await r.connect(LIVEKIT_URL, token);
    if (gone) return r.disconnect();
    room = r;
    stats.totalViews = 1 + r.remoteParticipants.size;
    hear.hidden = r.canPlaybackAudio !== false;
    hear.onclick = () => r.startAudio().then(() => hear.hidden = true).catch(() => {});
    ask.onclick = () => {
      asked = true; ask.hidden = true; status.hidden = false; status.textContent = s("Waiting for host…");
      send({ type: "joinRequest", id: r.localParticipant.identity, name: myName }, true);
    };
    if (host) {
      /* if the phone or tab dies, the live is closed for everyone */
      const lost = onDisconnect(R(`esarLives/${id}/status`));
      lost.set("ended").catch(() => {});
      offs.push(() => lost.cancel().catch(() => {}));
      if (!await goOnStage()) { endRecord(); return finished(); }
      status.textContent = s("You are live");
      setTimeout(() => status.hidden = true, 3000);
    } else {
      status.hidden = true; ask.hidden = onStage;
    }
    count();
    gifting.hidden = host;
    /* gifts are written by the server, so what shows here was really paid for */
    let shown = null;
    offs.push(onValue(R("liveGifts/" + id), x => {
      const all = Object.entries(x.val() || {}).sort((a, b) => a[1].time - b[1].time);
      if (shown) all.filter(([k]) => !shown.has(k)).slice(-5).forEach(([, g]) => { showGift(box, g); comment(String(g.name).slice(0, 60), s("sent") + " " + giftName(g.gift)); });
      shown = new Set(all.map(([k]) => k));
    }, () => {}));
    offs.push(onValue(R(`esarLives/${id}/status`), x => { if (x.val() && x.val() !== "live") finished(); }));
  })().catch(e => {
    console.error(e);
    if (gone) return;
    status.textContent = s("The live could not start");
    if (host) endRecord();
  });

  return box;
}
