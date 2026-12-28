/* Shows Esar notifications in the browser, also when the site is closed. */
const ROOT = new URL("./", self.location).href;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("push", e => e.waitUntil(show(e)));

const muted = async id => {
  const hit = await (await caches.open("esar-mute")).match(ROOT + "mute/" + id);
  return hit && Date.now() < Number(await hit.text());
};

async function show(e) {
  let d = {};
  try { d = e.data.json().data || {}; } catch {}
  const chat = d.type === "conversation" || d.type === "message";
  if (chat && d.conversationId && await muted(d.conversationId)) return;
  const hash = chat && d.senderId ? "#/messages/" + d.senderId : d.postId ? "#/post/" + d.postId : /_call$/.test(d.type) ? "#/" : "#/notifications";
  const open = await clients.matchAll({ type: "window", includeUncontrolled: true });
  if (chat && open.some(c => c.focused && c.url.endsWith(hash))) return;
  await self.registration.showNotification(d.title || "ESAR", {
    body: d.body || "You have a new notification",
    icon: d.icon || ROOT + "assets/logo.png",
    badge: ROOT + "assets/logo.png",
    image: d.image,
    tag: d.conversationId || d.postId || d.notificationId || "esar",
    renotify: true,
    vibrate: [200, 100, 200],
    data: { hash, chat: chat ? d.conversationId : "" },
    actions: chat ? [{ action: "reply", title: "Reply" }, { action: "mute", title: "Mute 8h" }] : []
  });
}

self.addEventListener("notificationclick", e => {
  const { hash, chat } = e.notification.data || {};
  e.notification.close();
  e.waitUntil((async () => {
    if (e.action === "mute") return (await caches.open("esar-mute")).put(ROOT + "mute/" + chat, new Response(String(Date.now() + 8 * 3600000)));
    const open = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const page = open.find(c => c.url.startsWith(ROOT));
    if (page) { page.postMessage({ esarOpen: hash }); return page.focus(); }
    return clients.openWindow(ROOT + (hash || ""));
  })());
});
