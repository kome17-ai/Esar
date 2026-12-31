/* The small numbers: new videos, products, jobs, alerts, posts not yet seen, and friends who are live. */
import { R, get, set, onValue, query, orderByKey, orderByChild, equalTo, limitToLast } from "./fb.js";
import { h, state, uid } from "./ui.js";

/* a Firebase list as [key, value] pairs; a list the rules refuse just stays empty */
const onSnapshotList = (q, done) => onValue(q, snap => {
  const items = [];
  snap.forEach(c => { if (c.val()) items.push([c.key, c.val()]); });
  done(items);
}, () => done([]));

const count = {};
let seen = {}, viewed = new Set(), me = "";
const data = { posts: [], vids: [], market: [], jobs: [], alerts: [], lives: [], following: {} };

const videoPost = p => p.videoUrl || p.mediaType === "video";
const newer = (list, key) => list.filter(x => x.by !== me && x.time > (seen[key] || Infinity)).length;

function work() {
  count.home = data.posts.filter(x => x.by !== me && x.time > (seen.base || Infinity) && !viewed.has(x.id)).length;
  count.videos = newer([...data.posts.filter(x => x.video), ...data.vids], "videos");
  count.market = newer(data.market, "market");
  count.jobs = newer(data.jobs, "jobs");
  count.alerts = newer(data.alerts, "alerts");
  count.live = data.lives.filter(x => x.by !== me && data.following[x.by]).length;
  paint(document);
}
export function paint(root) {
  root.querySelectorAll("[data-badge]").forEach(el => {
    const n = count[el.dataset.badge] || 0;
    el.hidden = !n; el.textContent = n > 99 ? "99+" : String(n);
  });
}
export const badge = key => h("i", { class: "badge", "data-badge": key, hidden: !count[key] }, String(count[key] || ""));

/* opening a section clears its number */
export function opened(key) {
  if (!me) return;
  seen[key] = Date.now();
  set(R(`users/${me}/webSeen/${key}`), seen[key]).catch(() => {});
  work();
}
/* a post counts as seen once most of it has been on screen */
const watcher = new IntersectionObserver(list => list.forEach(e => {
  if (!e.isIntersecting) return;
  watcher.unobserve(e.target);
  const id = e.target.id.slice(2);
  if (viewed.has(id)) return;
  viewed.add(id);
  try { localStorage.setItem("esar-viewed", JSON.stringify([...viewed].slice(-500))); } catch {}
  work();
}), { threshold: .5 });
export const watchPost = el => watcher.observe(el);

export function startBadges(id) {
  me = id; seen = {};
  try { viewed = new Set(JSON.parse(localStorage.getItem("esar-viewed") || "[]")); } catch { viewed = new Set(); }
  const offs = [];
  const list = (key, q, map) => offs.push(onSnapshotList(q, items => { data[key] = items.map(map).filter(Boolean); work(); }));
  get(R(`users/${id}/webSeen`)).catch(() => null).then(x => {
    seen = x?.val() || {};
    /* the first time, only what arrives from now on is new */
    const now = Date.now();
    for (const key of ["base", "videos", "market", "jobs", "alerts"]) if (!seen[key]) { seen[key] = now; set(R(`users/${id}/webSeen/${key}`), now).catch(() => {}); }
    list("posts", query(R("posts"), orderByKey(), limitToLast(100)), ([k, p]) => ({ id: k, by: p.author_uid || p.authorUid || p.uid, time: p.time || 0, video: videoPost(p) }));
    list("vids", query(R("esarVidVideos"), orderByKey(), limitToLast(60)), ([, v]) => ({ by: v.ownerUid || v.uploaderUid || v.uid, time: v.timestamp || v.time || 0 }));
    list("market", query(R("marketplaceProducts"), orderByKey(), limitToLast(80)), ([, p]) => p.status === "active" && ({ by: p.sellerId, time: p.createdAt || 0 }));
    list("jobs", query(R("esar_vacancies"), orderByKey(), limitToLast(60)), ([, v]) => v.status === "OPEN" && ({ time: v.createdAt || 0 }));
    list("alerts", query(R("notifications/" + id), orderByKey(), limitToLast(60)), ([, n]) => n.type !== "conversation" && ({ time: n.time || 0 }));
    list("lives", query(R("esarLives"), orderByChild("status"), equalTo("live")), ([, l]) => Date.now() - (l.createdAt || 0) < 12 * 3600 * 1000 && ({ by: l.hostUid || l.channelId }));
    offs.push(onValue(R("following/" + id), f => { data.following = f.val() || {}; work(); }));
  });
  return () => { offs.splice(0).forEach(off => off()); me = ""; };
}
