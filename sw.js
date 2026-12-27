/* Always ask the server first, so every deploy reaches installed apps. The copy is only for when offline. */
const CACHE = "esar-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || r.url.includes("/__/") || r.headers.has("range") || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r.url, { cache: "no-cache", credentials: "same-origin" }).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(r.url, copy))); }
    return res;
  }).catch(async () => (await caches.match(r.url)) || (r.mode === "navigate" && await caches.match(new URL("./", location).href)) || Response.error()));
});
