/* Turns browser notifications on and off for the signed-in person. */
import { app, R, set, get } from "./fb.js";
import { h, uid } from "./ui.js";
import { w } from "./words.js";

const SERVER = "https://esar-notify-server.onrender.com";
const SDK = "https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging.js";
const supported = () => "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
const stored = k => { try { return localStorage.getItem(k); } catch { return null; } };
const store = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };

navigator.serviceWorker?.addEventListener("message", e => { if (e.data?.esarOpen) location.hash = e.data.esarOpen; });

async function register(key) {
  const reg = await navigator.serviceWorker.register("push-sw.js", { scope: "./push-scope/" });
  const worker = reg.installing || reg.waiting;
  if (!reg.active && worker) await new Promise(ok => worker.addEventListener("statechange", () => worker.state === "activated" && ok()));
  const { getMessaging, getToken } = await import(SDK);
  const token = await getToken(getMessaging(app), { vapidKey: key, serviceWorkerRegistration: reg });
  if (!token) return;
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))].slice(0, 12).map(n => n.toString(16).padStart(2, "0")).join("");
  await set(R(`users/${uid()}/webTokens/${hash}`), token);
  store("esar-push", hash);
}

export async function pushStart() {
  if (!supported() || Notification.permission === "denied") return;
  try {
    const { key } = await (await fetch(SERVER + "/push/key")).json();
    if (!key || !uid()) return;
    if (Notification.permission === "granted") return await register(key);
    if (Date.now() < Number(stored("esar-push-later") || 0) || document.querySelector(".pushask")) return;
    const bar = h("div", { class: "pushask" }, h("span", {}, w("Get notified about messages and posts")),
      h("button", { type: "button", onclick: () => { store("esar-push-later", Date.now() + 3 * 86400000); bar.remove(); } }, w("Later")),
      h("button", { type: "button", class: "yes", onclick: async () => {
        bar.remove();
        if (await Notification.requestPermission() === "granted") register(key).catch(e => console.error(e));
      } }, w("Turn on")));
    document.body.append(bar);
  } catch (e) { console.error("notifications", e); }
}

/* so the next person on this browser does not get my messages */
export async function pushStop() {
  document.querySelector(".pushask")?.remove();
  const hash = stored("esar-push");
  if (!hash || !uid()) return;
  store("esar-push", null);
  await Promise.race([set(R(`users/${uid()}/webTokens/${hash}`), null).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
}
