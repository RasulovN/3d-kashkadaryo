import * as THREE from 'three';
import { LAYER, surfaced } from '../textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export { CARS, COLORS } from './specs.js';

const smooth = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const t = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * (0.35 * t + 0.65 * t * t * (3 - 2 * t)); }
  return pts.at(-1)[1];
};
const SIDE = [[0, 0.93], [0.18, 0.975], [0.45, 1], [0.7, 0.99], [0.88, 0.965], [0.96, 0.93], [1, 0.87]];
const Y0 = 0.2;

/** Kuzov shaklining matematikasi: barcha qismlar (dekallar, ustunlar) shu sirtga yopishadi. */
function shape(s) {
  const hl = s.L / 2, hw = s.W / 2, fx = hl - s.fo, rx = fx - s.wb, R = s.wr + 0.065;
  const roof = [[s.glass[3], s.belt - 0.05], [s.glass[2], s.H - 0.045], [(s.glass[1] + s.glass[2]) / 2, s.H], [s.glass[1], s.H - 0.035], [s.glass[0], s.belt - 0.03]];
  const top = (x) => smooth(s.top, x);
  const plan = (x) => 1 - 0.14 * Math.pow(Math.abs(x) / hl, 7);
  const bow = (x, z) => x - Math.sign(x) * 0.24 * Math.pow(Math.min(1, Math.abs(z) / hw), 3) * Math.pow(Math.abs(x) / hl, 6) * (s.kind === 'van' || s.kind === 'pickup' ? 0.6 : 1);
  const bodyZ = (x, y) => { const t = (y - Y0) / (top(x) - Y0); return hw * plan(x) * smooth(SIDE, Math.max(0, Math.min(1, t))); };
  const lean = s.kind === 'van' || s.kind === 'pickup' ? 0.1 : 0.2;
  const glassZ = (y) => hw * (0.905 - lean * Math.max(0, (y - s.belt) / (s.H - s.belt)));
  const roofY = (x) => { for (let i = 1; i < roof.length; i++) if (x <= roof[i][0]) { const t = (x - roof[i - 1][0]) / (roof[i][0] - roof[i - 1][0]); return roof[i - 1][1] + (roof[i][1] - roof[i - 1][1]) * t; } return s.belt; };
  return { hl, hw, fx, rx, R, top, plan, bow, bodyZ, glassZ, roofY };
}

function gridGeometry(rows, flip) { // rows: [[ [x,y,z], ... ], ...]
  const n = rows[0].length, pos = rows.flat(2), idx = [], uv = [];
  rows.forEach((r, i) => r.forEach((_, j) => uv.push(j / (n - 1), i / (rows.length - 1))));
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j, b = a + n; flip ? idx.push(a, b, a + 1, a + 1, b, b + 1) : idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Uchlarni yopuvchi yuzalar bilan birga kesimlar bo'ylab cho'zilgan sirt. */
function loft(rows, open = false) {
  if (open) return gridGeometry(rows).toNonIndexed();
  const caps = [rows[0], rows.at(-1)].map((r, k) => {
    const c = r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length, 0], [0, 0, 0]);
    c[0] = k ? Math.max(...r.map((p) => p[0])) : Math.min(...r.map((p) => p[0]));
    const g = new THREE.BufferGeometry(), pos = [];
    for (let i = 0; i < r.length; i++) { const n = r[(i + 1) % r.length]; k ? pos.push(...c, ...n, ...r[i]) : pos.push(...c, ...r[i], ...n); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    return g;
  });
  return mergeGeometries([gridGeometry(rows).toNonIndexed(), ...caps]);
}

function bodyGeometry(s, q, from = -1e9, detail = 1) {
  const { hl, fx, rx, R } = q, xs = new Set([-hl, -hl + 0.04, hl - 0.04, hl]);
  for (let i = 1; i < 16 * detail; i++) xs.add(-hl + (s.L * i) / (16 * detail));
  for (const w of [fx, rx]) for (let k = 0; k <= 10 * detail; k++) xs.add(w + R * Math.cos((k / (10 * detail)) * Math.PI));
  for (const [x] of s.top) xs.add(x);
  const list = [...xs].filter((x) => x >= from).sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 0.008);
  if (from > -hl) list.unshift(from);
  const T = [0, 0.1, 0.28, 0.5, 0.7, 0.86, 0.95, 1];
  const skin = loft(list.map((x) => {
    let yb = Y0 + 0.05 * Math.pow(Math.abs(x) / hl, 8);
    for (const w of [fx, rx]) { const d = Math.abs(x - w); if (d < R) yb = Math.max(yb, s.wr + Math.sqrt(R * R - d * d)); }
    const yt = q.top(x) - (hl - Math.abs(x) < 0.02 ? 0.05 : 0), half = [];
    for (const t of T) { const y = yb + (yt - yb) * t, z = q.bodyZ(x, Math.min(y, q.top(x))); half.push([q.bow(x, z), y, z]); }
    const zt = half.at(-1)[2];
    for (const [k, c] of [[0.86, 0.022], [0.55, 0.035], [0, 0.042]]) half.push([q.bow(x, zt * k), yt + c, zt * k]);
    return [...half, ...half.slice(0, -1).reverse().map(([a, b, c]) => [a, b, -c])];
  }), true);
  return mergeGeometries([skin, ...(from > -hl ? [true] : [true, false]).map((f) => endFace(q, f, 0, q.top(f ? hl : -hl) - 0.01).toNonIndexed())]);
}
/** Old yoki orqa yuza: bamper egriligi bo'yicha, dekal ham aynan shu sirtga yotadi. */
function endFace(q, front, out, yMax) {
  const rows = [], n = 20, m = 8, e = front ? q.hl : -q.hl;
  for (let i = 0; i <= m; i++) {
    const y = Y0 + 0.05 + ((yMax - Y0 - 0.05) * i) / m, w = q.bodyZ(e, Math.min(y, q.top(e))) - (out ? 0.004 : 0);
    rows.push(Array.from({ length: n + 1 }, (_, j) => { const z = (front ? -1 : 1) * (-1 + (2 * j) / n) * w; return [q.bow(e, z) + (front ? out : -out), y, z]; }));
  }
  return gridGeometry(rows);
}
function cabinGeometry(s, q, grow = 0, x0 = s.glass[3], x1 = s.glass[0], cut = 0) {
  const rows = [], N = 22;
  const xs = new Set([x0, x1]);
  for (let i = 0; i <= N; i++) xs.add(x0 + ((x1 - x0) * i) / N);
  for (const g of s.glass) if (g > x0 && g < x1) xs.add(g);
  for (const x of [...xs].sort((a, b) => a - b)) {
    const y = q.roofY(x) + grow, lo = cut ? y - cut : s.belt - 0.06, half = [];
    for (const t of [0, 0.35, 0.7, 0.92, 1]) { const yy = lo + (Math.max(y, lo + 0.01) - 0.03 - lo) * t; half.push([x, yy, q.glassZ(yy) + grow * 0.8]); }
    const z = half.at(-1)[2];
    for (const [k, c] of [[0.93, 0.022], [0.75, 0.032], [0.4, 0.045], [0, 0.05]]) half.push([x, Math.max(y, lo + 0.01) - 0.03 + c, z * k]);
    rows.push([...half, ...half.slice(0, -1).reverse().map(([a, b, c]) => [a, b, -c])]);
  }
  return loft(rows);
}
/** Yon oyna ustidagi ustun: pastki va tepa nuqta orasida lenta. */
function pillar(q, x0, y0, x1, y1, w) {
  const out = [];
  for (const sd of [-1, 1]) {
    const rows = [0, 0.5, 1].map((t) => { const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = sd * (q.glassZ(y) + 0.013); return [[x - w / 2, y, z], [x + w / 2, y, z]]; });
    out.push(gridGeometry(rows, sd < 0).toNonIndexed());
  }
  return out;
}

const canvas = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
};
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
export function drawPlate(g, x, y, w, h, text) { // O'zbekiston raqami: hudud kodi | seriya | bayroq
  g.fillStyle = '#111'; rr(g, x - 3, y - 3, w + 6, h + 6, h * 0.16);
  g.fillStyle = '#f8f8f6'; rr(g, x, y, w, h, h * 0.13);
  g.fillStyle = '#111'; g.fillRect(x + w * 0.19, y + h * 0.06, 2, h * 0.88);
  g.font = `700 ${h * 0.72}px 'Inter Variable', Arial, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillText(text.slice(0, 2), x + w * 0.1, y + h * 0.55, w * 0.15);
  g.fillText(text.slice(2).trim(), x + w * 0.54, y + h * 0.55, w * 0.62);
  ['#0099b5', '#ffffff', '#1eb53a'].forEach((c, i) => { g.fillStyle = c; g.fillRect(x + w * 0.905, y + h * (0.24 + i * 0.13), w * 0.065, h * 0.13); });
}
// Dekal: chapdan o'ngga -hw..hw, pastdan tepaga Y0..top. Uch qatlam: rang, old chiroq, stop/burilish.
function endDecal(s, q, front, plate) {
  const W = 1024, H = 512, yMax = q.top(front ? q.hl : -q.hl) - 0.01, Y = (y) => H * (1 - (y - Y0) / (yMax - Y0)), k = W / s.W;
  const mid = yMax - (front ? 0.13 : 0.18), layers = {};
  const lamp = (g, side) => { // side -1/1, z bo'yicha
    const x = side < 0 ? 26 : W - 26, dir = side < 0 ? 1 : -1;
    g.beginPath();
    if (front && s.look === 'slim') { g.moveTo(x, Y(mid + 0.07)); g.lineTo(x + dir * 250, Y(mid + 0.0)); g.lineTo(x + dir * 235, Y(mid - 0.055)); g.lineTo(x, Y(mid - 0.04)); }
    else if (front && s.look === 'round') { g.ellipse(x + dir * 105, Y(mid - 0.02), 100, 62, 0, 0, 7); }
    else if (front) { g.moveTo(x, Y(mid + 0.1)); g.lineTo(x + dir * 215, Y(mid + 0.05)); g.lineTo(x + dir * 190, Y(mid - 0.09)); g.lineTo(x, Y(mid - 0.05)); }
    else if (s.kind === 'van' || s.kind === 'pickup') g.roundRect(side < 0 ? x : x - 80, Y(mid + 0.02), 80, 150, 10);
    else if (s.look === 'slim') { g.moveTo(x, Y(mid + 0.1)); g.lineTo(x + dir * 260, Y(mid + 0.08)); g.lineTo(x + dir * 230, Y(mid - 0.03)); g.lineTo(x, Y(mid - 0.08)); }
    else g.roundRect(side < 0 ? x : x - 165, Y(mid + 0.11), 165, 118, 18);
    g.closePath(); g.fill();
  };
  const color = canvas(W, H, (g) => {
    g.fillStyle = '#0d0e10';
    if (front) {
      const small = s.look === 'round';
      if (s.kind !== 'van' && s.kind !== 'pickup') { rr(g, W / 2 - (small ? 190 : 270), Y(mid + 0.03), small ? 380 : 540, small ? 50 : 74, 16); rr(g, W / 2 - 320, Y(0.42), 640, 88, 22); }
      else rr(g, W / 2 - 300, Y(0.42), 600, 60, 12);
      g.fillStyle = '#c9ccd0'; g.fillRect(W / 2 - (small ? 180 : 260), Y(mid - 0.01), small ? 360 : 520, 6);
      if (s.look === 'split') { g.fillRect(W / 2 - 270, Y(mid + 0.03) + 70, 540, 7); }
      g.fillStyle = '#dfe5ea'; for (const d of [-1, 1]) lamp(g, d);
      g.fillStyle = '#8f979e'; for (const d of [-1, 1]) { g.beginPath(); g.arc(W / 2 + d * (W / 2 - 110), Y(mid - 0.01), 30, 0, 7); g.fill(); }
      g.fillStyle = '#d9dde0'; for (const d of [-1, 1]) { g.beginPath(); g.arc(W / 2 + d * 395, Y(0.38), 20, 0, 7); g.fill(); }
    } else {
      g.fillStyle = '#7c0f12'; for (const d of [-1, 1]) lamp(g, d);
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(150, Y(0.5), W - 300, 4);
      g.fillStyle = '#17181a'; rr(g, 70, Y(0.31), W - 140, 60, 14);
      g.fillStyle = '#dcdee0'; g.font = `600 34px 'Inter Variable', sans-serif`; g.textAlign = 'left'; g.fillText(s.name.split(' ').at(-1).toUpperCase(), 215, Y(mid - 0.12));
    }
    const pw = 0.52 * k, ph = 0.112 * k * (H / (yMax - Y0)) / k; // raqam nisbati saqlanadi
    drawPlate(g, W / 2 - pw / 2, front ? Y(0.44) : Y(mid - 0.03), pw, ph, plate);
  });
  layers.map = color;
  layers.on = canvas(W, H, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = front ? '#fff3d8' : '#ff1a10'; for (const d of [-1, 1]) lamp(g, d); });
  return { geo: endFace(q, front, 0.01, yMax), ...layers };
}
function sideDecal(s, q) {
  const W = 1024, H = 256, yMax = Math.min(...[-q.hl + 0.3, 0, q.hl - 0.5].map(q.top)) - 0.03, X = (x) => ((x + q.hl) / s.L) * W, Y = (y) => H * (1 - (y - Y0) / (yMax - Y0));
  const map = canvas(W, H, (g) => {
    if (s.clad) { g.fillStyle = '#1b1c1e'; g.fillRect(0, Y(0.36), W, H); for (const w of [q.fx, q.rx]) { g.beginPath(); g.ellipse(X(w), Y(s.wr), ((q.R + 0.06) / s.L) * W, ((q.R + 0.06) / (yMax - Y0)) * H, 0, 0, 7); g.fill(); }
      g.globalCompositeOperation = 'destination-out'; for (const w of [q.fx, q.rx]) { g.beginPath(); g.ellipse(X(w), Y(s.wr), (q.R / s.L) * W, (q.R / (yMax - Y0)) * H, 0, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over'; }
    else { g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(X(q.rx + q.R), Y(0.255), X(q.fx - q.R) - X(q.rx + q.R), 30); }
    g.strokeStyle = 'rgba(0,0,0,.62)'; g.lineWidth = 3;
    s.doors.forEach((x, i) => { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(i === s.doors.length - 1 && s.doors.length > 2 ? x + 0.12 : x), Y(0.3)); g.stroke(); });
    g.beginPath(); g.moveTo(X(s.doors[0]), Y(0.3)); g.lineTo(X(s.doors.at(-1) + (s.doors.length > 2 ? 0.12 : 0)), Y(0.3)); g.stroke();
    s.doors.slice(1).forEach((x) => { g.fillStyle = 'rgba(0,0,0,.45)'; rr(g, X(x + 0.07), Y(yMax - 0.1), 44, 13, 6); g.fillStyle = 'rgba(255,255,255,.55)'; rr(g, X(x + 0.07), Y(yMax - 0.1) - 2, 44, 6, 3); });
  });
  const geos = [-1, 1].map((sd) => {
    const rows = [];
    for (let i = 0; i <= 6; i++) { const y = Y0 + ((yMax - Y0) * i) / 6; rows.push(Array.from({ length: 41 }, (_, j) => { const x = -q.hl + 0.02 + ((s.L - 0.04) * j) / 40, z = q.bodyZ(x, y); return [q.bow(x, z), y, sd * (z + 0.007)]; })); }
    return gridGeometry(rows, sd < 0);
  });
  return { geo: mergeGeometries(geos), map };
}

let wheelGeo;
function wheelParts() {
  if (wheelGeo) return wheelGeo;
  const tyre = new THREE.LatheGeometry([[0.66, -0.5], [0.94, -0.5], [1, -0.36], [1, 0.36], [0.94, 0.5], [0.66, 0.5]].map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateX(Math.PI / 2);
  const rim = [new THREE.CylinderGeometry(0.2, 0.2, 0.1, 12).rotateX(Math.PI / 2).translate(0, 0, 0.36), new THREE.TorusGeometry(0.64, 0.05, 6, 28).translate(0, 0, 0.42)];
  for (let i = 0; i < 5; i++) for (const o of [-0.09, 0.09]) rim.push(new THREE.BoxGeometry(0.075, 0.5, 0.09).translate(o, 0.41, 0.36).rotateZ((i / 5) * Math.PI * 2));
  return (wheelGeo = { tyre, rim: mergeGeometries(rim.map((g) => g.toNonIndexed())), disc: new THREE.CylinderGeometry(0.62, 0.62, 0.1, 24).rotateX(Math.PI / 2) });
}

/** O'yinchi mashinasi: batafsil tashqi ko'rinish va salon. */
export function buildPlayerCar(spec, colorHex, plate) {
  const s = spec, q = shape(s), root = new THREE.Group(), body = new THREE.Group(), outside = new THREE.Group();
  const paint = surfaced(new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.42, metalness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.08, side: THREE.DoubleSide }), LAYER.plaster, 0.9, 0.035, 0.1);
  const glass = new THREE.MeshStandardMaterial({ color: '#0b0f12', roughness: 0.06, metalness: 0.4, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: '#141517', roughness: 0.8 }), chrome = new THREE.MeshStandardMaterial({ color: '#b9bdc1', roughness: 0.28, metalness: 0.85 });
  const add = (g, geo, m) => { const o = new THREE.Mesh(geo, m); g.add(o); return o; };
  add(outside, bodyGeometry(s, q), paint);
  add(outside, cabinGeometry(s, q), glass);
  const [f0, f1, r1, r0] = s.glass, roofPaint = [cabinGeometry(s, q, 0.012, r1 - 0.06, f1 + 0.05, 0.09)];
  roofPaint.push(...pillar(q, f0 - 0.06, s.belt - 0.05, f1 - 0.0, s.H - 0.07, 0.09), ...pillar(q, r0 + (s.kind === 'sedan' ? 0.26 : 0.12), s.belt - 0.05, r1 + 0.0, s.H - 0.08, s.kind === 'sedan' ? 0.3 : 0.2));
  add(outside, mergeGeometries(roofPaint.map((g) => { g.deleteAttribute('uv'); return g; })), paint);
  if (s.pillars.length) add(outside, mergeGeometries(s.pillars.flatMap((x) => pillar(q, x, s.belt - 0.05, x - 0.03, q.roofY(x) - 0.07, 0.09))), s.kind === 'van' ? paint : dark);
  add(outside, new THREE.BoxGeometry(s.L * 0.86, 0.36, s.W - 0.52).translate(0, 0.42, 0), dark);
  add(outside, new THREE.BoxGeometry(s.wb - 2 * q.R, 0.25, s.W * 0.88).translate((q.fx + q.rx) / 2, 0.33, 0), dark);
  const sd = sideDecal(s, q);
  add(outside, sd.geo, new THREE.MeshStandardMaterial({ map: sd.map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, side: THREE.DoubleSide }));
  const lamps = {};
  for (const front of [true, false]) {
    const d = endDecal(s, q, front, plate);
    const m = new THREE.MeshStandardMaterial({ map: d.map, transparent: true, roughness: 0.3, emissive: '#ffffff', emissiveMap: d.on, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
    add(outside, d.geo, m);
    lamps[front ? 'front' : 'rear'] = m;
  }
  const blink = [-1, 1].map((k) => { const m = new THREE.MeshBasicMaterial({ color: '#ff8a00' }); const o = add(outside, mergeGeometries([q.hl - 0.2, -q.hl + 0.2].map((x) => new THREE.BoxGeometry(0.12, 0.06, 0.05).translate(x, x > 0 ? 0.62 : 0.72, k * (q.bodyZ(x, 0.65) - 0.0)))), m); o.visible = false; return o; });
  const mirror = [-1, 1].map((k) => new THREE.SphereGeometry(1, 14, 10).scale(0.09, 0.08, 0.13).translate(f0 - 0.28, s.belt + 0.09, k * (q.hw + 0.06)));
  add(outside, mergeGeometries(mirror), paint);
  if (s.kind === 'pickup') { // yuk bo'limi
    const x0 = -q.hl + 0.06, x1 = 0.18, cx = (x0 + x1) / 2, l = x1 - x0;
    add(outside, new THREE.BoxGeometry(l - 0.1, 0.04, s.W * 0.8).translate(cx, 0.975, 0), dark);
    add(outside, mergeGeometries([-1, 1].map((k) => new THREE.BoxGeometry(l, 0.3, 0.05).translate(cx, 1.05, k * s.W * 0.44)).concat([new THREE.BoxGeometry(0.05, 0.3, s.W * 0.88).translate(x0, 1.05, 0)])), paint);
  }
  body.add(outside);

  // G'ildiraklar
  const w = wheelParts(), wheels = [], rubber = surfaced(new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: 0.95 }), LAYER.paving, 0.9, 1.4, 0.5);
  for (const [x, front] of [[q.fx, true], [q.rx, false]]) for (const k of [-1, 1]) {
    const steer = new THREE.Group(), spin = new THREE.Group();
    spin.add(new THREE.Mesh(w.tyre, rubber), new THREE.Mesh(w.rim, chrome), new THREE.Mesh(w.disc, dark));
    spin.scale.set(s.wr, s.wr, 0.2);
    const flip = new THREE.Group(); flip.rotation.y = k < 0 ? Math.PI : 0; flip.add(spin);
    steer.add(flip); steer.position.set(x, s.wr, k * (q.hw - 0.125));
    root.add(steer); wheels.push({ steer, spin, front, k });
  }
  // Yumshoq soya: haqiqiy soya xaritasi har kadrda yangilanmaydi
  const sh = canvas(128, 64, (g) => { const r = g.createRadialGradient(64, 32, 6, 64, 32, 62); g.translate(0, 0); r.addColorStop(0, 'rgba(0,0,0,.75)'); r.addColorStop(0.62, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.setTransform(1, 0, 0, 0.5, 0, 16); g.fillStyle = r; g.fillRect(0, -32, 128, 128); });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(s.L * 1.18, s.W * 1.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false }));
  shadow.position.y = 0.02;
  root.add(shadow, body);

  const cabin = buildCabin(s, q, paint);
  cabin.group.visible = false;
  body.add(cabin.group);
  return {
    root, body, paint, cabin, spec: s, eye: cabin.eye, hood: [f0 + 0.25, s.belt + 0.38, 0],
    envMaterials: [paint, glass, chrome, cabin.hoodMaterial],
    setInside(on) { outside.visible = !on; cabin.group.visible = on; },
    update(car, dt, L) {
      root.position.set(car.x, 0, car.z);
      root.rotation.y = -car.yaw;
      body.rotation.set(-car.roll, 0, car.pitch);
      for (const o of wheels) { o.steer.rotation.y = o.front ? -car.steer : 0; o.spin.rotation.z -= ((car.speed * dt) / s.wr) * o.k; }
      lamps.front.emissiveIntensity = L.head ? 2.6 : 0;
      lamps.rear.emissiveIntensity = L.brake ? 2.4 : L.head ? 0.55 : 0;
      blink[0].visible = L.blink < 0 && L.tick || L.hazard && L.tick; blink[1].visible = L.blink > 0 && L.tick || L.hazard && L.tick;
      cabin.wheel.rotation.x = car.steer * 5.2;
    },
  };
}

function buildCabin(s, q, paint) {
  const g = new THREE.Group(), [f0, f1] = s.glass, van = s.kind === 'van' || s.kind === 'pickup', hw = q.hw;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o }), soft = surfaced(std({ color: '#2f3134', side: THREE.DoubleSide }), LAYER.grain, 0.11, 0.6, 0.5), mid = surfaced(std({ color: '#3f4246', roughness: 0.7 }), LAYER.grain, 0.08, 0.35), light = surfaced(std({ color: '#8c8579', emissive: '#3b3832', side: THREE.DoubleSide }), LAYER.plaster, 0.22, 0.5, 0.5), silver = new THREE.MeshLambertMaterial({ color: '#8f9498' });
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  const ex = f1 - (van ? 0.28 : 0.42), ey = s.H - (s.H - s.belt) * 0.42, ez = -hw * 0.43, dx = ex + 0.78, dy = s.belt - 0.1;
  const hood = add(bodyGeometry(s, q, Math.min(f0 - 0.1, q.hl - 0.35)), paint);
  // Panel: yumaloq old qirrali profil
  const prof = new THREE.Shape(); prof.moveTo(-0.1, -0.42); prof.lineTo(-0.02, -0.12); prof.quadraticCurveTo(0, 0.05, 0.14, 0.07); prof.lineTo(Math.max(0.35, f0 - dx + 0.12), 0.05); prof.lineTo(Math.max(0.35, f0 - dx + 0.12), -0.42); prof.closePath();
  add(new THREE.ExtrudeGeometry(prof, { depth: hw * 1.84, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -hw * 0.92), soft, dx, dy, 0);
  add(new THREE.BoxGeometry(0.26, 0.03, 0.46), soft, dx + 0.13, dy + 0.135, ez).rotation.z = 0.12;
  // Asboblar paneli
  const gc = document.createElement('canvas'); gc.width = 512; gc.height = 220;
  const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
  const gauge = add(new THREE.PlaneGeometry(0.4, 0.172), new THREE.MeshBasicMaterial({ map: gt, toneMapped: false }), dx - 0.03, dy + 0.02, ez);
  gauge.rotation.set(0, -Math.PI / 2, 0); gauge.rotateX(-0.22);
  // Markaziy ekran: jonli navigator
  const sc = document.createElement('canvas'); sc.width = 384; sc.height = 224;
  const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.BoxGeometry(0.03, 0.2, 0.32), soft, dx - 0.02, dy - 0.02, hw * 0.06 + 0.02);
  const screen = add(new THREE.PlaneGeometry(0.29, 0.169), new THREE.MeshBasicMaterial({ map: st, toneMapped: false }), dx - 0.037, dy - 0.02, hw * 0.06 + 0.02);
  screen.rotation.y = -Math.PI / 2;
  for (const z of [-hw * 0.8, hw * 0.06 - 0.24, hw * 0.06 + 0.28, hw * 0.8]) { add(new THREE.BoxGeometry(0.02, 0.075, 0.13), mid, dx - 0.03, dy + 0.0, z); for (const o of [-0.022, 0, 0.022]) add(new THREE.BoxGeometry(0.024, 0.006, 0.12), silver, dx - 0.033, dy + o, z); }
  add(new THREE.BoxGeometry(0.62, 0.3, 0.24), mid, dx - 0.36, dy - 0.38, hw * 0.06);
  const lever = add(new THREE.CylinderGeometry(0.016, 0.02, 0.18, 10), silver, dx - 0.34, dy - 0.16, hw * 0.06); lever.rotation.z = 0.25;
  add(new THREE.SphereGeometry(0.035, 14, 10), soft, dx - 0.363, dy - 0.07, hw * 0.06);
  // Rul
  const tilt = new THREE.Group(), wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.0155, 10, 40).rotateY(Math.PI / 2), soft), new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.05, 20).rotateZ(Math.PI / 2), mid));
  for (const a of [0, Math.PI, -Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.034, 0.14).translate(0, 0, 0.115), silver); b.rotation.x = -a; wheel.add(b); }
  tilt.add(wheel); tilt.position.set(dx - 0.24, dy + 0.01, ez); tilt.rotation.z = -0.36;
  g.add(tilt);
  const col = add(new THREE.CylinderGeometry(0.03, 0.04, 0.26, 10), soft, dx - 0.11, dy - 0.1, ez); col.rotation.z = Math.PI / 2 - 0.36;
  // Tom, ustunlar, eshiklar
  const back = ex - 1.1, tube = (a, b, r, m) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), o = add(new THREE.CylinderGeometry(r, r, d.length(), 8), m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); };
  const zt = q.glassZ(s.H), zb = q.glassZ(s.belt);
  add(new THREE.BoxGeometry(f1 + 0.02 - back, 0.03, zt * 2), light, (f1 + back) / 2, s.H - 0.06, 0);
  for (const k of [-1, 1]) {
    tube([f0 - 0.02, s.belt - 0.03, k * zb], [f1 - 0.02, s.H - 0.06, k * zt], 0.036, light);
    tube([f1 + 0.02, s.H - 0.06, k * zt], [back, s.H - 0.06, k * zt], 0.034, light);
    tube([ex - 0.35, s.belt - 0.05, k * zb], [ex - 0.42, s.H - 0.06, k * zt], 0.05, light);
    add(new THREE.BoxGeometry(f0 - back, 0.6, 0.07), soft, (f0 + back) / 2, s.belt - 0.36, k * (hw * 0.93));
    add(new THREE.BoxGeometry(0.55, 0.05, 0.1), mid, ex + 0.1, s.belt - 0.22, k * (hw * 0.93 - 0.06));
    add(new THREE.SphereGeometry(1, 20, 14).scale(0.07, 0.085, 0.13), paint, f0 - 0.28, s.belt + 0.05, k * (hw + 0.1));
    const glassM = add(new THREE.CircleGeometry(1, 24).scale(0.1, 0.062, 1), new THREE.MeshBasicMaterial({ color: '#5d6a74' }), f0 - 0.352, s.belt + 0.05, k * (hw + 0.1)); glassM.rotation.y = -Math.PI / 2;
  }
  tube([f1, s.H - 0.06, -zt], [f1, s.H - 0.06, zt], 0.036, light);
  for (const k of [-1, 1]) { const v = add(new THREE.BoxGeometry(0.15, 0.012, hw * 0.62), light, f1 - 0.1, s.H - 0.09, k * hw * 0.4); v.rotation.z = 0.12; }
  // Ichki ko'zgu
  add(new THREE.BoxGeometry(0.03, 0.082, 0.27), soft, f1 + 0.03, s.H - 0.155, 0.02);
  const mirror = add(new THREE.PlaneGeometry(0.25, 0.066), new THREE.MeshBasicMaterial({ color: '#8a959c' }), f1 + 0.013, s.H - 0.155, 0.02);
  mirror.rotation.y = -Math.PI / 2;
  g.traverse((o) => { o.castShadow = false; });
  return { group: g, wheel, eye: [ex, ey, ez], gauge: { c: gc, t: gt }, screen: { c: sc, t: st }, mirror, hoodMaterial: hood.material };
}

/** Oqim uchun yengil model: [bo'yoq, qora qismlar, chiroqlar] */
export function trafficGeometry(spec) {
  const s = spec, q = shape(s), strip = (g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; };
  const roof = cabinGeometry(s, q, 0.012, s.glass[2] - 0.06, s.glass[1] + 0.05, 0.09);
  const paint = mergeGeometries([bodyGeometry(s, q, -1e9, 0.5), roof, ...pillar(q, s.glass[0] - 0.06, s.belt - 0.05, s.glass[1], s.H - 0.07, 0.09), ...pillar(q, s.glass[3] + 0.2, s.belt - 0.05, s.glass[2], s.H - 0.08, 0.24)].map(strip));
  const wheels = [q.fx, q.rx].flatMap((x) => [-1, 1].map((k) => new THREE.CylinderGeometry(s.wr, s.wr, 0.2, 14).rotateX(Math.PI / 2).translate(x, s.wr, k * (q.hw - 0.12))));
  const dark = mergeGeometries([cabinGeometry(s, q), new THREE.BoxGeometry(s.L * 0.86, 0.36, s.W - 0.45).translate(0, 0.42, 0), ...wheels, new THREE.BoxGeometry(0.05, 0.12, s.W * 0.5).translate(q.hl - 0.02, 0.55, 0)].map(strip));
  const lampGeo = [], col = [];
  for (const [x, c] of [[q.hl - 0.09, [1, 0.93, 0.8]], [-q.hl + 0.09, [1, 0.05, 0.03]]]) for (const k of [-1, 1]) {
    const b = strip(new THREE.BoxGeometry(0.14, 0.12, 0.3).translate(x, x > 0 ? 0.66 : 0.8, k * (q.hw - 0.24)));
    for (let i = 0; i < b.attributes.position.count; i++) col.push(...c);
    lampGeo.push(b);
  }
  const lamps = mergeGeometries(lampGeo);
  lamps.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return { paint, dark, lamps };
}
