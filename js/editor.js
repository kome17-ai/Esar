/* The video editor: trim, sound, look and words. Cloudinary makes the final video, so the app plays it too. */
import { h, toast, ic } from "./ui.js";
import { w, s } from "./words.js";
import { songList, songRow, stopSong } from "./music.js";

export const LOOKS = [
  ["none", "Normal", "", ""], ["bright", "Bright", "brightness(1.15)", "e_brightness:15"], ["vivid", "Vivid", "saturate(1.6)", "e_saturation:60"],
  ["contrast", "Punch", "contrast(1.3)", "e_contrast:30"], ["bw", "B & W", "grayscale(1)", "e_grayscale"], ["sepia", "Vintage", "sepia(.7)", "e_sepia:70"]
];
export const newEdit = () => ({ start: 0, end: 0, look: "none", text: "", song: null, songStart: 0, keep: "mute" });
export const changed = e => !!(e.song || e.text || e.look !== "none" || e.start > 0 || e.end > 0 || e.keep === "off");

const textPart = t => encodeURIComponent(t).replace(/%2C/g, "%252C").replace(/%2F/g, "%252F");
/* the delivery address of the edited video */
export function editedUrl(url, e, duration) {
  const parts = [], end = e.end || duration, length = Math.max(1, Math.round((end - e.start) * 10) / 10);
  if (e.start > 0 || (e.end && e.end < duration)) parts.push(`so_${+e.start.toFixed(1)},eo_${+end.toFixed(1)}`);
  const look = LOOKS.find(x => x[0] === e.look)?.[3];
  if (look) parts.push(look);
  if (e.song ? e.keep === "mute" : e.keep === "off") parts.push("e_volume:mute");
  if (e.song) {
    const id = (e.song.publicId || e.song.url.match(/\/upload\/(?:v\d+\/)?(.+)\.[a-z0-9]+$/i)?.[1] || "").replace(/\//g, ":");
    parts.push(`l_audio:${id}`, `so_${+e.songStart.toFixed(1)},du_${length}${e.keep === "mix" ? ",e_volume:-35" : ""}`, "fl_layer_apply");
  }
  if (e.text) parts.push(`l_text:Arial_56_bold:${textPart(e.text)},co_white,b_rgb:000000,w_600,c_fit`, "fl_layer_apply,g_south,y_0.18");
  return parts.length ? url.replace("/video/upload/", `/video/upload/${parts.join("/")}/`).replace(/\.[a-z0-9]+$/i, ".mp4") : url;
}
/* Cloudinary builds the video the first time it is asked for, so wait until it can be played */
export function ready(url) {
  return new Promise((ok, no) => {
    let tries = 0;
    const attempt = () => {
      const v = document.createElement("video");
      const again = () => { clearTimeout(late); if (++tries < 8) setTimeout(attempt, 4000); else no(new Error("edit")); };
      const late = setTimeout(again, 30000);
      v.onloadedmetadata = () => { clearTimeout(late); ok(url); };
      v.onerror = again;
      v.preload = "metadata"; v.src = url;
    };
    attempt();
  });
}

export function openEditor(file, edit, done) {
  const e = { ...edit }, src = URL.createObjectURL(file);
  const video = h("video", { src, playsinline: true, autoplay: true }), words = h("p", { class: "ed-text", dir: "auto" });
  let song = null, duration = 0;
  const panel = h("div", { class: "ed-panel" }), tabs = h("nav", {});
  const end = () => e.end || duration;
  const restart = () => { video.currentTime = e.start; if (song) { song.currentTime = e.songStart; song.play().catch(() => {}); } video.play().catch(() => {}); };
  const sync = () => {
    video.style.filter = LOOKS.find(x => x[0] === e.look)?.[2] || "";
    video.muted = e.song ? e.keep === "mute" : e.keep === "off";
    words.textContent = e.text; words.hidden = !e.text;
    if (e.song && song?.dataset.id !== e.song.id) { song?.pause(); song = new Audio(e.song.url); song.dataset.id = e.song.id; restart(); }
    if (!e.song) { song?.pause(); song = null; }
  };
  video.onloadedmetadata = () => { duration = video.duration || 0; show("Sound"); sync(); };
  video.ontimeupdate = () => { if (duration && (video.currentTime >= end() - .05 || video.currentTime < e.start - .3)) restart(); };
  video.onended = restart;
  video.onclick = () => { if (video.paused) { video.play(); song?.play().catch(() => {}); } else { video.pause(); song?.pause(); } };

  const slider = (label, value, max, change) => {
    const out = h("b", {}, value.toFixed(1) + "s");
    return h("label", { class: "ed-slide" }, h("span", {}, w(label), out), h("input", { type: "range", min: 0, max: String(max), step: "0.1", value: String(value),
      oninput: ev => { const v = change(Number(ev.target.value)); out.textContent = v.toFixed(1) + "s"; ev.target.value = v; }, onchange: restart }));
  };
  const chips = (items, on, pickIt) => h("div", { class: "ed-chips" }, items.map(([id, name]) => h("button", { type: "button", class: id === on ? "on" : "", onclick: ev => {
    pickIt(id); [...ev.currentTarget.parentNode.children].forEach(b => b.classList.toggle("on", b === ev.currentTarget)); sync();
  } }, w(name))));
  const tools = {
    Sound: () => {
      const list = h("div", { class: "ed-songs" }, h("p", { class: "muted center" }, s("Loading…")));
      songList().then(songs => list.replaceChildren(...(songs.length ? songs.map(x => songRow(x, h("button", { type: "button", class: "tg-follow" + (e.song?.id === x.id ? " on" : ""), onclick: () => {
        stopSong(); e.song = e.song?.id === x.id ? null : x; e.songStart = 0; if (!e.song) e.keep = "mute"; show("Sound"); sync(); restart();
      } }, s(e.song?.id === x.id ? "Remove" : "Use")))) : [h("p", { class: "muted center" }, w("No songs yet."))]))).catch(() => list.replaceChildren(h("p", { class: "muted center" }, w("Songs could not load"))));
      return [e.song ? [slider("Start the song at", e.songStart, Math.max(0, (e.song.duration || 60) - 5), v => e.songStart = v),
          chips([["mute", "Music only"], ["mix", "Music and my voice"]], e.keep === "mix" ? "mix" : "mute", id => e.keep = id)]
        : chips([["mute", "Original sound"], ["off", "No sound"]], e.keep === "off" ? "off" : "mute", id => e.keep = id), list];
    },
    Trim: () => [slider("Start", e.start, duration, v => e.start = Math.min(v, end() - 1 > 0 ? end() - 1 : 0)),
      slider("End", end(), duration, v => { const x = Math.max(v, e.start + 1); e.end = x >= duration - .05 ? 0 : x; return Math.min(x, duration); })],
    Look: () => chips(LOOKS.map(x => [x[0], x[1]]), e.look, id => e.look = id),
    Text: () => h("input", { class: "ed-input", maxlength: 60, placeholder: s("Write on your video"), value: e.text, oninput: ev => { e.text = ev.target.value.trim(); sync(); } })
  };
  function show(name) {
    [...tabs.children].forEach(b => b.classList.toggle("on", b.dataset.k === name));
    stopSong(); panel.replaceChildren(...[tools[name]()].flat(2));
  }
  tabs.append(...Object.keys(tools).map(k => h("button", { type: "button", "data-k": k, onclick: () => show(k) }, w(k))));
  const close = keep => {
    video.pause(); song?.pause(); stopSong(); URL.revokeObjectURL(src); box.remove(); removeEventListener("hashchange", leave);
    if (keep) done(e);
  };
  const leave = () => close(false);
  const box = h("div", { class: "editor" },
    h("header", {}, h("button", { type: "button", "aria-label": "close", onclick: () => close(false) }, ic("close")), h("b", {}, w("Edit video")), h("button", { type: "button", class: "ed-done", onclick: () => close(true) }, w("Done"))),
    h("div", { class: "ed-stage" }, video, words), tabs, panel);
  addEventListener("hashchange", leave);
  document.body.append(box);
}
