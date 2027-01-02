/* The ESAR AI screen and the voice call with ESAR AI, following the app's two screens. */
import { h, toast, uid, ic, pick, state } from "./ui.js";
import { w } from "./words.js";
import { ai, aiChat, aiLang, fr } from "./aihelp.js";

/* ---------- conversations are kept on this device, like in the app ---------- */
const key = () => "esar-ai-" + uid();
const load = () => { try { return JSON.parse(localStorage.getItem(key()) || "[]"); } catch { return []; } };
const sorted = list => [...list].sort((a, b) => (b.pinned - a.pinned) || (b.updated - a.updated));
const store = list => { try { localStorage.setItem(key(), JSON.stringify(sorted(list).slice(0, 60))); } catch {} };
const blank = () => ({ id: Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), title: "", pinned: false, updated: Date.now(), messages: [] });

/* ---------- **bold**, `code`, code blocks, bullets and headings, built as elements (never as HTML) ---------- */
function inline(line) {
  return line.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map(p =>
    p.startsWith("**") && p.endsWith("**") ? h("b", {}, p.slice(2, -2)) : p.startsWith("`") && p.endsWith("`") ? h("code", {}, p.slice(1, -1)) : p);
}
export function markdown(source) {
  const out = [];
  let code = null;
  for (const line of String(source).replace(/\r/g, "").split("\n")) {
    const t = line.trim();
    if (t.startsWith("```")) { if (code) { out.push(h("pre", {}, code.join("\n"))); code = null; } else code = []; continue; }
    if (code) code.push(line);
    else if (t.startsWith("#")) out.push(h("h4", {}, inline(t.replace(/^#+\s*/, ""))));
    else if (/^[*-] /.test(t)) out.push(h("div", { class: "ai-li" }, inline(t.slice(2))));
    else out.push(t ? h("p", {}, inline(line)) : h("br"));
  }
  if (code) out.push(h("pre", {}, code.join("\n")));
  return out;
}

/* ---------- files and sound ---------- */
const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = no; r.readAsDataURL(blob); });
async function photo(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", .8);
  return { kind: 0, mime: "image/jpeg", name: file.name || "photo.jpg", data: url.split(",")[1], url };
}
const TEXT_FILE = /\.(txt|md|csv|json|java|xml|js|py|html|css|kt|log|c|cpp|php|sql)$/i;
async function document_(file) {
  let mime = file.type;
  if (!mime || mime === "application/octet-stream") mime = /\.pdf$/i.test(file.name) ? "application/pdf" : TEXT_FILE.test(file.name) ? "text/plain" : "";
  if (!(mime === "application/pdf" || mime.startsWith("text/") || mime === "application/json")) throw new Error(fr("Type de fichier non pris en charge (PDF ou texte)", "Unsupported file (use PDF or text)"));
  if (file.size > 6 * 1048576) throw new Error(fr("Fichier trop gros (6 Mo max)", "File too big (6 MB max)"));
  return { kind: 1, mime, name: file.name, data: await base64(file) };
}
/* mono 16-bit WAV at 16 kHz: what the server accepts from any phone */
function wav(samples, rate) {
  const step = rate / 16000, n = Math.floor(samples.length / step), view = new DataView(new ArrayBuffer(44 + n * 2));
  const word = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF"); view.setUint32(4, 36 + n * 2, true); word(8, "WAVEfmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, "data"); view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const from = Math.floor(i * step), to = Math.max(from + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let j = from; j < to; j++) sum += samples[j] || 0;
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sum / (to - from))) * 32767, true);
  }
  return new Blob([view], { type: "audio/wav" });
}
const clock = ms => { const n = Math.floor(ms / 1000); return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0"); };

const tool = (icon, label, onclick, cls = "") => h("button", { type: "button", class: "ai-tool " + cls, "aria-label": label, title: label, onclick }, ic(icon));
const share = async words => {
  try { if (navigator.share) await navigator.share({ text: words }); else { await navigator.clipboard.writeText(words); toast(fr("Copié", "Copied")); } } catch {}
};

/* ================= the chat screen ================= */
export function assistant() {
  let chats = load(), chat = blank(), atts = [], live = [], busy = false, rec = null, gone = false;
  const log = h("div", { class: "ai-log" }), tray = h("div", { class: "ai-tray" }), drawer = h("div", { class: "ai-drawer", hidden: true });
  const title = h("b", { class: "ai-title" }, "ESAR AI");
  const input = h("textarea", { rows: 1, maxlength: 4000, dir: "auto", placeholder: fr("Demandez n'importe quoi à ESAR AI...", "Ask ESAR AI anything..."),
    oninput: () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 130) + "px"; state_(); },
    onkeydown: e => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); submit(); } } });
  const recNote = h("div", { class: "ai-rec", hidden: true });
  const send = tool("plane", fr("Envoyer", "Send"), () => submit(), "go");
  const mic = tool("micro", fr("Parler", "Speak"), () => record());
  const clip = tool("clip", fr("Joindre", "Attach"), () => attachMenu());
  const down = () => requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  const state_ = () => { send.disabled = !rec && (busy || (!input.value.trim() && !atts.length)); };

  const save = () => {
    chat.updated = Date.now();
    chats = chats.filter(c => c.id !== chat.id).concat(chat);
    store(chats);
  };

  const ROW = [["Écris une légende pour ma photo", "Write a caption for my photo", "Écris-moi une légende fun et courte pour une photo.", "Write me a fun, short caption for a photo."],
    ["Donne-moi 5 idées de posts", "Give me 5 post ideas", "Donne-moi 5 idées de posts pour aujourd'hui.", "Give me 5 post ideas for today."],
    ["Aide-moi à écrire ma bio", "Help me write my bio", "Aide-moi à écrire une bio courte et sympa.", "Help me write a short, friendly bio."],
    ["Qui a créé ESAR ?", "Who created ESAR?", "Qui a créé ESAR ?", "Who created ESAR?"]];
  const welcome = () => h("div", { class: "ai-welcome" }, h("span", { class: "ai-orb big" }, h("i", { class: "ico ai-spark" })),
    h("h2", {}, fr("Comment puis-je vous aider ?", "How can I help you today?")),
    h("p", {}, fr("Écrivez, parlez, ou partagez une photo ou un fichier", "Ask, speak, or share a photo or file")),
    h("div", { class: "ai-ideas" }, ROW.map(r => h("button", { type: "button", onclick: () => message(aiLang() === "fr" ? r[2] : r[3], []) }, aiLang() === "fr" ? r[0] : r[1]))));

  const mine = m => h("div", { class: "ai-me" },
    (m.att || []).map((a, i) => live[i]?.url && m === chat.messages.at(-1) && a.k === 0 ? h("img", { src: live[i].url, alt: "" })
      : h("span", { class: "ai-chip" }, ic(a.k === 2 ? "micro" : a.k === 0 ? "image" : "clip"), a.n)),
    m.text && h("div", { class: "ai-bubble", dir: "auto" }, m.text));
  const theirs = (m, last) => h("div", { class: "ai-them" }, h("span", { class: "ai-orb" }, h("i", { class: "ico ai-spark" })),
    h("div", { class: "ai-answer", dir: "auto" }, markdown(m.text),
      h("div", { class: "ai-acts" }, tool("copy", fr("Copier", "Copy"), () => navigator.clipboard?.writeText(m.text).then(() => toast(fr("Copié", "Copied")))),
        tool("forward", fr("Partager", "Share"), () => share(m.text)),
        last && tool("flip", fr("Régénérer", "Regenerate"), () => { if (busy) return; chat.messages.pop(); draw(); request(live); }))));

  function draw() {
    title.textContent = chat.title || "ESAR AI";
    log.replaceChildren(...(chat.messages.length ? chat.messages.map((m, i) => m.role === "user" ? mine(m) : theirs(m, i === chat.messages.length - 1)) : [welcome()]));
    state_();
    down();
  }

  function message(words, list) {
    if (busy) return;
    live = list;
    chat.messages.push({ role: "user", text: words, att: list.map(a => ({ n: a.name, k: a.kind })) });
    if (!chat.title) { const t = words || list[0]?.name || ""; chat.title = t.length > 40 ? t.slice(0, 40).trim() + "…" : t; }
    save(); draw(); request(list);
  }

  async function request(list) {
    busy = true; state_();
    const hint = h("small", { hidden: true }, fr("Réveil du serveur... la première réponse peut prendre un moment", "Waking up the server... the first reply can take a moment"));
    const typing = h("div", { class: "ai-them" }, h("span", { class: "ai-orb" }, h("i", { class: "ico ai-spark" })), h("div", {}, h("div", { class: "ai-dots" }, h("i"), h("i"), h("i")), hint));
    log.append(typing); down();
    const slow = setTimeout(() => { hint.hidden = false; }, 8000);
    const asked = chat, recent = asked.messages.slice(-12).map((m, i, all) => {
      const last = i === all.length - 1;
      const o = { role: m.role, text: !last && m.att?.length ? `${m.text} [attached: ${m.att.map(a => a.n).join(", ")}]` : m.text };
      if (last && list.length) o.attachments = list.map(a => ({ mime: a.mime, name: a.name, data: a.data }));
      return o;
    });
    try {
      const answer = await aiChat(recent);
      asked.messages.push({ role: "model", text: answer });
      if (chat === asked) save();
    } catch (e) {
      clearTimeout(slow); typing.remove(); busy = false; state_();
      if (chat !== asked || gone) return;
      const retry = h("button", { type: "button", class: "ai-error", onclick: () => { retry.remove(); request(list); } }, "⚠ " + e.message, h("b", {}, fr("Touchez pour réessayer", "Tap to retry")));
      log.append(retry); down();
      return;
    }
    clearTimeout(slow); busy = false;
    if (!gone && chat === asked) draw(); else state_();
  }

  function submit() {
    if (rec) return rec.stop(true);
    const words = input.value.trim();
    if (busy || (!words && !atts.length)) return;
    const list = atts;
    atts = []; input.value = ""; input.style.height = "auto"; drawTray();
    message(words, list);
  }

  function drawTray() {
    tray.replaceChildren(...atts.map(a => h("span", { class: "ai-chip" }, a.url ? h("img", { src: a.url, alt: "" }) : ic("clip"), h("span", {}, a.name),
      h("button", { type: "button", "aria-label": "remove", onclick: () => { atts = atts.filter(x => x !== a); drawTray(); } }, "×"))));
    state_();
  }

  async function add(accept, read) {
    const files = await pick(accept, true);
    for (const f of files) {
      if (atts.length >= 3) { toast(fr("3 pièces jointes maximum", "Up to 3 attachments")); break; }
      try { atts.push(await read(f)); } catch (e) { toast(read === photo ? fr("Photo illisible", "Couldn't read that photo") : e.message); }
      drawTray();
    }
  }
  function attachMenu() {
    if (busy || rec) return;
    open(h("button", { type: "button", class: "ai-item", onclick: () => { close(); add("image/*", photo); } }, ic("image"), fr("Photo", "Photo")),
      h("button", { type: "button", class: "ai-item", onclick: () => { close(); add("application/pdf,text/*,application/json,.md,.java,.kt,.py,.csv", document_); } }, ic("clip"), fr("Fichier", "File")));
  }

  /* a voice message: recorded, turned into WAV, sent like the app does */
  async function record() {
    if (busy || rec) return;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { return toast(fr("Autorisez le micro pour envoyer un message vocal", "Allow the microphone to send voice messages")); }
    const parts = [], media = new MediaRecorder(stream), began = Date.now();
    media.ondataavailable = e => e.data.size && parts.push(e.data);
    const timer = setInterval(() => {
      recNote.firstChild.textContent = "● " + clock(Date.now() - began);
      if (Date.now() - began > 120000) rec?.stop(true);
    }, 500);
    const finish = sendIt => {
      clearInterval(timer);
      rec = null; recNote.hidden = true; input.hidden = false; mic.hidden = false; clip.hidden = false; state_();
      const dur = Date.now() - began;
      media.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        if (!sendIt) return;
        if (dur < 800) return toast(fr("Message vocal trop court", "Voice message too short"));
        const ctx = new AudioContext();
        try {
          const audio = await ctx.decodeAudioData(await new Blob(parts).arrayBuffer());
          message("", [{ kind: 2, mime: "audio/wav", name: fr("Message vocal ", "Voice message ") + clock(dur), data: await base64(wav(audio.getChannelData(0), audio.sampleRate)) }]);
        } catch { toast(fr("Enregistrement illisible", "Couldn't read the recording")); }
        ctx.close();
      };
      media.stop();
    };
    rec = { stop: finish };
    recNote.replaceChildren(h("b", {}, "● 0:00"), h("span", {}, fr("Enregistrement... touchez envoyer", "Recording... tap send when done")), tool("trash", fr("Annuler", "Cancel"), () => finish(false)));
    recNote.hidden = false; input.hidden = true; mic.hidden = true; clip.hidden = true;
    media.start(); state_();
  }

  /* ---------- the list of chats and the menus ---------- */
  const close = () => { drawer.hidden = true; };
  const open = (...kids) => { drawer.replaceChildren(h("div", { class: "ai-panel" }, ...kids)); drawer.hidden = false; };
  drawer.addEventListener("click", e => { if (e.target === drawer) close(); });
  const fresh = () => { if (busy) return; chat = blank(); atts = []; live = []; drawTray(); close(); draw(); };
  function history() {
    const rows = sorted(chats).map(c => h("div", { class: "ai-row" + (c.id === chat.id ? " on" : "") },
      h("button", { type: "button", class: "ai-open", onclick: () => { if (!busy) { chat = c; live = []; atts = []; drawTray(); draw(); } close(); } },
        c.pinned ? ic("pin") : null, h("span", {}, c.title || "ESAR AI"), h("small", {}, new Date(c.updated).toLocaleDateString(document.documentElement.lang || undefined))),
      h("button", { type: "button", class: "ai-dotsbtn", "aria-label": "menu", onclick: () => menu(c) }, "⋮")));
    open(h("button", { type: "button", class: "ai-new", onclick: fresh }, "+ " + fr("Nouveau chat", "New chat")),
      h("small", { class: "ai-label" }, fr("CONVERSATIONS", "CHATS")), rows.length ? rows : h("p", { class: "muted" }, fr("Aucune conversation pour l'instant", "No chats yet")));
  }
  function menu(c) {
    if (!chats.some(x => x.id === c.id)) return toast(fr("Envoyez d'abord un message", "Send a message first"));
    const item = (icon, name, fn, cls = "") => h("button", { type: "button", class: "ai-item " + cls, onclick: () => { close(); fn(); } }, ic(icon), name);
    open(item("forward", fr("Partager", "Share"), () => share(`ESAR AI — ${c.title}\n\n` + c.messages.map(m => (m.role === "user" ? fr("Moi", "Me") : "ESAR AI") + ": " + m.text).join("\n\n"))),
      item("copy", fr("Renommer", "Rename"), () => { const t = prompt(fr("Renommer la conversation", "Rename chat"), c.title)?.trim(); if (t) { c.title = t; store(chats); draw(); } }),
      item("pin", c.pinned ? fr("Désépingler", "Unpin") : fr("Épingler", "Pin"), () => { c.pinned = !c.pinned; store(chats); history(); }),
      item("trash", fr("Supprimer", "Delete"), () => {
        if (!confirm(fr("Supprimer cette conversation ?", "Delete this chat?"))) return;
        chats = chats.filter(x => x.id !== c.id); store(chats);
        if (chat.id === c.id) { chat = blank(); draw(); }
      }, "danger"));
  }

  draw();
  state.subs.push(() => { gone = true; rec?.stop(false); });
  return h("main", { class: "ai-screen" },
    h("header", { class: "ai-head" }, h("a", { class: "ai-tool", href: "#/", "aria-label": "back" }, ic("back")), tool("clock", fr("Conversations", "Chats"), history), title,
      h("a", { class: "ai-tool", href: "#/aicall", "aria-label": fr("Appeler ESAR AI", "Call ESAR AI") }, ic("phone")),
      h("button", { type: "button", class: "ai-tool ai-plus", "aria-label": fr("Nouveau chat", "New chat"), onclick: fresh }, "+"),
      h("button", { type: "button", class: "ai-tool ai-plus", "aria-label": "menu", onclick: () => menu(chat) }, "⋮")),
    log, tray, h("div", { class: "ai-compose" }, clip, h("div", { class: "ai-field" }, input, recNote), mic, send),
    h("p", { class: "ai-note" }, fr("ESAR AI peut faire des erreurs. Vérifiez les infos importantes.", "ESAR AI can make mistakes. Check important info.")), drawer);
}

/* ================= voice call ================= */
const BUILT = ["Kore:Firm", "Puck:Upbeat", "Aoede:Breezy", "Charon:Informative", "Fenrir:Excitable", "Leda:Youthful", "Sulafat:Warm", "Achird:Friendly"]
  .map(x => x.split(":")).map(([name, style]) => ({ id: "g:" + name, name, style }));

export function aiCall() {
  let voices = BUILT, voice = BUILT[0];
  try { voice = JSON.parse(localStorage.getItem("esar-ai-voice")) || voice; } catch {}
  let ctx, stream, node, source, playing, timer, began = 0, epoch = 0, mode = "off", muted = false, ended = false;
  let chunks = [], before = [], loud = 0, quiet = 0, speech = 0, noise = 0, heardAny = false, waited = 0;
  const history = [];
  const status = h("p", { class: "ai-status" }, w("Tap to start the call")), time = h("small", {}, "00:00"), captions = h("div", { class: "ai-captions" });
  const orb = h("button", { type: "button", class: "ai-call-orb", "aria-label": "ESAR AI", onclick: () => { if (mode === "off") begin(); else if (mode === "speaking") { epoch++; hush(); listen(); } } }, h("i", { class: "ico ai-spark" }));
  const say = (text, m) => { mode = m; status.textContent = text; orb.dataset.mode = m; };
  const caption = line => { captions.append(h("p", { dir: "auto" }, line)); captions.scrollTop = captions.scrollHeight; };

  const hush = () => { try { playing?.stop(); } catch {} playing = null; window.speechSynthesis?.cancel(); };
  const reset = () => { chunks = []; before = []; loud = quiet = speech = 0; heardAny = false; waited = 0; };
  const listen = () => { if (ended) return; reset(); say(muted ? fr("Micro coupé", "Muted") : fr("Je vous écoute...", "Listening..."), "listening"); };

  /* simple voice detection, the same idea as the app: start on a loud sound, stop after 0.9 s of silence */
  function hear(e) {
    if (ended || muted || mode !== "listening") return;
    const data = new Float32Array(e.inputBuffer.getChannelData(0));
    let sum = 0;
    for (const x of data) sum += x * x;
    const rms = Math.sqrt(sum / data.length), seconds = data.length / ctx.sampleRate, limit = Math.max(.021, noise * 3);
    orb.style.setProperty("--level", Math.min(.3, rms * 3));
    if (!heardAny) {
      waited += seconds;
      before.push(data); if (before.length > 4) before.shift();
      if (rms > limit) loud += seconds; else { loud = 0; noise = noise ? noise * .95 + rms * .05 : rms; }
      if (loud >= .08) { heardAny = true; chunks = before.splice(0); }
      else if (waited > 300) end();
      return;
    }
    chunks.push(data); speech += seconds;
    if (rms > limit * .7) quiet = 0; else quiet += seconds;
    if (quiet >= .9 || speech > 20) {
      if (speech - quiet < .4) return listen();
      const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
      chunks.reduce((at, c) => { all.set(c, at); return at + c.length; }, 0);
      base64(wav(all, ctx.sampleRate)).then(audio => turn({ audio: { mime: "audio/wav", data: audio } }));
      say(fr("Je réfléchis...", "Thinking..."), "thinking");
    }
  }

  async function turn(extra) {
    const mine = epoch;
    try {
      const out = await ai("call", { voice: voice.id, lang: aiLang(), skipTts: true, history, ...extra });
      if (ended || mine !== epoch) return;
      const heard = String(out.heard || "").trim(), reply = String(out.reply || "").trim();
      if (heard) { caption(fr("Vous : ", "You: ") + heard); history.push({ role: "user", text: heard }); }
      if (reply) { caption("ESAR AI: " + reply); history.push({ role: "model", text: reply }); }
      if (!reply) return listen();
      say(fr("Préparation de la voix...", "Preparing voice..."), "thinking");
      try { await play(await ai("tts", { voice: voice.id, text: reply.slice(0, 400) }), mine); }
      catch { fallback(reply, mine); }
    } catch (e) {
      if (ended || mine !== epoch) return;
      toast(e.message); listen();
    }
  }

  /* the server sends raw 16-bit sound */
  async function play(out, mine) {
    if (ended || mine !== epoch) return;
    const raw = Uint8Array.from(atob(out.audio), c => c.charCodeAt(0)), view = new DataView(raw.buffer), n = raw.length >> 1;
    const buffer = ctx.createBuffer(1, n, out.sampleRate || 24000), channel = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
    await ctx.resume();
    say(fr("ESAR AI parle... (touchez pour couper)", "Speaking... (tap to interrupt)"), "speaking");
    playing = ctx.createBufferSource(); playing.buffer = buffer; playing.connect(ctx.destination);
    playing.onended = () => { if (mine === epoch) listen(); };
    playing.start();
  }
  /* only when the server could not make the sound: the phone's own voice reads it */
  function fallback(words, mine) {
    if (!window.speechSynthesis) return listen();
    const u = new SpeechSynthesisUtterance(words);
    u.lang = aiLang() === "fr" ? "fr-FR" : "en-US";
    u.onend = u.onerror = () => { if (mine === epoch) listen(); };
    say(fr("ESAR AI parle...", "Speaking..."), "speaking");
    speechSynthesis.speak(u);
  }

  async function begin() {
    if (mode !== "off") return;
    say(fr("Appel en cours...", "Calling..."), "thinking");
    try {
      ctx = new AudioContext();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch { say(fr("Autorisez le micro puis touchez à nouveau", "Allow the microphone, then tap again"), "off"); ctx?.close(); return; }
    if (ended) return stream.getTracks().forEach(t => t.stop());
    source = ctx.createMediaStreamSource(stream);
    node = ctx.createScriptProcessor(2048, 1, 1);
    node.onaudioprocess = hear;
    source.connect(node); node.connect(ctx.destination);
    began = Date.now();
    timer = setInterval(() => { const n = Math.floor((Date.now() - began) / 1000); time.textContent = String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0"); }, 1000);
    turn({ greet: true });
  }

  function end() {
    if (ended) return;
    ended = true; epoch++;
    clearInterval(timer); hush();
    if (node) node.onaudioprocess = null;
    source?.disconnect(); node?.disconnect();
    stream?.getTracks().forEach(t => t.stop());
    ctx?.close().catch(() => {});
  }
  state.subs.push(end);

  const preview = async () => {
    if (mode === "off") return;
    const mine = ++epoch;
    hush(); say(fr("Extrait...", "Playing sample..."), "thinking");
    try { await play(await ai("tts", { voice: voice.id, text: fr("Salut, je suis ESAR AI. On discute ?", "Hi, I'm ESAR AI. Shall we talk?") }), mine); }
    catch (e) { toast(e.message); listen(); }
  };
  const chooser = h("select", { class: "ai-voice", "aria-label": "voice", onchange: () => {
    voice = voices.find(v => v.id === chooser.value) || voice;
    try { localStorage.setItem("esar-ai-voice", JSON.stringify(voice)); } catch {}
    preview();
  } });
  const fill = () => chooser.replaceChildren(...voices.map(v => h("option", { value: v.id, selected: v.id === voice.id }, `${fr("Voix", "Voice")}: ${v.name} · ${v.style}`)));
  fill();
  ai("voices", {}).then(o => { if (o.voices?.length) { voices = o.voices; fill(); } }).catch(() => {});

  const muteBtn = tool("mute", fr("Couper le micro", "Mute"), () => {
    muted = !muted; muteBtn.classList.toggle("on", muted);
    stream?.getAudioTracks().forEach(t => { t.enabled = !muted; });
    if (mode === "listening") listen();
  }, "round");
  return h("main", { class: "ai-callscreen" },
    h("header", {}, h("a", { class: "ai-tool", href: "#/ai", "aria-label": "back" }, ic("back")), h("b", {}, "ESAR AI"), time),
    chooser, orb, status, captions,
    h("footer", {}, muteBtn, h("a", { class: "ai-tool round hang", href: "#/ai", "aria-label": fr("Raccrocher", "End call") }, ic("hang"))));
}
