/* Gift shop, gift bag and what a creator has received. The server keeps all the counts. */
import { h, fail, toast, ic } from "./ui.js";
import { w, s } from "./words.js";
import { api } from "./api.js";
import { money, ready } from "./money.js";
import { giftArt, giftName, requestId, why } from "./wallet.js";

const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(x => x != null && x !== false));
const sum = o => Object.values(o || {}).reduce((a, n) => a + n, 0);

/* the card on my own profile */
export function giftCard() {
  const total = h("b", {}, "…"), value = h("small", {}, "");
  Promise.all([api("/store/gifts"), ready()]).then(([d]) => {
    total.textContent = sum(d.total);
    value.textContent = s("To sell") + ": " + money(d.value);
  }).catch(() => total.textContent = "–");
  return h("a", { class: "giftcard", href: "#/gifts" }, giftArt("crown", 40), h("span", { class: "grow" }, h("span", {}, w("Gifts received")), value), total);
}

export function giftsPage() {
  const box = h("div", { class: "ins" }, h("p", { class: "muted center" }, "…"));
  let qty = 1;
  const load = () => Promise.all([api("/store/gifts"), ready()]).then(([d]) => {
    const tile = (id, small, badge, onclick) => h("button", { type: "button", onclick, disabled: !onclick },
      badge ? h("i", { class: "gown" }, "x" + badge) : null, giftArt(id), h("span", {}, giftName(id)), h("small", {}, small));
    const ids = o => Object.keys(d.gifts).filter(id => o[id] > 0);
    const sell = h("button", { type: "button", class: "payout", disabled: !d.value, onclick: async () => {
      if (!confirm(`${s("Sell your gifts to Esar for")} ${money(d.value)}?`)) return;
      sell.disabled = true;
      try { const r = await api("/store/gifts/sell", {}); toast(money(r.amount) + " " + s("added to EsarPay")); }
      catch (e) { toast(why(e)); }
      load();
    } }, w("Sell to Esar"));
    const many = h("select", { class: "lang", "aria-label": s("Quantity"), onchange: e => qty = Number(e.target.value) },
      [1, 5, 10, 50, 99].map(n => h("option", { value: n, selected: n === qty }, "x" + n)));
    const buy = (id, g) => async () => {
      const cost = g.price * qty;
      if (d.balance < cost) { toast(s("Not enough EsarPay balance.")); location.hash = "#/wallet/add"; return; }
      if (!confirm(`${qty} x ${g.name}: ${money(cost)}?`)) return;
      try { await api("/store/gifts/buy", { giftId: id, qty, requestId: requestId() }); toast(s("Added to your gift bag")); }
      catch (e) { toast(why(e)); }
      load();
    };
    put(box,
      h("div", { class: "walletcard" }, h("small", {}, w("Your gift earnings")), h("b", {}, money(d.value)),
        h("em", {}, s("You keep") + " " + Math.round(d.share * 100) + "% · " + sum(d.total) + " " + s("gifts received") + " · " + s("Sold so far") + " " + money(d.sold))),
      sell,
      h("h2", { class: "ih" }, w("Gifts received")),
      ids(d.total).length ? h("div", { class: "gifts page" }, ids(d.total).map(id => tile(id, (d.held[id] || 0) + " " + s("to sell"), d.total[id])))
        : h("p", { class: "muted" }, w("Go live or post. Gifts people send you show here.")),
      h("h2", { class: "ih" }, w("My gift bag")),
      ids(d.bag).length ? h("div", { class: "gifts page" }, ids(d.bag).map(id => tile(id, money(d.gifts[id].price), d.bag[id])))
        : h("p", { class: "muted" }, w("Your bag is empty.")),
      h("div", { class: "irow" }, h("h2", { class: "ih" }, w("Buy gifts")), many),
      h("div", { class: "icard irow" }, h("span", {}, w("EsarPay balance")), h("b", {}, money(d.balance)), h("a", { class: "have", href: "#/wallet/add" }, w("Add money"))),
      h("div", { class: "gifts page" }, Object.entries(d.gifts).map(([id, g]) => tile(id, money(g.price) + " · " + g.points + " " + s("pts"), 0, buy(id, g)))));
  }).catch(e => { fail(e); put(box, h("div", { class: "icard" }, h("p", {}, w("Gifts are not available right now")), h("button", { type: "button", class: "solid", onclick: load }, w("Try again")))); });
  load();
  return box;
}
