/* Calls to the Esar server, signed with the person's own sign-in. */
import { auth } from "./fb.js";
export const SERVER = "https://esar-notify-server.onrender.com";

export async function api(path, body) {
  const token = await auth.currentUser.getIdToken();
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 60000);
  try {
    const r = await fetch(SERVER + path, {
      method: body ? "POST" : "GET", signal: stop.signal,
      headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "http_" + r.status);
    return data;
  } finally { clearTimeout(timer); }
}
