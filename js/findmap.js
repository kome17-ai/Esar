import { h } from "./ui.js";

const BASE = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet";
const BUEA = [4.155, 9.24];
let loading;
function leaflet() {
  return loading ||= new Promise((ok, no) => {
    document.head.append(h("link", { rel: "stylesheet", href: BASE + ".css" }));
    document.head.append(h("script", { src: BASE + ".js", onload: () => ok(window.L), onerror: () => { loading = null; no(new Error("map")); } }));
  });
}
export const pin = (lat, lng, name) => ({ lat, lng, name });

export function mapBox(onPick) {
  const el = h("div", { class: "fmap" });
  let map, layer, want = [[], null];
  const paint = () => {
    const L = window.L, [pins, here] = want;
    layer.clearLayers();
    const all = pins.map(p => [p.lat, p.lng]);
    pins.forEach(p => L.circleMarker([p.lat, p.lng], { radius: 9, color: "#fff", weight: 3, fillColor: "#157a4a", fillOpacity: 1 }).bindPopup(h("b", {}, p.name)).addTo(layer));
    if (here) { const me = [here.latitude, here.longitude]; all.push(me); L.circleMarker(me, { radius: 7, color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }).addTo(layer); }
    if (all.length) map.fitBounds(all, { maxZoom: 16, padding: [30, 30] });
  };
  leaflet().then(L => setTimeout(() => {
    if (!el.isConnected) return;
    map = L.map(el).setView(BUEA, 13);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(map);
    layer = L.layerGroup().addTo(map);
    if (onPick) map.on("click", e => onPick(e.latlng.lat, e.latlng.lng));
    paint();
  })).catch(() => { el.hidden = true; });
  return { el, show: (pins, here) => { want = [pins, here || null]; if (map) paint(); } };
}
