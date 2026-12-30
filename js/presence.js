/* Active status and last seen, kept at users/<uid>/presence = {on:{<connection>:ms}, last:ms}.
   Each open screen refreshes its own time every 40 seconds. A connection that stops
   refreshing (closed phone, lost network, old leftover) stops counting as online. */
import { R, get, set, push, remove, onValue } from "./fb.js";
import { onDisconnect, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

const BEAT = 40000, FRESH = 100000;
let skew = 0;
export const serverNow = () => Date.now() + skew;
export const isOnline = on => Object.values(on || {}).some(v => typeof v === "number" && serverNow() - v < FRESH);

export function presenceStart(me) {
  let conn = null, connected = false, over = false;
  const last = R(`users/${me}/presence/last`);
  const online = () => {
    if (over || conn || !connected || document.visibilityState !== "visible") return;
    conn = push(R(`users/${me}/presence/on`));
    onDisconnect(conn).remove();
    onDisconnect(last).set(serverTimestamp());
    set(conn, serverTimestamp()).catch(() => {});
  };
  const offline = () => {
    if (!conn) return Promise.resolve();
    const gone = conn;
    conn = null;
    return Promise.all([remove(gone), set(last, serverTimestamp())]).catch(() => {});
  };
  const seen = () => { document.visibilityState === "visible" ? online() : offline(); };
  /* remove my own entries that were left behind before */
  const tidy = () => get(R(`users/${me}/presence/on`)).then(s => Object.entries(s.val() || {}).forEach(([k, v]) => {
    if (k !== conn?.key && (typeof v !== "number" || serverNow() - v > FRESH * 3)) remove(R(`users/${me}/presence/on/${k}`)).catch(() => {});
  })).catch(() => {});
  const beat = setInterval(() => { if (conn) set(conn, serverTimestamp()).catch(() => {}); }, BEAT);
  const offSkew = onValue(R(".info/serverTimeOffset"), x => { skew = Number(x.val()) || 0; });
  const off = onValue(R(".info/connected"), x => {
    connected = x.val() !== false;
    if (connected) { online(); tidy(); } else conn = null;
  });
  document.addEventListener("visibilitychange", seen);
  addEventListener("pagehide", offline);
  return () => {
    over = true; clearInterval(beat); off(); offSkew();
    document.removeEventListener("visibilitychange", seen); removeEventListener("pagehide", offline);
    return offline();
  };
}
