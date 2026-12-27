/* Google's own button: the account list opens on this page and hands back a token,
   so nothing depends on the redirect page that loses its "initial state". */
import { lang } from "./i18n.js";

export const CLIENT_ID = "848121286734-plkqmi3rcnceulfvinb1u82588r4jge2.apps.googleusercontent.com";
let loading = null, started = false, handler = null;

const load = () => loading ||= new Promise((ok, fail) => {
  const s = Object.assign(document.createElement("script"), { src: "https://accounts.google.com/gsi/client", async: true });
  s.onload = ok;
  s.onerror = () => { loading = null; s.remove(); fail(new Error("gsi")); };
  document.head.append(s);
});

/* `fallback` stays on screen if Google's script cannot load */
export function googleButton(fallback, onToken) {
  const box = document.createElement("div");
  box.style.cssText = "display:flex;justify-content:center;min-height:44px;width:100%";
  box.append(fallback);
  if (CLIENT_ID.startsWith("__")) return box;
  load().then(() => setTimeout(() => {
    if (!box.isConnected) return;
    handler = onToken;
    const id = window.google.accounts.id;
    if (!started) { started = true; id.initialize({ client_id: CLIENT_ID, use_fedcm_for_button: true, callback: r => handler(r.credential) }); }
    const width = Math.max(200, Math.min(400, box.clientWidth || 320));
    box.replaceChildren();
    id.renderButton(box, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", logo_alignment: "center", width, locale: lang() });
  }, 0)).catch(() => {});
  return box;
}
