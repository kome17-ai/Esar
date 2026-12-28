/* Voice and video calls. They use the same "calls" records and LiveKit rooms as the Android app. */
import { auth, R, get, set, push, update, remove, onValue, query, orderByChild, equalTo, limitToLast } from "./fb.js";
import { h, toast, user, nameOf, photoOf, avatar, notify, state, uid, ic } from "./ui.js";
import { w, s } from "./words.js";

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
  c.remote = h("div", { class: "remote" });
  c.local = h("div", { class: "local" });
  c.status = h("p", {});
  c.bar = h("div", { class: "callbar" });
  c.title = h("h2", {}, c.name);
  c.face = h("div", { class: "face" }, avatar(c.photo, c.name, 140));
  c.head = h("div", { class: "chead" }, h("small", {}, "Esar · ", w(c.video ? "Video call" : "Voice call")), c.title, c.status);
  c.el = h("div", { class: "callscreen" }, c.remote, c.head, c.face, c.local, c.bar);
  document.body.append(c.el);
}
const round = (label, icon, fn, cls = "") => h("button", { type: "button", class: "cbtn " + cls, "aria-label": label, onclick: fn }, ic(icon));
const named = (text, button) => h("span", { class: "named" }, button, h("small", {}, w(text)));

function finish(c, message) {
  if (c.done) return;
  c.done = true;
  clearTimeout(c.timer); clearInterval(c.clock); c.quiet?.(); c.off?.();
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
  const LK = window.LivekitClient, room = c.room = new LK.Room({ adaptiveStream: true, dynacast: true });
  const answered = () => {
    if (c.clock || c.done) return;
    clearTimeout(c.timer);
    c.el.classList.add("talking");
    const from = Date.now();
    const tick = () => { const n = Math.floor((Date.now() - from) / 1000); c.status.textContent = `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
    tick(); c.clock = setInterval(tick, 1000);
  };
  room.on(LK.RoomEvent.TrackSubscribed, track => {
    const el = track.attach();
    if (track.kind === "video") { el.playsInline = true; c.remote.replaceChildren(el); c.el.classList.add("seeing"); }
    else c.el.append(el);
  });
  room.on(LK.RoomEvent.TrackUnsubscribed, track => { track.detach().forEach(el => el.remove()); if (track.kind === "video") c.el.classList.remove("seeing"); });
  room.on(LK.RoomEvent.ParticipantConnected, answered);
  room.on(LK.RoomEvent.ParticipantDisconnected, () => hangUp(c, "ended"));
  room.on(LK.RoomEvent.Disconnected, () => finish(c, "Call ended"));
  c.status.textContent = s("Connecting…");
  await room.connect(LIVEKIT_URL, token);
  if (c.done) return room.disconnect();
  await room.localParticipant.setMicrophoneEnabled(true);
  if (c.video) await room.localParticipant.setCameraEnabled(true);
  if (c.done) return room.disconnect();
  room.startAudio().catch(() => {});
  const camera = () => room.localParticipant.getTrackPublication(LK.Track.Source.Camera)?.videoTrack;
  const showSelf = () => { const t = camera(); if (t) { const el = t.attach(); el.muted = true; el.playsInline = true; c.local.replaceChildren(el); } };
  let muted = false, camOff = false, front = true;
  const mic = round("mute", "micro", async () => { muted = !muted; mic.classList.toggle("off", muted); mic.replaceChildren(ic(muted ? "mute" : "micro")); await room.localParticipant.setMicrophoneEnabled(!muted).catch(() => {}); });
  const buttons = [mic];
  if (c.video) {
    showSelf();
    const cam = round("camera", "video", async () => { camOff = !camOff; cam.classList.toggle("off", camOff); cam.replaceChildren(ic(camOff ? "videooff" : "video")); c.local.hidden = camOff; await room.localParticipant.setCameraEnabled(!camOff).catch(() => {}); if (!camOff) showSelf(); });
    const flip = round("switch camera", "flip", async () => { front = !front; await camera()?.restartTrack({ facingMode: front ? "user" : "environment" }).catch(() => {}); showSelf(); });
    buttons.push(cam, flip);
  }
  c.bar.replaceChildren(...buttons, round("end call", "hang", () => hangUp(c, "ended"), "red"));
  c.status.textContent = s("Waiting for the other person…");
  if (room.remoteParticipants.size) answered();
  else c.timer = setTimeout(() => hangUp(c, "ended"), 40000);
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
  c.bar.replaceChildren(round("end call", "hang", () => hangUp(c, "cancelled"), "red"));
  let token;
  try {
    await set(node, { callId: c.id, callerId: uid(), callerName: nameOf(state.me), callerPhoto: photoOf(me),
      receiverId: other, receiverName: c.name, receiverPhoto: c.photo, type: video ? "video" : "audio", roomName: c.id, status: "preparing", time: Date.now() });
    token = await getToken(c.id);
    if (c.done) return;
    await update(node, { status: "ringing", time: Date.now() });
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
  user(d.callerId).then(u => { c.name = nameOf(u); c.title.textContent = c.name; c.face.replaceChildren(avatar(photoOf(u), c.name, 140)); });
  c.status.replaceChildren(w(c.video ? "Incoming video call" : "Incoming voice call"));
  c.quiet = ring();
  let answering = false;
  const accept = async () => {
    if (answering) return;
    answering = true; c.quiet?.();
    if (!await allowed(c.video)) { answering = false; return; }
    c.status.textContent = s("Connecting…");
    let token;
    try { await loadSdk(); token = await getToken(id); }
    catch (e) { console.error(e); answering = false; c.status.textContent = s("Calls are not available right now"); return; }
    if (c.done) return;
    try {
      await update(R("calls/" + id), { status: "accepted", acceptedAt: Date.now() });
      c.bar.replaceChildren(round("end call", "hang", () => hangUp(c, "ended"), "red"));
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
  const me = uid();
  const off = onValue(query(R("calls"), orderByChild("receiverId"), equalTo(me), limitToLast(10)), x => {
    x.forEach(n => {
      const d = n.val() || {};
      if (!call && d.receiverId === me && d.callerId !== me && d.status === "ringing" && Date.now() - (d.time || 0) < 90000) incoming(n.key, d);
    });
  }, () => {});
  return () => { off(); if (call?.el) hangUp(call, call.caller ? "cancelled" : "ended"); };
}

addEventListener("pagehide", () => { if (call?.el && (call.caller || call.room)) hangUp(call, call.room ? "ended" : "cancelled"); });
