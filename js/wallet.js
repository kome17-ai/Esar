/* EsarPay wallet, the verified badge and gifts. The server does every money movement. */
import { R, get, auth } from "./fb.js";
import { h, fail, toast, uid, ic, state, tick } from "./ui.js";
import { w, s } from "./words.js";
import { api } from "./api.js";
import { money, ready, currency, setCurrency, convert, CURRENCIES } from "./money.js";

const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(x => x != null && x !== false));
const ERRORS = { insufficient_balance: "Not enough EsarPay balance.", topup_not_ready: "Top up is not open yet.", invalid_amount: "That amount is not allowed.",
  already_verified: "You are already verified.", not_live: "This live has ended.", own_gift: "You cannot gift yourself.", too_many_requests: "Too many attempts. Wait a minute." };
const why = e => s(ERRORS[e.message] || "That did not work. Try again.");

export function currencySelect(onchange) {
  let names; try { names = new Intl.DisplayNames(["en"], { type: "currency" }); } catch {}
  return h("select", { class: "lang", "aria-label": s("Currency"), onchange: e => { setCurrency(e.target.value); onchange?.(); } },
    CURRENCIES.map(c => h("option", { value: c, selected: c === currency() }, c + " - " + (names?.of(c) || c))));
}

/* Flutterwave sends the person back with these in the address */
export async function finishTopup() {
  const q = new URLSearchParams(location.search), id = q.get("transaction_id");
  if (!q.get("tx_ref")) return;
  history.replaceState(null, "", location.pathname + "#/wallet");
  if (!id) return toast(s("Payment was not completed"));
  try { const r = await api("/store/topup/confirm", { transactionId: id }); toast(s("Money added to EsarPay") + (r.amount ? ": " + money(r.amount) : "")); }
  catch { toast(s("We are still checking your payment")); }
}

export function wallet() {
  const box = h("div", { class: "ins" }, h("p", { class: "muted center" }, "…"));
  const load = () => Promise.all([get(R("users/" + uid() + "/esarPay")).then(x => x.val() || {}), ready()]).then(([pay]) => {
    const amount = h("input", { type: "number", inputmode: "decimal", min: "0", step: "any", placeholder: s("Amount") + " (" + currency() + ")" });
    const add = h("button", { type: "button", class: "payout" }, w("Add money"));
    add.onclick = async () => {
      const typed = Number(amount.value), one = convert(1000);
      const xaf = Math.floor(one ? typed / one * 1000 : typed);
      if (!(xaf >= 500)) return toast(s("The smallest top up is") + " " + money(500));
      add.disabled = true;
      try { const r = await api("/store/topup", { amount: xaf, currency: currency() }); location.assign(r.link); }
      catch (e) { toast(why(e)); add.disabled = false; }
    };
    const list = Object.values(pay.transactions || {}).sort((a, b) => (b.createdAt || b.time || 0) - (a.createdAt || a.time || 0)).slice(0, 30);
    put(box,
      h("div", { class: "walletcard" }, h("small", {}, "EsarPay"), h("b", {}, money(pay.balance || 0)), currency() !== "XAF" && h("em", {}, money(pay.balance || 0, "XAF"))),
      h("div", { class: "icard form" }, h("label", { class: "jf" }, h("span", {}, w("My currency")), currencySelect(load)),
        h("label", { class: "jf" }, h("span", {}, w("Top up with card or mobile money")), amount), add),
      h("h2", { class: "ih" }, w("History")),
      h("div", { class: "icard" }, list.length ? list.map(t => {
        const out = Number(t.amount) < 0 || ["send", "withdrawal"].includes(t.type);
        return h("div", { class: "irow" }, h("span", {}, t.description || t.type, h("small", {}, new Date(t.createdAt || t.time).toLocaleDateString())),
          h("b", { class: out ? "" : "plus" }, (out ? "−" : "+") + money(Math.abs(t.amount))));
      }) : h("p", { class: "muted" }, w("Nothing yet"))));
  }).catch(e => { fail(e); put(box, h("button", { type: "button", class: "solid", onclick: load }, w("Try again"))); });
  load();
  return box;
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
        h("em", {}, c.verifiedUntil ? s("Active until") + " " + new Date(c.verifiedUntil).toLocaleDateString() : s("A blue badge beside your name, everywhere on Esar."))),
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
  universe: `<circle cx="32" cy="32" r="30" fill="#1b1145"/><ellipse cx="32" cy="32" rx="28" ry="10" fill="none" stroke="#b57bff" stroke-width="3" transform="rotate(-22 32 32)"/><circle cx="32" cy="32" r="12" fill="#ff7ac6"/><circle cx="14" cy="17" r="2" fill="#fff"/><circle cx="50" cy="48" r="2.500" fill="#fff"/><circle cx="46" cy="13" r="1.500" fill="#fff"/>`
};
const NAMES = { star: "Star", heart: "Big Heart", flame: "Fire", super: "Super Esar", crown: "Crown", lion: "Lion", rocket: "Rocket", universe: "Universe" };
export const giftName = id => NAMES[id] || "Gift";
export function giftArt(id, size = 48) {
  return h("img", { class: "giftart", width: size, height: size, alt: giftName(id), src: "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${ART[id] || ART.star}</svg>`) });
}

export async function giftSheet({ liveId, postId }, host = document.body) {
  const list = h("div", { class: "gifts" }, h("p", { class: "muted" }, "…")), top = h("div", { class: "irow" }, h("h3", {}, w("Send a gift")));
  const veil = h("div", { class: "veil", onclick: e => { if (e.target === veil) close(); } }, h("div", { class: "sheet" }, top, list));
  const close = () => { veil.remove(); removeEventListener("hashchange", close); };
  addEventListener("hashchange", close);
  host.append(veil);
  try {
    const [c] = await Promise.all([api("/store/config"), ready()]);
    let balance = c.balance, busy = false;
    const have = h("a", { class: "have", href: "#/wallet" }, money(balance) + "  +");
    top.append(have);
    list.replaceChildren(...Object.entries(c.gifts).map(([id, g]) => h("button", { type: "button", onclick: async () => {
      if (busy) return;
      if (balance < g.price) { toast(s("Not enough EsarPay balance.")); close(); location.hash = "#/wallet"; return; }
      if (g.price >= 1000 && !confirm(`${g.name}: ${money(g.price)}?`)) return;
      busy = true;
      const requestId = [...crypto.getRandomValues(new Uint8Array(12))].map(n => n.toString(16).padStart(2, "0")).join("");
      try {
        await api("/store/gift", { giftId: id, requestId, ...(liveId ? { liveId } : { postId }) });
        balance -= g.price; have.textContent = money(balance) + "  +"; toast(s("Gift sent")); close();
      } catch (e) { toast(why(e)); }
      busy = false;
    } }, giftArt(id), h("span", {}, g.name), h("small", {}, money(g.price)))));
  } catch (e) { put(list, h("p", { class: "muted" }, w("Gifts are not available right now"))); }
}

/* the big moment on screen when a gift arrives */
export function showGift(box, data) {
  const big = data.gift === "lion" || data.gift === "rocket" || data.gift === "universe" || data.gift === "crown";
  const el = h("div", { class: "giftshow" + (big ? " big" : "") }, giftArt(data.gift, big ? 150 : 64),
    h("span", {}, h("b", {}, data.name || "Esar"), " " + s("sent") + " " + giftName(data.gift)));
  box.append(el);
  setTimeout(() => el.remove(), big ? 4500 : 3000);
}
