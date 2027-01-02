/* Voice and video calls. They use the same "calls" records and LiveKit rooms as the Android app. */
import { auth, R, get, set, push, update, remove, onValue, query, orderByChild, equalTo, limitToLast } from "./fb.js";
import { copyPhoto, h, toast, user, nameOf, photoOf, avatar, notify, state, uid, ic } from "./ui.js";
import { w, s } from "./words.js";
import { fxRoom, fxSheet } from "./fx.js";

/* the phone's clock may be wrong, so ringing is timed by the database's clock */
let skew = 0, watching = false;
const serverNow = () => Date.now() + skew;

export const LIVEKIT_URL = "wss://esarlive-4kuk3n9u.livekit.cloud";
const TOKEN_URL = "https://esar-notify-server.onrender.com/livekit/token";
const SDK = "https://cdn.jsdelivr.net/npm/livekit-client@2.22.0/dist/livekit-client.umd.min.js";

let call = null;

export const loadSdk = () => window.LivekitClient ? Promise.resolve() : new Promise((ok, no) => {
  const el = h("script", { src: SDK });
  el.onload = ok;
  el.onerror = () => { el.remove(); no(new Error("sdk")); };
  document.head.append(el);
});

async function getToken(callId) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 40000);
  try {
    const r = await fetch(TOKEN_URL, { method: "POST", signal: stop.signal, headers: { "content-type": "text/plain" },
      body: JSON.stringify({ idToken: await auth.currentUser.getIdToken(), callId }) });
    if (!r.ok) throw new Error("token " + r.status);
    return (await r.json()).token;
  } finally { clearTimeout(timer); }
}

/* ask for the microphone (and camera) before ringing or answering */
async function allowed(video) {
  try {
    const m = await navigator.mediaDevices.getUserMedia({ audio: true, video });
    m.getTracks().forEach(t => t.stop());
    return true;
  } catch { toast(s(video ? "Allow the camera and microphone to call" : "Allow the microphone to call")); return false; }
}

function ring() {
  let ctx, timer;
  try {
    ctx = new AudioContext();
    const beep = () => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 520; g.gain.value = .08;
      o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + .7);
      navigator.vibrate?.(500);
    };
    beep(); timer = setInterval(beep, 1800);
  } catch {}
  return () => { clearInterval(timer); ctx?.close().catch(() => {}); };
}

function screen(c) {
  Object.assign(c, { muted: false, camOn: c.video, front: true, sharing: false, live: false, out: 0, videos: [] });
  c.remote = h("div", { class: "remote" });
  c.local = h("div", { class: "local" });
  c.status = h("p", {});
  c.bar = h("div", { class: "callbar" });
  c.title = h("h2", {}, c.name);
  c.face = h("div", { class: "face" }, avatar(c.photo, c.name, 190));
  const small = h("button", { type: "button", class: "cmin", "aria-label": s("Minimise"), onclick: e => { e.stopPropagation(); c.el.classList.add("mini"); } }, ic("shrink"));
  c.head = h("div", { class: "chead" }, small, c.title, c.status, h("small", {}, "Esar · ", w(c.video ? "Video call" : "Voice call")));
  c.el = h("div", { class: "callscreen", onclick: () => c.el.classList.remove("mini") }, c.remote, c.head, c.face, c.local, c.bar);
  document.body.append(c.el);
}
const round = (label, icon, fn, cls = "") => h("button", { type: "button", class: "cbtn " + cls, "aria-label": label, onclick: fn }, ic(icon));
const named = (text, button, cls = "") => h("span", { class: "named " + cls }, button, h("small", {}, w(text)));

const camera = c => c.room?.localParticipant.getTrackPublication(window.LivekitClient.Track.Source.Camera)?.videoTrack;
function showSelf(c) {
  if (c.fx?.video) {
    c.local.hidden = !c.camOn;
    if (c.local.firstChild !== c.fx.video.view) c.local.replaceChildren(c.fx.video.view);
    return;
  }
  const t = c.camOn && camera(c);
  c.local.hidden = !t;
  if (!t) return;
  const el = t.attach(); el.muted = true; el.playsInline = true; el.classList.toggle("back", !c.front);
  c.local.replaceChildren(el);
}

/* the newest picture from the other side fills the screen */
function showRemote(c) {
  const track = c.videos.filter(t => !t.isMuted).at(-1);
  c.el.classList.toggle("seeing", !!track);
  if (!track) return c.remote.replaceChildren();
  const el = track.attach(); el.playsInline = true;
  c.remote.replaceChildren(el);
}

/* a phone browser usually picks the speaker itself; a computer lets the page choose */
async function speaker(c) {
  const outs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "audiooutput");
  if (outs.length < 2 || !c.room?.switchActiveDevice || !("setSinkId" in HTMLMediaElement.prototype)) return toast(s("Your browser chooses the speaker on this phone"));
  c.out = (c.out + 1) % outs.length;
  await c.room.switchActiveDevice("audiooutput", outs[c.out].deviceId);
  toast(outs[c.out].label || s("Speaker"));
}

/* Speaker, Video, Mute, Flip, Share, End: drawn from the call's state */
function controls(c) {
  if (c.done) return;
  const me = () => c.room.localParticipant;
  const button = (text, label, icon, fn, on, ready = true, cls = "") => {
    const b = round(label, icon, () => Promise.resolve(fn()).catch(e => { console.error(e); toast(s("That is not available on this device")); }).then(() => controls(c)), on ? "off" : "");
    b.disabled = !ready;
    return named(text, b, cls);
  };
  c.bar.replaceChildren(
    button("Speaker", "speaker", "volume", () => speaker(c), false, c.live),
    button("Video", "camera", c.camOn ? "video" : "videooff", async () => { const on = !c.camOn; await c.fx.cameraOn(on); c.camOn = on; showSelf(c); }, c.video ? !c.camOn : c.camOn, c.live),
    button("Mute", "mute", c.muted ? "mute" : "micro", async () => { c.muted = !c.muted; if (c.room) await c.fx.mute(c.muted); }, c.muted),
    button("Flip", "switch camera", "flip", async () => {
      c.front = !c.front;
      if (c.fx.video) await c.fx.video.flip(); else await camera(c)?.restartTrack({ facingMode: c.front ? "user" : "environment" });
      showSelf(c);
    }, false, c.live && c.camOn),
    button("Share", "share screen", "screen", async () => { const on = !c.sharing; await me().setScreenShareEnabled(on); c.sharing = on; }, c.sharing, c.live, "share"),
    button(c.video ? "Effects" : "Voice", "effects", "fxwand", () => fxSheet(c.fx, { video: c.video || c.camOn, host: c.el }), false, c.live, "fxbtn"),
    named("End", round("end call", "hang", () => hangUp(c, c.caller && !c.room ? "cancelled" : "ended"), "red")));
}

function finish(c, message) {
  if (c.done) return;
  c.done = true;
  clearTimeout(c.timer); clearInterval(c.clock); c.quiet?.(); c.off?.();
  clearTimeout(c.gone); c.offApp?.(); c.wake?.release().catch(() => {});
  c.fx?.stop();
  c.room?.disconnect();
  c.el.remove();
  if (call === c) call = null;
  if (message) toast(s(message));
}

/* this side ends the call and tells the other side */
function hangUp(c, status) {
  if (c.done) return;
  update(R("calls/" + c.id), { status, endedAt: Date.now() }).catch(() => {});
  if (status === "ended") set(R(`esarCalls/${c.id}/status`), "ended").catch(() => {});
  if (status === "cancelled" && c.caller) missed(c);
  finish(c);
}

function note(c, type, message) {
  notify(c.other, { type, message, callId: c.id, callerId: uid(), callerName: nameOf(state.me) });
}
const missed = c => note(c, "missed_call", `Missed ${c.video ? "video" : "audio"} call from ${nameOf(state.me)}`);

async function join(c, token) {
  await loadSdk();
  if (c.done) return;
  const LK = window.LivekitClient, room = c.room = new LK.Room({ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: true,
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    publishDefaults: { red: true, dtx: true } });
  const answered = () => {
    clearTimeout(c.gone);
    if (c.done) return;
    clearTimeout(c.timer);
    c.el.classList.add("talking");
    if (c.clock) return;
    const from = Date.now();
    const tick = () => { if (c.weak) return; const n = Math.floor((Date.now() - from) / 1000); c.status.textContent = `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
    tick(); c.clock = setInterval(tick, 1000);
  };
  const weak = on => { c.weak = on; if (on) c.status.textContent = s("Reconnecting…"); };
  c.fx ||= fxRoom(() => c.room, { front: () => c.front, onVideo: () => showSelf(c) });
  room.on(LK.RoomEvent.TrackSubscribed, track => {
    if (track.kind === "video") { c.videos.push(track); showRemote(c); }
    else c.el.append(track.attach());
  });
  room.on(LK.RoomEvent.TrackUnsubscribed, track => { track.detach().forEach(el => el.remove()); c.videos = c.videos.filter(t => t !== track); showRemote(c); });
  room.on(LK.RoomEvent.TrackMuted, () => showRemote(c));
  room.on(LK.RoomEvent.TrackUnmuted, () => showRemote(c));
  room.on(LK.RoomEvent.ParticipantConnected, () => { weak(false); answered(); });
  /* a weak network drops people for a moment: wait for them before ending the call */
  room.on(LK.RoomEvent.ParticipantDisconnected, () => {
    weak(true); clearTimeout(c.gone);
    c.gone = setTimeout(() => hangUp(c, "ended"), 25000);
  });
  room.on(LK.RoomEvent.Reconnecting, () => weak(true));
  room.on(LK.RoomEvent.Reconnected, () => weak(false));
  room.on(LK.RoomEvent.AudioPlaybackStatusChanged, () => hearing(c, room));
  room.on(LK.RoomEvent.Disconnected, () => {
    if (c.done || c.room !== room) return;
    if ((c.retries = (c.retries || 0) + 1) > 3) { hangUp(c, "ended"); return toast(s("The connection was lost")); }
    weak(true); c.videos = []; showRemote(c); c.el.querySelectorAll(":scope > audio").forEach(a => a.remove());
    c.fx?.stop(); c.fx = null;
    setTimeout(async () => {
      if (c.done) return;
      try { await join(c, await getToken(c.id)); c.weak = false; }
      catch (e) { console.error(e); hangUp(c, "ended"); toast(s("The connection was lost")); }
    }, 2000);
  });
  c.status.textContent = s("Connecting…");
  await room.connect(LIVEKIT_URL, token);
  if (c.done) return room.disconnect();
  await room.localParticipant.setMicrophoneEnabled(!c.muted);
  if (c.camOn) await room.localParticipant.setCameraEnabled(true);
  if (c.done) return room.disconnect();
  room.startAudio().catch(() => {});
  hearing(c, room);
  c.live = true;
  showSelf(c);
  controls(c);
  navigator.wakeLock?.request("screen").then(l => c.done ? l.release() : c.wake = l).catch(() => {});
  /* the Android app says it hung up here */
  c.offApp ||= onValue(R(`esarCalls/${c.id}/status`), x => { if (x.val() === "ended") finish(c, "Call ended"); }, () => {});
  if (room.remoteParticipants.size) { c.weak = false; answered(); }
  else {
    c.status.textContent = s("Waiting for the other person…");
    clearTimeout(c.timer); c.timer = setTimeout(() => hangUp(c, "ended"), 60000);
  }
}

/* some phones block sound until the screen is touched */
function hearing(c, room) {
  c.el.querySelector(".hear")?.remove();
  if (room.canPlaybackAudio !== false) return;
  const b = h("button", { type: "button", class: "hear", onclick: () => room.startAudio().then(() => b.remove()).catch(() => {}) }, ic("volume"), w("Tap for sound"));
  c.el.append(b);
}

const failed = (c, e) => { console.error(e); if (!c.done) { hangUp(c, c.caller ? "cancelled" : "ended"); toast(s("The call could not connect")); } };

export async function startCall(other, video) {
  if (call) return;
  const hold = call = { id: null };
  if (!await allowed(video)) { call = null; return; }
  const u = await user(other), me = await user(uid()), node = push(R("calls"));
  if (call !== hold) return;
  const c = call = { id: node.key, other, video, caller: true, name: nameOf(u), photo: photoOf(u) };
  screen(c);
  c.status.textContent = s("Calling…");
  controls(c);
  let token;
  try {
    await set(node, { callId: c.id, callerId: uid(), callerName: nameOf(state.me), callerPhoto: copyPhoto(me),
      receiverId: other, receiverName: c.name, receiverPhoto: copyPhoto(u), type: video ? "video" : "audio", roomName: c.id, status: "preparing", time: serverNow() });
    token = await getToken(c.id);
    if (c.done) return;
    await update(node, { status: "ringing", time: serverNow() });
  } catch (e) {
    console.error(e);
    remove(node).catch(() => {});
    return finish(c, "Calls are not available right now");
  }
  note(c, video ? "video_call" : "audio_call", video ? "Incoming video call" : "Incoming audio call");
  c.timer = setTimeout(() => hangUp(c, "cancelled"), 45000);
  let joining = false;
  c.off = onValue(R("calls/" + c.id + "/status"), x => {
    const st = x.val();
    if (st === "accepted" && !joining) { joining = true; clearTimeout(c.timer); join(c, token).catch(e => failed(c, e)); }
    else if (st === "rejected") finish(c, "Call declined");
    else if (st === "cancelled" || st === "ended") finish(c, "Call ended");
  });
}

function incoming(id, d) {
  const c = call = { id, other: d.callerId, video: d.type === "video", caller: false, name: d.callerName || "Esar", photo: d.callerPhoto || "" };
  screen(c);
  user(d.callerId).then(u => { c.name = nameOf(u); c.title.textContent = c.name; c.face.replaceChildren(avatar(photoOf(u), c.name, 190)); });
  c.status.replaceChildren(w(c.video ? "Incoming video call" : "Incoming voice call"));
  c.quiet = ring();
  /* fetched while it rings, so answering is instant */
  const early = loadSdk().then(() => getToken(id));
  early.catch(() => {});
  let answering = false;
  const accept = async () => {
    if (answering) return;
    answering = true; c.quiet?.();
    if (!await allowed(c.video)) { answering = false; return; }
    c.status.textContent = s("Connecting…");
    let token;
    try { await loadSdk(); token = await (early || Promise.reject()).catch(() => getToken(id)); }
    catch (e) { console.error(e); answering = false; c.status.textContent = s("Calls are not available right now"); return; }
    if (c.done) return;
    try {
      await update(R("calls/" + id), { status: "accepted", acceptedAt: Date.now() });
      controls(c);
      await join(c, token);
    } catch (e) { failed(c, e); }
  };
  c.bar.replaceChildren(named("Decline", round("decline", "hang", () => hangUp(c, "rejected"), "red")), named("Accept", round("accept", c.video ? "video" : "phone", accept, "green")));
  c.off = onValue(R("calls/" + id + "/status"), x => {
    const st = x.val();
    if (st === "rejected" || st === "cancelled" || st === "ended") finish(c, "Call ended");
    else if (st === "accepted" && !answering) finish(c); /* answered on another phone */
  });
}

/* rings while the website is open */
export function watchCalls() {
  if (!watching) { watching = true; onValue(R(".info/serverTimeOffset"), x => skew = Number(x.val()) || 0); }
  const me = uid();
  const off = onValue(query(R("calls"), orderByChild("receiverId"), equalTo(me), limitToLast(10)), x => {
    x.forEach(n => {
      const d = n.val() || {};
      if (!call && d.receiverId === me && d.callerId !== me && d.status === "ringing" && serverNow() - (d.time || 0) < 90000) incoming(n.key, d);
    });
  }, () => {});
  return () => { off(); if (call?.el) hangUp(call, call.caller ? "cancelled" : "ended"); };
}

addEventListener("pagehide", () => { if (call?.el && (call.caller || call.room)) hangUp(call, call.room ? "ended" : "cancelled"); });
