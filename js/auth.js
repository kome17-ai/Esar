import { auth, R, get, set, update } from "./fb.js";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithPopup, signInWithCredential, GoogleAuthProvider, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { h, toast, state, logo } from "./ui.js";
import { t, lang } from "./i18n.js";
import { langSelect, enter } from "./app.js";
import { googleButton } from "./google.js";

const SERVER = "https://esar-notify-server.onrender.com";
let busy = false;
export const isBusy = () => busy;
/* what was typed, so that changing the language does not empty the form */
const draft = { name: "", phone: "", email: "", country: "CM" };

/* country, dial code, shortest and longest number (digits after the code) */
const C = "CM237:9 NG234:10 GH233:9 KE254:9 ZA27:9 EG20:10 MA212:9 DZ213:9 TN216:8 SN221:9 CI225:10 ML223:8 BF226:8 NE227:8 TG228:8 BJ229:8-10 MR222:8 GM220:7 GN224:9 SL232:8 LR231:7-9 CV238:7 GW245:9 TD235:8 CF236:8 GA241:8-9 CG242:9 CD243:9 AO244:9 GQ240:9 ST239:7 RW250:9 BI257:8 UG256:9 TZ255:9 ET251:9 ER291:7 DJ253:8 SO252:8-9 SS211:9 SD249:9 LY218:9 ZM260:9 ZW263:9 MW265:9 MZ258:9 NA264:9 BW267:8 LS266:8 SZ268:8 MG261:9 MU230:8 SC248:7 KM269:7 US1:10 CA1:10 MX52:10 BR55:10-11 AR54:10 CO57:10 PE51:9 CL56:9 VE58:10 EC593:9 BO591:8 PY595:9 UY598:8 CR506:8 PA507:8 GT502:8 HN504:8 NI505:8 SV503:8 CU53:8 HT509:8 DO1:10 JM1:10 TT1:10 GB44:10 IE353:9 FR33:9 DE49:10-11 ES34:9 PT351:9 IT39:9-10 NL31:9 BE32:9 LU352:9 CH41:9 AT43:10-13 SE46:9 NO47:8 DK45:8 FI358:9-10 IS354:7 PL48:9 CZ420:9 SK421:9 HU36:9 RO40:9 BG359:9 GR30:10 HR385:8-9 RS381:8-9 SI386:8 BA387:8 AL355:9 MK389:8 UA380:9 BY375:9 RU7:10 MD373:8 LT370:8 LV371:8 EE372:7-8 TR90:10 CY357:8 MT356:8 IL972:9 JO962:9 LB961:7-8 SY963:9 IQ964:10 SA966:9 AE971:9 QA974:8 KW965:8 BH973:8 OM968:8 YE967:9 IR98:10 AF93:9 PK92:10 IN91:10 BD880:10 LK94:9 NP977:10 MM95:8-10 TH66:9 VN84:9 KH855:8-9 LA856:9-10 MY60:9-10 SG65:8 ID62:9-12 PH63:10 CN86:11 HK852:8 TW886:9 JP81:10 KR82:9-10 MN976:8 KZ7:10 UZ998:9 AU61:9 NZ64:8-10 PG675:8 FJ679:7"
  .split(" ").map(x => { const [a, len] = x.split(":"), [min, max] = len.split("-").map(Number); return { cc: a.slice(0, 2), dial: a.slice(2), min, max: max || min }; });
const KEEP_ZERO = ["CI", "BJ", "CG", "GA", "IT"];
const TEMP = ["mailinator.com", "tempmail.com", "10minutemail.com", "guerrillamail.com", "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com"];
const flag = cc => String.fromCodePoint(...[...cc].map(c => 127397 + c.charCodeAt(0)));
const goodEmail = m => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(m) && !TEMP.includes(m.split("@")[1].toLowerCase());

const why = e => {
  const c = e?.code || "";
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return t("e_login");
  if (c.includes("email-already-in-use")) return t("e_exists");
  if (c.includes("too-many")) return t("e_many");
  if (c.includes("network")) return t("e_net");
  if (c.includes("popup-blocked")) return t("e_popup");
  if (c.includes("unauthorized-domain")) return `${t("e_domain")}: ${location.hostname}`;
  console.error(e); return t("e_gen") + (c ? ` (${c})` : "");
};

async function createProfile(user, info) {
  const base = info.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const username = (base.length >= 3 ? base : "user") + user.uid.slice(-6).toLowerCase();
  await set(R("users/" + user.uid), {
    fullname: info.name, profileName: info.name, username, email: (info.email || "").toLowerCase(), phone: info.phone || "", uid: user.uid,
    language: lang(), createdAt: Date.now(), location: info.location || "",
    joined: new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }),
    bio: "", photoUrl: info.photo || "", coverUrl: "", emailVerified: !!info.verified, phoneVerified: false
  });
  await set(R("usernames/" + username), user.uid);
}

/* Google shows its own list of accounts; the profile is made straight after. */
async function google(token) {
  busy = true;
  try {
    let result;
    if (typeof token === "string") result = await signInWithCredential(auth, GoogleAuthProvider.credential(token));
    else {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      result = await signInWithPopup(auth, provider);
    }
    const { user } = result;
    if (!(await get(R("users/" + user.uid))).exists())
      await createProfile(user, { name: user.displayName || "ESAR User", email: user.email, photo: user.photoURL, verified: true });
    location.hash = "#/";
  } catch (e) { if (!/popup-closed|cancelled-popup/.test(e.code || "")) toast(why(e)); }
  busy = false;
  if (auth.currentUser) enter();
}

/* The server may be asleep, so it gets a long time to answer. */
async function server(path, body) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 75000);
  try {
    const r = await fetch(SERVER + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: stop.signal });
    const data = await r.json().catch(() => ({}));
    return { ok: r.ok, data };
  } finally { clearTimeout(timer); }
}
const wake = () => fetch(SERVER + "/", { mode: "no-cors" }).catch(() => {});

/* ---------- pieces that look like the app ---------- */
const bubbles = () => h("div", { class: "bubbles", "aria-hidden": "true" }, h("i", {}), h("i", {}), h("i", {}), h("i", {}));
const ring = () => h("div", { class: "ring" }, logo());
const G = () => googleButton(h("button", { type: "button", class: "gbtn", onclick: google }, h("b", {}, "G"), t("google")), google);
const or = () => h("div", { class: "or" }, t("or"));
const credits = () => h("div", { class: "credits" }, h("p", {}, t("best")), h("i", {}),
  h("strong", {}, `© ${new Date().getFullYear()} Esar.`), h("a", { href: "#/register" }, t("friends")), h("small", {}, t("rights")));

function page(head, sheet, back) {
  return [h("div", { class: "authpage" },
    h("div", { class: "hero" }, bubbles(), back && h("a", { class: "backbtn", href: "#/", "aria-label": "back" }, "←"), langSelect(), ...head),
    h("div", { class: "sheet" }, ...sheet, credits()))];
}

function field(icon, props, eye) {
  const input = h("input", props);
  const box = h("div", { class: "field " + icon }, h("span", {}), input);
  if (eye) box.append(h("button", { type: "button", class: eye === "text" ? "peek" : "eye", "aria-label": t("show"), onclick: e => {
    const s = input.type === "password"; input.type = s ? "text" : "password";
    if (eye === "text") e.target.textContent = t(s ? "hide" : "show").toUpperCase();
  } }, eye === "text" ? t("show").toUpperCase() : ""));
  return [box, input];
}

function login() {
  wake();
  const [eBox, email] = field("mail", { type: "email", placeholder: t("email"), autocomplete: "email", required: true, value: draft.email });
  email.oninput = () => draft.email = email.value;
  const [pBox, pw] = field("lock", { type: "password", placeholder: t("password"), autocomplete: "current-password", required: true }, "text");
  const btn = h("button", { class: "pbtn" }, t("signin"));
  return page([ring(), h("h1", {}, "Esar"), h("i", { class: "bar" }), h("p", {}, t("tagline"))], [
    h("h2", {}, t("welcome")), h("p", { class: "sub" }, t("signin_sub")),
    h("form", { class: "stack", onsubmit: async e => {
      e.preventDefault(); btn.disabled = true;
      const mail = email.value.trim().toLowerCase();
      try { await signInWithEmailAndPassword(auth, mail, pw.value); location.hash = "#/"; }
      catch (err) {
        let msg = why(err);
        try { const { data: s } = await server("/auth/account-status", { email: mail }); if (s.ok && s.google && !s.hasPassword) msg = t("e_google"); } catch {}
        toast(msg); btn.disabled = false;
      }
    } }, eBox, pBox, h("button", { type: "button", class: "link right", onclick: () => {
      if (!goodEmail(email.value.trim())) { email.focus(); return toast(t("e_email")); }
      sendPasswordResetEmail(auth, email.value.trim().toLowerCase()).then(() => toast(t("reset_sent"))).catch(x => toast(why(x)));
    } }, t("forgot")), btn),
    or(), G(), h("a", { class: "pbtn", href: "#/register" }, t("create"))]);
}

function register() {
  wake();
  const region = new Intl.DisplayNames([lang()], { type: "region" });
  const [nBox, name] = field("person", { placeholder: t("fullname") + " (Kome Samuel)", autocomplete: "name", maxlength: 60, value: draft.name });
  const country = h("select", { class: "country", "aria-label": t("country") },
    C.map(c => [region.of(c.cc), c]).sort((a, b) => a[0].localeCompare(b[0], lang()))
      .map(([n, c]) => h("option", { value: c.cc, selected: c.cc === draft.country }, `${flag(c.cc)} +${c.dial} ${n}`)));
  const phone = h("input", { type: "tel", inputmode: "numeric", placeholder: t("phone"), autocomplete: "tel-national", value: draft.phone });
  const where = h("p", { class: "hint" });
  const [eBox, email] = field("mail", { type: "email", placeholder: t("email") + " (name@gmail.com)", autocomplete: "email", value: draft.email });
  const eBad = h("p", { class: "bad", hidden: true }, t("bademail"));
  const [pBox, pw] = field("lock", { type: "password", placeholder: t("password") + " (Esar@2026)", autocomplete: "new-password" }, "icon");
  const meter = h("div", { class: "meter" }, h("i", {}), h("i", {}), h("i", {}));
  const level = h("b", { class: "level" }), rules = h("div", { class: "rules" });
  const agree = h("input", { type: "checkbox" });
  const btn = h("button", { class: "pbtn" }, t("signup"));
  const title = h("b", {}), count = h("small", {}), steps = h("div", { class: "steps" }, h("i", {}), h("i", {}), h("i", {}), h("i", {}));

  const chosen = () => C.find(c => c.cc === country.value);
  const short = h("span", {}), pick = h("div", { class: "pick" }, short, country);
  const digits = () => phone.value;
  const tests = () => [["r_len", pw.value.length >= 8], ["r_up", /[A-Z]/.test(pw.value)], ["r_low", /[a-z]/.test(pw.value)], ["r_num", /\d/.test(pw.value)], ["r_sym", /[^A-Za-z0-9]/.test(pw.value)]];

  /* only digits, never longer than the country allows */
  function cleanPhone() {
    const c = chosen();
    let v = phone.value.replace(/\D/g, "");
    if (!KEEP_ZERO.includes(c.cc)) v = v.replace(/^0+/, "");
    phone.value = v.slice(0, c.max);
  }
  function check() {
    const c = chosen(), passed = tests(), good = passed.filter(x => x[1]).length;
    const ok = [name.value.replace(/[^\p{L}\p{N}]/gu, "").length >= 3, digits().length >= c.min && digits().length <= c.max, goodEmail(email.value.trim()), good === 5];
    Object.assign(draft, { name: name.value, phone: phone.value, email: email.value, country: c.cc });
    short.textContent = `${flag(c.cc)} +${c.dial} ▾`;
    where.textContent = `🌍 ${t("yourcountry")}: ${region.of(c.cc)} · ${digits().length}/${c.max}`;
    const n = ok.filter(Boolean).length;
    title.textContent = t(n === 4 ? "ready" : n >= 2 ? "almost" : "start"); count.textContent = n + "/4";
    [...steps.children].forEach((x, i) => x.classList.toggle("on", i < n));
    const s = !pw.value ? 0 : good === 5 ? 3 : good >= 3 ? 2 : 1;
    meter.className = "meter s" + s;
    level.textContent = s ? t(["weak", "medium", "strong"][s - 1]) : "";
    level.className = "level s" + s;
    rules.replaceChildren(...passed.map(([k, yes]) => h("span", { class: yes ? "yes" : "" }, (yes ? "✓ " : "○ ") + t(k))));
    btn.disabled = !(n === 4 && agree.checked);
    if (goodEmail(email.value.trim())) { eBad.hidden = true; eBox.classList.remove("wrong"); }
    return ok;
  }
  phone.addEventListener("input", () => { cleanPhone(); check(); });
  country.addEventListener("change", () => { cleanPhone(); check(); });
  [name, email, pw, agree].forEach(x => x.addEventListener("input", check));
  agree.addEventListener("change", check);
  email.addEventListener("blur", () => { const bad = !!email.value && !goodEmail(email.value.trim()); eBad.hidden = !bad; eBox.classList.toggle("wrong", bad); });

  const slot = h("div", { class: "stack" });
  const back = () => { slot.replaceChildren(); form.hidden = false; btn.textContent = t("signup"); check(); };
  const info = () => {
    const c = chosen();
    return { name: name.value.trim(), email: email.value.trim().toLowerCase(), phone: "+" + c.dial + digits(), location: new Intl.DisplayNames(["en"], { type: "region" }).of(c.cc) };
  };
  async function make(verified) {
    busy = true;
    const data = info();
    try {
      const { user } = await createUserWithEmailAndPassword(auth, data.email, pw.value);
      await createProfile(user, { ...data, verified });
      if (!verified) await sendEmailVerification(user);
      Object.assign(draft, { name: "", phone: "", email: "" });
    } catch (err) { toast(why(err)); }
    busy = false;
    if (auth.currentUser) { location.hash = "#/"; enter(); }
  }
  const linkChoice = () => h("button", { type: "button", class: "link", onclick: e => { e.target.disabled = true; make(false); } }, t("uselink"));

  async function sendCode() {
    const mail = info().email;
    btn.disabled = true; btn.textContent = t("sending");
    let sent = false;
    try { sent = (await server("/send-otp", { email: mail })).ok; } catch {}
    if (sent) return codeStep(mail);
    toast(t("nocode")); btn.textContent = t("signup"); check();
    slot.replaceChildren(h("p", { class: "bad" }, t("nocode")), linkChoice());
  }
  function codeStep(mail) {
    form.hidden = true;
    const code = h("input", { class: "code", inputmode: "numeric", autocomplete: "one-time-code", maxlength: 6, placeholder: "••••••", "aria-label": t("code") });
    const ok = h("button", { class: "pbtn", disabled: true }, t("verify"));
    const again = h("button", { type: "button", class: "link", disabled: true });
    let left = 60;
    const tick = () => { again.textContent = t("resend") + (left ? ` (${left})` : ""); again.disabled = left > 0; if (left && again.isConnected) { left--; setTimeout(tick, 1000); } };
    again.onclick = async () => {
      again.disabled = true;
      let sent = false;
      try { sent = (await server("/send-otp", { email: mail })).ok; } catch {}
      if (!sent) { toast(t("nocode")); again.disabled = false; return; }
      left = 60; tick();
    };
    code.oninput = () => { code.value = code.value.replace(/\D/g, ""); ok.disabled = code.value.length < 4; };
    slot.replaceChildren(h("form", { class: "stack", onsubmit: async e => {
      e.preventDefault(); ok.disabled = true;
      try {
        const { data } = await server("/verify-otp", { email: mail, pin: code.value });
        if (data.verified) return make(true);
        toast(t("e_code"));
      } catch { toast(t("e_net")); }
      ok.disabled = false;
    } }, h("h2", {}, t("verify")), h("p", { class: "sub" }, `${t("sentto")} ${mail}`), code, ok, again,
      h("button", { type: "button", class: "link", onclick: back }, t("cancel"))));
    tick(); code.focus();
  }

  const form = h("form", { class: "stack", novalidate: true, onsubmit: e => { e.preventDefault(); if (check().every(Boolean) && agree.checked) sendCode(); } },
    h("div", { class: "progress" }, title, count), steps,
    nBox, h("div", { class: "phonerow" }, pick, h("div", { class: "field" }, phone)), where,
    h("p", { class: "note" }, "🔒 " + t("phonenote")),
    eBox, eBad, pBox, meter, level, rules,
    h("label", { class: "check" }, agree, h("a", { href: "#/policy", target: "_blank" }, t("agree"))), btn);
  cleanPhone(); check();

  return page([ring(), h("h1", { class: "small" }, t("ctitle")), h("i", { class: "bar" }), h("p", {}, t("join")),
    h("div", { class: "chips" }, ["💬 " + t("messages"), "🎬 " + t("photo"), "❤️ " + t("like"), "🔖 " + t("saved")].map(x => h("span", {}, x)))], [
    form, slot, or(), G(), h("p", { class: "center muted" }, h("a", { class: "link", href: "#/" }, t("have")))], true);
}

export const authView = p => p === "register" ? register() : login();

export const needsVerify = () => {
  const u = auth.currentUser;
  return !!u && !u.emailVerified && state.me?.emailVerified === false && u.providerData.some(p => p.providerId === "password");
};

export function verifyView() {
  const u = auth.currentUser;
  return page([ring(), h("h1", {}, "Esar"), h("i", { class: "bar" })], [
    h("div", { class: "stack" }, h("h2", {}, t("verify")), h("p", {}, t("checkmail")), h("p", { class: "muted" }, u.email),
      h("button", { class: "pbtn", onclick: async () => {
        await u.reload();
        if (!auth.currentUser.emailVerified) return toast(t("checkmail"));
        await update(R("users/" + u.uid), { emailVerified: true }); enter();
      } }, t("verified")),
      h("button", { class: "gbtn", onclick: () => sendEmailVerification(u).then(() => toast(t("checkmail"))).catch(e => toast(why(e))) }, t("resend")),
      h("button", { class: "link", onclick: () => signOut(auth) }, t("logout")))]);
}
