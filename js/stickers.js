/* Chat stickers: drawn here, sent as ordinary pictures so the Android app shows them too. */
import { h, toast, fail, pick, upload, ic } from "./ui.js";
import { w, s } from "./words.js";

const TAU = Math.PI * 2;
const oval = (g, x, y, rx, ry, fill, turn = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, TAU); g.fillStyle = fill; g.fill(); };
const shade = (g, x, y, r, a, b, c) => { const f = g.createRadialGradient(x - r * .35, y - r * .45, r * .1, x, y, r * 1.1); f.addColorStop(0, a); f.addColorStop(.65, b); f.addColorStop(1, c); return f; };
const line = (g, d, w_, color = "#3b1d0e") => { g.strokeStyle = color; g.lineWidth = w_; g.lineCap = "round"; g.stroke(new Path2D(d)); };
const fill = (g, d, color) => { g.fillStyle = color; g.fill(new Path2D(d)); };
const head = (g, a = "#fff3a6", b = "#ffc82e", c = "#e08a00") => { g.save(); g.shadowColor = "#0005"; g.shadowBlur = 18; g.shadowOffsetY = 10; oval(g, 200, 196, 160, 160, "#fff"); g.restore(); oval(g, 200, 196, 148, 148, shade(g, 200, 196, 148, a, b, c)); oval(g, 160, 104, 52, 24, "#ffffff70", -.4); };
const eye = (g, x, y, r = 20) => { oval(g, x, y, r, r * 1.3, "#3b1d0e"); oval(g, x - r * .3, y - r * .5, r * .34, r * .34, "#fff"); };
const heart = (g, x, y, r) => { g.save(); g.translate(x, y); g.scale(r / 50, r / 50); const f = g.createLinearGradient(-30, -45, 25, 45); f.addColorStop(0, "#ff8fab"); f.addColorStop(.5, "#ff2d55"); f.addColorStop(1, "#b80038"); fill(g, "M0,44 C-70,0 -52,-52 -24,-48 C-10,-46 -2,-34 0,-24 C2,-34 10,-46 24,-48 C52,-52 70,0 0,44 Z", f); oval(g, -24, -28, 11, 8, "#ffffffb0", -.5); g.restore(); };
const tear = (g, x, y, k = 1) => { g.save(); g.translate(x, y); g.scale(k, k); const f = g.createLinearGradient(-20, 0, 20, 60); f.addColorStop(0, "#bfeaff"); f.addColorStop(1, "#1e88e5"); fill(g, "M0,-34 C10,-8 30,10 30,30 C30,48 16,60 0,60 C-16,60 -30,48 -30,30 C-30,10 -10,-8 0,-34 Z", f); oval(g, -12, 22, 6, 11, "#fff9"); g.restore(); };
const mouthOpen = g => { fill(g, "M108,222 C150,240 250,240 292,222 C286,300 244,334 200,334 C156,334 114,300 108,222 Z", "#5c1a12"); fill(g, "M122,232 C160,246 240,246 278,232 L274,254 C232,266 168,266 126,254 Z", "#fff"); fill(g, "M148,306 C170,280 230,280 252,306 C222,338 178,338 148,306 Z", "#ff6b7d"); };
/* a word sticker: a fat label with a white die-cut edge */
function words(g, lines, a, b, turn = -.06) {
  g.save(); g.translate(200, 200); g.rotate(turn); g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  let size = 104;
  const font = () => `900 ${size}px "Arial Black", system-ui, sans-serif`;
  g.font = font();
  while (Math.max(...lines.map(x => g.measureText(x).width)) > 330) { size -= 4; g.font = font(); }
  lines.forEach((text, i) => {
    const y = (i - (lines.length - 1) / 2) * size * 1.08, f = g.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    f.addColorStop(0, a); f.addColorStop(1, b);
    g.shadowColor = "#0006"; g.shadowBlur = 14; g.shadowOffsetY = 10; g.strokeStyle = "#fff"; g.lineWidth = 34; g.strokeText(text, 0, y);
    g.shadowColor = "transparent"; g.strokeStyle = "#1a1030"; g.lineWidth = 13; g.strokeText(text, 0, y);
    g.fillStyle = f; g.fillText(text, 0, y);
  });
  g.restore();
}

export const PACK = [
  ["laugh", g => { head(g); line(g, "M112,166 Q140,128 172,162", 16); line(g, "M228,162 Q260,128 288,166", 16); mouthOpen(g); tear(g, 70, 190, .9); tear(g, 330, 190, .9); }],
  ["love", g => { head(g); heart(g, 138, 160, 50); heart(g, 262, 160, 50); mouthOpen(g); }],
  ["kiss", g => { head(g); eye(g, 140, 164); line(g, "M232,166 Q262,142 292,166", 15); fill(g, "M168,256 C186,232 198,250 200,254 C204,246 222,234 232,256 C226,288 208,296 200,296 C190,296 172,286 168,256 Z", "#c81e4a"); heart(g, 306, 262, 40); }],
  ["cry", g => { head(g, "#fff3a6", "#ffc82e", "#e08a00"); line(g, "M110,140 L170,122", 13); line(g, "M230,122 L290,140", 13); eye(g, 142, 180, 22); eye(g, 258, 180, 22); line(g, "M140,300 Q200,246 260,300", 17); tear(g, 122, 244, 1.3); tear(g, 278, 244, 1.3); }],
  ["cool", g => { head(g); fill(g, "M84,142 C130,128 170,132 190,148 L210,148 C230,132 270,128 316,142 C320,200 290,218 258,216 C226,214 212,188 208,168 L192,168 C188,188 174,214 142,216 C110,218 80,200 84,142 Z", "#15131c"); line(g, "M108,150 L134,192", 9, "#ffffff90"); line(g, "M232,150 L258,192", 9, "#ffffff90"); line(g, "M136,272 Q210,318 276,252", 17); }],
  ["angry", g => { head(g, "#ffb199", "#ff5a36", "#b31200"); line(g, "M104,132 L178,166", 17); line(g, "M222,166 L296,132", 17); eye(g, 144, 194, 18); eye(g, 256, 194, 18); line(g, "M136,296 Q200,244 264,296", 19); }],
  ["wow", g => { head(g); line(g, "M110,112 Q142,88 172,108", 12); line(g, "M228,108 Q258,88 290,112", 12); eye(g, 142, 168, 26); eye(g, 258, 168, 26); oval(g, 200, 278, 40, 52, "#5c1a12"); oval(g, 200, 308, 24, 16, "#ff6b7d"); }],
  ["sleep", g => { head(g); line(g, "M110,178 Q140,202 172,178", 14); line(g, "M228,178 Q258,202 290,178", 14); oval(g, 200, 272, 24, 30, "#5c1a12"); g.fillStyle = "#1463ff"; g.strokeStyle = "#fff"; g.lineWidth = 9; [[276, 108, 40], [318, 68, 52], [368, 34, 34]].forEach(([x, y, n]) => { g.font = `900 ${n}px system-ui`; g.strokeText("z", x, y); g.fillText("z", x, y); }); }],
  ["howfar", g => words(g, ["HOW", "FAR?"], "#7ef0b0", "#078a4b")],
  ["nowahala", g => words(g, ["NO", "WAHALA"], "#8fd3ff", "#1463ff", .05)],
  ["icome", g => words(g, ["I DI", "COME"], "#ffe27a", "#e07b00")],
  ["ashia", g => words(g, ["ASHIA"], "#ffb3c6", "#e11d48")],
  ["massa", g => words(g, ["MASSA!"], "#ffd36b", "#c62828", -.12)],
  ["morning", g => words(g, ["GOOD", "MORNING"], "#fff0a0", "#ff7a00", .04)],
  ["thanks", g => words(g, ["THANK", "YOU"], "#c4b5fd", "#6d28d9")],
  ["iloveyou", g => { words(g, ["LOVE", "YOU"], "#ff9db5", "#d4003f"); heart(g, 74, 84, 44); heart(g, 328, 322, 52); }]
].map(([id, draw]) => ({ id, draw }));

const paint = (item, size) => {
  const c = h("canvas", { width: size, height: size }), g = c.getContext("2d");
  g.scale(size / 400, size / 400); item.draw(g);
  return c;
};
const blob = c => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("sticker")), "image/png"));

/* each sticker is uploaded once and its address remembered */
async function address(key, file) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("esar-stickers") || "{}"); } catch {}
  if (key && saved[key]) return saved[key];
  const url = (await upload(await file(), "image")).secure_url;
  if (key) try { localStorage.setItem("esar-stickers", JSON.stringify({ ...saved, [key]: url })); } catch {}
  return url;
}
/* a photo of my own becomes a square sticker with a white edge */
async function fromPhoto(file) {
  const img = await createImageBitmap(file), c = h("canvas", { width: 400, height: 400 }), g = c.getContext("2d");
  const side = Math.min(img.width, img.height);
  g.fillStyle = "#fff"; g.beginPath(); g.roundRect(8, 8, 384, 384, 90); g.fill();
  g.beginPath(); g.roundRect(22, 22, 356, 356, 78); g.clip();
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 22, 22, 356, 356);
  return new File([await blob(c)], "sticker.png", { type: "image/png" });
}

export function stickerPanel(send) {
  const panel = h("div", { class: "stk-panel", hidden: true });
  let filled = false;
  const go = async (button, key, file) => {
    button.disabled = true;
    try { const url = await address(key, file); panel.hidden = true; await send(url); }
    catch (e) { fail(e); }
    button.disabled = false;
  };
  const fillIt = () => {
    filled = true;
    const own = h("button", { type: "button", class: "stk-own", "aria-label": s("Make a sticker") }, ic("image"), h("small", {}, w("Make a sticker")));
    own.onclick = async () => { const got = (await pick("image/*"))[0]; if (got) go(own, null, () => fromPhoto(got)); };
    panel.append(own, ...PACK.map(item => {
      const b = h("button", { type: "button", "aria-label": item.id }, paint(item, 160));
      b.onclick = () => go(b, item.id, async () => new File([await blob(paint(item, 400))], item.id + ".png", { type: "image/png" }));
      return b;
    }));
  };
  const toggle = () => { if (!filled) fillIt(); panel.hidden = !panel.hidden; };
  return { panel, toggle };
}
