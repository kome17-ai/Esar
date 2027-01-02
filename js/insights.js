/* The app's Insights screen, with the same numbers: views, followers, engagement, earnings and payout. */
import { R, get } from "./fb.js";
import { h, fail, toast, uid, ic } from "./ui.js";
import { w, s } from "./words.js";
import { api } from "./api.js";
import { money } from "./money.js";

/* replaceChildren that accepts lists and skips empty items */
const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(x => x != null && x !== false));
const DAY = 86400000;
const AUTHOR = ["author_uid", "authorUid", "authorId", "userId", "user_id", "uid", "poster"];
const NEED = { followers: 5000, views: 1000000, rate: 5 };
const short = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "") + "M" : n >= 1000 ? (n / 1000).toFixed(1).replace(".0", "") + "K" : String(n);
const count2 = (p, map, number) => Math.max(count(p, map, "-"), count(p, "-", number));
const count = (p, map, number) => {
  if (p[number] != null && Number.isFinite(Number(p[number]))) return Math.max(0, Number(p[number]));
  const m = p[map];
  return m == null ? 0 : typeof m === "object" ? Object.keys(m).length : Math.max(0, Number(m) || 0);
};
const val = path => get(R(path)).then(x => x.val() || {}).catch(() => ({}));

async function numbers() {
  const me = uid(), now = Date.now();
  const [posts, user, followers, following] = await Promise.all([get(R("posts")).then(x => x.val() || {}), val("users/" + me), val("followers/" + me), val("following/" + me)]);
  const mine = Object.entries(posts).filter(([, p]) => AUTHOR.some(k => p[k] && String(p[k]) === me));
  const rows = await Promise.all(mine.map(async ([id, p]) => {
    const c = Object.values(await val("comments/" + id));
    const written = c.reduce((n, x) => n + 1 + Object.keys(x.replies || {}).length, 0);
    const views = count(p, "views", "viewCount");
    return { p, views, likes: count2(p, "likes", "likesCount"), comments: Math.max(written, count2(p, "comments", "commentsCount")), shares: Math.min(Number(p.shares) || 0, views) };
  }));
  const sum = k => rows.reduce((n, r) => n + r[k], 0);
  let views = sum("views"), before = 0, gained = 0, now30 = 0;
  const people = { ...(user.followers || {}), ...followers };
  gained = Object.values(people).filter(f => { let at = Number(f?.timestamp || f?.createdAt || f?.followedAt || f?.time) || 0; if (at && at < 1e10) at *= 1000; return at && now - at < 30 * DAY; }).length;
  let dayGain = 0;
  for (const [key, d] of Object.entries(user.insights?.daily || {})) {
    const at = Date.parse(key.length === 8 ? `${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6)}` : key);
    if (!at) continue;
    if (now - at <= 30 * DAY) { now30 += Number(d.views) || 0; dayGain += Number(d.newFollowers) || 0; }
    else if (now - at <= 60 * DAY) before += Number(d.views) || 0;
  }
  if (now30 > 0) views = now30;
  if (dayGain > 0) gained = dayGain;
  const likes = sum("likes"), comments = sum("comments"), shares = sum("shares");
  const fans = Object.keys(people).length;
  const seenAll = sum("views");
  const rate = seenAll ? Math.min(100, (likes + comments + shares) / seenAll * 100) : 0;
  const eligible = fans >= NEED.followers && views >= NEED.views && rate >= NEED.rate;
  const estimate = eligible ? Math.min(50000, Math.round(5000 * Math.min(views / 1e6, 10) * Math.min(fans / 5000, 5) * Math.min(rate / NEED.rate, 2))) : 0;
  const wallet = user.esarPay || {};
  const history = Object.values(wallet.transactions || {})
    .filter(t => ["creator_earnings", "promotion_refund"].includes(t.type))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const paid = history.filter(t => t.type === "creator_earnings").reduce((n, t) => n + (Number(t.amount) || 0), 0);
  return { rows, views, before, fans, gained, likes, comments, shares, rate, eligible, estimate, history,
    total: Math.max(paid, Number(user.earnings) || 0, Number(user.totalEarnings) || 0),
    balance: Number(wallet.balance) || 0, following: Object.keys({ ...(user.following || {}), ...following }).length };
}

const stat = (title, value, note, cls) => h("div", { class: "icard " + cls }, h("small", {}, title), h("b", {}, value), note && h("em", {}, note));
const head = (title, sub) => [h("h2", { class: "ih" }, title), sub && h("p", { class: "isub" }, sub)];

export function insights() {
  const box = h("div", { class: "ins" }, h("p", { class: "muted center" }, "…"));
  const reasons = { not_eligible: "You are not eligible for payout yet.", already_paid_this_period: "You already received a payout in the last 30 days.",
    too_many_requests: "Too many attempts. Wait a minute.", payouts_paused: "Payouts are temporarily unavailable. Try later.",
    payouts_unavailable: "Payouts are temporarily unavailable. Try later.", daily_limit_reached: "Payouts are temporarily unavailable. Try later." };
  function draw(n) {
    const change = n.before ? (n.views - n.before) / n.before * 100 : n.views ? 100 : 0;
    const best = n.rows.slice().sort((a, b) => b.views - a.views || b.likes - a.likes)[0];
    const pay = h("button", { type: "button", class: "payout" + (n.eligible ? "" : " off"), onclick: async () => {
      if (!n.eligible) return toast(s("You are not eligible for payout yet."));
      pay.disabled = true; toast(s("Requesting payout..."));
      try { await api("/creator/payout", {}); toast(s("Payout sent to your EsarPay!")); load(); }
      catch (e) { toast(s(reasons[e.message] || "Payout failed. Try again later.")); }
      pay.disabled = false;
    } }, w("Request Payout"));
    const goal = (label, have, need, unit = "") => h("div", { class: "goal" + (have >= need ? " done" : "") },
      h("div", {}, h("span", {}, label), h("b", {}, `${short(Math.floor(have))}${unit} / ${short(need)}${unit}`)),
      h("i", {}, h("u", { style: `width:${Math.min(100, have / need * 100)}%` })));
    put(box, 
      h("button", { type: "button", class: "irefresh", "aria-label": "refresh", onclick: load }, ic("flip")),
      ...head(w("Overview"), w("Your performance over the last 30 days")),
      h("div", { class: "igrid" },
        stat(w("Views"), short(n.views), [`${change >= 0 ? "+" : ""}${change % 1 ? change.toFixed(1) : change}% `, w("vs previous 30 days")], change < 0 ? "down" : "up"),
        stat(w("Followers"), short(n.fans), [`+${short(n.gained)} `, w("in last 30 days")], "teal")),
      stat(w("Engagement"), n.rate.toFixed(1) + "%", [short(n.likes) + " ", w("likes"), ` • ${short(n.comments)} `, w("comments"), ` • ${short(n.shares)} `, w("shares")], n.rate < 2 ? "low" : n.rate < 5 ? "mid" : "high"),
      ...head(w("Earnings")),
      h("div", { class: "igrid" },
        stat(w("Last 30 days"), money(n.estimate), null, "plain"),
        stat(w("Total earnings"), money(n.total), null, "plain")),
      pay,
      h("div", { class: "icard goals" }, h("small", {}, w("To get paid you need")),
        goal(w("Followers"), n.fans, NEED.followers), goal(w("Views"), n.views, NEED.views), goal(w("Engagement"), Number(n.rate.toFixed(1)), NEED.rate, "%")),
      ...head(w("Payout history"), w("Money is paid into your EsarPay")),
      h("div", { class: "icard" }, h("div", { class: "irow" }, h("span", {}, w("EsarPay balance")), h("b", {}, money(n.balance))),
        n.history.length ? n.history.slice(0, 20).map(t => h("div", { class: "irow" },
          h("span", {}, w(t.type === "creator_earnings" ? "Creator payout" : "Promotion refund"), h("small", {}, new Date(t.createdAt).toLocaleDateString(document.documentElement.lang || undefined))),
          h("b", { class: "plus" }, "+" + money(t.amount))))
          : h("p", { class: "muted" }, w("No payouts yet"))),
      ...head(w("Content performance"), w("Your best-performing content in the last 30 days")),
      best ? h("div", { class: "icard" }, h("strong", {}, String(best.p.post_text || best.p.title || best.p.title_en || "Post").slice(0, 80)),
        h("p", {}, w("Views"), ": " + short(best.views)), h("p", {}, w("Likes"), ": " + short(best.likes)), h("p", {}, w("Comments"), ": " + short(best.comments)))
        : h("div", { class: "icard" }, w("No content data yet")),
      h("a", { class: "payout promo", href: "#/promote" }, ic("megaphone"), w("Promote your content")),
      ...head(w("Audience")),
      h("div", { class: "icard" }, h("p", {}, w("Followers"), ": " + short(n.fans)), h("p", {}, w("Following"), ": " + short(n.following)), h("p", {}, w("New followers"), ": " + short(n.gained))),
      h("p", { class: "muted center" }, w("Updated"), " " + new Date().toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })));
  }
  function load() {
    numbers().then(draw).catch(e => {
      put(box, h("div", { class: "icard" }, h("p", {}, w("Insights could not load")), h("p", { class: "muted" }, String(e?.message || e).slice(0, 160)),
        h("button", { type: "button", class: "solid", onclick: load }, w("Try again"))));
      fail(e);
    });
  }
  load();
  return box;
}
