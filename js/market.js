import { money as local } from "./money.js";
/* ESAR Market on the web. Uses the same marketplaceProducts and marketplaceSellers records as the Android app. */
import { R, get, set, push } from "./fb.js";
import { h, safe, fail, toast, user, nameOf, avatar, pick, upload, ic, state, uid } from "./ui.js";
import { w, s } from "./words.js";
import { deliver } from "./chat.js";
import { writer, ask } from "./aihelp.js";

export const CATEGORIES = ["Phones", "Electronics", "Fashion", "Shoes", "Beauty", "Home", "Food", "Farming", "Vehicles", "Building", "Machinery", "Kids", "Sports", "Services", "Other"];

const money = (currency, price) => {
  const n = Number(price || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return !currency || currency.toUpperCase() === "XAF" ? local(price) : currency.toUpperCase() + " " + n;
};
const pictures = p => Object.values(p.imageUrls || {}).map(safe).filter(Boolean);
const moqOf = p => Math.max(1, Math.floor(Number(p.moq) || 1));
const isVerified = x => x?.isVerified === true || x?.verified === true;
const same = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();

/* cart, favourites and history stay in this browser, separately for each account */
const key = name => `esar-market-${name}-${uid()}`;
const saved = name => { try { return JSON.parse(localStorage.getItem(key(name))) || []; } catch { return []; } };
const keep = (name, ids) => { try { localStorage.setItem(key(name), JSON.stringify(ids.slice(0, 60))); } catch {} };
const put = (name, id) => keep(name, [id, ...saved(name).filter(x => x !== id)]);
const drop = (name, id) => keep(name, saved(name).filter(x => x !== id));

let cache = null, search = "", category = "", suppliers = false, picked = "Phones";
async function load() {
  if (cache && Date.now() - cache.at < 20000) return cache;
  const [ps, ss] = await Promise.all([get(R("marketplaceProducts")), get(R("marketplaceSellers")).catch(() => null)]);
  const products = Object.entries(ps.val() || {}).map(([id, p]) => ({ ...p, productId: id }))
    .filter(p => same(p.status, "active")).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return cache = { at: Date.now(), products, sellers: ss?.val() || {} };
}

const storeName = (data, id, p) => data.sellers[id]?.businessName || p?.sellerName || "ESAR Seller";
const photo = (url, cls = "mpic") => url ? h("img", { class: cls, src: url, alt: "", loading: "lazy" }) : h("span", { class: cls }, ic("image"));
const empty = text => h("p", { class: "mempty" }, text);
const verifiedMark = () => h("b", { class: "mver" }, "✓ ", w("Verified"), " ");

function card(data, p) {
  const seller = data.sellers[p.sellerId];
  return h("a", { class: "mcard", href: "#/market/p/" + p.productId },
    photo(pictures(p)[0]),
    h("span", { class: "mbody" }, h("span", { class: "mtitle" }, p.title || ""), h("b", { class: "mprice" }, money(p.currency, p.price)),
      h("small", {}, w("Min. order"), ": " + moqOf(p)),
      h("small", { class: "mwho" }, isVerified(seller) && verifiedMark(), p.location || storeName(data, p.sellerId, p))));
}
const grid = (data, list) => h("div", { class: "mgrid" }, list.map(p => card(data, p)));
const block = (title, ...kids) => h("section", { class: "mblock" }, title && h("h3", {}, title), ...kids);
const header = (title, ...extra) => h("header", { class: "mtop" },
  h("button", { type: "button", class: "micon", "aria-label": "back", onclick: () => history.length > 1 ? history.back() : location.hash = "#/market" }, ic("back")),
  h("h2", {}, title), ...extra);

const TABS = [["", "Home", "house", "#/market"], ["categories", "Categories", "grid", "#/market/categories"], ["messenger", "Messenger", "mail", "#/messages"],
  ["cart", "Cart", "cart", "#/market/cart"], ["me", "My Market", "person", "#/market/me"]];
const dock = on => h("nav", { class: "mdock" }, TABS.map(([id, name, icon, href]) => h("a", { href, class: id === on ? "on" : "" }, ic(icon), h("span", {}, w(name)))));

/* ---------- home ---------- */
function home(data) {
  const results = h("div", {});
  const q = () => search.trim().toLowerCase();
  const matches = (...v) => !q() || v.some(x => String(x || "").toLowerCase().includes(q()));
  function fill() {
    if (suppliers) {
      const rows = Object.keys(data.sellers).map(id => [id, data.products.filter(p => p.sellerId === id)])
        .filter(([id, theirs]) => theirs.length && matches(storeName(data, id, theirs[0])));
      return results.replaceChildren(...(rows.length ? rows.map(([id, theirs]) => h("a", { class: "mblock msup", href: "#/market/s/" + id },
        h("h3", {}, storeName(data, id, theirs[0])), h("small", {}, isVerified(data.sellers[id]) && verifiedMark(), theirs.length + " ", w("products")),
        h("span", { class: "mthree" }, theirs.slice(0, 3).map(p => photo(pictures(p)[0]))))) : [empty(w("No suppliers found"))]));
    }
    const list = data.products.filter(p => (!category || same(p.category, category)) && matches(p.title, p.category, p.sellerName, p.description));
    const chips = !q() && h("div", { class: "mchips" }, ["", ...CATEGORIES].map(c => h("button", { type: "button", class: c === category ? "on" : "", onclick: () => { category = c; fill(); } }, w(c || "All"))));
    const banner = !q() && !category && h("div", { class: "mbanner" }, h("b", {}, "ESAR Market"), h("span", {}, w("Buy from suppliers near you. Chat, ask for a price, order.")));
    results.replaceChildren(...[chips, banner, list.length ? grid(data, list) : empty(w("No products here yet"))].filter(Boolean));
  }
  const input = h("input", { type: "search", value: search, placeholder: s(suppliers ? "Search suppliers" : "What are you looking for?"), oninput: () => { search = input.value; fill(); } });
  const headTab = (name, on, value) => h("button", { type: "button", class: on ? "on" : "", onclick: e => {
    suppliers = value;
    [...e.currentTarget.parentNode.children].forEach(x => x.classList.toggle("on", x === e.currentTarget));
    input.placeholder = s(value ? "Search suppliers" : "What are you looking for?");
    fill();
  } }, w(name));
  fill();
  return [h("div", { class: "mhead" },
    h("div", { class: "mtabs" }, h("a", { class: "micon", href: "#/", "aria-label": "ESAR" }, ic("back")), headTab("Products", !suppliers, false), headTab("Suppliers", suppliers, true)),
    h("form", { class: "msearch", onsubmit: e => { e.preventDefault(); fill(); input.blur(); } }, ic("glass"), input, h("button", {}, w("Search")))),
    results];
}

/* ---------- categories ---------- */
function categories(data) {
  const right = h("div", { class: "mcircles" }), rail = h("div", { class: "mrail" });
  const fill = () => {
    const list = data.products.filter(p => same(p.category, picked));
    const circle = (name, url, href, onclick) => h("a", { href, onclick }, photo(url), h("span", {}, name));
    rail.replaceChildren(...CATEGORIES.map(c => h("button", { type: "button", class: c === picked ? "on" : "", onclick: () => { picked = c; fill(); } }, w(c))));
    right.replaceChildren(h("h3", {}, w(picked)), h("div", {},
      circle(w("See all"), list[0] && pictures(list[0])[0], "#/market", () => { category = picked; search = ""; suppliers = false; }),
      list.slice(0, 17).map(p => circle(p.title, pictures(p)[0], "#/market/p/" + p.productId))));
  };
  fill();
  return [header(w("Categories")), h("div", { class: "mcats" }, rail, right)];
}

/* ---------- product ---------- */
function inquiry(data, p) {
  const words = h("textarea", { rows: 5, maxlength: 1500 }, s("Hi, I found this product and would like to know more."));
  const qty = h("input", { type: "number", min: moqOf(p), value: moqOf(p), inputmode: "numeric" });
  const send = h("button", { class: "mbtn orange" }, w("Send"));
  const close = () => { veil.remove(); removeEventListener("hashchange", close); };
  const form = h("form", { class: "msheet", onsubmit: async e => {
    e.preventDefault();
    const text = words.value.trim(), n = Math.floor(Number(qty.value));
    if (!text) return toast(s("Write your question"));
    if (!(n >= moqOf(p))) return toast(`${s("Minimum order")}: ${moqOf(p)}`);
    send.disabled = true;
    try {
      const picture = pictures(p)[0];
      if (picture) await deliver(p.sellerId, { type: "image", mediaUrl: picture, text: "" }, "Photo");
      await deliver(p.sellerId, { type: "text", text: `${text}\n\nProduct: ${p.title}\nPrice: ${money(p.currency, p.price)}\nQuantity: ${n}` }, "Inquiry: " + p.title);
      close();
      location.hash = "#/messages/" + p.sellerId;
    } catch (err) { send.disabled = false; fail(err); }
  } },
    h("div", { class: "mtop" }, h("button", { type: "button", class: "micon", "aria-label": "close", onclick: () => close() }, ic("close")), h("h2", {}, w("Send inquiry"))),
    h("b", {}, w("Detailed requirements")), words,
    ["What is your best price?", "Can you customise it?", "Can I get a sample first?", "Do you deliver to my town?"].map(q => h("button", { type: "button", class: "mask", onclick: () => { words.value = s(q); } }, w(q))),
    h("b", {}, w("Quantity")), qty, send);
  const veil = h("div", { class: "mveil" }, form);
  addEventListener("hashchange", close);
  document.body.append(veil);
}

function product(data, id) {
  const p = data.products.find(x => x.productId === id);
  if (!p) return [header(w("Product")), empty(w("This product is no longer available"))];
  put("history", id);
  const seller = data.sellers[p.sellerId] || {}, mine = p.sellerId === uid(), pics = pictures(p);
  const count = h("span", { class: "mcount" }, `1/${pics.length}`);
  const slider = h("div", { class: "mslider", onscroll: () => { count.textContent = `${Math.round(Math.abs(slider.scrollLeft) / slider.clientWidth) + 1}/${pics.length}`; } }, pics.length ? pics.map(u => photo(u)) : photo(""));
  const heart = h("button", { type: "button", class: "micon", "aria-label": s("Favourites"), onclick: () => {
    saved("fav").includes(id) ? drop("fav", id) : put("fav", id);
    heart.classList.toggle("loved", saved("fav").includes(id));
  } }, ic("heart"));
  heart.classList.toggle("loved", saved("fav").includes(id));
  const share = async () => {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: p.title, url });
      else { await navigator.clipboard.writeText(url); toast(s("Link copied")); }
    } catch (e) { if (e.name !== "AbortError") fail(e); }
  };
  const tiers = Object.values(p.priceTiers || {}).filter(t => t?.min > 1 && t?.price > 0).sort((a, b) => a.min - b.min);
  const fact = (name, value) => value !== undefined && value !== "" && h("div", { class: "mfact" }, h("span", {}, w(name)), h("b", {}, String(value)));
  const strip = (title, list) => list.length && block(title, h("div", { class: "mstrip" }, list.slice(0, 10).map(x => card(data, x))));
  return [header(p.title || "", heart, h("button", { type: "button", class: "micon", "aria-label": s("Share"), onclick: share }, ic("up"))),
    h("div", { class: "mphotos" }, slider, pics.length > 1 && count),
    block(null, h("div", { class: "mbig" }, money(p.currency, p.price)),
      h("small", {}, w("Min. order"), ": " + moqOf(p)),
      tiers.map(t => h("div", { class: "mtier" }, `≥ ${t.min}: ${money(p.currency, t.price)}`)),
      h("p", { class: "mname" }, p.title || ""),
      h("small", {}, seller.ratingCount > 0 ? `★ ${Number(seller.rating).toFixed(1)} (${seller.ratingCount})` : w("New store"))),
    block(w("Buy safely"), h("ul", {}, ["Keep your chat in ESAR", "Check the goods and the supplier before you pay", "Never share your PIN or password"].map(x => h("li", {}, w(x))))),
    block(w("Key attributes"), fact("Category", p.category), fact("Condition", p.condition), fact("In stock", p.quantityAvailable), fact("Ships from", p.location)),
    block(w("Description"), h("p", { class: "mdesc", dir: "auto" }, p.description || "")),
    block(storeName(data, p.sellerId, p), h("small", {}, isVerified(seller) ? verifiedMark() : w("Supplier")), seller.bio && h("p", {}, seller.bio),
      h("a", { class: "mbtn line", href: "#/market/s/" + p.sellerId }, w("More products"))),
    strip(w("More from this supplier"), data.products.filter(x => x.sellerId === p.sellerId && x !== p)),
    strip(w("You may also like"), data.products.filter(x => x.sellerId !== p.sellerId && same(x.category, p.category))),
    !mine && h("div", { class: "mactions" },
      h("a", { class: "msmall", href: "#/market/s/" + p.sellerId }, ic("store"), w("Store")),
      h("button", { type: "button", class: "msmall", onclick: () => { put("cart", id); toast(s("Added to cart")); } }, ic("cart"), w("Add")),
      h("a", { class: "mbtn line", href: "#/messages/" + p.sellerId }, w("Chat now")),
      h("button", { type: "button", class: "mbtn orange", onclick: () => inquiry(data, p) }, w("Send inquiry")))];
}

function store(data, id) {
  const seller = data.sellers[id] || {}, list = data.products.filter(p => p.sellerId === id);
  return [header(w("Store")),
    block(storeName(data, id, list[0]), isVerified(seller) && verifiedMark(), h("p", {}, seller.bio || w("ESAR Market store")),
      id !== uid() && h("a", { class: "mbtn line", href: "#/messages/" + id }, w("Chat now"))),
    list.length ? grid(data, list) : empty(w("No products here yet"))];
}

/* ---------- cart and lists ---------- */
function list(data, name, title, nothing) {
  const rows = h("div", {});
  const fill = () => {
    const items = saved(name).map(id => data.products.find(p => p.productId === id)).filter(Boolean);
    rows.replaceChildren(...(items.length ? items.map(p => h("div", { class: "mrow" },
      h("a", { href: "#/market/p/" + p.productId }, photo(pictures(p)[0])),
      h("div", {}, h("a", { class: "mtitle", href: "#/market/p/" + p.productId }, p.title), h("b", { class: "mprice" }, money(p.currency, p.price)),
        h("button", { type: "button", onclick: () => { drop(name, p.productId); fill(); } }, w("Remove"))))) : [empty(w(nothing))]));
  };
  fill();
  return [header(w(title)), rows];
}

/* ---------- my market and selling ---------- */
function mine(data) {
  const me = state.me || {}, seller = data.sellers[uid()], approved = seller?.verificationStatus === "approved" && isVerified(seller);
  const link = (href, icon, name) => h("a", { href }, ic(icon), h("span", {}, w(name)));
  return [header(w("My Market")),
    block(null, h("div", { class: "mme" }, avatar(safe(me.photoUrl || me.profilePhoto), nameOf(me), 52), h("b", {}, nameOf(me)))),
    h("div", { class: "mquick" }, link("#/market/fav", "heart", "Favourites"), link("#/market/history", "clock", "History"), link("#/market/cart", "cart", "Cart")),
    block(w("Sell on ESAR"), approved
      ? [h("a", { class: "mbtn orange", href: "#/market/sell" }, w("Add a product")), h("a", { class: "mbtn line", href: "#/market/s/" + uid() }, w("My store"))]
      : h("p", {}, w(seller?.verificationStatus === "pending" ? "Your seller verification is being reviewed." : "To sell, first verify your seller account in the Esar app.")))];
}

function sell(data) {
  const seller = data.sellers[uid()];
  if (!(seller?.verificationStatus === "approved" && isVerified(seller))) return mine(data);
  const field = (label, props) => { const el = h(props.rows ? "textarea" : "input", props); return [h("label", {}, h("span", {}, w(label)), el), el]; };
  const [f1, title] = field("Product name", { maxlength: 140 });
  const [f2, description] = field("Description", { rows: 4, maxlength: 2500 });
  const helpSell = writer(description, notes => ask(`Write an honest marketplace product description, at most 600 characters. Product: ${title.value}. Notes from the seller: ${notes}. Do not invent specifications, prices or guarantees.`));
  const [f3, price] = field("Price (FCFA)", { type: "number", min: 1, inputmode: "numeric" });
  const [f4, stock] = field("Quantity in stock", { type: "number", min: 1, value: 1 });
  const [f5, moq] = field("Minimum order", { type: "number", min: 1, value: 1 });
  const [f6, town] = field("Town", { maxlength: 60 });
  const select = (label, items) => { const el = h("select", {}, items.map(x => h("option", { value: x }, s(x)))); return [h("label", {}, h("span", {}, w(label)), el), el]; };
  const [f7, cat] = select("Category", CATEGORIES);
  const [f8, condition] = select("Condition", ["New", "Used"]);
  const tiers = [1, 2].map(() => ({ min: h("input", { type: "number", min: 2, placeholder: s("From quantity") }), price: h("input", { type: "number", min: 1, placeholder: s("Price each") }) }));
  let files = [];
  const previews = h("div", { class: "mpreviews" });
  const add = h("button", { type: "button", class: "mbtn line", onclick: async () => {
    files = [...files, ...await pick("image/*", true)].slice(0, 6);
    previews.replaceChildren(...files.map(f => h("img", { src: URL.createObjectURL(f), alt: "" })));
  } }, ic("image"), w("Add photos"));
  const publish = h("button", { class: "mbtn orange" }, w("Publish"));
  return [header(w("Add a product")), h("form", { class: "mform mblock", onsubmit: async e => {
    e.preventDefault();
    const amount = Number(price.value), quantity = Math.floor(Number(stock.value)), least = Math.floor(Number(moq.value) || 1);
    if (!title.value.trim() || !description.value.trim() || !(amount > 0) || !(quantity >= 1) || !files.length) return toast(s("Add a name, description, price, quantity and a photo"));
    if (least > quantity) return toast(s("The minimum order is more than the stock"));
    publish.disabled = true; toast(s("Uploading…"));
    try {
      const imageUrls = [];
      for (const f of files) imageUrls.push((await upload(f, "image")).secure_url);
      const node = push(R("marketplaceProducts")), now = Date.now();
      const bulk = tiers.map(t => ({ min: Math.floor(Number(t.min.value)), price: Number(t.price.value) })).filter(t => t.min > 1 && t.price > 0);
      await set(node, { productId: node.key, sellerId: uid(), sellerName: seller.businessName || nameOf(state.me), sellerPhotoUrl: seller.profilePhotoUrl || "",
        title: title.value.trim(), description: description.value.trim(), price: amount, currency: "XAF", category: cat.value, condition: condition.value,
        quantityAvailable: quantity, imageUrls, status: "active", location: town.value.trim(), createdAt: now, updatedAt: now, viewCount: 0, moq: least, ...(bulk.length ? { priceTiers: bulk } : {}) });
      cache = null;
      location.hash = "#/market/p/" + node.key;
    } catch (err) { publish.disabled = false; fail(err); }
  } }, add, previews, f1, f2, helpSell, f7, f8, f3, f4, f5,
    h("b", {}, w("Bulk prices (optional)")), tiers.map(t => h("div", { class: "mpair" }, t.min, t.price)), f6, publish)];
}

export function market(page, id) {
  const box = h("div", { class: "market" }, empty(w("Loading…")));
  const show = () => load().then(data => {
    const views = { p: () => product(data, id), s: () => store(data, id), categories: () => categories(data), sell: () => sell(data), me: () => mine(data),
      cart: () => list(data, "cart", "Cart", "Your cart is empty"), fav: () => list(data, "fav", "Favourites", "No favourites yet"), history: () => list(data, "history", "History", "Nothing viewed yet") };
    const tab = { "": "", categories: "categories", cart: "cart", me: "me" };
    box.replaceChildren(...[...(views[page] || (() => home(data)))(), page in tab || !page ? dock(tab[page] ?? "") : null].flat().filter(Boolean));
    box.classList.toggle("docked", page in tab || !page);
  }).catch(e => {
    box.replaceChildren(header("ESAR Market"), empty(w("The market could not load")), h("button", { type: "button", class: "mbtn line", onclick: show }, w("Try again")));
    fail(e);
  });
  show();
  return box;
}
