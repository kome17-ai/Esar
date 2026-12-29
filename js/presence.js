/* Active status and last seen, kept at users/<uid>/presence = {on:{<connection>:true}, last:ms} */
import { R, set, push, remove, onValue } from "./fb.js";
import { onDisconnect, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

export function presenceStart(me) {
  let conn = null, connected = false;
  const last = R(`users/${me}/presence/last`);
  const online = () => {
    if (conn || !connected || document.visibilityState !== "visible") return;
    conn = push(R(`users/${me}/presence/on`));
    onDisconnect(conn).remove();
    onDisconnect(last).set(serverTimestamp());
    set(conn, true).catch(() => {});
  };
  const offline = () => {
    if (!conn) return Promise.resolve();
    const gone = conn;
    conn = null;
    return Promise.all([remove(gone), set(last, serverTimestamp())]).catch(() => {});
  };
  const seen = () => { document.visibilityState === "visible" ? online() : offline(); };
  const off = onValue(R(".info/connected"), x => {
    connected = x.val() !== false;
    if (connected) online(); else conn = null;
  });
  document.addEventListener("visibilitychange", seen);
  return () => { off(); document.removeEventListener("visibilitychange", seen); return offline(); };
}
