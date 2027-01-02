import { api } from "./api.js";
import { toast, uid } from "./ui.js";
import { s } from "./words.js";

const key = () => "esar-pay-open-" + uid();
export function payOpen() { try { return localStorage.getItem(key()) === "1"; } catch { return false; } }
export function refreshPay() {
  api("/store/config").then(c => { try { localStorage.setItem(key(), c.owner || c.topup ? "1" : "0"); } catch {} }).catch(() => {});
}
export const paySoon = () => { toast(s("EsarPay is coming soon")); refreshPay(); };

document.addEventListener("click", e => {
  if (e.target.closest?.('a[href^="#/wallet"]') && !payOpen()) { e.preventDefault(); paySoon(); }
}, true);
