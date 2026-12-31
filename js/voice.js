/* Voice notes: hold to record, slide to cancel or lock; and the little player. */
import { h, toast, ic } from "./ui.js";
import { s } from "./words.js";

const clock = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
let playing = null, speed = 1;

export function player(url, ms, key, face) {
  const audio = new Audio();
  audio.preload = "none"; audio.src = url;
  let total = (Number(ms) || 0) / 1000, seed = [...String(key)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const bars = Array.from({ length: 30 }, () => { seed = (seed * 1103515245 + 12345) >>> 0; return h("i", { style: `height:${4 + (seed >>> 16) % 20}px` }); });
  const btn = h("button", { type: "button", class: "vplay", "aria-label": "play" }, ic("play"));
  const time = h("small", {}, clock(total));
  const rate = h("button", { type: "button", class: "vrate" }, speed + "×");
  const knob = h("b", { class: "knob" });
  const wave = h("div", { class: "wave" }, bars, knob);
  const paint = () => {
    const d = total || audio.duration || 1, done = audio.currentTime / d * bars.length;
    bars.forEach((b, i) => b.classList.toggle("on", i < done));
    knob.style.left = Math.min(100, done / bars.length * 100) + "%";
    time.textContent = clock(audio.paused && !audio.currentTime ? total : audio.currentTime);
  };
  audio.ontimeupdate = paint;
  audio.onloadedmetadata = () => { if (!total && isFinite(audio.duration)) total = audio.duration; paint(); };
  audio.onplay = () => { btn.replaceChildren(ic("pause")); box.classList.add("playing"); };
  audio.onpause = () => { btn.replaceChildren(ic("play")); box.classList.remove("playing"); };
  audio.onended = () => { audio.currentTime = 0; paint(); };
  audio.onerror = () => toast(s("This voice note cannot be played"));
  btn.onclick = () => {
    if (!audio.paused) return audio.pause();
    playing?.pause(); playing = audio; audio.playbackRate = speed;
    audio.play().catch(() => {});
  };
  wave.onclick = e => {
    if (!audio.duration && !total) return;
    const r = wave.getBoundingClientRect();
    audio.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (total || audio.duration);
    paint();
  };
  rate.onclick = () => { speed = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1; rate.textContent = speed + "×"; audio.playbackRate = speed; };
  const box = h("div", { class: "voice", dir: "ltr" }, h("span", { class: "vside" }, face, rate), btn, h("div", { class: "vmid" }, wave, time));
  return box;
}

export const stopPlaying = () => playing?.pause();

/* Turns a form into one with a WhatsApp-like microphone. onSend(file, milliseconds) */
export function recorder(form, input, sendBtn, onSend, onState = () => {}) {
  const mic = h("button", { type: "button", class: "icon send mic", "aria-label": "record" }, ic("micro"));
  const dot = h("span", { class: "recdot" }), time = h("b", {}, "0:00"), hint = h("span", { class: "grow" });
  const trash = h("button", { type: "button", class: "icon", "aria-label": "delete" }, ic("trash"));
  const go = h("button", { type: "button", class: "icon send", "aria-label": "send" }, ic("plane"));
  const panel = h("div", { class: "recpanel", hidden: true }, trash, dot, time, hint, go);
  form.append(panel, mic);
  const swap = () => { const typed = !!input.value.trim(); sendBtn.hidden = !typed; mic.hidden = typed; };
  input.addEventListener("input", swap);

  let rec = null, stream = null, chunks = [], started = 0, ticker, locked = false, holding = false, starting = false, x0 = 0, y0 = 0;
  const others = () => [...form.children].filter(el => el !== panel && el !== mic);

  function reset() {
    if (rec) onState(false);
    clearInterval(ticker);
    stream?.getTracks().forEach(t => t.stop());
    stream = rec = null; chunks = []; locked = holding = false;
    panel.hidden = true; form.classList.remove("recording", "locked");
    mic.style.transform = "";
    others().forEach(el => el.hidden = false);
    swap();
  }
  function end(keep) {
    if (!rec) return reset();
    const r = rec, ms = Date.now() - started, data = chunks;
    r.onstop = () => {
      if (!keep) return;
      if (ms < 700) return toast(s("Hold to record, release to send"));
      const type = r.mimeType || "audio/webm";
      onSend(new File(data, "voice." + (type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm"), { type }), ms);
    };
    r.stop();
    reset();
  }
  async function start() {
    if (rec || starting) return;
    starting = true;
    playing?.pause();
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!holding) { got.getTracks().forEach(t => t.stop()); toast(s("Hold to record, release to send")); return; }
      stream = got; chunks = [];
      rec = new MediaRecorder(stream);
      const data = chunks;
      rec.ondataavailable = e => e.data.size && data.push(e.data);
      rec.start();
      onState(true);
      started = Date.now();
      others().forEach(el => el.hidden = true);
      panel.hidden = false; form.classList.add("recording");
      trash.hidden = go.hidden = true;
      hint.textContent = "‹ " + s("Slide to cancel");
      time.textContent = "0:00";
      navigator.vibrate?.(40);
      ticker = setInterval(() => { const sec = (Date.now() - started) / 1000; time.textContent = clock(sec); if (sec >= 300) end(true); }, 250);
    } catch { toast(s("Allow the microphone to record")); reset(); }
    finally { starting = false; }
  }
  const lock = () => { locked = true; form.classList.add("locked"); mic.style.transform = ""; mic.hidden = true; trash.hidden = go.hidden = false; hint.textContent = ""; };

  mic.addEventListener("pointerdown", e => {
    if (e.button > 0 || locked) return;
    e.preventDefault();
    holding = true; x0 = e.clientX; y0 = e.clientY;
    mic.setPointerCapture?.(e.pointerId);
    start();
  });
  mic.addEventListener("pointermove", e => {
    if (!holding || !rec || locked) return;
    const x = Math.min(0, e.clientX - x0), y = Math.min(0, e.clientY - y0);
    mic.style.transform = `translate(${x}px, ${y}px) scale(1.35)`;
    if (x < -90) { end(false); navigator.vibrate?.(60); }
    else if (y < -70) lock();
  });
  mic.addEventListener("pointerup", () => { if (locked) return; holding = false; if (rec) end(true); });
  mic.addEventListener("pointercancel", () => { if (locked) return; holding = false; if (rec) end(false); });
  mic.addEventListener("contextmenu", e => e.preventDefault());
  trash.onclick = () => end(false);
  go.onclick = () => end(true);
  swap();
  return { cancel: () => end(false), swap };
}
