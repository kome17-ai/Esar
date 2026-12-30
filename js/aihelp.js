/* ESAR AI on the web: the same server calls the app makes (AiClient), and the "write with AI" buttons. */
import { api } from "./api.js";
import { lang } from "./i18n.js";
import { h, toast } from "./ui.js";
import { w, s } from "./words.js";

export const aiLang = () => lang() === "fr" ? "fr" : "en";
export const fr = (french, english) => aiLang() === "fr" ? french : s(english);

export async function ai(path, body) {
  let data;
  try { data = await api("/ai/" + path, body); }
  catch (e) {
    if (e.name === "AbortError" || e instanceof TypeError) throw new Error(fr("Pas de connexion, réessayez", "No connection, try again"));
    throw new Error(/^http_404/.test(e.message) ? "AI is not on the server yet (404)" : /^http_/.test(e.message) ? fr("Le serveur n'est pas prêt, réessayez", "Server not ready, try again in a minute") : e.message);
  }
  if (!data.ok) throw new Error(data.error || fr("L'IA est occupée, réessayez", "AI is busy, try again"));
  return data;
}
const text = data => { const t = String(data.text || "").trim(); if (!t) throw new Error("Empty answer, try again"); return t; };
export const aiChat = messages => ai("chat", { messages, lang: aiLang() }).then(text);
export const aiCaption = (idea, tone) => ai("caption", { text: idea, tone, lang: aiLang() }).then(text);
export const aiBio = (name, about, tone) => ai("bio", { name, text: about, tone, lang: aiLang() }).then(text);
export const aiReplies = messages => ai("replies", { messages }).then(d => (d.items || []).filter(Boolean));

/* like the app: if the check cannot be reached, the person is never stuck */
export async function allowed(words) {
  if (!words) return true;
  const open = new Promise(done => setTimeout(() => done({ allowed: true }), 8000));
  const res = await Promise.race([ai("moderate", { text: words }).catch(() => ({ allowed: true })), open]);
  if (res.allowed === false) toast(s("This can't be posted") + (res.reason ? ": " + res.reason : ""));
  return res.allowed !== false;
}

const TONES = [["friendly", "Friendly"], ["funny", "Funny"], ["professional", "Professional"], ["inspiring", "Inspiring"], ["romantic", "Romantic"]];

/* A button that writes into `target`. `make(current, tone)` returns the new words. */
export function writer(target, make, { label = "Write with AI", tones = false } = {}) {
  const tone = tones ? h("select", { class: "ai-tone", "aria-label": s("Tone") }, TONES.map(([v, n]) => h("option", { value: v }, s(n)))) : null;
  let before = null;
  const put = value => { target.value = target.maxLength > 0 ? value.slice(0, target.maxLength) : value; target.dispatchEvent(new Event("input", { bubbles: true })); };
  const undo = h("button", { type: "button", class: "ai-undo", hidden: true, onclick: () => { put(before); undo.hidden = true; } }, w("Undo"));
  const name = h("span", {}, w(label));
  const go = h("button", { type: "button", class: "ai-write", onclick: async () => {
    go.disabled = true; go.classList.add("busy");
    const old = target.value;
    try { const out = await make(old.trim(), tone?.value || "friendly"); before = old; put(out); undo.hidden = false; }
    catch (e) { toast(e.message); }
    go.disabled = false; go.classList.remove("busy");
  } }, h("i", { class: "ico ai-spark" }), name);
  return h("div", { class: "ai-bar" }, go, tone, undo);
}

/* for everything that has no special server route: ask the assistant and keep only the text */
export const ask = instruction => aiChat([{ role: "user", text: (instruction + "\nReply with only the finished text: no title, no quotes, no explanation, no markdown.").slice(0, 3900) }])
  .then(t => t.replace(/\*\*/g, "").replace(/^["“]|["”]$/g, "").trim());
