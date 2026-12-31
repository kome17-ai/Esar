/* What goes on a face: shape changes (WebGL) and realistic props (drawn once, then reused). */
const TAU = Math.PI * 2;

/* ---------- where the parts of the face are, in picture pixels ---------- */
export function anchor(points, W, H) {
  const p = i => ({ x: points[i].x * W, y: points[i].y * H });
  const mid = (a, b) => ({ x: (p(a).x + p(b).x) / 2, y: (p(a).y + p(b).y) / 2 });
  return finish({ eyeL: mid(33, 133), eyeR: mid(362, 263), nose: p(1), lip: p(164), mouth: mid(13, 14), mouthL: p(61), mouthR: p(291),
    chin: p(152), top: p(10), sideL: p(234), sideR: p(454) });
}
function finish(a) {
  a.x = (a.eyeL.x + a.eyeR.x) / 2; a.y = (a.eyeL.y + a.eyeR.y) / 2;
  a.E = Math.hypot(a.eyeR.x - a.eyeL.x, a.eyeR.y - a.eyeL.y);
  a.angle = Math.atan2(a.eyeR.y - a.eyeL.y, a.eyeR.x - a.eyeL.x);
  return a;
}
/* a face of the usual proportions, used until the real one is found */
export function middle(W, H, E = Math.min(W, H) * .2, x = W / 2, y = H * .42) {
  const at = (dx, dy) => ({ x: x + dx * E, y: y + dy * E });
  return finish({ eyeL: at(-.5, 0), eyeR: at(.5, 0), nose: at(0, .62), lip: at(0, .85), mouth: at(0, 1.08), mouthL: at(-.4, 1.08), mouthR: at(.4, 1.08),
    chin: at(0, 1.75), top: at(0, -.85), sideL: at(-1.12, .2), sideR: at(1.12, .2) });
}
export function mirror(a, W) {
  const f = q => ({ x: W - q.x, y: q.y });
  return finish({ eyeL: f(a.eyeR), eyeR: f(a.eyeL), nose: f(a.nose), lip: f(a.lip), mouth: f(a.mouth), mouthL: f(a.mouthR), mouthR: f(a.mouthL),
    chin: f(a.chin), top: f(a.top), sideL: f(a.sideR), sideR: f(a.sideL) });
}
/* distances measured down and across the face, from between the eyes */
const down = (f, q) => (q.y - f.y) * Math.cos(f.angle) - (q.x - f.x) * Math.sin(f.angle);
const across = (f, q) => (q.x - f.x) * Math.cos(f.angle) + (q.y - f.y) * Math.sin(f.angle);
const point = (f, x, y) => ({ x: f.x + x * Math.cos(f.angle) - y * Math.sin(f.angle), y: f.y + x * Math.sin(f.angle) + y * Math.cos(f.angle) });

/* ---------- changing the shape of the face ----------
   each change: centre, radius across and down, how much bigger (kx, ky), how far it moves (dx, dy) */
const op = (c, rx, ry, kx, ky, dx = 0, dy = 0) => [c.x, c.y, rx, ry, kx, ky, dx, dy];
const eyes = (f, k) => [f.eyeL, f.eyeR].map(c => op(c, f.E * .46, f.E * .4, k, k));
const centre = f => point(f, 0, (down(f, f.top) + down(f, f.chin)) / 2);
const half = f => [Math.abs(across(f, f.sideR) - across(f, f.sideL)) / 2, (down(f, f.chin) - down(f, f.top)) / 2];
const cheeks = (f, k) => {
  const [w] = half(f), y = down(f, f.mouth) - f.E * .1;
  return [-1, 1].map(s => op(point(f, s * w * .82, y), w * .8, w * .9, 0, 0, s * w * k, 0));
};
export const SHAPES = [
  { id: "none", name: "My face" },
  { id: "bigeyes", name: "Big eyes", ops: f => eyes(f, .52) },
  { id: "longmouth", name: "Long mouth", ops: f => [op(f.mouth, f.E * 1.05, f.E * .95, .2, .55, 0, f.E * .12), op(f.chin, f.E * 1.1, f.E * .9, 0, 0, 0, f.E * .32)] },
  { id: "bigmouth", name: "Big mouth", ops: f => [op(f.mouth, f.E * .95, f.E * .7, .55, .55)] },
  { id: "widesmile", name: "Wide smile", ops: f => [[f.mouthL, -1], [f.mouthR, 1]].map(([c, s]) => op(c, f.E * .62, f.E * .55, 0, 0, s * f.E * .24 * Math.cos(f.angle), -f.E * .14)) },
  { id: "longface", name: "Long face", ops: f => { const [w, h] = half(f); return [op(point(f, 0, down(f, f.chin) - f.E * .15), w * 1.5, h * 1.15, 0, 0, 0, f.E * .6)]; } },
  { id: "slim", name: "Slim face", ops: f => cheeks(f, -.17) },
  { id: "chubby", name: "Chubby", ops: f => [...cheeks(f, .24), op(f.chin, f.E * 1.3, f.E, .2, 0, 0, f.E * .12)] },
  { id: "bignose", name: "Big nose", ops: f => [op(f.nose, f.E * .72, f.E * .75, .6, .5)] },
  { id: "bighead", name: "Big head", ops: f => { const [w, h] = half(f); return [op(centre(f), w * 2.1, h * 2.1, .4, .4)]; } },
  { id: "tiny", name: "Tiny face", ops: f => { const [w, h] = half(f); return [op(centre(f), w * 1.35, h * 1.35, -.9, -.9)]; } },
  { id: "alien", name: "Alien", ops: f => [op(point(f, 0, down(f, f.top) * .9), f.E * 1.8, f.E * 1.4, .45, .35, 0, -f.E * .2), ...eyes(f, .48), op(f.chin, f.E * 1.2, f.E * 1.1, -.5, 0, 0, f.E * .1)] },
  { id: "squash", name: "Squashed", ops: f => { const [w, h] = half(f); return [op(centre(f), w * 1.7, h * 1.5, .34, -.55)]; } },
  { id: "doll", name: "Esar Doll", own: true, ops: f => [...eyes(f, .28), ...cheeks(f, -.09), op(f.nose, f.E * .5, f.E * .5, -.25, -.2)] },
  { id: "boss", name: "Esar Big Boss", own: true, ops: f => [...cheeks(f, .14), op(f.chin, f.E * 1.3, f.E * 1.1, .42, .2, 0, f.E * .18), ...eyes(f, -.3), op(f.mouth, f.E * .8, f.E * .5, .25, .1)] }
];

const FRAG = `precision mediump float;
varying vec2 v; uniform sampler2D img; uniform vec2 size; uniform float angle; uniform int count;
uniform vec4 at[8]; uniform vec4 by[8];
void main(){
  vec2 p = v * size; float c = cos(angle), s = sin(angle);
  mat2 turn = mat2(c, s, -s, c), back = mat2(c, -s, s, c);
  for (int i = 0; i < 8; i++) {
    if (i >= count) break;
    vec2 q = back * (p - at[i].xy);
    float d = length(q / at[i].zw);
    if (d < 1.0) {
      float f = (1.0 - d * d); f *= f;
      q *= vec2(1.0) - by[i].xy * f;
      q -= (back * by[i].zw) * f;
      p = at[i].xy + turn * q;
    }
  }
  gl_FragColor = texture2D(img, p / size);
}`;

/* returns a canvas holding the reshaped picture, or the picture itself where WebGL is missing */
export function warper() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { premultipliedAlpha: false });
  if (!gl) return image => image;
  const shader = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(x)); return x; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, "attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x, -a.y) * .5 + .5; gl_Position = vec4(a, 0.0, 1.0); }"));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR));
  const u = n => gl.getUniformLocation(program, n);
  const U = { size: u("size"), angle: u("angle"), count: u("count"), at: u("at"), by: u("by") };
  return (image, shape, face) => {
    if (!shape.ops || !face) return image;
    const W = image.width, H = image.height;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const ops = shape.ops(face).slice(0, 8), at = new Float32Array(32), by = new Float32Array(32);
    ops.forEach((o, i) => { at.set(o.slice(0, 4), i * 4); by.set(o.slice(4), i * 4); });
    gl.viewport(0, 0, W, H);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.uniform2f(U.size, W, H); gl.uniform1f(U.angle, face.angle); gl.uniform1i(U.count, ops.length);
    gl.uniform4fv(U.at, at); gl.uniform4fv(U.by, by);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return canvas;
  };
}

/* ---------- props ---------- */
const sprites = new Map();
/* a prop is painted once on its own canvas; the middle of the canvas is (0,0) and 200 units are one eye distance */
function sprite(id, w, h, draw) {
  if (!sprites.has(id)) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); g.translate(w / 2, h / 2); g.lineCap = "round"; g.lineJoin = "round"; draw(g);
    sprites.set(id, c);
  }
  return sprites.get(id);
}
const place = (g, img, at, angle, unit) => { g.save(); g.translate(at.x, at.y); g.rotate(angle); g.scale(unit / 200, unit / 200); g.drawImage(img, -img.width / 2, -img.height / 2); g.restore(); };
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const grad = (g, x0, y0, x1, y1, ...stops) => { const x = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => x.addColorStop(i / (stops.length - 1), c)); return x; };
/* thousands of single hairs inside a shape, each following the flow */
function hairs(g, shape, box, flow, count, length, colors, seed = 7) {
  const r = rng(seed), [x, y, w, h] = box;
  const probe = document.createElement("canvas").getContext("2d");
  let made = 0, tries = 0;
  while (made < count && tries++ < count * 6) {
    const px = x + r() * w, py = y + r() * h;
    if (!probe.isPointInPath(shape, px, py)) continue;
    made++;
    const a = flow(px, py) + (r() - .5) * .45, len = length * (.55 + r() * .9);
    g.strokeStyle = colors[Math.floor(r() * colors.length)];
    g.lineWidth = .7 + r() * 1.5; g.globalAlpha = .55 + r() * .45;
    g.beginPath(); g.moveTo(px, py);
    g.quadraticCurveTo(px + Math.cos(a) * len * .5 + (r() - .5) * 8, py + Math.sin(a) * len * .5 + (r() - .5) * 8, px + Math.cos(a) * len, py + Math.sin(a) * len);
    g.stroke();
  }
  g.globalAlpha = 1;
}
const DARK = ["#0d0806", "#1c110b", "#2e1c12", "#4a3020"];

const mustache = () => sprite("stache", 440, 200, g => {
  const s = new Path2D("M0,-34 C30,-52 78,-44 112,-12 C138,12 168,18 196,-4 C178,46 122,56 72,34 C44,22 18,12 0,16 C-18,12 -44,22 -72,34 C-122,56 -178,46 -196,-4 C-168,18 -138,12 -112,-12 C-78,-44 -30,-52 0,-34 Z");
  g.filter = "blur(5px)"; g.fillStyle = "rgba(20,11,6,.55)"; g.fill(s); g.filter = "none";
  hairs(g, s, [-200, -55, 400, 115], (x, y) => x > 0 ? .35 + y / 200 : Math.PI - .35 - y / 200, 2600, 26, DARK);
  hairs(g, s, [-200, -55, 400, 115], x => x > 0 ? .5 : Math.PI - .5, 130, 24, ["#8a6244", "#6b4730"], 91);
});
const beard = () => sprite("beard", 560, 520, g => {
  const s = new Path2D("M-226,-150 C-214,-20 -186,90 -112,178 C-58,234 58,234 112,178 C186,90 214,-20 226,-150 C196,-100 168,-62 128,-56 C92,-84 40,-96 0,-80 C-40,-96 -92,-84 -128,-56 C-168,-62 -196,-100 -226,-150 Z M-66,-22 C-30,-40 30,-40 66,-22 C36,16 -36,16 -66,-22 Z");
  g.filter = "blur(9px)"; g.fillStyle = "rgba(18,10,6,.7)"; g.fill(s, "evenodd"); g.filter = "none";
  g.save(); g.clip(s, "evenodd"); hairs(g, s, [-230, -155, 460, 390], x => Math.PI / 2 - x / 400, 6000, 24, DARK, 23); g.restore();
  hairs(g, s, [-226, -140, 452, 370], x => Math.PI / 2 - x / 300, 420, 30, ["#160e09", "#3a261a"], 5);
});

function lens(g, path, tint, shine = .34) {
  g.save(); g.fillStyle = tint; g.fill(path); g.clip(path);
  g.fillStyle = `rgba(255,255,255,${shine})`;
  g.beginPath(); g.moveTo(-90, -110); g.lineTo(-40, -110); g.lineTo(-120, 110); g.lineTo(-170, 110); g.fill();
  g.globalAlpha = .5; g.beginPath(); g.moveTo(-14, -110); g.lineTo(4, -110); g.lineTo(-76, 110); g.lineTo(-94, 110); g.fill();
  g.restore();
}
function glasses(id, shape, tint, frame, width, bridgeY) {
  return sprite(id, 640, 280, g => {
    g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 14; g.shadowOffsetY = 10;
    const metal = frame(g);
    [-1, 1].forEach(k => {
      g.save(); g.translate(k * 104, 0); g.scale(k, 1);
      const s = new Path2D(shape);
      g.shadowColor = "transparent"; lens(g, s, tint(g));
      g.shadowColor = "rgba(0,0,0,.35)"; g.strokeStyle = metal; g.lineWidth = width; g.stroke(s);
      g.shadowColor = "transparent"; g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = width * .18; g.save(); g.translate(0, -width * .22); g.stroke(s); g.restore();
      g.strokeStyle = metal; g.lineWidth = width * .8; g.beginPath(); g.moveTo(90, -26); g.quadraticCurveTo(165, -36, 196, -18); g.stroke();
      g.restore();
    });
    g.strokeStyle = metal; g.lineWidth = width * .75;
    g.beginPath(); g.moveTo(-30, bridgeY); g.quadraticCurveTo(0, bridgeY - 22, 30, bridgeY); g.stroke();
  });
}
const goldMetal = g => grad(g, -200, -70, 200, 70, "#fff1b0", "#b8860b", "#f6d365", "#8a6508", "#ffe9a0");
const blackFrame = g => grad(g, 0, -80, 0, 80, "#4a4a52", "#0b0b0e", "#1d1d22");
const AVIATOR = "M-72,-52 C-30,-68 58,-66 88,-40 C100,-8 76,62 20,72 C-36,80 -76,24 -72,-52 Z";
const SQUARE = "M-70,-50 C-30,-64 56,-62 86,-48 C94,-40 90,-8 80,26 C68,60 40,66 8,66 C-34,66 -62,48 -70,12 C-76,-16 -80,-42 -70,-50 Z";
const ROUND = "M0,-66 C40,-66 74,-36 74,2 C74,42 40,70 0,70 C-40,70 -74,42 -74,2 C-74,-36 -40,-66 0,-66 Z";

const metalCrown = (id, metal, gem) => sprite(id, 640, 420, g => {
  const s = new Path2D("M-250,130 L-276,-92 L-160,-4 L-108,-150 L-46,-30 L0,-184 L46,-30 L108,-150 L160,-4 L276,-92 L250,130 C130,100 -130,100 -250,130 Z");
  g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 22; g.shadowOffsetY = 12;
  g.fillStyle = grad(g, -270, -180, 270, 140, ...metal); g.fill(s); g.shadowColor = "transparent";
  g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 4; g.stroke(s);
  const band = new Path2D("M-254,66 C-130,36 130,36 254,66 L250,130 C130,100 -130,100 -250,130 Z");
  g.fillStyle = grad(g, 0, 40, 0, 130, metal[1], metal[0], metal[3]); g.fill(band); g.strokeStyle = metal[3]; g.lineWidth = 3; g.stroke(band);
  const jewel = (x, y, r, color) => {
    const x_ = g.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r);
    x_.addColorStop(0, "#fff"); x_.addColorStop(.3, color); x_.addColorStop(1, "#200008");
    g.fillStyle = x_; g.beginPath(); g.ellipse(x, y, r, r * 1.15, 0, 0, TAU); g.fill();
    g.strokeStyle = metal[0]; g.lineWidth = 5; g.stroke();
  };
  [[-276, -96], [-108, -154], [0, -188], [108, -154], [276, -96]].forEach(([x, y]) => jewel(x, y, 18, "#dff6ff"));
  jewel(0, 70, 30, gem); [-150, 150].forEach(x => jewel(x, 80, 20, "#1d6bff")); [-75, 75].forEach(x => jewel(x, 72, 13, "#12b76a"));
});

/* animal ears with real-looking fur; drawn as the right ear, flipped for the left */
const ear = (id, outline, inner, outer, soft, seed) => sprite(id, 320, 420, g => {
  const s = new Path2D(outline), i = new Path2D(inner);
  g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 16; g.fillStyle = outer[1]; g.fill(s); g.shadowColor = "transparent";
  hairs(g, s, [-160, -210, 320, 420], (x, y) => Math.atan2(y - 120, x), 3200, 26, outer, seed);
  g.filter = "blur(10px)"; g.fillStyle = soft; g.fill(i); g.filter = "none";
  hairs(g, i, [-160, -210, 320, 420], (x, y) => Math.atan2(y - 140, x), 420, 24, ["#fff6ee", soft], seed + 2);
});
const dogEar = () => ear("dogear", "M-90,-90 C-20,-190 110,-150 120,-30 C132,80 110,190 40,190 C-20,190 -30,70 -90,-90 Z",
  "M-40,-70 C20,-120 80,-90 82,-10 C86,70 70,140 34,140 C0,140 -10,40 -40,-70 Z", ["#4a2b16", "#6e4424", "#8d5c33", "#b07c49"], "#c98d7c", 41);
const catEar = () => ear("catear", "M-120,110 C-90,-20 0,-150 100,-190 C130,-90 140,20 110,120 C40,90 -40,86 -120,110 Z",
  "M-62,80 C-40,-10 20,-90 76,-128 C94,-60 96,10 78,82 C30,66 -14,66 -62,80 Z", ["#15141a", "#2b2933", "#45424e", "#6a6674"], "#f0a0b4", 77);
const gloss = (g, x, y, rx, ry, a, b) => { const x_ = g.createRadialGradient(x - rx * .35, y - ry * .45, 2, x, y, rx * 1.2); x_.addColorStop(0, a); x_.addColorStop(1, b); g.fillStyle = x_; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill(); };
const dogNose = () => sprite("dognose", 240, 180, g => {
  g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 12;
  gloss(g, 0, 0, 78, 54, "#5a4c48", "#0c0807"); g.shadowColor = "transparent";
  [-30, 30].forEach(x => gloss(g, x, 14, 14, 10, "#000", "#1a1210")); gloss(g, -26, -26, 24, 10, "rgba(255,255,255,.8)", "rgba(255,255,255,0)");
});
const tongue = () => sprite("tongue", 200, 260, g => {
  const s = new Path2D("M-56,-80 C-20,-96 20,-96 56,-80 C72,20 60,96 0,100 C-60,96 -72,20 -56,-80 Z");
  g.fillStyle = grad(g, 0, -90, 0, 100, "#b8344f", "#ff6f8b", "#ff9db0"); g.fill(s);
  g.strokeStyle = "#c2415c"; g.lineWidth = 5; g.beginPath(); g.moveTo(0, -80); g.quadraticCurveTo(6, 0, 0, 68); g.stroke();
  gloss(g, -22, 40, 18, 30, "rgba(255,255,255,.55)", "rgba(255,255,255,0)");
});
const heartShape = () => sprite("heart", 120, 120, g => {
  const s = new Path2D("M0,44 C-70,0 -52,-52 -24,-48 C-10,-46 -2,-34 0,-24 C2,-34 10,-46 24,-48 C52,-52 70,0 0,44 Z");
  g.shadowColor = "rgba(255,45,85,.7)"; g.shadowBlur = 10; g.fillStyle = grad(g, -30, -45, 20, 45, "#ff8fab", "#ff2d55", "#c4003a"); g.fill(s);
  g.shadowColor = "transparent"; gloss(g, -22, -26, 12, 9, "rgba(255,255,255,.9)", "rgba(255,255,255,0)");
});

const overEyes = (make, scale = 1) => (g, f) => place(g, make(), point(f, 0, f.E * .04), f.angle, f.E * scale);
const onHead = make => (g, f) => place(g, make(), point(f, 0, down(f, f.top) - f.E * .3), f.angle, f.E * .76);
const ears = make => (g, f) => [-1, 1].forEach(k => {
  const at = point(f, k * f.E * 1.05, down(f, f.top) - f.E * .12);
  g.save(); g.translate(at.x, at.y); g.rotate(f.angle); g.scale(k * f.E / 210, f.E / 210); const img = make(); g.drawImage(img, -img.width / 2, -img.height / 2); g.restore();
});
const stache = (g, f) => place(g, mustache(), point(f, 0, down(f, f.lip) + f.E * .03), f.angle, Math.abs(across(f, f.mouthR) - across(f, f.mouthL)) * 1.55);

export const PROPS = [
  { id: "none", name: "None" },
  { id: "stache", name: "Mustache", face: stache },
  { id: "beard", name: "Full beard", face: (g, f) => { place(g, beard(), point(f, 0, down(f, f.mouth) + f.E * .08), f.angle, half(f)[0] * .9); stache(g, f); } },
  { id: "aviator", name: "Aviators", face: overEyes(() => glasses("aviator", AVIATOR, g => grad(g, 0, -60, 0, 70, "rgba(20,30,40,.93)", "rgba(52,84,96,.72)", "rgba(120,150,140,.45)"), goldMetal, 9, -36)) },
  { id: "black", name: "Black shades", face: overEyes(() => glasses("black", SQUARE, g => grad(g, 0, -60, 0, 70, "rgba(6,6,10,.96)", "rgba(38,30,30,.85)"), blackFrame, 20, -28)) },
  { id: "clear", name: "Glasses", face: overEyes(() => glasses("clear", ROUND, () => "rgba(190,220,255,.1)", blackFrame, 11, -20)) },
  { id: "crown", name: "Gold crown", face: onHead(() => metalCrown("goldcrown", ["#fff3b8", "#d4a017", "#ffe27a", "#8a6200"], "#e11d48")) },
  { id: "dog", name: "Puppy", face: (g, f) => {
    ears(dogEar)(g, f);
    place(g, tongue(), point(f, 0, down(f, f.mouth) + f.E * .34), f.angle, f.E * .78);
    place(g, dogNose(), f.nose, f.angle, f.E * .92);
  } },
  { id: "cat", name: "Kitty", face: (g, f) => {
    ears(catEar)(g, f);
    const r = rng(9);
    g.save(); g.translate(f.nose.x, f.nose.y); g.rotate(f.angle); g.strokeStyle = "rgba(255,255,255,.92)"; g.lineWidth = Math.max(1, f.E * .012); g.shadowColor = "#0008"; g.shadowBlur = 2;
    [-1, 1].forEach(k => [-.1, .06, .2, .33].forEach(y => { g.beginPath(); g.moveTo(k * f.E * .24, f.E * (.1 + y * .3)); g.quadraticCurveTo(k * f.E * .8, f.E * (y - .04), k * f.E * (1.15 + r() * .2), f.E * (y * 1.5 + .06)); g.stroke(); }));
    g.restore();
    place(g, sprite("catnose", 120, 100, c => { c.fillStyle = grad(c, 0, -28, 0, 28, "#ffc0cc", "#e8647f"); c.fill(new Path2D("M-34,-18 C-10,-32 10,-32 34,-18 C22,6 6,24 0,26 C-6,24 -22,6 -34,-18 Z")); gloss(c, -10, -14, 9, 5, "rgba(255,255,255,.8)", "rgba(255,255,255,0)"); }), f.nose, f.angle, f.E * .9);
  } },
  { id: "love", name: "Love", face: (g, f, t) => {
    for (let i = 0; i < 8; i++) {
      const a = t * 1.5 + i * TAU / 8;
      place(g, heartShape(), point(f, Math.cos(a) * f.E * 1.45, down(f, f.top) - f.E * .25 + Math.sin(a) * f.E * .4), 0, f.E * (.62 + .16 * Math.sin(a)));
    }
  } },
  { id: "esarcrown", name: "Esar Crown", own: true, face: onHead(() => metalCrown("esarcrown", ["#b7f7d8", "#0f9d63", "#5be0a4", "#06502f"], "#f5c542")) },
  { id: "esarvisor", name: "Esar Visor", own: true, face: (g, f, t) => {
    g.save(); g.translate(f.x, f.y); g.rotate(f.angle); g.scale(f.E / 200, f.E / 200);
    const s = new Path2D("M-236,-46 C-120,-86 120,-86 236,-46 C232,30 190,66 108,64 C64,62 44,24 0,24 C-44,24 -64,62 -108,64 C-190,66 -232,30 -236,-46 Z");
    const x = .5 + .42 * Math.sin(t * 1.6), paint = g.createLinearGradient(-230, -60, 230, 60);
    paint.addColorStop(0, "#1463ff"); paint.addColorStop(x, "#19e3ff"); paint.addColorStop(1, "#9b4dff");
    g.globalAlpha = .86; g.fillStyle = paint; g.shadowColor = "#19e3ff"; g.shadowBlur = 26; g.fill(s); g.shadowColor = "transparent"; g.globalAlpha = 1;
    lens(g, s, "rgba(0,0,0,0)", .3); g.strokeStyle = "#eaf7ff"; g.lineWidth = 6; g.stroke(s); g.restore();
  } }
];
