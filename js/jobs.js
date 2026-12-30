/* Jobs, the same desks as in the app: esar_users, esar_companies, esar_vacancies, esar_applications. */
import { R, get, set, push, update, query, orderByChild, equalTo, auth } from "./fb.js";
import { h, fail, toast, uid, ic, safe, pick, upload, state, nameOf, notify } from "./ui.js";
import { w, s } from "./words.js";
import { writer, ask } from "./aihelp.js";

/* replaceChildren that accepts lists and skips empty items */
const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(x => x != null && x !== false));
const INDUSTRIES = ["Technology", "Finance & Banking", "Healthcare", "Education", "Manufacturing", "Energy & Oil", "Legal", "Consulting",
  "Retail & Commerce", "Hospitality", "Construction", "Media & Creative", "Transportation", "Agriculture", "Government & Public", "Aerospace", "Telecommunications", "Real Estate"];
const TYPES = ["Full-time", "Part-time", "Contract", "Internship", "Remote", "Hybrid", "On-site"];
const LEVELS = ["Entry level", "1-2 years", "3-5 years", "6-10 years", "10+ years", "Executive"];
const NEARBY_KM = 80;
/* the same words the app's Constants file uses */
const ADMIN_EMAIL = "admin@esar.app";
const COMPANY = { PEND: "PENDING", APPROV: "APPROVED", REJECT: "COMPANY_REJECTED" };
const APPLY = { SUBMIT: "SUBMITTED", REVIEW: "UNDER_REVIEW", SHORT: "SHORTLISTED", REJECT: "APP_REJECTED", HIRE: "HIRED" };
const DOCS = [["portraitUrl", "Your photo"], ["resumeUrl", "CV / Resume"], ["idDocumentUrl", "ID document"], ["highestQualificationUrl", "Highest qualification"],
  ["secondaryCertificateUrl", "Secondary certificate"], ["examResultsUrl", "Exam results"], ["professionalLicenseUrl", "Professional licence"], ["extraCertificateUrl", "Extra certificate"]];

const all = path => get(R(path)).then(x => Object.entries(x.val() || {}).map(([id, v]) => ({ ...v, id })));
const by = (path, child, value) => get(query(R(path), orderByChild(child), equalTo(value)))
  .then(x => Object.entries(x.val() || {}).map(([id, v]) => ({ ...v, id })).filter(v => v[child] === value))
  .catch(() => all(path).then(list => list.filter(v => v[child] === value)));
const one = async path => { const v = (await get(R(path))).val(); return v && { ...v, id: v.id || path.split("/").pop() }; };

/* Statuses are compared loosely so that older records still show. */
const is = (value, start) => String(value || "").toUpperCase().includes(start);
const human = v => String(v || "").replace(/^(APP|COMPANY)_/, "").replace(/_/g, " ").toLowerCase().replace(/^./, c => c.toUpperCase()) || "—";

const salary = v => {
  const cur = v.currency || "USD", a = v.salaryMin, b = v.salaryMax;
  return !a && !b ? s("Compensation discussed") : a && b ? `${cur} ${a} – ${b}` : `${cur} ${a || b}`;
};
const place = x => [x.city, x.country].filter(Boolean).join(", ") || s("Location provided");
const km = (a, b) => {
  if (!a || !b.latitude && !b.longitude) return Infinity;
  const rad = d => d * Math.PI / 180, dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
const locate = () => new Promise((ok, no) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition(p => ok(p.coords), no, { timeout: 12000, maximumAge: 600000 }) : no(new Error("no location")));
const when = t => t ? new Date(t).toLocaleDateString() : "";

/* ---------- who am I in Jobs ---------- */
async function me() {
  const [a, b, companies] = await Promise.all([one("esar_users/" + uid()).catch(() => null), one("users/" + uid()).catch(() => null), by("esar_companies", "ownerUid", uid())]);
  const rec = { ...(b || {}), ...(a || {}) };
  const company = companies.find(c => c.id === rec.companyId) || companies[0] || null;
  const admin = [a?.isAdmin, a?.IsAdmin].some(v => v === true || v === "true") || is(a?.role, "ADMIN") || auth.currentUser.email === ADMIN_EMAIL;
  return { rec, company, admin, name: nameOf(b || {}), email: auth.currentUser.email || "" };
}

/* ---------- small pieces ---------- */
const logo = url => safe(url) ? h("img", { class: "jlogo", src: url, alt: "" }) : h("span", { class: "jlogo" }, ic("brief"));
const empty = text => h("div", { class: "icard muted" }, w(text));
const field = (label, el) => h("label", { class: "jf" }, h("span", {}, w(label)), el);
const input = (props = {}) => h("input", { maxlength: 120, ...props });
const area = (props = {}) => h("textarea", { rows: 3, maxlength: 3000, dir: "auto", ...props });
const choose = (list, picked) => h("select", {}, list.map(v => h("option", { value: v, selected: v === picked }, v)));
const button = (label, onclick, cls = "payout") => h("button", { type: "button", class: cls, onclick }, w(label));
const vacancyCard = (v, here) => {
  const far = km(here, v);
  return h("a", { class: "icard job", href: "#/jobs/v/" + v.id }, logo(v.companyLogo),
    h("div", { class: "grow" }, h("strong", {}, v.title), h("span", {}, v.companyName),
      h("div", { class: "tags" }, h("i", {}, v.industry || "General"), h("i", {}, v.jobType || "Role"), is(v.status, "OPEN") ? null : h("i", {}, human(v.status))),
      h("small", {}, place(v), far < Infinity ? ` • ${far < 1 ? "<1" : Math.round(far)} km` : ""), h("b", {}, salary(v))));
};
const appCard = a => h("a", { class: "icard job", href: "#/jobs/a/" + a.id }, logo(a.portraitUrl || a.companyLogo),
  h("div", { class: "grow" }, h("strong", {}, a.fullName), h("span", {}, `${a.vacancyTitle} • ${a.companyName}`), h("small", {}, when(a.createdAt))),
  h("span", { class: "pill " + (is(a.status, "HIRE") ? "completed" : is(a.status, "REJECT") ? "ended" : "active") }, human(a.status)));

/* a place to choose a location: the phone's position plus the town and country typed by the person */
function where(start = {}) {
  const at = { latitude: start.latitude || 0, longitude: start.longitude || 0 };
  const city = input({ value: start.city || "", placeholder: s("City") }), country = input({ value: start.country || "", placeholder: s("Country") });
  const address = input({ value: start.address || "", placeholder: s("Address") });
  const pin = button("Use my current location", () => locate().then(c => { at.latitude = c.latitude; at.longitude = c.longitude; pin.textContent = s("Location saved"); })
    .catch(() => toast(s("Location unavailable"))), "solid ghost");
  return { nodes: [field("City", city), field("Country", country), field("Address", address), pin],
    read: () => ({ city: city.value.trim(), country: country.value.trim(), address: address.value.trim(), ...at }) };
}

/* ---------- pages ---------- */
async function home(box) {
  const [who, vacancies] = await Promise.all([me(), by("esar_vacancies", "status", "OPEN").then(list => list.length ? list : all("esar_vacancies").then(l => l.filter(v => is(v.status, "OPEN"))))]);
  let industry = "", near = false, here = null, words = "";
  const list = h("div", {}), title = h("h2", { class: "ih" }, w("Open jobs"));
  const paint = () => {
    const found = vacancies.filter(v => (!industry || v.industry === industry) && (!near || km(here, v) <= NEARBY_KM)
      && (!words || [v.title, v.companyName, v.industry, v.city].join(" ").toLowerCase().includes(words)))
      .sort((a, b) => (here ? km(here, a) - km(here, b) || 0 : 0) || (b.createdAt || 0) - (a.createdAt || 0));
    list.replaceChildren(...(found.length ? found.map(v => vacancyCard(v, here)) : [empty("No open jobs here yet")]));
  };
  const halls = h("div", { class: "halls" }, INDUSTRIES.map(name => h("button", { type: "button", onclick: e => {
    industry = industry === name ? "" : name;
    [...halls.children].forEach(b => b.classList.toggle("on", b === e.currentTarget && !!industry));
    paint();
  } }, h("b", {}, name), h("small", {}, vacancies.filter(v => v.industry === name).length + " " + s("open")))));
  const nearBtn = h("button", { type: "button", onclick: () => {
    if (near) { near = false; nearBtn.classList.remove("on"); return paint(); }
    locate().then(c => { here = c; near = true; nearBtn.classList.add("on"); paint(); }).catch(() => toast(s("Location unavailable")));
  } }, ic("pin"), w("Near you"));
  const links = [h("a", { href: "#/jobs/apps" }, ic("mail"), w("My applications")),
    h("a", { href: who.company ? "#/jobs/desk" : "#/jobs/setup" }, ic("brief"), w(who.company ? "My company" : "Hire people")),
    who.admin && h("a", { href: "#/jobs/admin" }, ic("lock"), w("Admin"))];
  put(box, 
    h("div", { class: "phero" }, ic("brief"), h("h2", {}, `${s("Good day")}, ${who.name.split(" ")[0]}`), h("p", {}, w("Find work, or find people to work with you."))),
    h("input", { type: "search", class: "jsearch", placeholder: s("Search jobs, companies, cities"), oninput: e => { words = e.target.value.trim().toLowerCase(); paint(); } }),
    h("div", { class: "jlinks" }, nearBtn, links), halls, title, list);
  paint();
}

async function vacancy(box, id) {
  const [v, who] = await Promise.all([one("esar_vacancies/" + id), me()]);
  if (!v) return put(box, empty("This job could not be found."));
  const owner = who.company && v.companyId === who.company.id;
  const mine = await by("esar_applications", "employeeUid", uid()).catch(() => []);
  const applied = mine.find(a => a.vacancyId === id);
  const change = (status, question) => () => confirm(s(question)) && set(R(`esar_vacancies/${id}/status`), status).then(() => { toast(s("Updated")); vacancy(box, id); }).catch(fail);
  const part = (label, text) => h("div", { class: "icard" }, h("small", {}, w(label)), h("p", { class: "pre", dir: "auto" }, text || s("Not stated.")));
  put(box, 
    h("div", { class: "icard job" }, logo(v.companyLogo), h("div", { class: "grow" }, h("a", { href: "#/jobs/c/" + v.companyId }, h("span", {}, v.companyName)), h("strong", {}, v.title),
      h("small", {}, [v.industry, v.jobType, v.experienceLevel].filter(Boolean).join(" • ")), h("small", {}, place(v)), v.address && h("small", {}, v.address), h("b", {}, salary(v)))),
    part("Description", v.description), part("Requirements", v.requirements), part("Benefits", v.benefits),
    owner ? [button("Mark as filled", change("COMPLETED", "Mark this job complete?")), button("Remove job", change("DELETED", "Remove this job?"), "payout danger")]
      : applied ? h("a", { class: "payout", href: "#/jobs/a/" + applied.id }, w("You applied. See your application"))
      : is(v.status, "OPEN") ? h("a", { class: "payout", href: "#/jobs/apply/" + id }, w("Apply now"))
      : empty("This job is no longer receiving applications."));
}

async function apply(box, id) {
  const [v, who] = await Promise.all([one("esar_vacancies/" + id), me()]);
  if (!v || !is(v.status, "OPEN")) return put(box, empty("This job is no longer receiving applications."));
  const f = {
    fullName: input({ value: who.name, required: true }), email: input({ type: "email", value: who.email }), phone: input({ type: "tel", value: who.rec.phone || "", required: true }),
    currentRole: input(), experienceLevel: choose(LEVELS), education: input(), highestQualification: input(), secondaryEducation: input(),
    examBoard: input(), examYear: input({ inputmode: "numeric", maxlength: 4 }), examSummary: area({ rows: 2 }), skills: area({ rows: 2 }),
    expectedSalary: input(), availability: input(), coverLetter: area({ rows: 6, required: true })
  };
  const names = { fullName: "Full name", email: "Email", phone: "Phone", currentRole: "Present role", experienceLevel: "Experience", education: "Education",
    highestQualification: "Highest qualification", secondaryEducation: "Secondary / high school", examBoard: "Public exam", examYear: "Exam year", examSummary: "Results",
    skills: "Skills", expectedSalary: "Expected salary", availability: "Availability", coverLetter: "Application letter" };
  const at = where({}), urls = {};
  const docs = h("div", { class: "docs" }, DOCS.map(([key, label]) => {
    const tile = h("button", { type: "button", onclick: async () => {
      const file = (await pick("image/*"))[0];
      if (!file) return;
      tile.classList.add("busy");
      try { urls[key] = (await upload(file, "image")).secure_url; tile.replaceChildren(h("img", { src: urls[key], alt: "" }), h("span", {}, w(label))); }
      catch (e) { fail(e); }
      tile.classList.remove("busy");
    } }, ic("image"), h("span", {}, w(label)));
    return tile;
  }));
  const helpers = { coverLetter: writer(f.coverLetter, draft => ask(`Write a job application letter, about 150 words, for the job "${v.title}" at ${v.companyName}. Use only these facts, invent nothing. Name: ${f.fullName.value}. Present role: ${f.currentRole.value}. Education: ${f.education.value}. Skills: ${f.skills.value}. Draft: ${draft}`)) };
  const send = h("button", { class: "payout" }, w("Submit application"));
  put(box, h("div", { class: "icard job" }, logo(v.companyLogo), h("div", { class: "grow" }, h("strong", {}, v.title), h("span", {}, v.companyName))),
    h("form", { class: "icard form", onsubmit: async e => {
      e.preventDefault();
      if (!f.fullName.value.trim() || !f.phone.value.trim() || !f.coverLetter.value.trim()) return toast(s("Name, phone and an application letter are required."));
      if (docs.querySelector(".busy")) return toast(s("Please wait for your pictures to finish uploading."));
      send.disabled = true;
      try {
        const key = push(R("esar_applications")).key;
        await set(R("esar_applications/" + key), {
          id: key, vacancyId: id, vacancyTitle: v.title || "", companyId: v.companyId || "", companyName: v.companyName || "", companyLogo: v.companyLogo || "",
          industry: v.industry || "", employeeUid: uid(), ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()])), ...at.read(),
          ...Object.fromEntries(DOCS.map(([k]) => [k, urls[k] || ""])), status: APPLY.SUBMIT, companyNote: "", createdAt: Date.now()
        });
        const c = await one("esar_companies/" + v.companyId).catch(() => null);
        if (c?.ownerUid) notify(c.ownerUid, { type: "job", message: `${f.fullName.value.trim()} applied for ${v.title}` });
        toast(s("Your application has been sent.")); location.hash = "#/jobs/apps";
      } catch (err) { fail(err); send.disabled = false; }
    } }, Object.entries(f).map(([k, el]) => [field(names[k], el), helpers[k]]), at.nodes, h("small", { class: "muted" }, w("Documents (pictures)")), docs, send));
}

async function company(box, id) {
  const [c, vacancies] = await Promise.all([one("esar_companies/" + id), by("esar_vacancies", "companyId", id)]);
  if (!c) return put(box, empty("Company not found"));
  put(box, companyCard(c),
    h("div", { class: "icard" }, h("p", { class: "pre", dir: "auto" }, c.description || s("No description yet.")),
      h("p", {}, w("Founded"), ": " + (c.yearFounded || "—")), h("p", {}, w("People"), ": " + (c.employeeCount || "—")), h("p", {}, w("Reported worth"), ": " + (c.netWorth || "—")),
      h("p", {}, `${c.ceoTitle || ""} ${c.ceoName || ""}`), h("p", {}, c.notables || ""),
      c.website && h("a", { class: "link", target: "_blank", rel: "noopener", href: /^https?:\/\//i.test(c.website) ? c.website : "https://" + c.website }, c.website)),
    h("h2", { class: "ih" }, w("Open jobs")), vacancies.filter(v => is(v.status, "OPEN")).map(v => vacancyCard(v)));
}
const companyCard = c => h("div", { class: "icard job" }, logo(c.logoUrl), h("div", { class: "grow" }, h("strong", {}, c.name), h("span", {}, c.industry), h("small", {}, place(c))));

async function setup(box) {
  const who = await me();
  if (who.company) { location.hash = "#/jobs/desk"; return; }
  const f = { name: input({ required: true }), industry: choose(INDUSTRIES), description: area(), website: input(), phone: input({ type: "tel" }),
    yearFounded: input({ inputmode: "numeric", maxlength: 4 }), employeeCount: input(), netWorth: input(), ceoName: input(), ceoTitle: input(), notables: area({ rows: 2 }) };
  const names = { name: "Company name", industry: "Industry", description: "About the company", website: "Website", phone: "Phone", yearFounded: "Year founded",
    employeeCount: "Number of people", netWorth: "Net worth", ceoName: "CEO name", ceoTitle: "CEO title", notables: "Notable work" };
  const at = where({});
  let logoUrl = "";
  const pickLogo = button("Add company logo", async () => {
    const file = (await pick("image/*"))[0];
    if (!file) return;
    try { pickLogo.disabled = true; logoUrl = (await upload(file, "image")).secure_url; pickLogo.textContent = s("Logo added"); } catch (e) { fail(e); }
    pickLogo.disabled = false;
  }, "solid ghost");
  const helpers = { description: writer(f.description, draft => ask(`Write a short "about the company" text, at most 500 characters. Company: ${f.name.value}. Industry: ${f.industry.value}. Notes: ${draft}. Do not invent achievements or figures.`)) };
  const send = h("button", { class: "payout" }, w("Send for approval"));
  put(box, h("p", { class: "isub" }, w("Register your company. An admin approves it before you can publish jobs.")),
    h("form", { class: "icard form", onsubmit: async e => {
      e.preventDefault();
      if (!f.name.value.trim()) return toast(s("Company name is required."));
      send.disabled = true;
      try {
        const key = push(R("esar_companies")).key;
        await set(R("esar_companies/" + key), { id: key, ownerUid: uid(), ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()])),
          email: who.email, ...at.read(), logoUrl, registrationDocUrl: "", status: COMPANY.PEND, createdAt: Date.now() });
        await update(R("esar_users/" + uid()), { uid: uid(), email: who.email, fullName: who.name, companyId: key, role: "COMPANY" }).catch(() => {});
        location.hash = "#/jobs/desk";
      } catch (err) { fail(err); send.disabled = false; }
    } }, Object.entries(f).map(([k, el]) => [field(names[k], el), helpers[k]]), at.nodes, pickLogo, send));
}

async function desk(box, tab = "apps") {
  const who = await me();
  if (!who.company) { location.hash = "#/jobs/setup"; return; }
  const c = who.company;
  const [vacancies, apps] = await Promise.all([by("esar_vacancies", "companyId", c.id), by("esar_applications", "companyId", c.id)]);
  const newest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
  const approved = is(c.status, "APPROV");
  const tabs = [["apps", "Applications", apps.length], ["jobs", "My jobs", vacancies.filter(v => is(v.status, "OPEN")).length]];
  put(box, companyCard(c),
    h("div", { class: "icard irow" }, h("span", {}, w("Status")), h("span", { class: "pill " + (approved ? "completed" : "active") }, human(c.status))),
    approved ? h("a", { class: "payout", href: "#/jobs/post" }, w("Post a job")) : h("p", { class: "isub" }, w("An admin must approve your company before you can post jobs.")),
    h("div", { class: "jlinks" }, tabs.map(([key, label, n]) => h("button", { type: "button", class: tab === key ? "on" : "", onclick: () => desk(box, key) }, w(label), ` (${n})`))),
    tab === "apps" ? (apps.length ? apps.sort(newest).map(appCard) : empty("No applications yet"))
      : (vacancies.length ? vacancies.sort(newest).map(v => vacancyCard(v)) : empty("No jobs posted yet")));
}

async function post(box) {
  const who = await me(), c = who.company;
  if (!c || !is(c.status, "APPROV")) return put(box, empty("An admin must approve your company before you can post jobs."));
  const f = { title: input({ required: true }), jobType: choose(TYPES), experienceLevel: choose(LEVELS), salaryMin: input({ inputmode: "numeric" }),
    salaryMax: input({ inputmode: "numeric" }), currency: input({ value: "XAF", maxlength: 4 }), description: area({ required: true }), requirements: area(), benefits: area() };
  const names = { title: "Job title", jobType: "Job type", experienceLevel: "Experience", salaryMin: "Salary from", salaryMax: "Salary to", currency: "Currency",
    description: "Description", requirements: "Requirements", benefits: "Benefits" };
  const at = where(c), send = h("button", { class: "payout" }, w("Publish job"));
  const help = (key, what) => writer(f[key], draft => ask(`Write the ${what} of a job advert. Job: ${f.title.value}. Type: ${f.jobType.value}. Experience: ${f.experienceLevel.value}. Industry: ${c.industry}. Notes: ${draft}. Do not invent salary or benefits that are not in the notes.`));
  const helpers = { description: help("description", "description"), requirements: help("requirements", "requirements") };
  put(box, h("p", { class: "isub" }, w("Filed under"), " " + c.industry),
    h("form", { class: "icard form", onsubmit: async e => {
      e.preventDefault();
      if (!f.title.value.trim() || !f.description.value.trim()) return toast(s("A title and description are required."));
      send.disabled = true;
      try {
        const key = push(R("esar_vacancies")).key;
        await set(R("esar_vacancies/" + key), { id: key, companyId: c.id, companyName: c.name || "", companyLogo: c.logoUrl || "", industry: c.industry || "",
          ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()])), ...at.read(),
          status: "OPEN", applicationCount: 0, createdAt: Date.now(), closesAt: 0 });
        toast(s("Published")); location.hash = "#/jobs/desk";
      } catch (err) { fail(err); send.disabled = false; }
    } }, Object.entries(f).map(([k, el]) => [field(names[k], el), helpers[k]]), at.nodes, send));
}

async function myApps(box) {
  const list = await by("esar_applications", "employeeUid", uid());
  put(box, ...(list.length ? list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map(appCard) : [empty("You have not applied for a job yet")]));
}

async function application(box, id) {
  const [a, who] = await Promise.all([one("esar_applications/" + id), me()]);
  const boss = a && who.company && a.companyId === who.company.id;
  if (!a || !(boss || who.admin || a.employeeUid === uid())) return put(box, empty("Application not found"));
  const note = area({ rows: 2 });
  note.value = a.companyNote || "";
  const mark = word => async () => { try {
    await update(R("esar_applications/" + id), { status: APPLY[word], companyNote: note.value.trim() });
    notify(a.employeeUid, { type: "job", message: `${a.companyName} updated your application for ${a.vacancyTitle}` });
    toast(s("Updated")); application(box, id);
  } catch (e) { fail(e); } };
  const rows = [["Present role", a.currentRole], ["Experience", a.experienceLevel], ["Education", a.education], ["Highest qualification", a.highestQualification],
    ["Secondary / high school", a.secondaryEducation], ["Public exam", [a.examBoard, a.examYear].filter(Boolean).join(" ")], ["Results", a.examSummary],
    ["Skills", a.skills], ["Expected salary", a.expectedSalary], ["Availability", a.availability]];
  put(box, appCard(a),
    h("div", { class: "icard" }, h("p", {}, a.email), h("p", {}, a.phone), h("p", {}, place(a)), a.address && h("p", {}, a.address)),
    h("div", { class: "icard" }, rows.map(([label, value]) => h("p", {}, h("b", {}, w(label)), ": " + (value || "—")))),
    h("div", { class: "icard" }, h("small", {}, w("Application letter")), h("p", { class: "pre", dir: "auto" }, a.coverLetter)),
    h("div", { class: "docs" }, DOCS.filter(([k]) => safe(a[k])).map(([k, label]) => h("a", { href: a[k], target: "_blank", rel: "noopener" }, h("img", { src: a[k], alt: "" }), h("span", {}, w(label))))),
    !boss && a.companyNote ? h("div", { class: "icard" }, h("small", {}, w("Note from the company")), h("p", {}, a.companyNote)) : null,
    boss ? h("div", { class: "icard form" }, field("Note to the applicant", note), button("Under review", mark("REVIEW"), "solid ghost"),
      button("Shortlist", mark("SHORT"), "solid ghost"), button("Hire", mark("HIRE")), button("Decline", mark("REJECT"), "payout danger")) : null);
}

async function admin(box, tab = "PEND") {
  const who = await me();
  if (!who.admin) return put(box, empty("This page is for the Esar admin."));
  const companies = await all("esar_companies");
  const set_ = (c, word) => () => update(R("esar_companies/" + c.id), { status: COMPANY[word] })
    .then(() => { toast(s("Updated")); admin(box, tab); }).catch(fail);
  const list = companies.filter(c => is(c.status, tab));
  put(box, h("div", { class: "jlinks" }, [["PEND", "Waiting"], ["APPROV", "Approved"]].map(([key, label]) =>
    h("button", { type: "button", class: tab === key ? "on" : "", onclick: () => admin(box, key) }, w(label)))),
    ...(list.length ? list.map(c => h("div", {}, h("a", { href: "#/jobs/c/" + c.id }, companyCard(c)),
      tab === "PEND" ? h("div", { class: "igrid" }, button("Approve", set_(c, "APPROV")), button("Decline", set_(c, "REJECT"), "payout danger")) : null)) : [empty("Nothing here")]));
}

const PAGES = { "": home, v: vacancy, apply, c: company, setup, desk, post, apps: myApps, a: application, admin };
export function jobs(page = "", id) {
  const box = h("div", { class: "ins" }, h("p", { class: "muted center" }, "…"));
  const show = PAGES[page] || home;
  Promise.resolve(id ? show(box, decodeURIComponent(id)) : show(box)).catch(e => {
    put(box, h("div", { class: "icard" }, h("p", {}, w("Jobs could not load")), h("p", { class: "muted" }, String(e?.message || e).slice(0, 160))));
    fail(e);
  });
  return box;
}
