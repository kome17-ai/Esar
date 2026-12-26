import { auth, R, get, set, update } from "./fb.js";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithPopup, GoogleAuthProvider, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { h, toast, state } from "./ui.js";
import { t, lang } from "./i18n.js";
import { langSelect, footer, enter } from "./app.js";

const OTP = "https://esar-notify-server.onrender.com";
let busy = false;
export const isBusy = () => busy;

/* country code + dial code */
const C = "CM237 NG234 GH233 KE254 ZA27 EG20 MA212 DZ213 TN216 SN221 CI225 ML223 BF226 NE227 TG228 BJ229 MR222 GM220 GN224 SL232 LR231 CV238 GW245 TD235 CF236 GA241 CG242 CD243 AO244 GQ240 ST239 RW250 BI257 UG256 TZ255 ET251 ER291 DJ253 SO252 SS211 SD249 LY218 ZM260 ZW263 MW265 MZ258 NA264 BW267 LS266 SZ268 MG261 MU230 SC248 KM269 US1 CA1 MX52 BR55 AR54 CO57 PE51 CL56 VE58 EC593 BO591 PY595 UY598 CR506 PA507 GT502 HN504 NI505 SV503 CU53 HT509 DO1 JM1 TT1 GB44 IE353 FR33 DE49 ES34 PT351 IT39 NL31 BE32 LU352 CH41 AT43 SE46 NO47 DK45 FI358 IS354 PL48 CZ420 SK421 HU36 RO40 BG359 GR30 HR385 RS381 SI386 BA387 AL355 MK389 UA380 BY375 RU7 MD373 LT370 LV371 EE372 TR90 CY357 MT356 IL972 JO962 LB961 SY963 IQ964 SA966 AE971 QA974 KW965 BH973 OM968 YE967 IR98 AF93 PK92 IN91 BD880 LK94 NP977 MM95 TH66 VN84 KH855 LA856 MY60 SG65 ID62 PH63 CN86 HK852 TW886 JP81 KR82 MN976 KZ7 UZ998 AU61 NZ64 PG675 FJ679".split(" ").map(x => [x.slice(0, 2), x.slice(2)]);
const TEMP = ["mailinator.com", "tempmail.com", "10minutemail.com", "guerrillamail.com", "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com"];

const why = e => {
  const c = e?.code || "";
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return t("e_login");
  if (c.includes("email-already-in-use")) return t("e_exists");
  if (c.includes("too-many")) return t("e_many");
  if (c.includes("network")) return t("e_net");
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

async function google() {
  busy = true;
  try {
    const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
    if (!(await get(R("users/" + user.uid))).exists())
      await createProfile(user, { name: user.displayName || "ESAR User", email: user.email, photo: user.photoURL, verified: true });
  } catch (e) { if (!/popup-closed|cancelled-popup/.test(e.code || "")) toast(why(e)); }
  busy = false;
  if (auth.currentUser) enter();
}

const otp = (path, body) => fetch(OTP + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const wrap = (...kids) => [h("main", { class: "auth" },
  h("div", { class: "intro" }, h("img", { src: "assets/logo.png", alt: "" }), h("h1", {}, "ESAR"), h("p", {}, t("tagline"))),
  h("div", { class: "card pad stack" }, ...kids, langSelect())), footer()];

function passwordField(auto) {
  const i = h("input", { type: "password", placeholder: t("password"), autocomplete: auto, required: true });
  const b = h("button", { type: "button", class: "peek", onclick: () => { const s = i.type === "password"; i.type = s ? "text" : "password"; b.textContent = t(s ? "hide" : "show"); } }, t("show"));
  return [h("div", { class: "pw" }, i, b), i];
}

function login() {
  const email = h("input", { type: "email", placeholder: t("email"), autocomplete: "email", required: true });
  const [pwBox, pw] = passwordField("current-password");
  const btn = h("button", { class: "btn wide" }, t("signin"));
  return wrap(
    h("form", { class: "stack", onsubmit: async e => {
      e.preventDefault(); btn.disabled = true;
      const mail = email.value.trim().toLowerCase();
      try { await signInWithEmailAndPassword(auth, mail, pw.value); }
      catch (err) {
        let msg = why(err);
        try { const s = await (await otp("/auth/account-status", { email: mail })).json(); if (s.ok && s.google && !s.hasPassword) msg = t("e_google"); } catch {}
        toast(msg); btn.disabled = false;
      }
    } }, email, pwBox, btn),
    h("button", { class: "link", onclick: () => {
      if (!email.value.includes("@")) { email.focus(); return toast(t("e_email")); }
      sendPasswordResetEmail(auth, email.value.trim().toLowerCase()).then(() => toast(t("reset_sent"))).catch(x => toast(why(x)));
    } }, t("forgot")),
    h("button", { class: "btn ghost wide", onclick: google }, "G  " + t("google")),
    h("hr", {}), h("a", { class: "btn alt wide", href: "#/register" }, t("create")));
}

function register() {
  const names = new Intl.DisplayNames([lang()], { type: "region" });
  const name = h("input", { placeholder: t("fullname"), autocomplete: "name", maxlength: 60, required: true });
  const country = h("select", { "aria-label": t("country") }, C.map(([c, d]) => [names.of(c), c, d]).sort((a, b) => a[0].localeCompare(b[0], lang()))
    .map(([n, c, d]) => h("option", { value: c + " " + d, selected: c === "CM" }, `${n} (+${d})`)));
  const phone = h("input", { type: "tel", placeholder: t("phone"), autocomplete: "tel-national", required: true });
  const email = h("input", { type: "email", placeholder: t("email"), autocomplete: "email", required: true });
  const [pwBox, pw] = passwordField("new-password");
  const agree = h("input", { type: "checkbox", required: true });
  const btn = h("button", { class: "btn alt wide" }, t("signup"));
  const slot = h("div", { class: "stack" });
  const form = h("form", { class: "stack", onsubmit: async e => {
    e.preventDefault();
    const [cc, dial] = country.value.split(" ");
    const digits = phone.value.replace(/\D/g, "").replace(/^0+/, ""), mail = email.value.trim().toLowerCase();
    if (name.value.replace(/[^\p{L}\p{N}]/gu, "").length < 3) return toast(t("e_name"));
    if (digits.length < 7 || digits.length > 15) return toast(t("e_phone"));
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(mail) || TEMP.includes(mail.split("@")[1])) return toast(t("e_email"));
    if (!(pw.value.length >= 8 && /[a-z]/.test(pw.value) && /[A-Z]/.test(pw.value) && /\d/.test(pw.value) && /[^A-Za-z0-9]/.test(pw.value))) return toast(t("e_pw"));
    const info = { name: name.value.trim(), email: mail, phone: "+" + dial + digits, location: new Intl.DisplayNames(["en"], { type: "region" }).of(cc) };
    btn.disabled = true;
    const make = async verified => {
      busy = true;
      try {
        const { user } = await createUserWithEmailAndPassword(auth, mail, pw.value);
        await createProfile(user, { ...info, verified });
        if (!verified) await sendEmailVerification(user);
      } catch (err) { toast(why(err)); btn.disabled = false; }
      busy = false;
      if (auth.currentUser) { location.hash = "#/"; enter(); }
    };
    /* Same code-by-email as the app. If the server can't be reached from a browser, Firebase sends a link instead. */
    let sent = false;
    try { sent = (await otp("/send-otp", { email: mail })).ok; } catch {}
    if (!sent) return make(false);
    const code = h("input", { inputmode: "numeric", placeholder: t("code"), maxlength: 8 });
    form.hidden = true;
    slot.replaceChildren(h("p", {}, t("code")), code, h("button", { class: "btn wide", onclick: async () => {
      try {
        const r = await (await otp("/verify-otp", { email: mail, pin: code.value.trim() })).json();
        if (!r.verified) return toast(t("e_code"));
        make(true);
      } catch { toast(t("e_net")); }
    } }, t("verify")), h("button", { class: "link", onclick: () => { slot.replaceChildren(); form.hidden = false; btn.disabled = false; } }, t("cancel")));
  } }, name, country, phone, email, pwBox, h("label", { class: "check" }, agree, h("a", { href: "#/policy", target: "_blank" }, t("agree"))), btn);
  return wrap(form, slot, h("button", { class: "btn ghost wide", onclick: google }, "G  " + t("google")), h("a", { class: "link", href: "#/" }, t("have")));
}

export const authView = page => page === "register" ? register() : login();

export const needsVerify = () => {
  const u = auth.currentUser;
  return !!u && !u.emailVerified && state.me?.emailVerified === false && u.providerData.some(p => p.providerId === "password");
};

export function verifyView() {
  const u = auth.currentUser;
  return wrap(h("h2", {}, t("verify")), h("p", {}, t("checkmail")), h("p", { class: "muted" }, u.email),
    h("button", { class: "btn wide", onclick: async () => {
      await u.reload();
      if (!auth.currentUser.emailVerified) return toast(t("checkmail"));
      await update(R("users/" + u.uid), { emailVerified: true }); enter();
    } }, t("verified")),
    h("button", { class: "btn ghost wide", onclick: () => sendEmailVerification(u).then(() => toast(t("checkmail"))).catch(e => toast(why(e))) }, t("resend")),
    h("button", { class: "link", onclick: () => signOut(auth) }, t("logout")));
}
