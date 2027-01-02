import { h, fail, toast, ic, pick, upload, state, nameOf, safe } from "./ui.js";
import { api } from "./api.js";
import { w, s } from "./words.js";
import { lang } from "./i18n.js";
import { money, currency, ready } from "./money.js";
import { askPin } from "./esarpay.js";
import { requestId } from "./wallet.js";

const CODES = "AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG KP MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW".split(" ");
const STEPS = ["sent", "viewed", "shortlisted", "interview", "hired"];
const STATUS = { sent: "Sent", viewed: "Viewed", shortlisted: "Shortlisted", interview: "Interview", hired: "Hired", declined: "Not selected" };
const COMPANY = { pending: "Waiting for approval", approved: "Approved", rejected: "Not approved", suspended: "Suspended" };
const INDUSTRIES = ["Agriculture", "Construction and trades", "Delivery and transport", "Education", "Energy", "Finance", "Health", "Home and care services", "Hospitality", "Manufacturing", "Media and creative", "Retail", "Technology", "NGO and public service", "Other"];
const ERRORS = { fill_all_fields: "Fill in every field", no_profile: "Create your profile first", already_applied: "You already applied", pay_closed: "EsarPay is coming soon", insufficient_balance: "Not enough EsarPay balance.", wrong_pin: "Wrong PIN", pin_locked: "Too many wrong tries. Your PIN is locked for now.", lower_plan: "You can choose a smaller plan when this one ends", not_approved: "Your company must be approved first", no_plan: "Choose a plan first", plan_full: "Your plan is full. Close a job or upgrade.", not_found: "Not found", too_many_requests: "Too many tries. Wait and try again." };
const why = e => s(ERRORS[e.message] || "Something went wrong. Try again.");

const stored = (k, d = "") => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
let names;
const countryName = c => { try { names ||= new Intl.DisplayNames([lang(), "en"], { type: "region" }); return names.of(c); } catch { return c || ""; } };
const flag = c => c ? String.fromCodePoint(...[...c].map(x => 127397 + x.charCodeAt(0))) : "";
const place = x => [x.city, x.country && countryName(x.country)].filter(Boolean).join(", ");
const ago = t => { const d = Math.floor((Date.now() - t) / 86400000); return d < 1 ? s("Today") : d + " " + s("days ago"); };
const salary = j => { const f = n => Number(n).toLocaleString(document.documentElement.lang || undefined); return `${j.currency} ${f(j.min)}${j.max ? " – " + f(j.max) : ""} / ${s(j.per)}`; };

const note = t => h("p", { class: "muted" }, w(t));
const title = t => h("h2", { class: "ih" }, w(t));
const box = (cls, ...kids) => h("div", { class: cls }, ...kids);
const panel = (...kids) => box("icard", ...kids);
const chip = t => h("span", { class: "wk-tag" }, t);
const button = (label, run, cls = "payout") => {
  const b = h("button", { type: "button", class: cls }, w(label));
  b.onclick = async () => { b.disabled = true; try { await run(); } catch (e) { toast(why(e)); } b.disabled = false; };
  return b;
};
const go = (label, href, cls = "payout") => h("a", { class: cls, href }, w(label));
const field = (label, props, tag = "input") => { const el = h(tag, props); if (tag === "textarea") el.value = props.value || ""; return [h("label", {}, h("small", {}, w(label)), el), el]; };
const choose = (label, options, value) => {
  const el = h("select", {}, options.map(([v, n]) => h("option", { value: v, selected: v === value }, n)));
  return [h("label", {}, h("small", {}, w(label)), el), el];
};
const countries = any => [["", s(any || "Choose a country")], ...CODES.map(c => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]))];
const check = (label, on) => { const el = h("input", { type: "checkbox", checked: on }); return [h("label", { class: "wk-check" }, el, h("span", {}, w(label))), el]; };
const ring = n => h("span", { class: "wk-ring", style: `--p:${n}` }, h("b", {}, n + "%"));

const jobCard = j => h("a", { class: "icard wk-job", href: "#/jobs/v/" + j.id },
  box("wk-row", h("span", { class: "wk-logo" }, j.company.slice(0, 1).toUpperCase()), box("wk-grow", h("b", {}, j.title), h("small", {}, j.company)), j.match ? ring(j.match) : null),
  h("p", { class: "wk-meta" }, flag(j.country), " ", place(j), " · ", ago(j.createdAt)),
  box("wk-tags", j.remote ? chip(w("Remote")) : null, chip(w(j.type)), j.entry ? chip(w("No experience needed")) : null, j.skills.slice(0, 3).map(chip)),
  h("b", { class: "wk-pay" }, salary(j)));

const views = {
  choose(el, me) {
    const card = (role, icon, head, text, href) => h("a", { class: "wk-role", href, onclick: () => keep("esar-work-role", role) }, h("span", {}, ic(icon)), box("wk-grow", h("b", {}, w(head)), h("small", {}, w(text))), h("i", {}, "›"));
    el.append(box("wk-hero", h("small", {}, "ESAR JOBS"), h("h2", {}, w("Work for everyone, everywhere")), h("p", {}, w("Find local, remote and daily work from your phone."))),
      card("worker", "person", "I am looking for work", "Free. Apply and follow every answer.", "#/jobs/explore"),
      card("company", "brief", "I am hiring", "Register your company and reach people worldwide.", "#/jobs/company"));
    if (me.owner) el.append(go("Admin desk", "#/jobs/admin", "btn ghost"));
  },
  async explore(el, me) {
    const out = box("wk-list");
    const [qr, q] = field("Search a role, skill or company", { type: "search", maxlength: 60, value: stored("esar-work-q") });
    const [cr, where] = choose("Country", countries("Anywhere"), stored("esar-work-country", me.profile?.country || ""));
    const [tr, type] = choose("Type of work", [["", s("All")], ...me.types.map(t => [t, s(t)])], "");
    const [rr, remote] = check("Remote only", false);
    const [er, entry] = check("No experience needed", false);
    const search = async () => {
      keep("esar-work-q", q.value.trim()); keep("esar-work-country", where.value);
      out.replaceChildren(note("Searching..."));
      try {
        const r = await api(`/jobs/search?q=${encodeURIComponent(q.value.trim())}&country=${where.value}&type=${encodeURIComponent(type.value)}&remote=${remote.checked ? 1 : 0}&entry=${entry.checked ? 1 : 0}`);
        out.replaceChildren(...(r.list.length ? [h("p", { class: "muted" }, r.total + " ", w("open jobs")), ...r.list.map(jobCard)] : [panel(note("No job matches yet. Try another country or remote work."))]));
      } catch (e) { out.replaceChildren(note(why(e))); }
    };
    q.onkeydown = e => { if (e.key === "Enter") search(); };
    [where, type, remote, entry].forEach(x => x.onchange = search);
    el.append(me.profile ? "" : box("wk-hero small", h("h2", {}, w("Get matched")), h("p", {}, w("Add your skills to see how well each job fits you.")), go("Create my profile", "#/jobs/me", "btn")),
      panel(box("wk-form", qr, cr, tr, rr, er, button("Search", search))), out);
    await search();
  },
  async v(el, me, id) {
    const { job: j, applied } = await api("/jobs/job?id=" + encodeURIComponent(id));
    const [nr, msg] = field("Message to the employer (optional)", { rows: 4, maxlength: 1000 }, "textarea");
    const action = j.mine ? go("See applicants", "#/jobs/applicants/" + id)
      : applied ? panel(h("b", {}, w("You applied"), " · ", w(STATUS[applied])), go("My applications", "#/jobs/apps", "btn ghost"))
      : !j.open ? panel(note("This job is closed."))
      : !me.profile ? go("Create my profile to apply", "#/jobs/me")
      : panel(box("wk-form", nr, note("Your profile and email are shared with this employer."), button("Apply now", async () => {
        await api("/jobs/apply", { jobId: id, note: msg.value }); toast(s("Application sent")); location.hash = "#/jobs/apps";
      })));
    el.append(jobCard(j), panel(title("About the job"), h("p", { class: "wk-text" }, j.description)),
      panel(title("About the company"), h("p", { class: "wk-text" }, j.about), safe(j.website) ? h("a", { class: "have", href: j.website, target: "_blank", rel: "noopener" }, w("Website")) : null),
      box("wk-warn", ic("shield"), h("span", {}, w("Never pay anyone to get a job. Report any request for money."))), action,
      j.mine ? "" : button("Report this job", async () => {
        const text = prompt(s("What is wrong with this job?"));
        if (!text) return;
        await api("/jobs/report", { jobId: id, text }); toast(s("Report sent"));
      }, "btn ghost"));
  },
  async apps(el) {
    const { list } = await api("/jobs/applications");
    el.append(...(list.length ? list.map(a => panel(
      h("a", { href: "#/jobs/v/" + a.job }, h("b", {}, a.title)), h("small", { class: "wk-meta" }, a.company + " · " + ago(a.createdAt)),
      a.status === "declined" ? h("p", { class: "wk-declined" }, w("Not selected"))
        : box("wk-steps", STEPS.map((k, i) => h("span", { class: i <= STEPS.indexOf(a.status) ? "on" : "" }, h("i", {}), w(STATUS[k])))),
      a.message ? h("p", { class: "wk-text" }, a.message) : null,
      button("Withdraw", async () => { if (confirm(s("Withdraw this application?"))) { await api("/jobs/withdraw", { id: a.id }); location.hash = "#/jobs/explore"; } }, "btn ghost")))
      : [panel(note("You have not applied yet."), go("Explore jobs", "#/jobs/explore"))]));
  },
  me(el, me) {
    const p = me.profile || {};
    const [a, name] = field("Full name", { maxlength: 60, value: p.name || nameOf(state.me) });
    const [b, headline] = field("What you do (headline)", { maxlength: 90, value: p.headline || "", placeholder: s("Driver, nurse, designer, student...") });
    const [c, country] = choose("Country", countries(), p.country || "");
    const [d, city] = field("City", { maxlength: 60, value: p.city || "" });
    const [e, skills] = field("Skills, separated by commas", { maxlength: 400, value: (p.skills || []).join(", "), placeholder: s("Cooking, Excel, Welding, French") });
    const [f, languages] = field("Languages you speak", { maxlength: 120, value: p.languages || "" });
    const [g, about] = field("Your experience", { rows: 5, maxlength: 1500, value: p.about || "" }, "textarea");
    let cv = p.cv || "";
    const attach = button(cv ? "Replace CV" : "Attach CV (optional)", async () => {
      const file = (await pick(".pdf,.doc,.docx,image/*"))[0];
      if (!file) return;
      toast(s("Uploading..."));
      try { cv = (await upload(file, "auto")).secure_url; toast(s("CV attached. Now save.")); } catch (x) { fail(x); }
    }, "btn ghost");
    el.append(panel(box("wk-form", a, b, c, d, e, f, g, attach, button("Save profile", async () => {
      await api("/jobs/profile", { name: name.value, headline: headline.value, country: country.value, city: city.value, skills: skills.value, languages: languages.value, about: about.value, cv });
      toast(s("Saved")); location.hash = "#/jobs/explore";
    }))));
  },
  async company(el, me) {
    const c = me.company, active = c && c.paidUntil > Date.now();
    const [a, name] = field("Company name", { maxlength: 80, value: c?.name || "" });
    const [b, country] = choose("Country", countries(), c?.country || "");
    const [d, city] = field("City", { maxlength: 60, value: c?.city || "" });
    const [e, industry] = choose("Industry", INDUSTRIES.map(x => [x, s(x)]), c?.industry || "Technology");
    const [f, website] = field("Website (https://, optional)", { type: "url", maxlength: 300, value: c?.website || "" });
    const [g, reg] = field("Business registration number", { maxlength: 60, value: c?.regNumber || "" });
    const [i, email] = field("Work email", { type: "email", maxlength: 120, value: c?.email || "" });
    const [j, phone] = field("Phone", { type: "tel", maxlength: 25, value: c?.phone || "" });
    const [k, about] = field("About the company", { rows: 5, maxlength: 1500, value: c?.about || "" }, "textarea");
    const form = panel(box("wk-form", a, b, d, e, f, g, i, j, k, button(c ? "Save changes" : "Submit for approval", async () => {
      await api("/jobs/company", { name: name.value, country: country.value, city: city.value, industry: industry.value, website: website.value, regNumber: reg.value, email: email.value, phone: phone.value, about: about.value });
      toast(s("Saved")); dispatchEvent(new HashChangeEvent("hashchange"));
    })));
    if (!c) return el.append(box("wk-hero small", h("h2", {}, w("Register your company")), h("p", {}, w("1. Register  2. Get approved  3. Choose a plan  4. Hire"))), form);
    const desk = active ? (await api("/jobs/desk")).list : [];
    el.append(box("wk-hero small", h("small", {}, w(COMPANY[c.status])), h("h2", {}, c.name),
      h("p", {}, active ? [me.plans.find(p => p.id === c.plan)?.name, " · ", w("until"), " " + new Date(c.paidUntil).toLocaleDateString(document.documentElement.lang || undefined)] : w(c.status === "approved" ? "Choose a plan to start hiring." : "We check every company before it can hire.")),
      c.status === "approved" ? go(active ? "Manage plan" : "Choose a plan", "#/jobs/plans", "btn") : null),
      active && c.status === "approved" ? go("Post a job", "#/jobs/post") : "",
      ...desk.map(x => panel(h("b", {}, x.title), h("small", { class: "wk-meta" }, x.applicants + " " + s("applicants") + (x.waiting ? " · " + x.waiting + " " + s("new") : "") + (x.open ? "" : " · " + s("Closed"))),
        box("chips", go("Applicants", "#/jobs/applicants/" + x.id, "chip"), x.open ? button("Close job", async () => { await api("/jobs/close", { id: x.id }); dispatchEvent(new HashChangeEvent("hashchange")); }, "chip") : null))),
      h("details", {}, h("summary", {}, w("Company details")), form));
  },
  async plans(el, me) {
    await ready();
    const c = me.company;
    if (!c || c.status !== "approved") return el.append(panel(note("Your company must be approved first"), go("My company", "#/jobs/company")));
    let period = "month";
    const out = box("wk-list");
    const draw = () => out.replaceChildren(...me.plans.map(p => box("icard wk-plan" + (p.id === "business" ? " best" : ""),
      p.id === "business" ? h("em", {}, w("Most popular")) : null, h("b", {}, p.name),
      h("p", { class: "wk-price" }, "$" + (period === "month" ? p.usdMonth : p.usdYear), h("small", {}, " / ", w(period))),
      h("p", { class: "muted" }, "≈ " + money(p[period]) + (currency() !== "XAF" ? ` (${money(p[period], "XAF")})` : "")),
      h("p", {}, p.jobs + " ", w("open jobs at a time")), h("p", { class: "muted" }, w("Unlimited applicants and skill matching")),
      me.pay ? button("Pay with EsarPay", async () => {
        const pin = await askPin();
        if (!pin) return;
        await api("/jobs/subscribe", { plan: p.id, period, pin, requestId: requestId() });
        toast(s("Your plan is active")); location.hash = "#/jobs/company";
      }) : h("button", { type: "button", class: "payout off", disabled: true }, w("Payments are coming soon")))));
    const tabs = box("wk-switch", [["month", "Monthly"], ["year", "Yearly, 2 months free"]].map(([k, n]) => h("button", { type: "button", class: k === period ? "on" : "", onclick: e => { period = k; [...tabs.children].forEach(b => b.classList.toggle("on", b === e.currentTarget)); draw(); } }, w(n))));
    draw();
    el.append(tabs, out);
  },
  post(el, me) {
    const c = me.company;
    if (!c || c.status !== "approved" || !(c.paidUntil > Date.now())) return el.append(panel(note("Choose a plan first"), go("My company", "#/jobs/company")));
    const [a, name] = field("Job title", { maxlength: 90 });
    const [b, description] = field("What the person will do", { rows: 7, maxlength: 4000 }, "textarea");
    const [d, skills] = field("Skills needed, separated by commas", { maxlength: 400 });
    const [e, type] = choose("Type of work", me.types.map(t => [t, s(t)]), "Full-time");
    const [f, country] = choose("Country", countries(), c.country);
    const [g, city] = field("City", { maxlength: 60, value: c.city });
    const [rr, remote] = check("Can be done remotely", false);
    const [er, entry] = check("No experience needed", false);
    let codes = ["USD", "EUR", "GBP", "XAF", "XOF", "NGN", "GHS", "KES", "ZAR", "INR", "CAD", "AUD", "BRL", "CNY"];
    try { codes = Intl.supportedValuesOf("currency"); } catch {}
    const [i, cur] = choose("Salary currency", codes.map(x => [x, x]), currency());
    const [j, min] = field("Salary from", { type: "number", inputmode: "numeric", min: 1 });
    const [k, max] = field("Salary up to (optional)", { type: "number", inputmode: "numeric", min: 0 });
    const [l, per] = choose("Paid per", ["hour", "day", "month", "year"].map(x => [x, s(x)]), "month");
    el.append(panel(box("wk-form", a, b, d, e, f, g, rr, er, i, j, k, l, button("Publish job", async () => {
      await api("/jobs/post", { title: name.value, description: description.value, skills: skills.value, type: type.value, country: country.value, city: city.value, remote: remote.checked, entry: entry.checked, currency: cur.value, min: min.value, max: max.value, per: per.value });
      toast(s("Job published")); location.hash = "#/jobs/company";
    }))));
  },
  async applicants(el, me, id) {
    const r = await api("/jobs/applicants?job=" + encodeURIComponent(id));
    el.append(title(r.title), ...(r.list.length ? r.list.map(a => {
      const p = a.profile;
      const [mr, msg] = field("Message to the applicant", { maxlength: 600, value: a.message });
      const set = status => async () => { await api("/jobs/status", { id: a.id, status, message: msg.value }); toast(s("Saved")); dispatchEvent(new HashChangeEvent("hashchange")); };
      return panel(box("wk-row", box("wk-grow", h("b", {}, p.name), h("small", {}, p.headline)), ring(a.match)),
        h("p", { class: "wk-meta" }, flag(p.country), " ", place(p), " · ", w(STATUS[a.status])),
        box("wk-tags", (p.skills || []).map(chip)),
        p.languages ? h("p", { class: "muted" }, p.languages) : null,
        p.about ? h("p", { class: "wk-text" }, p.about) : null,
        a.note ? h("p", { class: "wk-text" }, a.note) : null,
        box("chips", h("a", { class: "chip", href: "mailto:" + a.email }, ic("mail"), w("Email")), h("a", { class: "chip", href: "#/messages/" + a.user }, ic("chat"), w("Message")),
          safe(p.cv) ? h("a", { class: "chip", href: p.cv, target: "_blank", rel: "noopener" }, "CV") : null),
        box("wk-form", mr, box("chips", button("Shortlist", set("shortlisted"), "chip"), button("Interview", set("interview"), "chip"), button("Hire", set("hired"), "chip"), button("Decline", set("declined"), "chip"))));
    }) : [panel(note("No applicants yet."))]));
  },
  async admin(el, me) {
    if (!me.owner) return el.append(panel(note("Only the owner can open this page.")));
    await ready();
    const r = await api("/jobs/admin");
    const act = (id, action, plan) => async () => { await api("/jobs/admin", { id, action, plan }); dispatchEvent(new HashChangeEvent("hashchange")); };
    const stat = (n, t) => box("wk-stat", h("b", {}, String(n)), h("small", {}, w(t)));
    el.append(box("wk-stats", stat(r.people, "Job seekers"), stat(r.list.length, "Companies"), stat(r.jobs, "Open jobs")),
      note("Check the registration number, website and email before you approve."),
      ...(r.list.length ? r.list.map(c => panel(h("b", {}, c.name), h("small", { class: "wk-meta" }, flag(c.country), " ", place(c), " · ", c.industry),
        h("p", { class: "muted" }, w("Registration"), ": " + c.regNumber), h("p", { class: "muted" }, c.email + (c.phone ? " · " + c.phone : "")), h("p", { class: "wk-text" }, c.about),
        h("p", {}, h("b", {}, w(COMPANY[c.status])), c.paidUntil > Date.now() ? ` · ${c.plan} → ${new Date(c.paidUntil).toLocaleDateString(document.documentElement.lang || undefined)}` : ""),
        c.reports.map(t => h("p", { class: "wk-declined" }, t)),
        box("chips", safe(c.website) ? h("a", { class: "chip", href: c.website, target: "_blank", rel: "noopener" }, w("Website")) : null,
          c.status !== "approved" ? button("Approve", act(c.id, "approve"), "chip") : null,
          c.status === "pending" ? button("Reject", act(c.id, "reject"), "chip") : null,
          c.status === "approved" ? button("Suspend", act(c.id, "suspend"), "chip") : null,
          c.status === "approved" ? me.plans.map(p => h("button", { type: "button", class: "chip", onclick: () => { if (confirm(`${c.name}: ${p.name}, 30 ${s("days")}?`)) act(c.id, "grant", p.id)().catch(x => toast(why(x))); } }, "+30d " + p.name)) : null,
          c.reports.length ? button("Clear reports", act(c.id, "clear"), "chip") : null))) : [panel(note("No company has registered yet."))]));
  }
};

export function jobs(tab = "", id = "") {
  const el = box("wk");
  const view = tab || ({ worker: "explore", company: "company" })[stored("esar-work-role")] || "choose";
  const company = ["company", "plans", "post", "applicants"].includes(view);
  const tabs = view === "choose" || view === "admin" ? null : h("nav", { class: "htabs wk-tabs" },
    (company ? [["company", "My company"], ["plans", "Plans"], ["choose", "Switch"]] : [["explore", "Explore"], ["apps", "Applications"], ["me", "My profile"], ["choose", "Switch"]])
      .map(([k, n]) => h("a", { href: "#/jobs/" + k, class: k === view ? "on" : "" }, w(n))));
  el.append(note("Loading..."));
  api("/jobs/me").then(async me => {
    el.replaceChildren();
    await (views[view] || views.choose)(el, me, id);
    if (me.owner && company) el.append(go("Admin desk", "#/jobs/admin", "btn ghost"));
  }).catch(e => el.replaceChildren(panel(note(why(e)))));
  return box("wk-page", tabs, el);
}
