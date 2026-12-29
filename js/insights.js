/* The app's Insights screen: the signed-in person's posts over the last 30 days. */
import { R, get, onValue, query, orderByChild, equalTo } from "./fb.js";
import { h, fail, uid } from "./ui.js";
import { w } from "./words.js";

const DAY = 86400000;
/* reads posts the same way the profile does; if that query is refused, reads all posts and keeps mine */
const once = q => new Promise((ok, no) => onValue(q, ok, no, { onlyOnce: true }));
const myPosts = me => once(query(R("posts"), orderByChild("author_uid"), equalTo(me))).catch(() => get(R("posts")));
const short = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1000 ? (n / 1000).toFixed(1) + "K" : String(n);
const card = (title, value, note, cls = "") => h("div", { class: "sgroup pad stat " + cls }, h("small", {}, title), h("b", {}, value), note && h("em", {}, note));

export function insights() {
  const box = h("div", {}, h("p", { class: "muted center" }, "…"));
  const load = async () => {
    const me = uid();
    const [ps, fr, fg] = await Promise.all([myPosts(me), get(R("followers/" + me)), get(R("following/" + me))]);
    const posts = Object.entries(ps.val() || {}).filter(([, p]) => p.author_uid === me);
    const now = Date.now(), recent = posts.filter(([, p]) => now - (p.time || 0) < 30 * DAY);
    const views = p => Math.max(Number(p.views) || 0, Number(p.viewCount) || 0);
    const likes = p => Object.keys(p.likes || {}).length;
    const rows = await Promise.all(recent.map(async ([id, p]) => {
      const c = Object.values((await get(R("comments/" + id)).catch(() => null))?.val() || {});
      return { p, views: views(p), likes: likes(p), comments: c.reduce((n, x) => n + 1 + Object.keys(x.replies || {}).length, 0) };
    }));
    const sum = k => rows.reduce((n, r) => n + r[k], 0);
    const total = sum("views"), before = posts.filter(([, p]) => { const age = now - (p.time || 0); return age >= 30 * DAY && age < 60 * DAY; }).reduce((n, [, p]) => n + views(p), 0);
    const change = before ? Math.round((total - before) / before * 100) : total ? 100 : 0;
    const rate = total ? (sum("likes") + sum("comments")) / total * 100 : 0;
    const best = rows.slice().sort((a, b) => b.views - a.views || b.likes - a.likes)[0];
    const followers = Object.keys(fr.val() || {}).length, following = Object.keys(fg.val() || {}).length;
    box.replaceChildren(
      h("h2", {}, w("Overview")), h("p", { class: "muted" }, w("Your performance over the last 30 days")),
      h("div", { class: "pair" },
        card(w("Views"), short(total), [`${change >= 0 ? "+" : ""}${change}% `, w("vs previous 30 days")], "good"),
        card(w("Followers"), short(followers))),
      card(w("Engagement"), rate.toFixed(1) + "%", [sum("likes") + " ", w("likes"), ` • ${sum("comments")} `, w("comments")], "rate"),
      h("h2", {}, w("Content performance")), h("p", { class: "muted" }, w("Your best-performing content in the last 30 days")),
      best ? h("div", { class: "sgroup pad" }, h("b", {}, String(best.p.post_text || best.p.title_en || "Post").slice(0, 80)),
        h("p", { class: "muted" }, w("Views"), ": " + short(best.views)), h("p", { class: "muted" }, w("Likes"), ": " + best.likes), h("p", { class: "muted" }, w("Comments"), ": " + best.comments))
        : h("div", { class: "sgroup pad" }, w("No posts in the last 30 days")),
      h("h2", {}, w("Audience")),
      h("div", { class: "sgroup pad" }, h("p", {}, w("Followers"), ": " + followers), h("p", {}, w("Following"), ": " + following)),
      h("h2", {}, w("Earnings")),
      h("div", { class: "sgroup pad" }, w("See your earnings and request payouts in the Esar app.")),
      h("p", { class: "muted center" }, w("Updated"), " " + new Date().toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })));
  };
  const start = () => load().catch(e => {
    box.replaceChildren(h("div", { class: "sgroup pad center" }, h("p", {}, w("Insights could not load")), h("p", { class: "muted" }, String(e?.message || e).slice(0, 160)),
      h("button", { type: "button", class: "solid", onclick: start }, w("Try again"))));
    fail(e);
  });
  start();
  return box;
}
