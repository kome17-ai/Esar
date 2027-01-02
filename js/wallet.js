/* EsarPay wallet, the verified badge and gifts. The server does every money movement. */
import { R, get, auth } from "./fb.js";
import { h, fail, toast, uid, ic, state, tick } from "./ui.js";
import { w, s } from "./words.js";
import { api } from "./api.js";
import { money, ready, currency, setCurrency, convert, CURRENCIES } from "./money.js";

const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(x => x != null && x !== false));
const ERRORS = { insufficient_balance: "Not enough EsarPay balance.", topup_not_ready: "Top up is not open yet.", invalid_amount: "That amount is not allowed.",
  already_verified: "You are already verified.", not_live: "This live has ended.", own_gift: "You cannot gift yourself.", not_in_battle: "That person is no longer in the battle.", payout_unavailable: "Payouts are paused for a moment. Your gifts are safe.", nothing_to_sell: "No gifts to sell yet.", too_many_requests: "Too many attempts. Wait a minute." };
export const why = e => s(ERRORS[e.message] || "That did not work. Try again.");

export function currencySelect(onchange) {
  let names; try { names = new Intl.DisplayNames(["en"], { type: "currency" }); } catch {}
  return h("select", { class: "lang", "aria-label": s("Currency"), onchange: e => { setCurrency(e.target.value); onchange?.(); } },
    CURRENCIES.map(c => h("option", { value: c, selected: c === currency() }, c + " - " + (names?.of(c) || c))));
}

/* the payment page sends the person back with these in the address */
export async function finishTopup() {
  const q = new URLSearchParams(location.search), txRef = q.get("topup"), id = q.get("transaction_id");
  if (!txRef && !q.get("tx_ref")) return;
  history.replaceState(null, "", location.pathname + "#/wallet");
  if (!txRef && !id) return toast(s("Payment was not completed"));
  try { const r = await api("/store/topup/confirm", txRef ? { txRef } : { transactionId: id }); toast(s("Money added to EsarPay") + (r.amount ? ": " + money(r.amount) : "")); }
  catch { toast(s("Not received yet. If you approved it, your balance updates in a few minutes.")); }
}

export function verifyPage() {
  const box = h("div", { class: "ins" }, h("p", { class: "muted center" }, "…"));
  const load = () => Promise.all([api("/store/config"), ready()]).then(([c]) => {
    const buy = (plan, title) => h("button", { type: "button", class: "plan" + (plan === "year" ? " best" : ""), onclick: async e => {
      const p = c.plans[plan];
      if (c.balance < p.price) { toast(s("Not enough EsarPay balance.")); location.hash = "#/wallet"; return; }
      if (!confirm(`${s(title)}: ${money(p.price)}\n${s("Pay from EsarPay?")}`)) return;
      const b = e.currentTarget; b.disabled = true;
      try { await api("/store/verify", { plan }); toast(s("You are verified!")); load(); }
      catch (err) { toast(why(err)); b.disabled = false; }
    } }, h("span", {}, w(title)), h("b", {}, money(c.plans[plan].price)), plan === "year" && h("em", {}, w("2 months free")));
    put(box,
      h("div", { class: "walletcard" }, tick(), h("b", {}, w(c.verified ? "You are verified" : "Get verified")),
        h("em", {}, c.verifiedUntil ? s("Active until") + " " + new Date(c.verifiedUntil).toLocaleDateString(document.documentElement.lang || undefined) : s("A blue badge beside your name, everywhere on Esar."))),
      (!c.verified || c.verifiedUntil) && [buy("month", "1 month"), buy("year", "1 year")],
      h("div", { class: "icard irow" }, h("span", {}, w("EsarPay balance")), h("b", {}, money(c.balance))),
      h("a", { class: "payout promo", href: "#/wallet" }, w("Add money")));
  }).catch(e => put(box, h("div", { class: "icard" }, h("p", {}, w("Could not load prices. Check your connection.")), h("button", { type: "button", class: "solid", onclick: load }, w("Try again")))));
  load();
  return box;
}

/* ---------- gifts, drawn for Esar ---------- */
const STAR = "M32 6l7.6 16 17.4 2.2-12.8 12.1 3.3 17.3L32 45.2 16.500 53.600l3.300-17.300L7 24.200 24.400 22z";
const ART = {
  star: `<path d="${STAR}" fill="#ffc933" stroke="#e08a00" stroke-width="2"/>`,
  heart: `<path d="M32 55S7 41 7 24c0-8 6-14 13.500-14 5 0 9 3 11.500 7 2.500-4 6.500-7 11.500-7C51 10 57 16 57 24c0 17-25 31-25 31z" fill="#ff3d68"/><path d="M16 23c0-4 3-7 7-7" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  flame: `<path d="M34 4c3 13 18 19 18 35a20 21 0 0 1-40 0c0-8 4-13 8-17 0 6 3 9 6 9C24 20 30 12 34 4z" fill="#ff6a1f"/><path d="M32 33c2 7 9 9 9 17a9 9 0 0 1-18 0c0-7 7-9 9-17z" fill="#ffd23f"/>`,
  super: `<circle cx="32" cy="32" r="28" fill="#1668e3"/><circle cx="32" cy="32" r="22" fill="none" stroke="#9fd0ff" stroke-width="2"/><path d="M42 18H22v28h20M22 32h16" stroke="#fff" stroke-width="6" fill="none" stroke-linejoin="round"/>`,
  crown: `<path d="M8 20l12 12 12-20 12 20 12-12-5 30H13z" fill="#ffc933" stroke="#c98500" stroke-width="2"/><rect x="13" y="50" width="38" height="7" rx="2" fill="#c98500"/><circle cx="32" cy="38" r="5" fill="#e0245e"/>`,
  lion: `<path d="M32 2l7 8 10-2 1 10 10 5-5 9 5 9-10 5-1 11-11-1-6 7-6-7-11 1-1-11-10-5 5-9-5-9 10-5 1-10 10 2z" fill="#a8530f"/><circle cx="32" cy="33" r="18" fill="#f2ac3c"/><circle cx="25" cy="29" r="2.500" fill="#2b1400"/><circle cx="39" cy="29" r="2.500" fill="#2b1400"/><ellipse cx="32" cy="42" rx="11" ry="8" fill="#ffe0a8"/><path d="M27 36h10l-5 6zM32 42v4m-6 0c3 3 4 2 6 0 2 2 3 3 6 0" stroke="#2b1400" stroke-width="2" fill="#2b1400"/>`,
  rocket: `<path d="M32 3c12 9 15 24 10 40H22C17 27 20 12 32 3z" fill="#e8eefc"/><circle cx="32" cy="23" r="6" fill="#35a8ff" stroke="#1b2a52" stroke-width="2"/><path d="M22 32L11 48l13-4zm20 0l11 16-13-4z" fill="#e0245e"/><path d="M25 45h14l-7 17z" fill="#ff9d1f"/>`,
  universe: `<circle cx="32" cy="32" r="30" fill="#1b1145"/><ellipse cx="32" cy="32" rx="28" ry="10" fill="none" stroke="#b57bff" stroke-width="3" transform="rotate(-22 32 32)"/><circle cx="32" cy="32" r="12" fill="#ff7ac6"/><circle cx="14" cy="17" r="2" fill="#fff"/><circle cx="50" cy="48" r="2.500" fill="#fff"/><circle cx="46" cy="13" r="1.500" fill="#fff"/>`,
  unicorn: `<path d="M44 4l-8 18h8z" fill="#ffc933"/><path d="M14 60c0-22 8-40 24-40 10 0 18 8 20 20l-6 6-12-4c-2 6-2 12 0 18z" fill="#f4efff"/><path d="M30 22C16 22 6 34 8 52c6-2 8-8 12-10-2-8 2-16 12-18z" fill="#c36bff"/><path d="M30 24c-8 4-10 12-8 18 4-8 8-10 14-12z" fill="#ff7ac6"/><circle cx="43" cy="33" r="3" fill="#2a1650"/><path d="M34 22l2-12 8 12z" fill="#e6dcff"/>`,
  king: `<circle cx="32" cy="32" r="30" fill="#5a0f2e"/><circle cx="32" cy="32" r="26" fill="none" stroke="#ffd15a" stroke-width="2"/><path d="M14 24l9 8 9-16 9 16 9-8-4 22H18z" fill="#ffd15a"/><path d="M40 48H24v6h16" stroke="#ffd15a" stroke-width="3" fill="none"/><circle cx="32" cy="36" r="4" fill="#35d0ff"/><circle cx="14" cy="23" r="3" fill="#fff"/><circle cx="32" cy="15" r="3" fill="#fff"/><circle cx="50" cy="23" r="3" fill="#fff"/>`,
  livegod: `<circle cx="32" cy="32" r="30" fill="#ff9d00"/><path d="M32 2v60M2 32h60M11 11l42 42M53 11L11 53" stroke="#ffe27a" stroke-width="4"/><circle cx="32" cy="32" r="19" fill="#fff4c4"/><path d="M19 32c7-10 19-10 26 0-7 10-19 10-26 0z" fill="#fff" stroke="#8a4b00" stroke-width="2"/><circle cx="32" cy="32" r="5" fill="#d61f5c"/>`
};
const NAMES = { star: "Star", heart: "Big Heart", flame: "Fire", super: "Super Esar", crown: "Crown", lion: "Lion", rocket: "Rocket", unicorn: "Unicorn", king: "King of Esar", livegod: "Live God", universe: "Esar Universe" };
export const giftName = id => NAMES[id] || "Gift";
export const requestId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(n => n.toString(16).padStart(2, "0")).join("");
export function giftArt(id, size = 48) {
  return h("img", { class: "giftart", width: size, height: size, alt: giftName(id), src: "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${ART[id] || ART.star}</svg>`) });
}

export async function giftSheet({ liveId, postId, people = [] }, host = document.body) {
  const list = h("div", { class: "gifts" }, h("p", { class: "muted" }, "…")), top = h("div", { class: "irow" }, h("h3", {}, w("Send a gift")));
  let to = people[0]?.[0] || "";
  const chips = h("div", { class: "gto" }, people.map(([id, name], i) => h("button", { type: "button", class: i ? "" : "on", onclick: e => {
    to = id; [...chips.children].forEach(c => c.classList.toggle("on", c === e.currentTarget));
  } }, name)));
  const veil = h("div", { class: "veil", onclick: e => { if (e.target === veil) close(); } }, h("div", { class: "sheet giftsheet" }, top, people.length > 1 ? chips : null, list));
  const close = () => { veil.remove(); removeEventListener("hashchange", close); };
  addEventListener("hashchange", close);
  host.append(veil);
  try {
    const [c] = await Promise.all([api("/store/gifts"), ready()]);
    let balance = c.balance, busy = false;
    const have = h("a", { class: "have", href: "#/gifts" }, money(balance) + "  +");
    top.append(have);
    list.replaceChildren(...Object.entries(c.gifts).map(([id, g]) => {
      let owned = c.bag[id] || 0;
      const count = h("i", { class: "gown", hidden: !owned }, "x" + owned);
      return h("button", { type: "button", onclick: async () => {
        if (busy) return;
        if (!owned && balance < g.price) { toast(s("Not enough EsarPay balance.")); close(); location.hash = "#/wallet"; return; }
        if (!owned && g.price >= 1000 && !confirm(`${g.name}: ${money(g.price)}?`)) return;
        busy = true;
        try {
          const r = await api("/store/gift", { giftId: id, requestId: requestId(), ...(liveId ? { liveId, to } : { postId }) });
          if (r.fromBag) { owned--; count.textContent = "x" + owned; count.hidden = !owned; }
          if (typeof r.balance === "number") { balance = r.balance; have.textContent = money(balance) + "  +"; }
          toast(s("Gift sent"));
        } catch (e) { toast(why(e)); }
        busy = false;
      } }, count, giftArt(id), h("span", {}, g.name), h("small", {}, money(g.price)));
    }));
  } catch (e) { put(list, h("p", { class: "muted" }, w("Gifts are not available right now"))); }
}

/* the big moment on screen when a gift arrives */
export function showGift(box, data) {
  const big = ["crown", "lion", "rocket", "unicorn", "king", "livegod", "universe"].includes(data.gift);
  const el = h("div", { class: "giftshow" + (big ? " big" : "") }, giftArt(data.gift, big ? 150 : 64),
    h("span", {}, h("b", {}, data.name || "Esar"), " " + s("sent") + " " + giftName(data.gift)));
  box.append(el);
  setTimeout(() => el.remove(), big ? 4500 : 3000);
}
