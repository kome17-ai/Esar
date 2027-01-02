import { h, toast, uid, state, nameOf } from "./ui.js";
import { api } from "./api.js";
import { w, s } from "./words.js";

const BLOOD = ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"];
const ERRORS = { fill_all_fields: "Fill in every field", consent_needed: "Tick both boxes to continue", already_asked: "You already asked this donor", too_many_requests: "Too many tries. Wait and try again.", not_found: "Not found", no_pharmacy: "Register your pharmacy first" };
const why = e => s(ERRORS[e.message] || "Something went wrong. Try again.");
const ic = name => h("i", { class: "ico " + name });
const button = (label, run, cls = "payout") => {
  const b = h("button", { type: "button", class: cls }, w(label));
  b.onclick = async () => { b.disabled = true; try { await run(); } catch (e) { toast(why(e)); } b.disabled = false; };
  return b;
};
const field = (label, props) => {
  const input = h("input", props);
  return [h("label", {}, h("small", {}, w(label)), input), input];
};
const note = text => h("p", { class: "muted" }, w(text));
const panel = (...kids) => h("div", { class: "icard" }, ...kids);
const form = (...kids) => h("div", { class: "icard form" }, ...kids);
const title = text => h("h2", { class: "ih" }, w(text));
const stored = k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const ago = t => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + " min" : m < 1440 ? Math.round(m / 60) + " h" : Math.round(m / 1440) + " d"; };
const contact = (phone, whatsapp) => [
  h("a", { class: "chip", href: "tel:" + phone }, ic("phone"), w("Call")),
  whatsapp && h("a", { class: "chip", href: "https://wa.me/" + whatsapp.replace(/\D/g, ""), target: "_blank", rel: "noopener" }, ic("chat"), "WhatsApp")];
const mapLink = p => h("a", { class: "chip", target: "_blank", rel: "noopener", href: "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(p.lat || p.lng ? p.lat + "," + p.lng : p.name + ", " + p.address + ", " + p.town) }, ic("pin"), w("Directions"));
const score = n => h("span", { class: "score" + (n >= 70 ? " good" : "") }, ic("shield"), n + "/100");
const where = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok(p.coords), no, { timeout: 15000 }) : no(new Error("no location")));
const km = (a, b) => {
  const r = Math.PI / 180, x = (b.lng - a.longitude) * r * Math.cos((b.lat + a.latitude) * r / 2), y = (b.lat - a.latitude) * r;
  return Math.sqrt(x * x + y * y) * 6371;
};

const stockRow = i => h("div", { class: "irow" },
  h("span", {}, i.name, h("small", {}, i.price ? i.price.toLocaleString() + " FCFA" : "")),
  h("span", { class: "stock " + (!i.fresh ? "old" : i.inStock ? "in" : "out") },
    w(!i.fresh ? "Not confirmed" : i.inStock ? "In stock" : "Out of stock"), h("small", {}, ago(i.confirmedAt))));

function searchScreen(box) {
  const [qr, q] = field("Medicine name", { type: "search", maxlength: 80, enterkeyhint: "search" });
  const [tr, town] = field("Town", { maxlength: 40, value: stored("esar-town") || "Buea" });
  const out = h("div", {}), adminRow = h("div", {});
  let here = null, last = [];
  const draw = () => {
    const list = here ? [...last].sort((a, b) => (a.lat ? km(here, a) : 1e9) - (b.lat ? km(here, b) : 1e9)) : last;
    out.replaceChildren(...(list.length ? list.map(p => panel(
      h("div", { class: "irow" }, h("span", {}, h("b", {}, p.name), h("small", {}, p.address + ", " + p.town + (here && p.lat ? " · " + km(here, p).toFixed(1) + " km" : ""))), score(p.trust)),
      p.items.map(stockRow),
      h("div", { class: "chips" }, contact(p.phone, p.whatsapp), mapLink(p),
        h("button", { type: "button", class: "chip", onclick: async () => {
          const text = prompt(s("What is wrong with this pharmacy?"));
          if (!text) return;
          try { await api("/finder/report", { id: p.id, text }); toast(s("Report sent")); } catch (e) { toast(why(e)); }
        } }, ic("close"), w("Report"))))) : [note("No verified pharmacy found yet.")]));
  };
  const search = async () => {
    keep("esar-town", town.value.trim());
    out.replaceChildren(note("Searching..."));
    try {
      const r = await api("/finder/search?q=" + encodeURIComponent(q.value.trim()) + "&town=" + encodeURIComponent(town.value.trim()));
      last = r.list; draw();
      adminRow.replaceChildren(...(r.owner ? [h("a", { class: "payout", href: "#/find/admin" }, w("Owner: approve pharmacies"))] : []));
    } catch (e) { out.replaceChildren(h("p", { class: "muted" }, why(e))); }
  };
  q.onkeydown = town.onkeydown = e => { if (e.key === "Enter") search(); };
  box.append(form(qr, tr, button("Search", search),
    button("Nearest first", async () => { try { here = await where(); draw(); } catch { toast(s("Location is not available")); } }, "btn ghost")),
    note("Call the pharmacy before you travel. Follow a health worker's advice on any medicine."), out, adminRow);
  search();
}

function pharmacyScreen(box) {
  const load = async () => {
    const { pharmacy: p } = await api("/finder/mine");
    const [nr, name] = field("Pharmacy name", { maxlength: 80, value: p?.name || "" });
    const [tr, town] = field("Town", { maxlength: 40, value: p?.town || "Buea" });
    const [ar, address] = field("Address or landmark", { maxlength: 140, value: p?.address || "" });
    const [pr, phone] = field("Phone", { type: "tel", maxlength: 20, value: p?.phone || "" });
    const [wr, whatsapp] = field("WhatsApp number with country code", { type: "tel", maxlength: 20, value: p?.whatsapp || "" });
    const [lr, licence] = field("Pharmacy licence number", { maxlength: 60, value: p?.licence || "" });
    let spot = { lat: p?.lat || 0, lng: p?.lng || 0 };
    const gps = button(spot.lat ? "Location saved. Tap to update" : "Use my current location", async () => {
      try { const c = await where(); spot = { lat: c.latitude, lng: c.longitude }; toast(s("Location added. Now save.")); }
      catch { toast(s("Location is not available")); }
    }, "btn ghost");
    const details = form(nr, tr, ar, pr, wr, lr, gps, button("Save", async () => {
      const r = await api("/finder/pharmacy", { name: name.value, town: town.value, address: address.value, phone: phone.value, whatsapp: whatsapp.value, licence: licence.value, ...spot });
      toast(s(r.status === "approved" ? "Saved" : "Saved. Waiting for approval.")); await load();
    }), note("Changing the name, address, numbers or licence needs a new approval."));
    const head = p && panel(h("div", { class: "irow" }, h("span", {}, h("b", {}, p.name), h("small", {}, w({ pending: "Waiting for approval", approved: "Approved and visible", rejected: "Not approved", suspended: "Suspended" }[p.status]))), p.status === "approved" ? score(p.trust) : null));
    const stock = [];
    if (p) {
      const [mr, item] = field("Medicine name", { maxlength: 80 });
      const [cr, price] = field("Price in FCFA (optional)", { type: "number", inputmode: "numeric", min: 0 });
      const save = (name, price, inStock) => api("/finder/stock", { name, price, inStock }).then(load);
      stock.push(title("Your stock"),
        form(mr, cr, button("Add medicine", () => save(item.value, price.value, true))),
        p.items.length ? button("All of this is still correct", async () => { await api("/finder/confirm", {}); toast(s("Confirmed")); await load(); }) : note("No medicine added yet."),
        ...p.items.map(i => panel(stockRow(i), h("div", { class: "chips" },
          button(i.inStock ? "Still in stock" : "Back in stock", () => save(i.name, i.price, true), "chip"),
          button("Out of stock", () => save(i.name, i.price, false), "chip"),
          button("Remove", () => api("/finder/stock/delete", { id: i.id }).then(load), "chip")))));
    }
    box.replaceChildren(...[head, ...stock, title(p ? "Pharmacy details" : "Register your pharmacy"), details].filter(Boolean));
  };
  box.append(note("Loading..."));
  load().catch(e => box.replaceChildren(h("p", { class: "muted" }, why(e))));
}

const bloodSelect = value => h("select", {}, BLOOD.map(b => h("option", { value: b, selected: b === value }, b)));

function bloodScreen(box) {
  const load = async () => {
    const d = await api("/finder/blood");
    const results = h("div", {});
    const want = bloodSelect("O+");
    const [fr, town] = field("Town", { maxlength: 40, value: stored("esar-town") || "Buea" });
    const ask = key => {
      const [nr, why_] = field("Hospital and what you need", { maxlength: 300 });
      const [pr, tel] = field("Your phone", { type: "tel", maxlength: 20, value: state.me?.phone || "" });
      return form(nr, pr, button("Send request", async () => {
        await api("/finder/blood/request", { key, note: why_.value, phone: tel.value });
        toast(s("Request sent")); await load();
      }));
    };
    const find = form(h("label", {}, h("small", {}, w("Blood group needed")), want), fr, button("Find donors", async () => {
      const r = await api("/finder/donors?type=" + encodeURIComponent(want.value) + "&town=" + encodeURIComponent(town.value.trim()));
      results.replaceChildren(...(r.list.length ? r.list.map(x => {
        const card = panel(h("div", { class: "irow" }, h("span", {}, h("b", {}, w("Donor"), " · " + x.bloodType), h("small", {}, x.town)),
          h("button", { type: "button", class: "chip", onclick: e => { e.currentTarget.remove(); card.append(ask(x.key)); } }, w("Ask"))));
        return card;
      }) : [note("No donor found for this group and town.")]));
    }));
    const got = d.got.map(r => panel(h("div", { class: "irow" }, h("span", {}, h("b", {}, r.name), h("small", {}, r.note, " · ", ago(r.createdAt)))),
      r.status === "accepted" ? h("div", { class: "chips" }, contact(r.phone)) : h("div", { class: "chips" },
        button("Accept and share my number", () => api("/finder/blood/answer", { id: r.id, accept: true }).then(load), "chip"),
        button("Decline", () => api("/finder/blood/answer", { id: r.id, accept: false }).then(load), "chip"))));
    const sent = d.sent.map(r => panel(h("div", { class: "irow" }, h("span", {}, h("b", {}, r.bloodType + " · " + r.town), h("small", {}, w({ waiting: "Waiting", accepted: "Accepted", declined: "Declined", expired: "Expired" }[r.status]), " · ", ago(r.createdAt), r.name ? " · " + r.name : ""))),
      r.phone && h("div", { class: "chips" }, contact(r.phone))));
    const me = d.me;
    const type = bloodSelect(me?.bloodType || "O+");
    const [tr, home] = field("Town", { maxlength: 40, value: me?.town || "Buea" });
    const [pr, tel] = field("Your phone", { type: "tel", maxlength: 20, value: me?.phone || state.me?.phone || "" });
    const tick = (label, on) => { const box = h("input", { type: "checkbox", checked: on }); return [h("label", { class: "srow" }, box, h("span", { class: "grow" }, w(label))), box]; };
    const [adr, adult] = tick("I am 18 or older", !!me);
    const [cor, consent] = tick("I agree that Esar keeps my blood group and sends me requests", !!me);
    const [avr, available] = tick("I am available now", me ? me.available : true);
    const donor = form(h("label", {}, h("small", {}, w("My blood group")), type), tr, pr, adr, cor, avr,
      button(me ? "Save" : "Become a donor", async () => {
        await api("/finder/donor", { bloodType: type.value, town: home.value, phone: tel.value, adult: adult.checked, consent: consent.checked, available: available.checked });
        toast(s("Saved")); await load();
      }),
      me && button("Delete my donor record", async () => { if (confirm(s("Delete my donor record") + "?")) { await api("/finder/donor", { remove: true }); await load(); } }, "btn ghost"),
      note("Your name and number stay hidden until you accept a request."));
    box.replaceChildren(
      note("In an emergency, go to the hospital first. The hospital must test blood before any transfusion. Never pay or ask money for blood here."),
      ...(got.length ? [title("Requests for you"), ...got] : []),
      title("Find a donor"), find, results,
      ...(sent.length ? [title("My requests"), ...sent] : []),
      title("Donor profile"), donor);
  };
  box.append(note("Loading..."));
  load().catch(e => box.replaceChildren(h("p", { class: "muted" }, why(e))));
}

function passportScreen(box, id) {
  box.append(note("Loading..."));
  api("/finder/passport?uid=" + encodeURIComponent(id || uid())).then(p => {
    const share = button("Share", async () => {
      const url = location.origin + location.pathname + "#/find/passport/" + (id || uid());
      try { if (navigator.share) await navigator.share({ title: "Esar Trust Passport", url }); else { await navigator.clipboard.writeText(url); toast(s("Link copied")); } } catch {}
    });
    box.replaceChildren(
      h("div", { class: "walletcard" }, h("small", {}, w("Trust Passport")), h("b", {}, p.score + "/100"), h("em", {}, p.name || nameOf(state.me))),
      panel(p.items.map(i => h("div", { class: "irow" }, h("span", {}, w(i.label)), h("b", { class: i.points ? "plus" : "" }, i.points + "/" + i.max)))),
      note("This score shows what Esar can check. It is not a guarantee about a person."), share);
  }).catch(e => box.replaceChildren(h("p", { class: "muted" }, why(e))));
}

function adminScreen(box) {
  const load = async () => {
    const { list } = await api("/finder/admin");
    const act = (id, action) => api("/finder/admin", { id, action }).then(load);
    box.replaceChildren(note("Visit or call each pharmacy and check its licence before you approve."),
      ...(list.length ? list.map(p => panel(
        h("div", { class: "irow" }, h("span", {}, h("b", {}, p.name), h("small", {}, p.address + ", " + p.town), h("small", {}, w("Licence"), ": " + p.licence)), h("span", { class: "stock old" }, w({ pending: "Waiting for approval", approved: "Approved and visible", rejected: "Not approved", suspended: "Suspended" }[p.status]))),
        p.reports.map(t => h("p", { class: "muted" }, w("Report"), ": " + t)),
        h("div", { class: "chips" }, contact(p.phone, p.whatsapp), mapLink(p),
          p.status !== "approved" && button("Approve", () => act(p.id, "approve"), "chip"),
          p.status === "pending" && button("Reject", () => act(p.id, "reject"), "chip"),
          p.status === "approved" && button("Suspend", () => act(p.id, "suspend"), "chip"),
          p.reports.length ? button("Clear reports", () => act(p.id, "clear"), "chip") : null))) : [note("No pharmacy has registered yet.")]));
  };
  box.append(note("Loading..."));
  load().catch(() => box.replaceChildren(note("Only the owner can open this page.")));
}

const TABS = [["", "Medicine"], ["pharmacy", "My pharmacy"], ["blood", "Blood"], ["passport", "Passport"]];
export function finder(tab = "", id = "") {
  const box = h("div", { class: "finder" });
  ({ "": searchScreen, pharmacy: pharmacyScreen, blood: bloodScreen, passport: passportScreen, admin: adminScreen }[tab] || searchScreen)(box, id);
  return h("div", { class: "finder-page" }, h("nav", { class: "htabs" }, TABS.map(([key, name]) => h("a", { href: "#/find" + (key ? "/" + key : ""), class: key === tab ? "on" : "" }, w(name)))), box);
}
