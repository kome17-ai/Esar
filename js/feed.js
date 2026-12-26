import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, sendPasswordResetEmail, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, query, orderByKey, limitToLast, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const app = initializeApp({
  apiKey: "AIzaSyD59KsB6b516Zc7rciKB8a-YGmtN0SNIP0",
  authDomain: "jeko-b63b0.firebaseapp.com",
  databaseURL: "https://jeko-b63b0-default-rtdb.firebaseio.com",
  projectId: "jeko-b63b0",
  appId: "1:848121286734:web:7c939b1bffa96d0a31331f"
});
const auth = getAuth(app), db = getDatabase(app);
const $ = (id) => document.getElementById(id);
const box = $("posts"), mode = box.dataset.mode;
let posts = [], stop = null, statusKey = "loading";
const cards = new Map();

function status(key) { statusKey = key; $("status").hidden = !key; if (key) $("status").textContent = esar.t(key); }
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
const safe = (u) => typeof u === "string" && u.startsWith("https://") ? u : "";
const count = (n, obj) => Number(n) || (obj && typeof obj === "object" ? Object.keys(obj).length : Number(obj) || 0);
const score = (p) => count(p.likesCount, p.likes) + 2 * count(p.commentsCount) + 3 * count(0, p.shares) + 0.1 * count(p.viewCount, p.views);
const hot = (p) => (score(p) + 1) / Math.pow(Math.max(0, Date.now() - (p.time || 0)) / 3600000 + 2, 1.3);

/* ---------- translation ---------- */
let cache = {};
try { cache = JSON.parse(localStorage.getItem("esar-tr") || "{}"); } catch (e) {}
function looksEnglish(t) {
  const w = t.toLowerCase().match(/\p{L}+/gu) || [];
  const hits = w.filter((x) => /^(the|and|you|to|is|of|my|for|are|this|that|with|hello|i|it|we|big|all|good)$/.test(x)).length;
  return w.length > 0 && hits / w.length >= 0.2;
}
function chunks(t) {  // the service accepts short requests only
  const out = [""];
  for (const part of t.match(/\S+\s*/g) || []) {
    if ((out[out.length - 1] + part).length > 150) out.push("");
    out[out.length - 1] += part.slice(0, 150);
  }
  return out.filter(Boolean);
}
async function translate(text, to) {
  if (!text || (to === "en" && looksEnglish(text))) return text;
  const key = to + ":" + text;
  if (cache[key]) return cache[key];
  const out = [];
  for (const c of chunks(text)) {
    const r = await fetch("https://api.mymemory.translated.net/get?q=" + encodeURIComponent(c) + "&langpair=autodetect|" + to);
    const j = await r.json();
    if (Number(j.responseStatus) !== 200) return text;
    out.push(j.responseData.translatedText);
  }
  cache[key] = out.join(" ");
  try { localStorage.setItem("esar-tr", JSON.stringify(cache)); } catch (e) { cache = {}; }
  return cache[key];
}
async function fill(card) {
  const { title, text } = card.data, lang = esar.lang;
  card.h.textContent = title; card.p.textContent = text;
  card.orig.hidden = true;
  try {
    const [a, b] = await Promise.all([translate(title, lang), translate(text, lang)]);
    if (lang !== esar.lang) return;
    card.h.textContent = a; card.p.textContent = b;
    card.orig.hidden = a === title && b === text;
  } catch (e) { /* keep the original text */ }
}
// translate a post only when it is about to be seen
const seen = new IntersectionObserver((list) => list.forEach((e) => {
  if (e.isIntersecting) { seen.unobserve(e.target); fill(cards.get(e.target.dataset.id)); }
}), { rootMargin: "200px" });

/* ---------- cards ---------- */
function makeCard(p) {
  const card = { node: el("article", "post") };
  card.node.dataset.id = p.id;
  const name = p.authorName || p.author_name || p.username || "ESAR user";
  const head = el("div", "post-head");
  const pic = safe(p.profileImage);
  const av = pic ? Object.assign(el("img", "avatar"), { src: pic, alt: "" }) : el("div", "avatar", name[0].toUpperCase());
  const who = el("div"); who.append(el("strong", "", name));
  card.when = el("small"); who.append(card.when); head.append(av, who);

  const main = p.post_text || p.description_en || "";
  const title = p.title_en && p.title_en !== main ? p.title_en : "";
  card.data = { title, text: main };
  const body = el("div", "post-body");
  card.h = el("h3", "", title); card.p = el("p", "", main);
  card.orig = el("button", "linkbtn"); card.orig.type = "button"; card.orig.hidden = true;
  card.orig.onclick = () => { card.h.textContent = title; card.p.textContent = main; card.orig.hidden = true; };
  body.append(card.h, card.p, card.orig);
  card.node.append(head, body);

  let media = Object.values(p.mediaUrls || {}).map((m) => safe(m && m.url ? m.url : m)).filter(Boolean);
  if (!media.length && safe(p.mediaUrl)) media = [p.mediaUrl];
  for (const url of media) {
    const video = p.mediaType === "video" || /\.(mp4|webm|mov)(\?|$)/i.test(url);
    const m = el(video ? "video" : "img", "media");
    m.src = url;
    if (video) { m.controls = true; m.preload = "metadata"; } else { m.loading = "lazy"; m.alt = ""; }
    card.node.append(m);
  }
  card.foot = el("div", "post-foot"); card.node.append(card.foot);
  return card;
}
function labels(card, p) {
  card.when.textContent = p.time ? new Date(p.time).toLocaleString(esar.lang, { dateStyle: "medium", timeStyle: "short" }) : "";
  card.orig.textContent = esar.t("original");
  card.foot.textContent = "";
  [["♥", count(p.likesCount, p.likes), "likes"], ["💬", count(p.commentsCount), "comments"], ["👁", count(p.viewCount, p.views), "views"], ["↗", count(0, p.shares), "shares"]]
    .forEach(([i, n, k]) => card.foot.append(el("span", "", `${i} ${n} ${esar.t(k)}`)));
}
function render() {
  const list = [...posts].sort((a, b) => mode === "top" ? score(b) - score(a) : mode === "trending" ? hot(b) - hot(a) : (b.time || 0) - (a.time || 0)).slice(0, 50);
  const keep = new Set(list.map((p) => p.id));
  for (const [id, c] of cards) if (!keep.has(id)) { c.node.remove(); cards.delete(id); }
  list.forEach((p, i) => {
    const sig = JSON.stringify([p.post_text, p.title_en, p.description_en, p.mediaUrl, p.mediaUrls, p.authorName, p.profileImage]);
    let c = cards.get(p.id);
    if (!c || c.sig !== sig) {
      if (c) c.node.remove();
      c = makeCard(p); c.sig = sig; cards.set(p.id, c); seen.observe(c.node);
    }
    labels(c, p);
    if (box.children[i] !== c.node) box.insertBefore(c.node, box.children[i] || null);
  });
  status(list.length ? "" : "empty");
}

/* ---------- sign-in and live data ---------- */
onAuthStateChanged(auth, (user) => {
  $("gate").hidden = !!user; $("signout").hidden = !user;
  if (stop) { stop(); stop = null; }
  posts = []; cards.clear(); box.textContent = "";
  if (!user) return status("");
  status("loading");
  stop = onValue(query(ref(db, "posts"), orderByKey(), limitToLast(200)), (snap) => {
    posts = [];
    snap.forEach((s) => {
      const p = s.val();
      if (p && typeof p === "object" && !p.deleted && !/private|only/i.test(p.privacy || p.visibility || "")) posts.push({ ...p, id: s.key });
    });
    render();
  }, (err) => { status(""); $("status").hidden = false; $("status").textContent = err.message; });
});
const fail = () => { $("msg").textContent = esar.t("loginFail"); };
$("gate").addEventListener("submit", (e) => {
  e.preventDefault(); $("msg").textContent = "";
  signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value).catch(fail);
});
$("google").onclick = () => signInWithPopup(auth, new GoogleAuthProvider()).catch(fail);
$("reset").onclick = () => {
  if (!$("email").reportValidity()) return;
  sendPasswordResetEmail(auth, $("email").value.trim()).then(() => { $("msg").textContent = esar.t("resetSent"); }).catch(fail);
};
$("signout").onclick = () => signOut(auth);
document.addEventListener("esar-lang", () => {
  if (statusKey) status(statusKey);
  for (const [id, c] of cards) { labels(c, posts.find((p) => p.id === id)); seen.observe(c.node); }
});
