/* Hashtags and tagging friends. A hashtag is read from the words of a post, so posts from the app count too. */
import { R, get, set, query, orderByKey, limitToLast } from "./fb.js";
import { h, safe, fail, user, nameOf, photoOf, avatar, state, uid, ic } from "./ui.js";
import { w, s } from "./words.js";

const LINK = /(?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,!?;:)\]]/gi;
const TAG = /(^|[^\p{L}\p{M}\p{N}_&\/#])#([\p{L}\p{M}\p{N}_]{2,40})/gu;
export const words = p => p.post_text || p.description_en || p.title_en || p.description || p.text || p.title || "";
export const tagsOf = text => [...new Set([...String(text || "").matchAll(TAG)].map(m => m[2].toLowerCase()))];
export const tagHref = tag => "#/tag/" + encodeURIComponent(tag);
export const followsAny = text => tagsOf(text).find(x => state.tags?.[x]);
/* posts with a hashtag I follow rank as if they were newer */
export const rank = (p, time) => (time || 0) + (followsAny(words(p)) ? 12 * 3600 * 1000 : 0);

/* turns every #word inside an element into a link, also after a translation rewrites it */
export function linkify(box) {
  const run = () => {
    watch.disconnect();
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), nodes = [];
    while (walk.nextNode()) if (!walk.currentNode.parentElement.closest("a,button") && /#|https?:|www\./i.test(walk.currentNode.data)) nodes.push(walk.currentNode);
    for (const node of nodes) {
      const text = node.data, parts = [];
      let at = 0;
      const found = [...text.matchAll(LINK)].map(m => ({ start: m.index, text: m[0], url: /^www\./i.test(m[0]) ? "https://" + m[0] : m[0] }));
      for (const m of text.matchAll(TAG)) {
        const start = m.index + m[1].length;
        if (!found.some(f => start >= f.start && start < f.start + f.text.length)) found.push({ start, text: "#" + m[2], tag: m[2].toLowerCase() });
      }
      for (const f of found.sort((a, b) => a.start - b.start)) {
        parts.push(text.slice(at, f.start), h("a", f.tag ? { class: "htag", href: tagHref(f.tag), onclick: e => e.stopPropagation() }
          : { class: "xlink", href: f.url, target: "_blank", rel: "noopener noreferrer", onclick: e => e.stopPropagation() }, f.text));
        at = f.start + f.text.length;
      }
      if (parts.length) node.replaceWith(...[...parts, text.slice(at)].filter(x => x !== ""));
    }
    watch.observe(box, { childList: true, subtree: true, characterData: true });
  };
  const watch = new MutationObserver(run);
  if (box) run();
  return box;
}

export async function recentPosts(n = 400) {
  const list = [];
  (await get(query(R("posts"), orderByKey(), limitToLast(n)))).forEach(c => { list.push([c.key, c.val()]); });
  return list.filter(([id, p]) => p && !state.hidden[id]);
}
/* most used first, counting recent posts */
export function popular(posts, n = 20) {
  const count = {};
  posts.forEach(([, p]) => tagsOf(words(p)).forEach(x => count[x] = (count[x] || 0) + 1));
  return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, n);
}

export function followButton(tag) {
  const b = h("button", { type: "button", class: "tg-follow" });
  const paint = () => { const on = !!state.tags?.[tag]; b.classList.toggle("on", on); b.textContent = s(on ? "Following" : "Follow"); };
  b.onclick = () => {
    const on = !state.tags?.[tag];
    (state.tags ||= {})[tag] = on || undefined;
    paint();
    set(R(`users/${uid()}/followedTags/${tag}`), on || null).catch(fail);
  };
  paint();
  return b;
}

export function tagHeader(tag) {
  const count = h("small", {}, "");
  recentPosts().then(list => { const n = list.filter(([, p]) => tagsOf(words(p)).includes(tag)).length; count.textContent = n + " " + s(n === 1 ? "post" : "posts"); }).catch(() => {});
  return h("div", { class: "tg-head" }, h("span", { class: "tg-mark" }, "#"), h("div", { class: "grow" }, h("h2", { dir: "auto" }, "#" + tag), count), followButton(tag));
}

export function tagsPage() {
  const box = h("div", { class: "sgroup" }, h("p", { class: "muted center pad" }, s("Loading…")));
  recentPosts().then(list => {
    const top = popular(list, 40), mine = Object.keys(state.tags || {}).filter(x => state.tags[x] && !top.some(([t]) => t === x));
    const rows = [...top, ...mine.map(x => [x, 0])].map(([tag, n]) => h("div", { class: "tg-row" }, h("span", { class: "tg-mark" }, "#"),
      h("a", { class: "grow", href: tagHref(tag) }, h("b", { dir: "auto" }, "#" + tag), h("small", {}, n + " " + s(n === 1 ? "post" : "posts"))), followButton(tag)));
    box.replaceChildren(...(rows.length ? rows : [h("p", { class: "muted center pad" }, w("No hashtags yet. Add one like #music to your next post."))]));
  }).catch(e => { box.replaceChildren(); fail(e); });
  return box;
}

/* a row of popular hashtags for the home screen; hidden while there are none */
export function tagStrip() {
  const row = h("div", { class: "tg-strip", hidden: true });
  recentPosts(150).then(list => {
    const top = popular(list, 10);
    row.replaceChildren(...top.map(([tag]) => h("a", { href: tagHref(tag) }, "#" + tag)), h("a", { class: "more", href: "#/tags" }, w("See all")));
    row.hidden = !top.length;
  }).catch(() => {});
  return row;
}

/* chips under the writing box: popular hashtags, narrowed by what is being typed after # */
export function tagSuggest(area) {
  const row = h("div", { class: "tg-strip" });
  let top = [];
  const draw = () => {
    const typing = area.value.slice(0, area.selectionStart).match(/#([\p{L}\p{M}\p{N}_]*)$/u)?.[1].toLowerCase();
    const used = tagsOf(area.value);
    const list = top.filter(x => (typing != null ? x.startsWith(typing) && x !== typing : !used.includes(x))).slice(0, 10);
    row.replaceChildren(...list.map(tag => h("button", { type: "button", onclick: () => {
      const at = area.selectionStart, before = area.value.slice(0, at), after = area.value.slice(at);
      const head = typing != null ? before.replace(/#[\p{L}\p{M}\p{N}_]*$/u, "") : before + (before && !/\s$/.test(before) ? " " : "");
      area.value = head + "#" + tag + " " + after;
      area.focus();
      area.selectionStart = area.selectionEnd = head.length + tag.length + 2;
      area.dispatchEvent(new Event("input"));
    } }, "#" + tag)));
    row.hidden = !list.length;
  };
  ["input", "click", "keyup"].forEach(n => area.addEventListener(n, draw));
  recentPosts().then(list => {
    const found = popular(list, 60).map(x => x[0]);
    top = [...found, ...["esar", "music", "football", "comedy", "dance", "cameroon237", "fashion", "food"].filter(x => !found.includes(x))];
    draw();
  }).catch(() => {});
  row.hidden = true;
  return row;
}

/* ---------- tagging friends ---------- */
export const taggedNames = p => Object.entries(p.tags || {}).filter(([, n]) => typeof n === "string");
export function tagLine(p, cls = "tg-with") {
  const list = taggedNames(p);
  return list.length ? h("div", { class: cls }, ic("person"), h("span", {}, w("with")), list.map(([id, name]) => h("a", { href: "#/u/" + id, dir: "auto", onclick: e => e.stopPropagation() }, name))) : null;
}

/* pick from the people I follow; `picked` is a Map of uid -> name */
export function pickFriends(picked, done) {
  const list = h("div", { class: "tg-people" }, h("p", { class: "muted center" }, s("Loading…")));
  const find = h("input", { type: "search", placeholder: s("Search friends"), oninput: () => {
    const q = find.value.trim().toLowerCase();
    [...list.children].forEach(x => x.hidden = !x.textContent.toLowerCase().includes(q));
  } });
  const close = () => { veil.remove(); removeEventListener("hashchange", close); done(); };
  const veil = h("div", { class: "veil", onclick: e => { if (e.target === veil) close(); } },
    h("div", { class: "sheet" }, h("h3", {}, w("Tag friends")), find, list, h("button", { type: "button", class: "tg-done", onclick: close }, w("Done"))));
  addEventListener("hashchange", close);
  document.body.append(veil);
  get(R("following/" + uid())).then(async x => {
    const ids = Object.keys(x.val() || {}).filter(id => id !== uid()).slice(0, 200);
    const people = await Promise.all(ids.map(async id => [id, await user(id)]));
    const rows = people.filter(([, u]) => u).map(([id, u]) => {
      const tick = h("input", { type: "checkbox", checked: picked.has(id) });
      tick.onchange = () => {
        if (tick.checked && picked.size >= 20) tick.checked = false;
        else if (tick.checked) picked.set(id, nameOf(u)); else picked.delete(id);
      };
      return h("label", {}, avatar(photoOf(u), nameOf(u), 40), h("span", { class: "grow", dir: "auto" }, nameOf(u)), tick);
    });
    list.replaceChildren(...(rows.length ? rows : [h("p", { class: "muted center" }, w("Follow people first, then you can tag them."))]));
  }).catch(fail);
}
