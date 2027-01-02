/* EsarPay, the same screens as in the app. Money only moves through the Esar server. */
import { R, get, set, auth, query, orderByChild, equalTo } from "./fb.js";
import { h, fail, toast, uid, ic, state, user, nameOf, photoOf, avatar } from "./ui.js";
import { w, s } from "./words.js";
import { api } from "./api.js";
import { money, ready, currency, convert } from "./money.js";
import { currencySelect } from "./wallet.js";

const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(x => x != null && x !== false));
const ERRORS = { wrong_pin: "Wrong PIN", pin_locked: "Too many wrong tries. Your PIN is locked for now.", pin_not_set: "Set a transaction PIN first", insufficient_balance: "Not enough EsarPay balance.", topup_not_ready: "Top up is not open yet.", invalid_amount: "That amount is not allowed.",
  "user not found": "No one was found with that name.", "cannot send to yourself": "You cannot send to yourself.", invalid_request: "Check what you typed.",
  bad_key: "That is not a valid API key.", bad_secret: "That is not a valid API secret.", admin_only: "Only the owner can open this.", too_many_requests: "Too many attempts. Wait a minute." };
const why = e => e.message.startsWith("Payment provider: ") ? e.message : s(ERRORS[e.message] || "That did not work. Try again.");
const pay = () => get(R("users/" + uid() + "/esarPay")).then(x => x.val() || {});
/* the person types in their own currency; EsarPay counts FCFA */
const toXaf = typed => { const one = convert(1000); return Math.floor(one ? typed / one * 1000 : typed); };
const field = (label, props) => { const el = h(props.rows ? "textarea" : "input", props); return [h("label", { class: "jf" }, h("span", {}, w(label)), el), el]; };
const amountField = () => field("Amount", { type: "number", inputmode: "decimal", min: "0", step: "any", placeholder: currency() });
const action = (label, run) => {
  const b = h("button", { type: "button", class: "payout" }, w(label));
  b.onclick = async () => { b.disabled = true; try { await run(); } catch (e) { toast(why(e)); } b.disabled = false; };
  return b;
};
const row = (href, icon, name, extra) => h("a", { class: "srow", href }, h("span", { class: "dot" }, ic(icon)), h("span", { class: "grow" }, w(name)), extra, h("span", { class: "chev" }, "›"));

/* the PIN is typed hidden and checked by the server; nothing about it is kept on this phone */
export async function askPin() {
  if (!(await api("/store/pin")).set) { toast(s("Set a transaction PIN first")); location.hash = "#/wallet/pin"; return null; }
  return new Promise(done => {
    const input = h("input", pinBox);
    const finish = value => { veil.remove(); removeEventListener("hashchange", cancel); done(value); };
    const cancel = () => finish(null);
    const form = h("form", { class: "sheet", onsubmit: e => { e.preventDefault(); if (/^\d{4}$/.test(input.value)) finish(input.value); else toast(s("Enter your 4 digit PIN")); } },
      h("h3", {}, w("Enter your 4 digit PIN")), input, h("button", { class: "payout" }, w("Confirm")), h("button", { type: "button", class: "btn ghost", onclick: cancel }, w("Cancel")));
    const veil = h("div", { class: "veil", onclick: e => { if (e.target === veil) cancel(); } }, form);
    addEventListener("hashchange", cancel);
    document.body.append(veil);
    input.focus();
  });
}
const pinBox = { type: "password", inputmode: "numeric", maxlength: 4, autocomplete: "off", class: "pinbox" };

/* a name, @username or account ID */
async function findPerson(text) {
  const q = text.trim().toLowerCase().replace(/^@/, "");
  const hit = (await get(R("usernames/" + q.replace(/[.#$\[\]\/]/g, "")))).val();
  const id = hit ? (typeof hit === "string" ? hit : hit.uid) : /^[A-Za-z0-9]{20,}$/.test(text.trim()) ? text.trim() : "";
  if (!id) throw new Error("user not found");
  return [id, await user(id)];
}

function history(data, limit) {
  const list = Object.values(data.transactions || {}).sort((a, b) => (b.createdAt || b.time || 0) - (a.createdAt || a.time || 0)).slice(0, limit);
  return h("div", { class: "icard" }, list.length ? list.map(t => {
    const out = Number(t.amount) < 0 || ["send", "withdrawal"].includes(t.type);
    const label = t.description || { send: "Money sent", receive: "Money received", deposit: "Top up", withdrawal: "Withdrawal" }[t.type] || t.type;
    return h("div", { class: "irow" }, h("span", {}, w(label), h("small", {}, new Date(t.createdAt || t.time).toLocaleDateString(document.documentElement.lang || undefined), t.status && t.status !== "completed" ? " · " + s(t.status) : "", t.note ? " · " + t.note : "")),
      h("b", { class: out ? "" : "plus" }, (out ? "−" : "+") + money(Math.abs(t.amount))));
  }) : h("p", { class: "muted" }, w("No transactions yet")));
}

const SCREENS = {
  async "" (box, data, again) {
    const act = (href, icon, name) => h("a", { href }, h("span", {}, ic(icon)), h("small", {}, w(name)));
    let owner = false;
    const admin = h("div", {});
    put(box,
      h("div", { class: "walletcard" }, h("small", {}, "EsarPay"), h("b", {}, money(data.balance || 0)), currency() !== "XAF" && h("em", {}, money(data.balance || 0, "XAF"))),
      h("nav", { class: "launch" }, act("#/wallet/send", "plane", "Send"), act("#/wallet/add", "coin", "Add money"), act("#/wallet/withdraw", "up", "Withdraw"), act("#/wallet/request", "reply", "Request")),
      h("div", { class: "irow" }, h("h2", { class: "ih" }, w("Recent")), h("a", { class: "have", href: "#/wallet/statement" }, w("See all"))),
      history(data, 6),
      h("div", { class: "sgroup" }, row("#/wallet/accounts", "wallet", "Linked accounts"), row("#/wallet/pin", "lock", "Transaction PIN"),
        row("#/wallet/requests", "bell", "Payment requests"), row("#/wallet/profile", "person", "Payment profile"),
        h("label", { class: "srow" }, h("span", { class: "dot" }, ic("globe")), h("span", { class: "grow" }, w("My currency")), currencySelect(again)),
        h("a", { class: "srow", href: "mailto:komesammuel@gmail.com" }, h("span", { class: "dot" }, ic("mail")), h("span", { class: "grow" }, w("Help")))),
      admin);
    api("/store/config").then(c => { if (c.owner) put(admin, h("div", { class: "sgroup" }, row("#/wallet/admin", "sliders", "Owner: payments and withdrawals"))); }).catch(() => {});
  },
  async add(box) {
    const [r, amount] = amountField();
    put(box, h("div", { class: "icard form" }, r, h("p", { class: "muted" }, w("Pay with mobile money or card on a secure payment page.")),
      action("Continue to payment", async () => {
        const xaf = toXaf(Number(amount.value));
        if (!(xaf >= 500)) return toast(s("The smallest top up is") + " " + money(500));
        const res = await api("/store/topup", { amount: xaf, currency: currency() });
        location.assign(res.link);
        await new Promise(() => {});
      })));
  },
  async send(box, data) {
    const [tr, to] = field("To (@username or account ID)", { autocapitalize: "none" });
    const [ar, amount] = amountField();
    const [nr, note] = field("Note", { maxlength: 200 });
    put(box, h("div", { class: "icard irow" }, h("span", {}, w("Balance")), h("b", {}, money(data.balance || 0))),
      h("div", { class: "icard form" }, tr, ar, nr, action("Send money", async () => {
        const xaf = toXaf(Number(amount.value));
        if (!to.value.trim() || !(xaf > 0)) return toast(s("Enter who and how much"));
        const [id, person] = await findPerson(to.value);
        if (!confirm(`${s("Send")} ${money(xaf)} → ${nameOf(person)}?`)) return;
        const pin = await askPin();
        if (!pin) return;
        await api("/store/send", { toUid: id, amount: xaf, note: note.value.trim(), pin });
        toast(s("Sent")); location.hash = "#/wallet";
      })));
  },
  async request(box) {
    const [tr, to] = field("From (@username or account ID)", { autocapitalize: "none" });
    const [ar, amount] = amountField();
    const [nr, reason] = field("Reason", { maxlength: 200 });
    put(box, h("div", { class: "icard form" }, tr, ar, nr, action("Send request", async () => {
      const xaf = toXaf(Number(amount.value));
      if (!to.value.trim() || !(xaf > 0)) return toast(s("Enter who and how much"));
      const [id] = await findPerson(to.value);
      await api("/esarpay/request", { toUid: id, amount: xaf, reason: reason.value.trim() });
      toast(s("Request sent")); location.hash = "#/wallet";
    })));
  },
  async requests(box) {
    const got = (await get(query(R("notifications/" + uid()), orderByChild("type"), equalTo("payment_request")))).val() || {};
    const list = Object.values(got).sort((a, b) => b.time - a.time);
    put(box, h("div", { class: "icard" }, list.length ? list.map(n => h("div", { class: "irow" },
      h("span", {}, (n.senderName || "Esar") + " " + s("requested") + " " + money(n.amount), h("small", {}, new Date(n.time).toLocaleDateString(document.documentElement.lang || undefined))),
      h("a", { class: "have", href: "#/wallet/send" }, w("Pay")))) : h("p", { class: "muted" }, w("No requests"))));
  },
  async withdraw(box, data) {
    const saved = Object.values(data.methods || {});
    const type = h("select", {}, [["momo", "Mobile Money"], ["bank", "Bank"]].map(([v, n]) => h("option", { value: v }, s(n))));
    const [pr, provider] = field("Provider or bank", { maxlength: 60, placeholder: "MTN MoMo, Orange Money…" });
    const [nr, number] = field("Account or phone number", { maxlength: 34, value: state.me?.phone || "" });
    const [hr, holder] = field("Account holder name", { maxlength: 80, value: nameOf(state.me) });
    const [ar, amount] = amountField();
    const pick = saved.length && h("select", { onchange: e => { const m = saved[e.target.value]; if (m) { provider.value = m.provider || ""; type.value = m.type === "bank" ? "bank" : "momo"; number.value = ""; number.placeholder = m.accountNumberMasked || ""; } } },
      h("option", { value: "" }, s("Use a saved account")), saved.map((m, i) => h("option", { value: i }, m.label || m.provider)));
    put(box, h("div", { class: "icard irow" }, h("span", {}, w("Balance")), h("b", {}, money(data.balance || 0))),
      h("div", { class: "icard form" }, pick || null, h("label", { class: "jf" }, h("span", {}, w("Type")), type), pr, nr, hr, ar,
        h("p", { class: "muted" }, w("Withdrawals are checked and paid by the Esar team.")),
        action("Withdraw", async () => {
          const xaf = toXaf(Number(amount.value));
          if (!(xaf >= 500)) return toast(s("The smallest withdrawal is") + " " + money(500));
          if (!provider.value.trim() || number.value.trim().length < 6 || !holder.value.trim()) return toast(s("Fill in the account details"));
          const pin = await askPin();
          if (!pin) return;
          await api("/store/withdraw", { amount: xaf, type: type.value, provider: provider.value, number: number.value, name: holder.value, pin });
          toast(s("Withdrawal requested")); location.hash = "#/wallet";
        })));
  },
  async accounts(box, data, again) {
    const base = "users/" + uid() + "/esarPay/methods/";
    const saved = Object.entries(data.methods || {});
    const type = h("select", {}, [["momo", "Mobile Money"], ["bank", "Bank"], ["card", "Card"]].map(([v, n]) => h("option", { value: v }, s(n))));
    const [pr, provider] = field("Provider or bank", { maxlength: 60 });
    const [nr, number] = field("Account or phone number", { maxlength: 34, inputmode: "numeric" });
    put(box, h("div", { class: "icard" }, saved.length ? saved.map(([id, m]) => h("div", { class: "irow" }, h("span", {}, m.label || m.provider),
      h("button", { type: "button", "aria-label": s("Delete"), onclick: () => confirm(s("Delete this account?")) && set(R(base + id), null).then(again).catch(fail) }, ic("trash")))) : h("p", { class: "muted" }, w("No accounts yet"))),
      h("div", { class: "icard form" }, h("label", { class: "jf" }, h("span", {}, w("Type")), type), pr, nr, action("Save account", async () => {
        const p = provider.value.trim(), n = number.value.replace(/\s/g, "");
        if (!p || n.length < 4) return toast(s("Fill in the account details"));
        const id = crypto.randomUUID(), masked = "•••• " + n.slice(-4);
        /* only the last four digits are kept, as in the app */
        await set(R(base + id), { id, type: type.value, provider: p, label: p + " " + masked, accountNumberMasked: masked, isDefault: !saved.length });
        again();
      })));
  },
  async pin(box) {
    const { set: has } = await api("/store/pin");
    const [or, old] = field("Current PIN", pinBox);
    const [ar, a] = field("New PIN", pinBox);
    const [br, b] = field("New PIN again", pinBox);
    put(box, h("div", { class: "icard form" }, has ? or : null, ar, br, action("Save PIN", async () => {
      if (!/^\d{4}$/.test(a.value) || a.value !== b.value) return toast(s("PIN must be 4 digits and match"));
      await api("/store/pin", { pin: a.value, oldPin: old.value });
      toast(s("PIN saved")); location.hash = "#/wallet";
    }), has ? h("p", { class: "muted" }, w("Forgot it? Log out, sign in again, then set a new PIN within 5 minutes.")) : null));
  },
  async profile(box, data) {
    const me = state.me || {};
    const [ar, address] = field("Address", { maxlength: 160, value: data.address || "" });
    const line = (name, value) => h("div", { class: "irow" }, h("span", {}, w(name)), h("b", {}, value || "—"));
    put(box, h("div", { class: "icard" }, line("Name", nameOf(me)), line("Phone", me.phone), line("Email", auth.currentUser.email), line("Country", me.country || me.location), line("Account ID", uid()),
      line("Identity", s(data.kycVerified ? "Verified" : "Not verified"))),
      h("div", { class: "icard form" }, ar, action("Save", async () => { await set(R("users/" + uid() + "/esarPay/address"), address.value.trim()); toast(s("Saved")); })));
  },
  async statement(box, data) { put(box, history(data, 200)); },
  async admin(box, data, again) {
    const a = await api("/store/admin");
    const [kr, key] = field("API key", { autocomplete: "off", autocapitalize: "none", placeholder: a.hasKey ? "•••••••• " + s("saved") : "fl_..." });
    const [sr, secret] = field("API secret", { type: "password", autocomplete: "new-password", placeholder: a.hasSecret ? "•••••••• " + s("saved") : "" });
    const mode = h("select", { class: "lang", "aria-label": s("Mode") }, [["test", "Test (only you can pay)"], ["live", "Live (real money, everyone)"]]
      .map(([v, name]) => h("option", { value: v, selected: v === a.mode }, s(name))));
    const done = (id, what) => async () => {
      if (!confirm(s(what === "paid" ? "Did you already send this money?" : "Return this money to their EsarPay?"))) return;
      try { await api("/store/admin/withdrawal", { id, action: what }); again(); } catch (e) { toast(why(e)); }
    };
    put(box,
      h("div", { class: "walletcard" }, h("small", {}, w("Platform EsarPay")), h("b", {}, money(a.platformBalance, "XAF")), h("em", {}, s("Owed to creators for gifts") + ": " + money(a.owed || 0, "XAF"))),
      h("h2", { class: "ih" }, w("Payment keys")),
      h("div", { class: "icard form" }, h("p", {}, w(!a.hasKey || !a.hasSecret ? "Not connected yet" : a.mode === "live" ? "Connected in LIVE mode" : "Connected in TEST mode")), kr, sr, mode,
        action("Save keys", async () => {
          await api("/store/admin/keys", { apiKey: key.value.trim(), apiSecret: secret.value.trim(), mode: mode.value });
          toast(s("Saved")); again();
        })),
      a.last ? h("div", { class: "icard" }, h("p", {}, h("strong", {}, w("Last answer from the payment provider"))),
        h("p", { class: "muted" }, `${a.last.step} · ${a.last.status} · ${new Date(a.last.time).toLocaleString(document.documentElement.lang || undefined)}`), h("pre", { class: "raw" }, a.last.body)) : null,
      h("h2", { class: "ih" }, w("Withdrawals to pay")),
      a.pending.length ? a.pending.map(p => h("div", { class: "icard" },
        h("div", { class: "irow" }, h("strong", {}, p.account?.name || p.name), h("b", {}, money(p.amount, "XAF"))),
        h("p", {}, p.account ? `${p.account.provider} · ${p.account.number}` : w("Sent from the app: call them for the account")),
        h("p", { class: "muted" }, [p.name, p.phone, p.email].filter(Boolean).join(" · ")),
        h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: done(p.id, "paid") }, w("I have paid")), h("button", { type: "button", class: "btn ghost", onclick: done(p.id, "refunded") }, w("Return money")))))
        : h("div", { class: "icard muted" }, w("Nothing to pay")));
  }
};
export const TITLES = { "": "EsarPay", add: "Add money", send: "Send money", request: "Request money", requests: "Payment requests", withdraw: "Withdraw",
  accounts: "Linked accounts", pin: "Transaction PIN", profile: "Payment profile", statement: "Statement", admin: "Owner" };

export function esarpay(screen = "") {
  const box = h("div", { class: "ins" });
  const load = () => {
    put(box, h("p", { class: "muted center" }, "…"));
    Promise.all([pay(), ready()]).then(([data]) => (SCREENS[screen] || SCREENS[""])(box, data, load))
      .catch(e => { console.error(e); put(box, h("div", { class: "icard" }, h("p", {}, why(e)), h("button", { type: "button", class: "solid", onclick: load }, w("Try again")))); });
  };
  load();
  return box;
}
