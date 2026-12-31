/* Live and video-call effects (filters, face stickers, Esar frames) and the voice changer.
   The camera is drawn onto a canvas and that canvas is what the other side receives. */
import { h, toast, ic } from "./ui.js";
import { w, s } from "./words.js";

const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const TAU = Math.PI * 2, GOLD = "#f5c542", GREEN = "#12b76a", BLUE = "#1463ff";

/* ---------- filters: a CSS filter plus a colour wash (the wash also works where CSS filters do not) ---------- */
export const FILTERS = [
  { id: "none", name: "Normal" },
  { id: "glow", name: "Smooth glow", css: "brightness(1.08) saturate(1.08)", glow: true, wash: ["soft-light", "#ffd9cf", .35] },
  { id: "warm", name: "Warm", css: "saturate(1.25)", wash: ["soft-light", "#ff8a2a", .55] },
  { id: "cool", name: "Cool", css: "saturate(1.1)", wash: ["soft-light", "#2a8cff", .6] },
  { id: "vivid", name: "Vivid", css: "saturate(1.7) contrast(1.12)", wash: ["overlay", "#808080", .25] },
  { id: "bw", name: "B & W", css: "grayscale(1) contrast(1.1)", wash: ["saturation", "#808080", 1] },
  { id: "vintage", name: "Vintage", css: "sepia(.55) contrast(.95) brightness(1.05)", wash: ["multiply", "#f0d9a8", .5], edge: .45 },
  { id: "sunset", name: "Sunset", grad: ["overlay", "#ff3d77", "#ffb03a", .45] },
  { id: "gold", name: "Esar Gold", own: true, css: "saturate(1.15) brightness(1.05)", grad: ["soft-light", "#ffd15a", "#7a4b00", .8], edge: .35 },
  { id: "night", name: "Esar Night", own: true, css: "contrast(1.15) saturate(1.2)", grad: ["soft-light", "#1463ff", "#7b2cff", .85], edge: .55 }
];

/* ---------- stickers: all drawn here, no pictures to download ---------- */
const path = (g, fill, fn) => { g.beginPath(); fn(); g.fillStyle = fill; g.fill(); };
const heart = (g, x, y, r, fill) => path(g, fill, () => {
  g.moveTo(x, y + r);
  g.bezierCurveTo(x - r * 1.6, y - r * .1, x - r * .8, y - r * 1.3, x, y - r * .45);
  g.bezierCurveTo(x + r * .8, y - r * 1.3, x + r * 1.6, y - r * .1, x, y + r);
});
const star = (g, x, y, r, fill) => path(g, fill, () => {
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * .45 : r;
    g[i ? "lineTo" : "moveTo"](x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  g.closePath();
});
function crown(g, y, d, body, gems) {
  path(g, body, () => {
    g.moveTo(-d * .9, y); g.lineTo(-d * 1.05, y - d * .85); g.lineTo(-d * .45, y - d * .42); g.lineTo(0, y - d * 1.15);
    g.lineTo(d * .45, y - d * .42); g.lineTo(d * 1.05, y - d * .85); g.lineTo(d * .9, y); g.closePath();
  });
  [[-1.05, -.85], [0, -1.15], [1.05, -.85]].forEach(([x, k]) => path(g, gems, () => g.arc(x * d, y + k * d, d * .1, 0, TAU)));
  [-.45, 0, .45].forEach(x => path(g, gems, () => g.arc(x * d, y - d * .18, d * .08, 0, TAU)));
}
/* each sticker is drawn around the point between the eyes; d is the distance between the eyes */
export const STICKERS = [
  { id: "none", name: "None" },
  { id: "shades", name: "Shades", face: (g, f) => {
    const d = f.d;
    g.lineWidth = d * .08; g.strokeStyle = "#111";
    [-.5, .5].forEach(x => {
      path(g, "rgba(10,10,14,.88)", () => g.roundRect(x * d - d * .42, -d * .25, d * .84, d * .55, d * .2)); g.stroke();
      path(g, "rgba(255,255,255,.28)", () => { g.moveTo(x * d - d * .28, -d * .15); g.lineTo(x * d - d * .06, -d * .15); g.lineTo(x * d - d * .26, d * .16); });
    });
    g.beginPath(); g.moveTo(-d * .1, -d * .1); g.lineTo(d * .1, -d * .1); g.moveTo(-d * .9, -d * .12); g.lineTo(-d * 1.2, -d * .2); g.moveTo(d * .9, -d * .12); g.lineTo(d * 1.2, -d * .2); g.stroke();
  } },
  { id: "crown", name: "Crown", face: (g, f) => crown(g, -f.top * .95, f.d, GOLD, "#e5383b") },
  { id: "dog", name: "Puppy", face: (g, f) => {
    const d = f.d;
    [-1, 1].forEach(k => {
      path(g, "#8a5a3b", () => g.ellipse(k * d * 1.05, -f.top * .85, d * .34, d * .72, k * -.45, 0, TAU));
      path(g, "#e9a6a0", () => g.ellipse(k * d * 1.05, -f.top * .78, d * .16, d * .45, k * -.45, 0, TAU));
    });
    path(g, "#1b1210", () => g.ellipse(0, f.nose, d * .24, d * .18, 0, 0, TAU));
    path(g, "#ff6f8b", () => g.roundRect(-d * .18, f.mouth + d * .2, d * .36, d * .52, [0, 0, d * .18, d * .18]));
  } },
  { id: "cat", name: "Kitty", face: (g, f) => {
    const d = f.d, y = -f.top;
    [-1, 1].forEach(k => {
      path(g, "#222", () => { g.moveTo(k * d * .35, y * .95); g.lineTo(k * d * 1.05, y - d * .65); g.lineTo(k * d * 1.15, y * .7); });
      path(g, "#ff9db0", () => { g.moveTo(k * d * .55, y * .92); g.lineTo(k * d * .98, y - d * .38); g.lineTo(k * d * 1.03, y * .76); });
      g.lineWidth = d * .035; g.strokeStyle = "#fff"; g.beginPath();
      [-.12, .06, .24].forEach(o => { g.moveTo(k * d * .3, f.nose + d * .12); g.lineTo(k * d * 1.15, f.nose + d * o * 1.6); });
      g.stroke();
    });
    path(g, "#ff7d97", () => { g.moveTo(-d * .16, f.nose - d * .08); g.lineTo(d * .16, f.nose - d * .08); g.lineTo(0, f.nose + d * .12); });
  } },
  { id: "love", name: "Love", face: (g, f, t) => {
    for (let i = 0; i < 7; i++) {
      const a = t * 1.6 + i * TAU / 7;
      heart(g, Math.cos(a) * f.d * 1.35, -f.top - f.d * .15 + Math.sin(a) * f.d * .38, f.d * (.15 + .04 * Math.sin(a)), i % 2 ? "#ff2d55" : "#ff7aa2");
    }
  } },
  { id: "stache", name: "Mustache", face: (g, f) => {
    const d = f.d, y = (f.nose + f.mouth) / 2 + d * .03;
    [-1, 1].forEach(k => path(g, "#1d120c", () => {
      g.moveTo(0, y - d * .08);
      g.bezierCurveTo(k * d * .3, y - d * .28, k * d * .55, y + d * .12, k * d * .85, y - d * .14);
      g.bezierCurveTo(k * d * .72, y + d * .32, k * d * .25, y + d * .24, 0, y + d * .08);
    }));
  } },
  { id: "esarcrown", name: "Esar Crown", own: true, face: (g, f, t) => {
    crown(g, -f.top * .95, f.d, GREEN, GOLD);
    for (let i = 0; i < 3; i++) star(g, (i - 1) * f.d * .95, -f.top - f.d * (1.45 + .12 * Math.sin(t * 3 + i * 2)), f.d * (i === 1 ? .2 : .14), GOLD);
  } },
  { id: "esarvisor", name: "Esar Visor", own: true, face: (g, f, t) => {
    const d = f.d, grad = g.createLinearGradient(-d, 0, d, 0);
    grad.addColorStop(0, BLUE); grad.addColorStop(.5 + .4 * Math.sin(t * 2), "#19e3ff"); grad.addColorStop(1, "#9b4dff");
    g.globalAlpha = .85;
    path(g, grad, () => g.roundRect(-d * 1.12, -d * .3, d * 2.24, d * .62, d * .3));
    g.globalAlpha = 1; g.lineWidth = d * .06; g.strokeStyle = "#fff"; g.stroke();
  } },
  { id: "frame", name: "Esar Frame", own: true, screen: (g, W, H) => {
    const b = Math.max(6, W * .018), grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, BLUE); grad.addColorStop(.5, "#19e3ff"); grad.addColorStop(1, GOLD);
    g.lineWidth = b; g.strokeStyle = grad; g.beginPath(); g.roundRect(b / 2, b / 2, W - b, H - b, b * 3); g.stroke();
    const size = Math.max(16, Math.min(W, H) * .055);
    g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    path(g, "rgba(6,20,45,.72)", () => g.roundRect(W / 2 - size * 1.7, H * .13, size * 3.4, size * 1.7, size));
    g.fillStyle = "#fff"; g.fillText("ESAR", W / 2, H * .13 + size * .87);
  } },
  { id: "sparks", name: "Esar Sparks", own: true, screen: (g, W, H, t) => {
    for (let i = 0; i < 26; i++) {
      const x = (i * 137.5 % 100) / 100 * W, y = H - ((t * (40 + i % 5 * 18) + i * 97) % (H + 60)) + 30;
      star(g, x + Math.sin(t * 2 + i) * 12, y, W * (.009 + (i % 4) * .004), [GOLD, "#19e3ff", "#fff", GREEN][i % 4]);
    }
  } },
  { id: "pride", name: "237 Pride", own: true, screen: (g, W, H) => {
    const band = Math.max(8, H * .018);
    ["#007a5e", "#ce1126", "#fcd116"].forEach((c, i) => {
      path(g, c, () => g.rect(i * W / 3, 0, W / 3 + 1, band));
      path(g, c, () => g.rect(i * W / 3, H - band, W / 3 + 1, band));
    });
    star(g, W / 2, band * 2.6, band * 1.5, "#fcd116");
  } }
];

/* ---------- finding the face ---------- */
let finder = null;
function faceFinder() {
  return finder ||= (async () => {
    const mp = await import(MP + "/vision_bundle.mjs");
    const files = await mp.FilesetResolver.forVisionTasks(MP + "/wasm");
    const make = delegate => mp.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numFaces: 1 });
    return make("GPU").catch(() => make("CPU"));
  })().catch(e => { finder = null; throw e; });
}
function anchor(points, W, H) {
  const p = i => ({ x: points[i].x * W, y: points[i].y * H });
  const a = p(33), b = p(263), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
  const from = i => Math.hypot(p(i).x - x, p(i).y - y);
  return { x, y, d: Math.hypot(b.x - a.x, b.y - a.y) * .72, angle: Math.atan2(b.y - a.y, b.x - a.x), top: from(10), nose: from(1), mouth: from(13) };
}
/* used until a face is found */
const middle = (W, H) => { const d = Math.min(W, H) * .2; return { x: W / 2, y: H * .4, d, angle: 0, top: d * 1.05, nose: d * .65, mouth: d * 1.05 }; };

function paint(g, sticker, face, W, H, t) {
  if (sticker.screen) sticker.screen(g, W, H, t);
  if (sticker.face && face) { g.save(); g.translate(face.x, face.y); g.rotate(face.angle); sticker.face(g, face, t); g.restore(); }
}

const openCamera = front => navigator.mediaDevices.getUserMedia({ video: { facingMode: front ? "user" : "environment", width: { ideal: 960 }, height: { ideal: 540 } } });

/* out = what the others receive; view = what I see (mirrored like a mirror, with words the right way round) */
export async function startVideoFx(front = true) {
  const video = h("video", { muted: true, playsinline: true });
  const out = h("canvas", { width: 540, height: 960 }), view = h("canvas", { class: "fx-view", width: 540, height: 960 });
  const base = document.createElement("canvas");
  const o = out.getContext("2d"), v = view.getContext("2d"), bx = base.getContext("2d");
  let stream = null, filter = FILTERS[0], sticker = STICKERS[0], face = null, lost = 0, detector = null, n = 0, stopped = false, busy = false;

  const open = async () => {
    stream = await openCamera(front);
    if (stopped) return stream.getTracks().forEach(t => t.stop());
    video.srcObject = stream; video.muted = true;
    await video.play().catch(() => {});
  };
  await open();

  function frame() {
    if (busy) return;
    const W = video.videoWidth, H = video.videoHeight;
    if (!W || !H) return;
    if (out.width !== W || out.height !== H) for (const c of [out, view, base]) { c.width = W; c.height = H; }
    else if (base.width !== W) { base.width = W; base.height = H; }
    const t = performance.now() / 1000;
    bx.save();
    if (filter.css && "filter" in bx) bx.filter = filter.css;
    bx.drawImage(video, 0, 0, W, H);
    if (filter.glow) { if ("filter" in bx) bx.filter = "blur(6px) brightness(1.1)"; bx.globalAlpha = .32; bx.drawImage(video, 0, 0, W, H); bx.globalAlpha = 1; }
    bx.restore();
    bx.save();
    if (filter.wash) { const [mode, color, alpha] = filter.wash; if (!(filter.id === "bw" && "filter" in bx)) { bx.globalCompositeOperation = mode; bx.globalAlpha = alpha; bx.fillStyle = color; bx.fillRect(0, 0, W, H); } }
    if (filter.grad) { const [mode, a, b, alpha] = filter.grad, g = bx.createLinearGradient(0, 0, W, H); g.addColorStop(0, a); g.addColorStop(1, b); bx.globalCompositeOperation = mode; bx.globalAlpha = alpha; bx.fillStyle = g; bx.fillRect(0, 0, W, H); }
    bx.restore();
    if (filter.edge) { const g = bx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.hypot(W, H) / 2); g.addColorStop(0, "#0000"); g.addColorStop(1, `rgba(0,0,0,${filter.edge})`); bx.fillStyle = g; bx.fillRect(0, 0, W, H); }

    if (sticker.face && detector && n++ % 2 === 0) {
      try {
        const points = detector.detectForVideo(video, performance.now()).faceLandmarks?.[0];
        if (points) { face = anchor(points, W, H); lost = 0; } else if (++lost > 8) face = null;
      } catch (e) { console.warn(e); detector = null; }
    }
    const where = !sticker.face ? null : detector ? face : middle(W, H);

    o.drawImage(base, 0, 0);
    paint(o, sticker, where, W, H, t);
    v.save();
    if (front) { v.translate(W, 0); v.scale(-1, 1); }
    v.drawImage(base, 0, 0);
    v.restore();
    paint(v, sticker, where && front ? { ...where, x: W - where.x, angle: -where.angle } : where, W, H, t);
  }
  frame();
  const clock = setInterval(frame, 1000 / 24);
  const track = out.captureStream(24).getVideoTracks()[0];

  return {
    track, view,
    get filter() { return filter.id; }, get sticker() { return sticker.id; },
    setFilter(id) { filter = FILTERS.find(x => x.id === id) || FILTERS[0]; },
    async setSticker(id) {
      sticker = STICKERS.find(x => x.id === id) || STICKERS[0];
      if (!sticker.face || detector) return;
      try { detector = await faceFinder(); }
      catch (e) { console.warn(e); toast(s("Face tracking could not load, so the sticker stays in the middle")); }
    },
    /* a phone cannot open both cameras at once, so the old one is closed first */
    async flip() {
      busy = true;
      stream?.getTracks().forEach(t => t.stop());
      front = !front;
      try { await open(); } catch (e) { front = !front; await open(); throw e; }
      finally { busy = false; face = null; }
    },
    stop() { stopped = true; clearInterval(clock); track.stop(); stream?.getTracks().forEach(t => t.stop()); video.srcObject = null; }
  };
}

/* ---------- voice changer ---------- */
export const VOICES = [
  { id: "none", name: "My voice" }, { id: "baby", name: "Chipmunk" }, { id: "girl", name: "Higher" }, { id: "deep", name: "Deep" },
  { id: "giant", name: "Giant" }, { id: "robot", name: "Robot" }, { id: "alien", name: "Alien" }, { id: "radio", name: "Radio" },
  { id: "cave", name: "Cave echo" }, { id: "boss", name: "Esar Boss", own: true }
];

/* moves the pitch without changing the speed: two delay lines that take turns */
function pitch(ctx, ratio, started) {
  const input = ctx.createGain(), output = ctx.createGain(), T = .09, len = Math.round(T * ctx.sampleRate);
  const ramp = ctx.createBuffer(1, len, ctx.sampleRate), fade = ctx.createBuffer(1, len, ctx.sampleRate);
  for (let i = 0; i < len; i++) {
    const p = i / len;
    ramp.getChannelData(0)[i] = ratio > 1 ? 1 - p : p;
    fade.getChannelData(0)[i] = Math.sin(Math.PI * p) ** 2;
  }
  const at = ctx.currentTime + .02;
  [0, T / 2].forEach(offset => {
    const delay = ctx.createDelay(1), depth = ctx.createGain(), level = ctx.createGain();
    delay.delayTime.value = 0; depth.gain.value = Math.abs(1 - ratio) * len / ctx.sampleRate; level.gain.value = 0;
    [[ramp, depth], [fade, level.gain]].forEach(([buffer, to], k) => {
      const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
      src.connect(to); if (!k) depth.connect(delay.delayTime);
      src.start(at, offset); started.push(src);
    });
    input.connect(delay).connect(level).connect(output);
  });
  return { input, output };
}

function chain(ctx, id, from, to, started) {
  const node = (make, set = {}) => { const n = ctx[make](); for (const k in set) n[k] instanceof AudioParam ? n[k].value = set[k] : n[k] = set[k]; return n; };
  const shift = ratio => { const p = pitch(ctx, ratio, started); from.connect(p.input); return p.output; };
  const ringMod = (src, hz, mix) => {
    const ring = node("createGain", { gain: 1 - mix }), osc = node("createOscillator", { frequency: hz }), depth = node("createGain", { gain: mix });
    osc.connect(depth).connect(ring.gain); osc.start(); started.push(osc); src.connect(ring); return ring;
  };
  const echo = (src, time, keep) => {
    const sum = node("createGain"), delay = node("createDelay", { delayTime: time }), back = node("createGain", { gain: keep });
    src.connect(sum); src.connect(delay); delay.connect(back).connect(delay); delay.connect(sum); return sum;
  };
  const band = (src, type, hz, Q = .7) => { const f = node("createBiquadFilter", { type, frequency: hz, Q }); src.connect(f); return f; };
  let last = from;
  if (id === "baby") last = shift(1.6);
  else if (id === "girl") last = shift(1.3);
  else if (id === "deep") last = shift(.76);
  else if (id === "giant") last = echo(shift(.62), .06, .25);
  else if (id === "robot") last = echo(ringMod(from, 55, 1), .012, .6);
  else if (id === "alien") last = ringMod(shift(1.25), 190, .55);
  else if (id === "radio") { const clip = node("createWaveShaper"); clip.curve = Float32Array.from({ length: 512 }, (_, i) => Math.tanh((i / 256 - 1) * 4)); band(band(from, "highpass", 500), "lowpass", 2600).connect(clip); last = clip; }
  else if (id === "cave") last = echo(from, .19, .45);
  else if (id === "boss") { const low = node("createBiquadFilter", { type: "lowshelf", frequency: 250, gain: 9 }); shift(.82).connect(low); last = echo(low, .09, .2); }
  last.connect(to);
}

export async function startVoiceFx() {
  const raw = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext(), source = ctx.createMediaStreamSource(raw), dest = ctx.createMediaStreamDestination();
  const limit = ctx.createDynamicsCompressor(); limit.connect(dest);
  await ctx.resume().catch(() => {});
  let voice = "none", started = [], head = null;
  const use = id => {
    voice = VOICES.some(x => x.id === id) ? id : "none";
    source.disconnect(); head?.disconnect();
    started.splice(0).forEach(n => { try { n.stop(); n.disconnect(); } catch {} });
    head = ctx.createGain(); source.connect(head);
    const tail = ctx.createGain(); tail.connect(limit);
    chain(ctx, voice, head, tail, started);
  };
  use("none");
  return {
    track: dest.stream.getAudioTracks()[0],
    get voice() { return voice; },
    set: use,
    stop() { started.forEach(n => { try { n.stop(); } catch {} }); raw.getTracks().forEach(t => t.stop()); dest.stream.getTracks().forEach(t => t.stop()); ctx.close().catch(() => {}); }
  };
}

/* ---------- joining the effects to a LiveKit room ---------- */
export function fxRoom(getRoom, { front = () => true, onVideo = () => {} } = {}) {
  let video = null, voice = null, closed = false, queue = Promise.resolve();
  const later = fn => { const next = queue.then(fn); queue = next.catch(() => {}); return next; };
  const publication = source => getRoom()?.localParticipant.getTrackPublication(source);
  const swap = async (source, track) => {
    const lp = getRoom().localParticipant, old = publication(source);
    if (old?.track) await lp.unpublishTrack(old.track, true);
    return lp.publishTrack(track, { source, name: "fx" });
  };
  const api = {
    get video() { return video; }, get voice() { return voice; },
    filter: id => later(async () => { (await camera()).setFilter(id); }),
    sticker: id => later(async () => { await (await camera()).setSticker(id); }),
    speak: id => later(async () => {
      if (!voice) {
        if (id === "none") return;
        const src = window.LivekitClient.Track.Source.Microphone, was = publication(src)?.isMuted;
        const next = await startVoiceFx();
        if (closed || !getRoom()) return next.stop();
        try { const pub = await swap(src, next.track); if (was) await pub.mute(); }
        catch (e) { next.stop(); await getRoom()?.localParticipant.setMicrophoneEnabled(!was); throw e; }
        voice = next;
      }
      voice.set(id);
    }),
    mute: off => later(async () => {
      const src = window.LivekitClient.Track.Source.Microphone;
      if (!voice) return getRoom()?.localParticipant.setMicrophoneEnabled(!off);
      await publication(src)?.[off ? "mute" : "unmute"]();
    }),
    cameraOn: on => later(async () => {
      if (!video) return getRoom()?.localParticipant.setCameraEnabled(on);
      await publication(window.LivekitClient.Track.Source.Camera)?.[on ? "unmute" : "mute"]();
    }),
    stop() { closed = true; video?.stop(); voice?.stop(); video = voice = null; }
  };
  /* the first effect swaps the plain camera for the drawn one; it stays until the call or live ends */
  async function camera() {
    if (video) return video;
    const src = window.LivekitClient.Track.Source.Camera, lp = getRoom().localParticipant, old = publication(src), was = old?.isMuted;
    if (old?.track) await lp.unpublishTrack(old.track, true);
    let next;
    try {
      next = await startVideoFx(front());
      if (closed || !getRoom()) { next.stop(); throw new Error("closed"); }
      const pub = await lp.publishTrack(next.track, { source: src, name: "fx" });
      if (was) await pub.mute();
    } catch (e) { next?.stop(); await getRoom()?.localParticipant.setCameraEnabled(!was); onVideo(); throw e; }
    video = next; onVideo();
    return video;
  }
  return api;
}

/* ---------- the panel ---------- */
const sample = (sticker, filter) => {
  const c = h("canvas", { width: 112, height: 112 }), g = c.getContext("2d");
  const back = g.createLinearGradient(0, 0, 112, 112);
  back.addColorStop(0, "#5b7cfa"); back.addColorStop(1, "#f29e7a");
  g.fillStyle = back; g.fillRect(0, 0, 112, 112);
  path(g, "#b9764f", () => g.ellipse(56, 68, 27, 34, 0, 0, TAU));
  path(g, "#24150f", () => { g.arc(44, 62, 3.5, 0, TAU); g.arc(68, 62, 3.5, 0, TAU); });
  if (filter) {
    if (filter.wash) { const [mode, color, alpha] = filter.wash; g.globalCompositeOperation = mode; g.globalAlpha = alpha; g.fillStyle = color; g.fillRect(0, 0, 112, 112); }
    if (filter.grad) { const [mode, a, b, alpha] = filter.grad, gr = g.createLinearGradient(0, 0, 112, 112); gr.addColorStop(0, a); gr.addColorStop(1, b); g.globalCompositeOperation = mode; g.globalAlpha = alpha; g.fillStyle = gr; g.fillRect(0, 0, 112, 112); }
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  }
  if (sticker) paint(g, sticker, { x: 56, y: 62, d: 25, angle: 0, top: 27, nose: 14, mouth: 24 }, 112, 112, 1);
  return c;
};

export function fxSheet(fx, { video = true, host = document.body } = {}) {
  if (host.querySelector(".fx-sheet")) return;
  const list = h("div", { class: "fx-list" }), tabs = h("nav", {});
  const close = () => sheet.remove();
  const sheet = h("div", { class: "fx-sheet", onclick: e => e.stopPropagation() },
    h("header", {}, tabs, h("button", { type: "button", "aria-label": "close", onclick: close }, ic("close"))), list);
  const kinds = [
    ...(video ? [["Filters", FILTERS, () => fx.video?.filter, fx.filter, x => sample(null, x)], ["Stickers", STICKERS, () => fx.video?.sticker, fx.sticker, x => sample(x)]] : []),
    ["Voice", VOICES, () => fx.voice?.voice, fx.speak, () => h("span", { class: "fx-mic" }, ic("micro"))]
  ];
  const show = k => {
    const [, items, current, apply, pic] = kinds[k], on = current() || "none";
    [...tabs.children].forEach((b, i) => b.classList.toggle("on", i === k));
    list.replaceChildren(...items.map(x => {
      const b = h("button", { type: "button", class: (x.id === on ? "on " : "") + (x.own ? "own" : "") }, h("i", {}, pic(x), x.own ? h("em", {}, "ESAR") : null), h("small", {}, w(x.name)));
      b.onclick = async () => {
        list.classList.add("busy");
        try { await apply(x.id); [...list.children].forEach(c => c.classList.toggle("on", c === b)); }
        catch (e) { console.error(e); toast(s("That is not available on this device")); }
        list.classList.remove("busy");
      };
      return b;
    }));
  };
  tabs.append(...kinds.map((k, i) => h("button", { type: "button", onclick: () => show(i) }, w(k[0]))));
  show(0);
  host.append(sheet);
}
