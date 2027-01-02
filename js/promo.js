/* Promotion, the same as in the app: pick a post, pay with EsarPay, and it is shown to the reach you bought. */
import { R, get, onValue } from "./fb.js";
import { h, fail, toast, state, uid, ic, safe } from "./ui.js";
import { w, s } from "./words.js";
import { api } from "./api.js";
import { card } from "./posts.js";
import { currency as mineCurrency, money as local } from "./money.js";

/* replaceChildren that accepts lists and skips empty items */
const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(x => x != null && x !== false));
const GOALS = ["More profile visits", "More post engagement", "More followers", "More website visits", "More video views"];
const AUDIENCES = ["Automatic audience", "People interested in my content", "People near me", "My followers", "Everyone"];
const DAYS = [1, 3, 5, 7, 14, 30];
const WHOLE = ["XAF", "XOF", "JPY", "KRW", "UGX", "RWF"];
const money = (v, c) => (WHOLE.includes(c) ? Math.ceil(v).toLocaleString("en") : Number(v).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + " " + c;
const short = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "") + "M" : n >= 1000 ? (n / 1000).toFixed(1).replace(".0", "") + "K" : String(n);
const AUTHOR = ["author_uid", "authorUid", "authorId", "userId", "user_id", "uid", "poster"];
const ERRORS = { insufficient_balance: "Not enough EsarPay balance.", post_already_promoted: "This post already has an active promotion.",
  not_your_post: "You can only promote your own posts.", rates_unavailable: "Prices are temporarily unavailable.",
  promotions_paused: "Promotions are temporarily unavailable.", too_many_requests: "Too many attempts. Wait a minute.", invalid_request: "Invalid promotion details." };

export function promote(chosen) {
  const box = h("div", { class: "ins" }, h("p", { class: "muted center" }, "…"));
  let price = null, posts = [], balance = 0, busy = false;
  const mine = h("div", {});

  const loadMine = () => api("/promotion/mine").then(({ promotions }) => {
    put(mine, (promotions.length ? promotions.map(p => {
      const done = Number(p.deliveredReach) || 0, all = Number(p.targetReach) || 1;
      const post = posts.find(x => x.id === p.postId);
      return h("div", { class: "icard" },
        h("div", { class: "irow" }, h("strong", {}, post?.title || "Post"), h("span", { class: "pill " + p.status }, w(p.status === "active" ? "Active" : p.status === "completed" ? "Completed" : "Ended"))),
        h("div", { class: "goal" }, h("div", {}, h("span", {}, w("Reached")), h("b", {}, `${short(done)} / ${short(all)}`)), h("i", {}, h("u", { style: `width:${Math.min(100, done / all * 100)}%` }))),
        h("p", { class: "muted" }, money(p.displayCost ?? p.cost, p.displayCurrency || "XAF"), " • " + new Date(p.createdAt).toLocaleDateString(document.documentElement.lang || undefined),
          p.refundedAmount ? [" • ", w("Refunded"), " " + money(p.refundedAmount, "XAF")] : null));
    }) : [h("div", { class: "icard muted" }, w("No promotions yet"))]));
  }).catch(() => put(mine, h("div", { class: "icard muted" }, w("Your promotions could not load"))));

  function draw() {
    let currency = price.perUsd[mineCurrency()] ? mineCurrency() : "XAF";
    const select = (label, options, picked) => {
      const el = h("select", { onchange: () => estimate() }, options.map(([v, t]) => h("option", { value: v, selected: v === picked }, t)));
      return [h("label", { class: "jf" }, h("span", {}, w(label)), el), el];
    };
    const [postRow, post] = select("Content", posts.length ? posts.map(p => [p.id, p.title]) : [["", s("No posts available")]], chosen);
    const [goalRow, goal] = select("Goal", GOALS.map(g => [g, s(g)]));
    const [whoRow, who] = select("Audience", AUDIENCES.map(a => [a, s(a)]));
    const [dayRow, days] = select("Duration", DAYS.map(d => [String(d), d + " " + s(d > 1 ? "days" : "day")]), "3");
    const [curRow, cur] = select("Payment: EsarPay", Object.keys(price.perUsd).sort().map(c => [c, c]), currency);
    const budget = h("input", { type: "number", inputmode: "decimal", min: "0", step: "any", oninput: () => estimate() });
    const reachText = h("b", {}), costText = h("span", {}), start = h("button", { type: "button", class: "payout", onclick: review }, w("Start promotion"));
    const unit = () => price.pricePer1000Usd * price.perUsd[cur.value];
    const reach = () => {
      const r = Math.floor((Number(budget.value) || 0) / unit() * 1000 + 1e-6);
      return r < price.minReach ? 0 : Math.min(r, price.maxReach);
    };
    const cost = r => r / 1000 * unit();
    function estimate() {
      const r = reach();
      budget.placeholder = s("Budget in") + " " + cur.value;
      reachText.textContent = `${short(r)} ${s("people")}`;
      costText.textContent = r ? `${s("You pay about")} ${money(cost(r), cur.value)}` : `${s("Minimum budget is")} ${money(cost(price.minReach), cur.value)}`;
    }
    function review() {
      if (busy) return;
      if (!post.value) return toast(s("You need a post to promote"));
      const r = reach();
      if (!r) return toast(`${s("Minimum budget is")} ${money(cost(price.minReach), cur.value)}`);
      const sure = confirm(`${s("Reach")}: ${short(r)} ${s("people")}\n${s("About")} ${money(cost(r), cur.value)} ${s("will be taken from your EsarPay now. If fewer people see your post before the promotion ends, the unused part is refunded.")}`);
      if (!sure) return;
      busy = true; start.disabled = true; toast(s("Processing payment..."));
      api("/promotion/create", { postId: post.value, reach: r, days: Number(days.value), goal: goal.value, audience: who.value, currency: cur.value })
        .then(o => { toast(`${s("Promotion started")} • ${money(o.displayCost, o.currency)}`); chosen = ""; load(); })
        .catch(e => toast(s(ERRORS[e.message] || "Could not start promotion. Check your EsarPay history before trying again.")))
        .finally(() => { busy = false; start.disabled = false; });
    }
    put(box, 
      h("div", { class: "phero" }, ic("megaphone"), h("h2", {}, w("Promote your content")), h("p", {}, w("Show your post to more people. You pay only for the reach you choose."))),
      h("div", { class: "icard irow" }, h("span", {}, w("EsarPay balance")), h("b", {}, local(balance))),
      h("div", { class: "icard form" }, postRow, goalRow, whoRow, dayRow, curRow, h("label", { class: "jf" }, h("span", {}, w("Budget")), budget)),
      h("div", { class: "icard estimate" }, h("small", {}, w("Guaranteed reach")), reachText, costText),
      start,
      h("h2", { class: "ih" }, w("Your promotions")), mine);
    estimate();
  }

  function load() {
    Promise.all([api("/promotion/pricing"), get(R("posts")).then(x => x.val() || {}), get(R(`users/${uid()}/esarPay/balance`)).then(x => Number(x.val()) || 0).catch(() => 0)])
      .then(([p, all, b]) => {
        price = p; balance = b;
        posts = Object.entries(all).filter(([, x]) => AUTHOR.some(k => x[k] && String(x[k]) === uid()))
          .sort((a, b) => (b[1].time || 0) - (a[1].time || 0))
          .map(([id, x]) => ({ id, title: String(x.post_text || x.title_en || x.description_en || (x.videoUrl ? "Video" : "Photo")).slice(0, 60) }));
        draw(); loadMine();
      })
      .catch(e => put(box, h("div", { class: "icard" }, h("p", {}, w("Could not load prices. Check your connection.")), h("p", { class: "muted" }, String(e.message || e)),
        h("button", { type: "button", class: "solid", onclick: load }, w("Try again")))));
  }
  load();
  return box;
}

/* Promoted posts at the top of Home. A view is counted once the post has been on screen for a second. */
export function sponsored() {
  const holder = h("div", { class: "sponsored" }), timers = new Map();
  let gone = false;
  const watcher = new IntersectionObserver(entries => entries.forEach(e => {
    const el = e.target, id = el.dataset.promo;
    if (!e.isIntersecting) { clearTimeout(timers.get(id)); return; }
    timers.set(id, setTimeout(() => { watcher.unobserve(el); api("/promotion/impression", { promotionId: id }).catch(() => {}); }, 1000));
  }), { threshold: .5 });
  state.subs.push(() => { gone = true; watcher.disconnect(); timers.forEach(clearTimeout); });
  api("/promotion/feed").then(async ({ promotions }) => {
    for (const { promotionId, postId } of promotions.slice(0, 2)) {
      const p = (await get(R("posts/" + postId))).val();
      if (gone) return;
      if (!p || state.hidden[postId]) continue;
      const c = card(postId, p, () => wrap.remove());
      c.el.removeAttribute("id");
      const wrap = h("div", { "data-promo": promotionId }, h("small", { class: "adtag" }, ic("megaphone"), w("Sponsored")), c.el);
      holder.append(wrap); watcher.observe(wrap);
    }
  }).catch(() => {});
  return holder;
}
