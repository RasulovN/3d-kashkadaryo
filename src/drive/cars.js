import * as THREE from 'three';
import { LAYER, surfaced } from '../textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export { CARS, COLORS } from './specs.js';

const clamp01 = (t) => Math.max(0, Math.min(1, t)), mix = (a, b, t) => a + (b - a) * t;
/** Nuqtalar orqali silliq (monoton kubik) egri: kuzovda siniq yoki to'lqin qolmaydi. */
function curve(pts) {
  const n = pts.length, d = [], m = [];
  for (let i = 0; i + 1 < n; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
// Yon kesim: ostidan ichkariga, yelka chizig'i va tepaga torayish
const side = curve([[0, 0.9], [0.12, 0.952], [0.32, 0.984], [0.52, 0.992], [0.66, 1], [0.74, 0.986], [0.88, 0.962], [0.96, 0.928], [1, 0.875]]);
const crown = curve([[0, 0.042], [0.55, 0.035], [0.86, 0.022], [1, 0]]);
const Y0 = 0.2, YB = Y0 + 0.05;

/** Kuzov shaklining matematikasi: barcha qismlar (chiroqlar, dekallar, ustunlar) shu sirtga yopishadi. */
function shape(s) {
  const hl = s.L / 2, hw = s.W / 2, fx = hl - s.fo, rx = fx - s.wb, R = s.wr + 0.065, box = s.kind === 'van' || s.kind === 'pickup';
  const [f0, f1, r1, r0] = s.glass, top = curve(s.top);
  const roofLine = curve([[r0, s.belt - 0.05], [r1, s.H - 0.045], [(f1 + r1) / 2, s.H], [f1, s.H - 0.035], [f0, s.belt - 0.03]]);
  const plan = (x) => 1 - 0.14 * Math.pow(Math.abs(x) / hl, 7);
  const flare = (x) => [fx, rx].reduce((v, w) => v + 0.02 * Math.exp(-(((x - w) / 0.4) ** 2)), 0);
  const bodyZ = (x, y) => { const t = clamp01((y - Y0) / (top(x) - Y0)); return hw * plan(x) * side(t) + flare(x) * clamp01((0.9 - t) * 3) - 0.012; };
  // Bamper burchaklari yumaloq, tumshuq tepaga va pastga qarab chekinadi
  const bow = (x, z, y = 0.55) => {
    const a = Math.abs(x) / hl, t = clamp01((y - Y0) / (top(x) - Y0)), nose = (box ? 0.03 : 0.07) * clamp01((t - 0.5) / 0.5) ** 2 + 0.05 * clamp01((0.3 - t) / 0.3) ** 2;
    return x - Math.sign(x) * (0.24 * (box ? 0.6 : 1) * Math.pow(Math.min(1, Math.abs(z) / hw), 3) * a ** 6 + nose * a ** 10);
  };
  const glassZ = (y) => hw * (0.905 - (box ? 0.1 : 0.2) * Math.max(0, (y - s.belt) / (s.H - s.belt)));
  const wrap = (x, z) => { const k = (z / hw) ** 2 * (box ? 0.05 : 0.11); return x > f1 ? x - k * clamp01((x - f1) / (f0 - f1)) : x < r1 ? x + k * clamp01((r1 - x) / (r1 - r0)) : x; };
  return { hl, hw, fx, rx, R, box, top, plan, bow, bodyZ, glassZ, wrap, roofY: roofLine, yT: (e) => top(e) - 0.05 };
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

function bodyGeometry(s, q, from = -1e9, detail = 1) {
  const { hl, fx, rx, R } = q, xs = new Set();
  for (const d of detail < 1 ? [0, 0.05, 0.16] : [0, 0.02, 0.05, 0.09, 0.14, 0.2]) xs.add(hl - d).add(d - hl);
  for (let i = 1; i < 24 * detail; i++) xs.add(-hl + (s.L * i) / (24 * detail));
  for (const w of [fx, rx]) for (let k = 0; k <= 14 * detail; k++) xs.add(w + R * Math.cos((k / (14 * detail)) * Math.PI));
  for (const [x] of s.top) xs.add(x);
  const list = [...xs].filter((x) => x >= from).sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 0.008);
  if (from > -hl) list.unshift(from);
  const T = detail < 1 ? [0, 0.12, 0.4, 0.66, 0.88, 1] : [0, 0.06, 0.14, 0.28, 0.42, 0.56, 0.66, 0.74, 0.84, 0.92, 0.97, 1];
  const skin = gridGeometry(list.map((x) => {
    let yb = Y0 + 0.05 * Math.pow(Math.abs(x) / hl, 8);
    for (const w of [fx, rx]) { const d = Math.abs(x - w); if (d < R) yb = Math.max(yb, s.wr + Math.sqrt(R * R - d * d)); }
    const yt = q.top(x) - 0.05 * clamp01((Math.abs(x) - hl + 0.05) / 0.05) ** 2, half = [];
    for (const t of T) { const y = yb + (yt - yb) * t, z = q.bodyZ(x, y); half.push([q.bow(x, z, y), y, z]); }
    const zt = half.at(-1)[2];
    for (const k of detail < 1 ? [0.9, 0.5, 0] : [0.96, 0.9, 0.8, 0.65, 0.5, 0.25, 0]) { const y = yt + crown(k); half.push([q.bow(x, zt * k, y), y, zt * k]); }
    return [...half, ...half.slice(0, -1).reverse().map(([a, b, c]) => [a, b, -c])];
  })).toNonIndexed();
  return mergeGeometries([skin, ...(from > -hl ? [true] : [true, false]).map((f) => endFace(q, f, 0).toNonIndexed())]);
}
/** Old yoki orqa yuza. out > 0: dekal uchun, tepasi tekis. */
function endFace(q, front, out) {
  const rows = [], n = 24, m = 12, e = front ? q.hl : -q.hl;
  for (let i = 0; i <= m; i++) rows.push(Array.from({ length: n + 1 }, (_, j) => {
    const k = (front ? -1 : 1) * (-1 + (2 * j) / n), y = YB + (q.yT(e) + (out ? 0 : crown(Math.abs(k))) - YB) * (i / m), z = k * (q.bodyZ(e, Math.min(y, q.yT(e))) - (out ? 0.004 : 0));
    const tuck = !out && i === m ? 0.02 : 0; // tepa qirra kapot ostiga kiradi: tirqish qolmaydi
    return [q.bow(e, z, y) + (front ? out - tuck : tuck - out), y + tuck * 0.6, z];
  }));
  return gridGeometry(rows);
}
function cabinGeometry(s, q, grow = 0, x0 = s.glass[3], x1 = s.glass[0], cut = 0, N = 34) {
  const rows = [], xs = new Set([x0, x1]);
  for (let i = 0; i <= N; i++) xs.add(x0 + ((x1 - x0) * i) / N);
  for (const g of s.glass) if (g > x0 && g < x1) xs.add(g);
  for (const x of [...xs].sort((a, b) => a - b)) {
    const y = q.roofY(x) + grow, lo = cut ? y - cut : s.belt - 0.06, half = [];
    for (const t of [0, 0.35, 0.7, 0.92, 1]) { const yy = lo + (Math.max(y, lo + 0.01) - 0.03 - lo) * t; half.push([x, yy, q.glassZ(yy) + grow * 0.8]); }
    const z = half.at(-1)[2];
    for (const [k, c] of [[0.97, 0.014], [0.9, 0.025], [0.7, 0.036], [0.4, 0.046], [0, 0.05]]) half.push([x, Math.max(y, lo + 0.01) - 0.03 + c, z * k]);
    const w = half.map(([a, b, c]) => [q.wrap(a, c), b, c]);
    rows.push([...w, ...w.slice(0, -1).reverse().map(([a, b, c]) => [a, b, -c])]);
  }
  return gridGeometry(rows).toNonIndexed();
}
/** Yon oyna ustidagi ustun: pastki va tepa nuqta orasida lenta. */
function pillar(q, x0, y0, x1, y1, w) {
  return [-1, 1].map((sd) => gridGeometry([0, 0.5, 1].map((t) => { const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = sd * (q.glassZ(y) + 0.013); return [[x - w / 2, y, z], [x + w / 2, y, z]]; }), sd < 0).toNonIndexed());
}
/** Yon oynalarni o'rab turgan bo'yalgan rom: old ustun, tom qirrasi va orqa ustun bitta uzluksiz lenta. */
function sideFrame(s, q, n = 40) {
  const [f0, f1, r1, r0] = s.glass, cw = { sedan: 0.27, hatch: 0.2, suv: 0.2, van: 0.1, pickup: 0.08 }[s.kind], rows = [[], []];
  for (let i = 0; i <= n; i++) {
    const x = r0 + ((f0 - r0) * i) / n, y = q.roofY(x) - 0.012, m = (q.roofY(x + 0.01) - q.roofY(x - 0.01)) / 0.02, l = Math.hypot(1, m), w = mix(0.075, cw, clamp01((r1 + 0.12 - x) / 0.25));
    const px = x + (m / l) * w, py = Math.max(s.belt - 0.06, y - w / l);
    rows[0].push([x, y]); rows[1].push([px, py]);
  }
  return [-1, 1].map((sd) => gridGeometry(rows.map((r) => r.map(([x, y]) => { const z = q.glassZ(y) + 0.013; return [q.wrap(x, z), y, sd * z]; })), sd < 0).toNonIndexed());
}

// ---------- Chiroqlar: burchakni aylanib o'tadigan linza ----------
const LAMPS = { // [ichki past, tepa], [burchak], [yon tugashi]; zi: ichki chet (yarim enga nisbatan)
  front: { split: { zi: 0.47, tail: 0.36, y: [[-0.035, 0.035], [-0.08, 0.075], [0.0, 0.085]] }, slim: { zi: 0.4, tail: 0.42, y: [[-0.012, 0.03], [-0.045, 0.065], [0.03, 0.09]] }, round: { zi: 0.5, tail: 0.2, y: [[-0.07, 0.06], [-0.085, 0.075], [-0.05, 0.075]] } },
  rear: { split: { zi: 0.5, tail: 0.3, y: [[-0.05, 0.07], [-0.09, 0.1], [0.01, 0.1]] }, slim: { zi: 0.36, tail: 0.34, y: [[0.0, 0.06], [-0.05, 0.085], [0.02, 0.09]] }, round: { zi: 0.56, tail: 0.2, y: [[-0.08, 0.08], [-0.1, 0.09], [-0.06, 0.09]] } },
};
const BOX_REAR = { zi: 0.76, tail: 0.05, y: [[-0.24, 0.02], [-0.24, 0.02], [-0.24, 0.02]] }, CORNER = 0.66;
function lampPatch(s, q, front, sd, u0 = 0, u1 = 1, v0 = 0, v1 = 1, out = 0.01, cols = 22, rowsN = 5) {
  const e = front ? q.hl : -q.hl, sg = Math.sign(e), L = !front && q.box ? BOX_REAR : LAMPS[front ? 'front' : 'rear'][s.look], mid = q.yT(e) - (front ? 0.11 : 0.12);
  const at = (u, v) => {
    const f = u <= CORNER, k = f ? u / CORNER : (u - CORNER) / (1 - CORNER), [a, b] = f ? [L.y[0], L.y[1]] : [L.y[1], L.y[2]], y = mid + mix(mix(a[0], b[0], k), mix(a[1], b[1], k), v);
    if (f) { const z = mix(L.zi * q.hw, q.bodyZ(e, y), k); return [q.bow(e, z, y), y, sd * z]; }
    const x = e - sg * L.tail * k, z = q.bodyZ(x, y);
    return [q.bow(x, z, y), y, sd * z];
  };
  const rows = Array.from({ length: rowsN + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => at(mix(u0, u1, j / cols), mix(v0, v1, i / rowsN))));
  const g = gridGeometry(rows, front === sd > 0), p = g.attributes.position, n = g.attributes.normal, c = Math.floor(p.count / 2), ok = n.getX(c) * sg + n.getZ(c) * sd > 0 ? 1 : -1;
  if (ok < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; g.computeVertexNormals(); }
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * out, p.getY(i) + n.getY(i) * out, p.getZ(i) + n.getZ(i) * out);
  return g;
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

/** Linza teksturasi: reflektor, projektor va LED chiziq. on: yongan holat. */
function lampTextures(s, front, box) {
  const W = 512, H = 160, lenses = s.look === 'round' ? [230] : [130, 262], rad = s.look === 'round' ? 66 : 50;
  const shape = (g) => { g.beginPath(); g.roundRect(3, 3, W - 6, H - 6, s.look === 'round' ? 70 : 24); };
  const drl = (g) => { g.lineWidth = 11; g.lineCap = 'round'; g.beginPath(); g.moveTo(34, 138); g.lineTo(330, 138); g.lineTo(480, 46); g.stroke(); };
  const bands = (g) => { if (box) { g.fillRect(20, 14, W - 40, 62); return; } g.fillRect(20, 20, W - 44, 30); g.fillRect(246, 62, W - 270, 78); g.fillRect(20, 112, 200, 28); };
  const map = canvas(W, H, (g) => {
    shape(g); g.clip();
    const bg = g.createLinearGradient(0, 0, 0, H);
    if (front) {
      bg.addColorStop(0, '#59626b'); bg.addColorStop(0.45, '#22272c'); bg.addColorStop(1, '#0f1214');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(200,212,222,.22)'; g.lineWidth = 2; for (let x = 340; x < W; x += 13) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x - 26, H); g.stroke(); }
      for (const x of lenses) {
        g.fillStyle = '#c8cfd6'; g.beginPath(); g.arc(x, 76, rad + 7, 0, 7); g.fill();
        const l = g.createRadialGradient(x - 14, 58, 4, x, 76, rad); l.addColorStop(0, '#ffffff'); l.addColorStop(0.25, '#b9c8d6'); l.addColorStop(0.7, '#46525e'); l.addColorStop(1, '#15191d');
        g.fillStyle = l; g.beginPath(); g.arc(x, 76, rad, 0, 7); g.fill();
      }
      g.fillStyle = '#b4691f'; rr(g, 420, 92, 70, 40, 10);
      g.strokeStyle = '#e9eef3'; drl(g);
    } else {
      bg.addColorStop(0, '#8d0f14'); bg.addColorStop(1, '#4b0609');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.fillStyle = '#c4171c'; bands(g);
      g.fillStyle = '#d9dcdf'; box ? g.fillRect(20, 116, W - 40, 30) : rr(g, 28, 60, 96, 42, 8);
      g.fillStyle = '#c47a24'; box ? g.fillRect(20, 82, W - 40, 28) : rr(g, 136, 60, 96, 42, 8);
      g.fillStyle = 'rgba(0,0,0,.16)'; for (let x = 10; x < W; x += 12) g.fillRect(x, 0, 3, H);
    }
    const hi = g.createLinearGradient(0, 0, 0, 50); hi.addColorStop(0, 'rgba(255,255,255,.45)'); hi.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = hi; g.fillRect(0, 0, W, 50);
    g.strokeStyle = 'rgba(8,9,10,.9)'; g.lineWidth = 9; shape(g); g.stroke();
  });
  const on = canvas(W, H, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    if (front) { for (const x of lenses) { const l = g.createRadialGradient(x, 76, 4, x, 76, rad); l.addColorStop(0, '#fff'); l.addColorStop(0.55, '#ffe9c4'); l.addColorStop(1, '#201a10'); g.fillStyle = l; g.beginPath(); g.arc(x, 76, rad, 0, 7); g.fill(); } g.strokeStyle = '#eaf2ff'; drl(g); }
    else { g.fillStyle = '#ff1a10'; bands(g); g.fillStyle = 'rgba(255,20,12,.22)'; g.fillRect(0, 0, W, H); }
  });
  return { map, on };
}
function badge(g, s, x, y, k) { // k: 1 metr necha piksel (gorizontal)
  const maker = s.name.split(' ')[0];
  if (maker === 'Chevrolet') {
    const w = 0.075 * k, h = 0.05 * k, c = 0.026 * k;
    g.fillStyle = '#d7dadd'; g.beginPath();
    for (const [i, [a, b]] of [[-w, -c * 0.62], [-c, -c * 0.62], [-c, -h * 0.62], [c * 1.25, -h * 0.62], [c * 1.25, -c * 0.62], [w * 1.08, -c * 0.62], [w * 0.93, c * 0.62], [c, c * 0.62], [c, h * 0.62], [-c * 1.25, h * 0.62], [-c * 1.25, c * 0.62], [-w * 1.08, c * 0.62]].entries()) g[i ? 'lineTo' : 'moveTo'](x + a, y + b);
    g.closePath(); g.fill(); g.fillStyle = '#c79a2e'; g.save(); g.translate(x, y); g.scale(0.84, 0.74); g.translate(-x, -y); g.fill(); g.restore();
  } else { g.fillStyle = '#e3e6e9'; g.font = `800 ${0.07 * k}px 'Inter Variable', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(maker.toUpperCase(), x, y); }
}
// Dekal: chapdan o'ngga -w..w, pastdan tepaga YB..yT
function endDecal(s, q, front, plate) {
  const W = 1024, H = 512, e = front ? q.hl : -q.hl, yT = q.yT(e), Y = (y) => H * (1 - (y - YB) / (yT - YB)), kx = W / (2 * q.bodyZ(e, 0.5)), ky = H / (yT - YB), mid = yT - (front ? 0.11 : 0.12), C = W / 2;
  const mesh = (g, x, y0, w, y1, r = 14) => { // qora panjara, ichida yotiq qovurg'alar
    const t = Y(y1), h = Y(y0) - t;
    g.fillStyle = '#08090a'; rr(g, x - w / 2, t, w, h, r);
    g.save(); g.beginPath(); g.roundRect(x - w / 2, t, w, h, r); g.clip();
    for (let y = t + 9; y < t + h; y += 15) { g.fillStyle = '#34383d'; g.fillRect(x - w / 2, y, w, 4); g.fillStyle = '#16181a'; g.fillRect(x - w / 2, y + 4, w, 3); }
    g.restore();
    g.strokeStyle = 'rgba(190,196,202,.75)'; g.lineWidth = 4; g.beginPath(); g.roundRect(x - w / 2, t, w, h, r); g.stroke();
  };
  const map = canvas(W, H, (g) => {
    g.fillStyle = '#121315'; g.fillRect(0, Y(front ? 0.315 : 0.34), W, H);
    if (front) {
      const inner = 2 * LAMPS.front[s.look].zi * q.hw * kx - 18;
      if (q.box) mesh(g, C, 0.36, W * 0.56, 0.45, 12);
      else if (s.look === 'split') { mesh(g, C, mid - 0.035, inner, mid + 0.04, 12); mesh(g, C, 0.325, W * 0.62, mid - 0.075, 30); g.fillStyle = '#cfd3d7'; g.fillRect(C - inner / 2 - 10, Y(mid - 0.045), inner + 20, 9); }
      else if (s.look === 'slim') { mesh(g, C, mid - 0.008, inner, mid + 0.026, 8); mesh(g, C, 0.3, W * 0.66, mid - 0.07, 44); }
      else { mesh(g, C, mid - 0.05, W * 0.34, mid + 0.03, 30); mesh(g, C, 0.31, W * 0.5, 0.4, 22); }
      for (const d of [-1, 1]) { const x = C + d * W * 0.395; g.fillStyle = '#0b0c0d'; rr(g, x - 58, Y(0.44), 116, 0.1 * ky, 16); const l = g.createRadialGradient(x, Y(0.39), 2, x, Y(0.39), 26); l.addColorStop(0, '#fff'); l.addColorStop(0.6, '#a9b2ba'); l.addColorStop(1, '#3a4046'); g.fillStyle = l; g.beginPath(); g.arc(x, Y(0.39), 25, 0, 7); g.fill(); }
      badge(g, s, C, Y(q.box ? mid : s.look === 'split' ? mid - 0.052 : mid + 0.0), kx);
    } else {
      const lid = W * 0.8, low = q.box ? 0.5 : mid - 0.12;
      g.strokeStyle = 'rgba(0,0,0,.62)'; g.lineWidth = 4; g.beginPath(); g.moveTo(C - lid / 2, 0); g.lineTo(C - lid / 2 + 26, Y(low)); g.lineTo(C + lid / 2 - 26, Y(low)); g.lineTo(C + lid / 2, 0); g.stroke();
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, Y(0.52), W, 4);
      g.fillStyle = 'rgba(0,0,0,.34)'; rr(g, C - 0.29 * kx, Y(mid + 0.0), 0.58 * kx, 0.15 * ky, 16);
      g.fillStyle = '#c3c8cc'; g.fillRect(C - 0.28 * kx, Y(mid + 0.012), 0.56 * kx, 9);
      g.fillStyle = '#8e1216'; for (const d of [-1, 1]) rr(g, C + d * W * 0.38 - 55, Y(0.4), 110, 16, 6);
      g.fillStyle = '#26282b'; for (let x = C - 190; x <= C + 190; x += 76) g.fillRect(x, Y(0.325), 9, 60);
      badge(g, s, C, Y(mid + 0.052), kx * 0.9);
      g.fillStyle = '#d9dcdf'; g.font = `700 ${0.045 * kx}px 'Inter Variable', sans-serif`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(s.name.split(' ').slice(1).join(' ').toUpperCase(), C - lid / 2 + 44, Y(low + 0.018));
    }
    const pw = 0.48 * kx, ph = 0.108 * ky;
    drawPlate(g, C - pw / 2, front ? Y(0.425) : Y(mid - 0.012), pw, ph, plate);
  });
  return { geo: endFace(q, front, 0.008), map };
}
function sideDecal(s, q) {
  const W = 2048, H = 512, yMax = Math.min(...[-q.hl + 0.3, 0, q.hl - 0.5].map(q.top)) - 0.03, X = (x) => ((x + q.hl) / s.L) * W, Y = (y) => H * (1 - (y - Y0) / (yMax - Y0)), last = s.doors.length - 1;
  const map = canvas(W, H, (g) => {
    if (s.clad) {
      g.fillStyle = '#1b1c1e'; g.fillRect(0, Y(0.36), W, H);
      for (const w of [q.fx, q.rx]) { g.beginPath(); g.ellipse(X(w), Y(s.wr), ((q.R + 0.06) / s.L) * W, ((q.R + 0.06) / (yMax - Y0)) * H, 0, 0, 7); g.fill(); }
      g.globalCompositeOperation = 'destination-out'; for (const w of [q.fx, q.rx]) { g.beginPath(); g.ellipse(X(w), Y(s.wr), (q.R / s.L) * W, (q.R / (yMax - Y0)) * H, 0, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over';
    } else { g.fillStyle = 'rgba(12,13,14,.85)'; g.fillRect(X(q.rx + q.R), Y(0.25), X(q.fx - q.R) - X(q.rx + q.R), H); }
    // Eshik tirqishi: qora chiziq va yonida yorug' qirra
    const seam = (pts) => { for (const [c, w, o] of [['rgba(255,255,255,.28)', 3, 4], ['rgba(0,0,0,.78)', 5, 0]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](X(x) + o, Y(y))); g.stroke(); } };
    const foot = (i) => s.doors[i] + (i === last && last > 1 ? 0.12 : 0);
    s.doors.forEach((x, i) => seam([[x, yMax], [x + (foot(i) - x) * 0.4, 0.62], [foot(i), 0.31]]));
    seam([[s.doors[0], 0.31], [foot(last), 0.31]]);
    if (s.kind !== 'pickup') { const x = q.rx - 0.1; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 4; g.beginPath(); g.roundRect(X(x), Y(yMax - 0.06), (0.15 / s.L) * W, (0.13 / (yMax - Y0)) * H, 12); g.stroke(); }
  });
  const geos = [-1, 1].map((sd) => {
    const rows = [];
    for (let i = 0; i <= 10; i++) { const y = Y0 + ((yMax - Y0) * i) / 10; rows.push(Array.from({ length: 61 }, (_, j) => { const x = -q.hl + 0.02 + ((s.L - 0.04) * j) / 60, yy = Math.max(y, Y0 + 0.05 * (Math.abs(x) / q.hl) ** 8), z = q.bodyZ(x, yy); return [q.bow(x, z, yy), yy, sd * (z + 0.006)]; })); }
    return gridGeometry(rows, sd < 0);
  });
  return { geo: mergeGeometries(geos), map };
}

const wheelCache = {};
function wheelParts(look) {
  if (wheelCache[look]) return wheelCache[look];
  const lathe = (p, n) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), n).rotateX(Math.PI / 2);
  const tyre = lathe([[0.66, -0.42], [0.7, -0.5], [0.8, -0.54], [0.9, -0.52], [0.965, -0.44], [1, -0.3], [1, 0.3], [0.965, 0.44], [0.9, 0.52], [0.8, 0.54], [0.7, 0.5], [0.66, 0.42]], 40);
  const rim = [lathe([[0.55, -0.3], [0.6, 0.2], [0.64, 0.42], [0.685, 0.5], [0.7, 0.46]], 40), new THREE.CylinderGeometry(0.13, 0.17, 0.16, 20).rotateX(Math.PI / 2).translate(0, 0, 0.32)];
  const [count, w0, w1, pair] = { split: [5, 0.085, 0.06, 0.085], slim: [10, 0.06, 0.035, 0], round: [7, 0.13, 0.1, 0] }[look];
  for (let i = 0; i < count; i++) for (const o of pair ? [-pair, pair] : [0]) { // keli: o'rtada qalin, chetda ingichka, ichkariga botiq
    const g = new THREE.BoxGeometry(1, 0.52, 0.13), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const t = p.getY(k) / 0.52 + 0.5; p.setXYZ(k, p.getX(k) * mix(w0, w1, t) * 2 * 0.62 + o * mix(0.7, 1.35, t), 0.1 + t * 0.54, p.getZ(k) + 0.28 + 0.14 * t * t); }
    g.computeVertexNormals(); rim.push(g.rotateZ((i / count) * Math.PI * 2));
  }
  for (let i = 0; i < 5; i++) rim.push(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 6).rotateX(Math.PI / 2).translate(0, 0.1, 0.41).rotateZ((i / 5) * Math.PI * 2));
  return (wheelCache[look] = { tyre, rim: mergeGeometries(rim.map((g) => g.toNonIndexed())), brake: mergeGeometries([new THREE.CylinderGeometry(0.5, 0.5, 0.06, 28).rotateX(Math.PI / 2).translate(0, 0, 0.02).toNonIndexed()]), back: new THREE.CylinderGeometry(0.64, 0.64, 0.08, 28).rotateX(Math.PI / 2).translate(0, 0, -0.3).toNonIndexed() });
}

/** Oynadan ko'rinadigan salon: o'rindiqlar, panel va rul. */
function seatsGeometry(s, q) {
  const [f0, f1, r1, r0] = s.glass, out = [], xs = Array.from({ length: 13 }, (_, i) => r0 + 0.12 + ((f0 - r0 - 0.22) * i) / 12);
  out.push(gridGeometry(xs.map((x) => [1, 0.5, 0, -0.5, -1].map((k) => { const z = k * q.glassZ(s.belt + 0.1) * 0.97; return [q.wrap(x, z), q.top(x) + crown(Math.abs(k) * 0.9) + 0.012, z]; }))));
  const seat = (x, w, z) => { const y0 = s.belt - 0.1, roof = Math.min(s.H, q.roofY(x - 0.16)) - 0.04, h = roof - 0.26 - y0; out.push(new RoundedBoxGeometry(0.13, h, w, 3, 0.05).rotateZ(0.2).translate(x, y0 + h / 2, z), new RoundedBoxGeometry(0.1, 0.17, 0.26, 3, 0.04).rotateZ(0.12).translate(x - 0.07, roof - 0.17, z)); };
  const front = f1 - (q.box ? 0.4 : 0.62);
  for (const k of [-1, 1]) seat(front, 0.44, k * q.hw * 0.43);
  if (front - r0 > 1.15) for (const k of [-1, 1]) seat(Math.max(front - 0.82, r1 - 0.06), 0.5, k * q.hw * 0.36);
  out.push(new RoundedBoxGeometry(0.34, 0.14, q.hw * 1.6, 3, 0.05).translate(f0 - 0.36, s.belt + 0.08, 0), new THREE.TorusGeometry(0.17, 0.016, 8, 26).rotateY(Math.PI / 2).rotateZ(-0.4).translate(front + 0.42, s.belt + 0.1, -q.hw * 0.43));
  return mergeGeometries(out.map(bare));
}
const bare = (g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; };

/** Mashina modelini xotiradan bo'shatadi. */
export const disposeCar = (root) => root.traverse((o) => { if (!o.isMesh) return; for (const m of [o.material].flat()) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } if (o.geometry.attributes.uv === undefined || o.geometry.type === 'BufferGeometry') o.geometry.dispose(); });

/** O'yinchi mashinasi: batafsil tashqi ko'rinish va salon. */
export function buildPlayerCar(spec, colorHex, plate, withCabin = true) {
  const s = spec, q = shape(s), root = new THREE.Group(), body = new THREE.Group(), outside = new THREE.Group(), std = (o) => new THREE.MeshStandardMaterial(o);
  const paint = surfaced(new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.4, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }), LAYER.plaster, 0.9, 0.02, 0.06);
  const glass = std({ color: '#0a0f12', roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.66, side: THREE.DoubleSide });
  const dark = std({ color: '#141517', roughness: 0.7 }), chrome = std({ color: '#c4c8cc', roughness: 0.2, metalness: 0.9 }), alloy = std({ color: s.clad ? '#8b9096' : '#b4b9be', roughness: 0.3, metalness: 0.75, side: THREE.DoubleSide });
  const add = (g, geo, m) => { const o = new THREE.Mesh(geo, m); g.add(o); return o; };
  const [f0, f1, r1, r0] = s.glass;
  add(outside, bodyGeometry(s, q), paint);
  add(outside, seatsGeometry(s, q), std({ color: '#26282b', roughness: 0.9, side: THREE.DoubleSide }));
  add(outside, cabinGeometry(s, q), glass);
  add(outside, mergeGeometries([cabinGeometry(s, q, 0.012, r1 - 0.06, f1 + 0.05, 0.09), ...sideFrame(s, q)].map(bare)), paint);
  if (s.pillars.length) add(outside, mergeGeometries(s.pillars.flatMap((x) => pillar(q, x, s.belt - 0.05, x - 0.03, q.roofY(x) - 0.07, 0.09))), s.kind === 'van' ? paint : dark);
  // Oyna ostidagi rezina chiziq
  add(outside, mergeGeometries([-1, 1].map((sd) => gridGeometry([0.012, 0.04].map((dy) => Array.from({ length: 31 }, (_, i) => { const a = r0 + (s.kind === 'sedan' ? 0.36 : 0.12), x = a + ((f0 - a - 0.1) * i) / 30, y = Math.max(q.top(x), s.belt) + dy, z = q.glassZ(y) + 0.016; return [q.wrap(x, z), y, sd * z]; })), sd < 0).toNonIndexed())), s.clad || s.look === 'round' ? dark : chrome);
  add(outside, new THREE.BoxGeometry(s.L * 0.86, 0.36, s.W - 0.52).translate(0, 0.42, 0), dark);
  add(outside, new THREE.BoxGeometry(s.wb - 2 * q.R, 0.25, s.W * 0.88).translate((q.fx + q.rx) / 2, 0.33, 0), dark);
  const sd = sideDecal(s, q);
  add(outside, sd.geo, std({ map: sd.map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, side: THREE.DoubleSide }));
  const lamps = {};
  for (const front of [true, false]) {
    const d = endDecal(s, q, front, plate), t = lampTextures(s, front, !front && q.box);
    add(outside, d.geo, std({ map: d.map, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));
    lamps[front ? 'front' : 'rear'] = add(outside, mergeGeometries([-1, 1].map((k) => lampPatch(s, q, front, k))), std({ map: t.map, transparent: true, roughness: 0.06, metalness: 0.1, emissive: '#ffffff', emissiveMap: t.on, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.DoubleSide })).material;
  }
  const bulb = (geo, c) => { const o = add(outside, geo, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 })); o.visible = false; return o; };
  const blink = [-1, 1].map((k) => bulb(mergeGeometries([lampPatch(s, q, true, k, 0.82, 0.95, 0.18, 0.42, 0.014, 4, 2), q.box ? lampPatch(s, q, false, k, 0.05, 0.6, 0.31, 0.48, 0.014, 6, 2) : lampPatch(s, q, false, k, 0.27, 0.45, 0.37, 0.62, 0.014, 6, 2)]), '#ff8a00'));
  const reverse = bulb(mergeGeometries([-1, 1].map((k) => (q.box ? lampPatch(s, q, false, k, 0.05, 0.6, 0.1, 0.27, 0.014, 6, 2) : lampPatch(s, q, false, k, 0.055, 0.24, 0.37, 0.62, 0.014, 6, 2)))), '#ffffff');
  // Yon ko'zgular, tutqichlar, antenna, artgichlar, tutun quvuri
  const mx = f0 - 0.3, my = s.belt + 0.1, my0 = Math.max(q.top(mx), s.belt);
  add(outside, mergeGeometries([-1, 1].map((k) => new RoundedBoxGeometry(0.13, 0.14, 0.21, 4, 0.055).rotateY(k * 0.16).translate(mx, my, k * (q.hw + 0.075))).concat(s.doors.slice(1).flatMap((x) => [-1, 1].map((k) => { const hx = x + 0.17, y = q.top(hx) - 0.135; return new RoundedBoxGeometry(0.19, 0.03, 0.035, 3, 0.013).translate(hx, y, k * (q.bodyZ(hx, y) + 0.016)); }))).map(bare)), paint);
  const trim = [];
  for (const k of [-1, 1]) {
    trim.push(new THREE.BoxGeometry(0.07, 0.035, 0.16).translate(mx, my0 + 0.02, k * (q.hw - 0.02)));
    const wipe = (dx, dy) => Array.from({ length: 9 }, (_, i) => { const z = k * 0.3 - 0.36 + i * 0.07, x = f0 - 0.07 - i * 0.012 - dx; return [q.wrap(x, z), q.roofY(x) - 0.03 + crown(Math.min(1, Math.abs(z) / q.glassZ(s.belt))) + dy, z]; });
    trim.push(gridGeometry([wipe(0, 0.022), wipe(0.022, 0.026)]), gridGeometry([wipe(0.022, 0.026), wipe(0, 0.022)])); // oynaga yotgan artgich
  }
  if (!q.box) trim.push(new THREE.ConeGeometry(0.05, 0.075, 4).rotateY(Math.PI / 4).scale(1.5, 1, 0.45).translate(r1 + 0.1, s.H + 0.05, 0));
  if (s.clad) for (const k of [-1, 1]) { trim.push(new THREE.CylinderGeometry(0.014, 0.014, f1 - r1 - 0.3, 8).rotateZ(Math.PI / 2).translate((f1 + r1) / 2, s.H + 0.045, k * q.glassZ(s.H) * 0.88)); for (const x of [f1 - 0.2, (f1 + r1) / 2, r1 + 0.2]) trim.push(new THREE.BoxGeometry(0.06, 0.05, 0.025).translate(x, s.H + 0.02, k * q.glassZ(s.H) * 0.88)); for (const w of [q.fx, q.rx]) trim.push(new THREE.TorusGeometry(q.R + 0.018, 0.024, 6, 26, Math.PI).translate(w, s.wr, k * (q.bodyZ(w, 0.6) + 0.004))); }
  add(outside, mergeGeometries(trim.map(bare)), dark);
  add(outside, new THREE.CylinderGeometry(0.032, 0.032, 0.14, 16, 1, true).rotateZ(Math.PI / 2).translate(-q.hl + 0.1, 0.27, q.hw * 0.5), alloy);
  if (s.kind === 'pickup') { // yuk bo'limi
    const x0 = -q.hl + 0.06, x1 = 0.18, cx = (x0 + x1) / 2, l = x1 - x0;
    add(outside, new THREE.BoxGeometry(l - 0.1, 0.04, s.W * 0.8).translate(cx, 0.975, 0), dark);
    add(outside, mergeGeometries([-1, 1].map((k) => new THREE.BoxGeometry(l, 0.3, 0.05).translate(cx, 1.05, k * s.W * 0.44)).concat([new THREE.BoxGeometry(0.05, 0.3, s.W * 0.88).translate(x0, 1.05, 0)])), paint);
  }
  body.add(outside);

  // G'ildiraklar
  const w = wheelParts(s.look), wheels = [], rubber = surfaced(std({ color: '#1b1c1e', roughness: 0.95 }), LAYER.paving, 0.9, 1.4, 0.5), steel = std({ color: '#6d7276', roughness: 0.45, metalness: 0.7 });
  for (const [x, front] of [[q.fx, true], [q.rx, false]]) for (const k of [-1, 1]) {
    const steer = new THREE.Group(), spin = new THREE.Group();
    spin.add(new THREE.Mesh(w.tyre, rubber), new THREE.Mesh(w.rim, alloy), new THREE.Mesh(w.brake, steel), new THREE.Mesh(w.back, dark));
    spin.scale.set(s.wr, s.wr, 0.2);
    const flip = new THREE.Group(); flip.rotation.y = k < 0 ? Math.PI : 0; flip.add(spin);
    steer.add(flip); steer.position.set(x, s.wr, k * (q.hw - 0.12));
    root.add(steer); wheels.push({ steer, spin, front, k });
  }
  // Yumshoq soya: haqiqiy soya xaritasi har kadrda yangilanmaydi
  const sh = canvas(128, 64, (g) => { const r = g.createRadialGradient(64, 32, 6, 64, 32, 62); g.translate(0, 0); r.addColorStop(0, 'rgba(0,0,0,.75)'); r.addColorStop(0.62, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.setTransform(1, 0, 0, 0.5, 0, 16); g.fillStyle = r; g.fillRect(0, -32, 128, 128); });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(s.L * 1.18, s.W * 1.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false }));
  shadow.position.y = 0.02;
  root.add(shadow, body);

  const cabin = withCabin ? buildCabin(s, q, paint) : null; // boshqa o'yinchilar mashinasida salon kerak emas
  if (cabin) { cabin.group.visible = false; body.add(cabin.group); }
  return {
    root, body, paint, cabin, spec: s, eye: cabin?.eye, hood: [f0 + 0.25, s.belt + 0.38, 0],
    envMaterials: [paint, glass, chrome, alloy, lamps.front, lamps.rear, ...(cabin ? [cabin.hoodMaterial] : [])],
    setInside(on) { outside.visible = !on; cabin.group.visible = on; },
    update(car, dt, L) {
      root.position.set(car.x, 0, car.z);
      root.rotation.y = -car.yaw;
      body.rotation.set(-car.roll, 0, car.pitch);
      for (const o of wheels) { o.steer.rotation.y = o.front ? -car.steer : 0; o.spin.rotation.z -= ((car.speed * dt) / s.wr) * o.k; }
      lamps.front.emissiveIntensity = L.head ? 2.6 : 0;
      lamps.rear.emissiveIntensity = L.brake ? 2.4 : L.head ? 0.55 : 0;
      blink[0].visible = L.blink < 0 && L.tick || L.hazard && L.tick; blink[1].visible = L.blink > 0 && L.tick || L.hazard && L.tick;
      reverse.visible = !!L.rev;
      if (cabin) cabin.wheel.rotation.x = car.steer * 5.2;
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
  return { group: g, wheel, eye: [ex, ey, ez], gauge: { c: gc, t: gt }, screen: { c: sc, t: st, mesh: screen, material: screen.material }, mirror, hoodMaterial: hood.material };
}

/** Oqim uchun yengil model: [bo'yoq, rangli qismlar (oyna, shina, disk, panjara), chiroqlar] */
export function trafficGeometry(spec) {
  const s = spec, q = shape(s), [, f1, r1] = s.glass;
  const tint = (g, c) => { g = bare(g); g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c).flat(), 3)); return g; };
  const paint = mergeGeometries([bodyGeometry(s, q, -1e9, 0.5), cabinGeometry(s, q, 0.012, r1 - 0.06, f1 + 0.05, 0.09, 8), ...sideFrame(s, q, 14), ...[-1, 1].map((k) => new THREE.BoxGeometry(0.12, 0.12, 0.18).translate(s.glass[0] - 0.3, s.belt + 0.1, k * (q.hw + 0.07)))].map(bare));
  const BLACK = [0.008, 0.009, 0.01], wheel = (r, w) => [q.fx, q.rx].flatMap((x) => [-1, 1].map((k) => new THREE.CylinderGeometry(r, r, w, 16).rotateX(Math.PI / 2).translate(x, s.wr, k * (q.hw - 0.12))));
  const end = (front, y0, y1, w) => { const e = front ? q.hl : -q.hl, d = front ? 0.012 : -0.012; return gridGeometry([y0, y1].map((y) => [-1, -0.5, 0, 0.5, 1].map((k) => [q.bow(e, k * w, y) + d, y, (front ? -1 : 1) * k * w]))); };
  const yf = q.yT(q.hl), yr = q.yT(-q.hl);
  const dark = mergeGeometries([
    tint(cabinGeometry(s, q, 0, undefined, undefined, 0, 12), [0.012, 0.016, 0.019]), tint(new THREE.BoxGeometry(s.L * 0.86, 0.36, s.W - 0.45).translate(0, 0.42, 0), BLACK),
    ...wheel(s.wr, 0.21).map((g) => tint(g, [0.012, 0.012, 0.013])), ...wheel(s.wr * 0.66, 0.222).map((g) => tint(g, [0.3, 0.31, 0.33])), ...wheel(s.wr * 0.2, 0.23).map((g) => tint(g, [0.05, 0.05, 0.055])),
    ...(q.box ? [] : [tint(end(true, yf - 0.13, yf - 0.08, q.hw * 0.36), BLACK)]), tint(end(true, YB + 0.02, Math.max(0.36, yf - 0.24), q.hw * 0.62), BLACK), tint(end(false, YB, 0.33, q.hw * 0.7), BLACK),
    tint(end(false, yr - 0.245, yr - 0.135, 0.25), [0.75, 0.75, 0.74]),
  ]);
  const lamps = mergeGeometries([true, false].flatMap((front) => [-1, 1].map((k) => tint(lampPatch(s, q, front, k, 0, 1, 0, 1, 0.012, 6, 1), front ? [1, 0.93, 0.8] : [1, 0.05, 0.03]))));
  return { paint, dark, lamps };
}
