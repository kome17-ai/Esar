import { lang } from "./i18n.js";
import es from "./ui-es.js";

const SERVER = "https://esar-notify-server.onrender.com";
const BUILT = { es };
const SKIP = "script,style,textarea,[contenteditable],select.lang,.txt,.bio,.bubble,.av,[data-notr]";
const ATTRS = ["placeholder", "aria-label", "title"];
const TAILS = ["started following you", "sent you a message", "commented on your post", "replied to your comment", "tagged you in a post", "shared a new post"];
const maps = {}, asked = {}, texts = new WeakMap(), attrs = new WeakMap();

export function addWords(code, words) { maps[code] = { ...words, ...maps[code] }; }

function mapFor(code) {
  if (!maps[code] || !maps[code].__read) {
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem("esar-ui-" + code) || "{}"); } catch {}
    maps[code] = { ...stored, ...BUILT[code], ...maps[code], __read: "1" };
  }
  return maps[code];
}

function one(map, str) {
  if (Object.hasOwn(map, str)) return map[str];
  const tail = TAILS.find(t => str.endsWith(" " + t));
  if (tail && map[tail]) return str.slice(0, -tail.length) + map[tail];
  const m = str.match(/^([^\p{L}]*)(.*?)([^\p{L}.!?…)]*)$/u);
  if (m && (m[1] || m[3]) && Object.hasOwn(map, m[2])) return m[1] + map[m[2]] + m[3];
  return null;
}

export function say(str) {
  const code = lang();
  if (code === "en" || typeof str !== "string" || !str.trim()) return str;
  const map = mapFor(code), clean = str.replace(/\s+/g, " ").trim();
  let out = one(map, clean);
  if (out == null && / · |: /.test(clean)) {
    const parts = clean.split(/( · |: )/).map((p, i) => i % 2 ? p : one(map, p) ?? p).join("");
    if (parts !== clean) out = parts;
  }
  return out == null ? str : str.match(/^\s*/)[0] + out + str.match(/\s*$/)[0];
}

function text(node) {
  const el = node.parentElement;
  if (!el || el.closest(SKIP)) return;
  let rec = texts.get(node);
  if (!rec || node.data !== rec.shown) rec = { source: node.data };
  rec.shown = say(rec.source);
  texts.set(node, rec);
  if (node.data !== rec.shown) node.data = rec.shown;
}

function attributes(el) {
  if (el.closest("[data-notr]")) return;
  for (const name of ATTRS) {
    const now = el.getAttribute(name);
    if (!now) continue;
    const all = attrs.get(el) || {};
    let rec = all[name];
    if (!rec || now !== rec.shown) rec = { source: now };
    rec.shown = say(rec.source);
    all[name] = rec;
    attrs.set(el, all);
    if (now !== rec.shown) el.setAttribute(name, rec.shown);
  }
}

function walk(root) {
  if (root.nodeType === 3) return text(root);
  if (root.nodeType !== 1) return;
  attributes(root);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) n.nodeType === 3 ? text(n) : attributes(n);
}

const repaint = () => { document.documentElement.lang = lang(); walk(document.body); };

async function fetchMap(code, tries = 0) {
  if (code === "en" || code !== lang() || (asked[code] && !tries)) return;
  asked[code] = true;
  try {
    const r = await (await fetch(SERVER + "/lang/" + code)).json();
    if (!r.ok) throw new Error(r.error);
    const map = mapFor(code);
    Object.assign(map, r.map, BUILT[code]);
    try { localStorage.setItem("esar-ui-" + code, JSON.stringify(r.map)); } catch {}
    repaint();
    if (r.problem) console.warn("language", r.problem);
    if (r.pending && tries < 40) return setTimeout(() => fetchMap(code, tries + 1), 8000);
  } catch (e) {
    console.warn("language", e);
    if (tries < 10) return setTimeout(() => fetchMap(code, tries + 1), 8000);
  }
  asked[code] = false;
}

export function useLanguage() { repaint(); fetchMap(lang()); }

const ask = window.confirm.bind(window);
window.confirm = message => ask(String(message).split("\n").map(say).join("\n"));
new MutationObserver(list => {
  if (lang() === "en") return;
  for (const m of list) {
    if (m.type === "characterData") text(m.target);
    else if (m.type === "attributes") attributes(m.target);
    else m.addedNodes.forEach(walk);
  }
}).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
window.addEventListener("esar-lang", () => setTimeout(useLanguage));
setTimeout(useLanguage);
