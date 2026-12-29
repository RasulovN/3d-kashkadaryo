import { pairs } from '../data.js';
import { BRIDGE, KURANT, STATUE } from '../monuments.js';

const CELL = 60, key = (i, j) => (i + 600) * 1300 + j + 600, cell = (v) => Math.floor(v / CELL);
const DEFAULT_LIMIT = [20, 20, 40, 60, 60, 70];

function inside(x, z, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}
const circle = (x, z, r, n = 10) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.2832) * r, z + Math.sin((i / n) * 6.2832) * r]);

/** Yo'l tarmog'i, to'qnashuvlar, suv va svetoforlar. Faqat hisob-kitob, Three.js ishlatilmaydi. */
export function createWorld(city) {
  const roads = city.roads.map((r, i) => ({ i, l: r.l, w: r.w, one: !!r.o, name: city.roadNames[r.n] || '', limit: r.s || DEFAULT_LIMIT[r.l] || 20, p: pairs(r.p) })).filter((r) => r.l >= 1 && r.l <= 5);

  // ---------- Segmentlar panjarasi va graf ----------
  const segs = [], grid = new Map(), nodes = [], ids = new Map();
  const put = (map, x0, z0, x1, z1, v) => {
    for (let i = cell(Math.min(x0, x1)); i <= cell(Math.max(x0, x1)); i++) for (let j = cell(Math.min(z0, z1)); j <= cell(Math.max(z0, z1)); j++) {
      const k = key(i, j);
      map.has(k) ? map.get(k).push(v) : map.set(k, [v]);
    }
  };
  const node = (p) => {
    const k = p[0] + ',' + p[1];
    if (!ids.has(k)) { ids.set(k, nodes.length); nodes.push({ x: p[0], z: p[1], out: [], into: [], near: new Set() }); }
    return ids.get(k);
  };
  for (const r of roads) {
    let u = 0;
    for (let i = 0; i + 1 < r.p.length; i++) {
      const [a, b] = [r.p[i], r.p[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.05) continue;
      const na = node(a), nb = node(b), s = { a, b, len, u, r, na, nb, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len };
      u += len;
      segs.push(s);
      put(grid, a[0], a[1], b[0], b[1], s);
      const link = (f, t, dx, dz) => { const e = { from: f, to: t, len, r, dx, dz }; nodes[f].out.push(e); nodes[t].into.push(e); };
      link(na, nb, s.dx, s.dz);
      if (!r.one) link(nb, na, -s.dx, -s.dz);
      nodes[na].near.add(nb); nodes[nb].near.add(na);
    }
  }

  /** Eng yaqin yo'l. Yo'l kengligi hisobga olinadi: keng ko'chada turgan mashina yon yo'lakka "yopishmaydi". */
  function nearestRoad(x, z, max = 60, minLevel = 1) {
    let best = null, bs = max;
    const R = Math.ceil(max / CELL), ci = cell(x), cj = cell(z);
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) for (const s of grid.get(key(i, j)) || []) {
      if (s.r.l < minLevel) continue;
      const t = Math.max(0, Math.min(s.len, (x - s.a[0]) * s.dx + (z - s.a[1]) * s.dz)), px = s.a[0] + s.dx * t, pz = s.a[1] + s.dz * t;
      const d = Math.hypot(x - px, z - pz), score = d - s.r.w / 2;
      if (score < bs) { bs = score; best = { seg: s, r: s.r, d, t, x: px, z: pz, dx: s.dx, dz: s.dz, off: score, side: (x - px) * -s.dz + (z - pz) * s.dx }; }
    }
    return best;
  }

  /** A*: vaqt bo'yicha eng tez yo'l, bir tomonlama harakat hisobga olinadi. */
  const SPEED = [3, 4, 8, 12, 15, 17];
  function route(from, to, heading) {
    const s = nearestRoad(from.x, from.z, 300, 2) || nearestRoad(from.x, from.z, 600), e = nearestRoad(to.x, to.z, 400);
    if (!s || !e) return null;
    const goalA = e.seg.na, goalB = e.r.one ? -1 : e.seg.nb, gx = e.x, gz = e.z;
    const cost = new Map(), prev = new Map(), heap = [], done = new Set();
    const push = (n, c) => { const f = c + Math.hypot(nodes[n].x - gx, nodes[n].z - gz) / 17; heap.push([f, n]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top[1]; };
    const start = (n, dir) => { // teskari tomonga burilishni ham ruxsat beramiz, lekin qimmatroq
      const turn = heading ? (heading[0] * s.dx + heading[1] * s.dz) * dir : 1, c = Math.hypot(nodes[n].x - s.x, nodes[n].z - s.z) / SPEED[s.r.l] + (turn < -0.3 ? 14 : 0);
      if (c < (cost.get(n) ?? 1e9)) { cost.set(n, c); push(n, c); }
    };
    start(s.seg.nb, 1);
    if (!s.r.one) start(s.seg.na, -1);
    let end = -1;
    if (s.seg === e.seg && (!s.r.one || e.t > s.t)) return { pts: [[s.x, s.z], [e.x, e.z]], roads: [s.r], len: Math.hypot(e.x - s.x, e.z - s.z), dest: [e.x, e.z] };
    while (heap.length) {
      const n = pop();
      if (done.has(n)) continue;
      done.add(n);
      if (n === goalA || n === goalB) { end = n; break; }
      for (const o of nodes[n].out) {
        const c = cost.get(n) + o.len / SPEED[o.r.l];
        if (c < (cost.get(o.to) ?? 1e9)) { cost.set(o.to, c); prev.set(o.to, o); push(o.to, c); }
      }
    }
    if (end < 0) return null;
    const pts = [[e.x, e.z]], rs = [e.r];
    for (let n = end; ;) { pts.push([nodes[n].x, nodes[n].z]); const o = prev.get(n); if (!o) { rs.push(s.r); break; } rs.push(o.r); n = o.from; }
    pts.push([s.x, s.z]);
    pts.reverse(); rs.reverse();
    // ustma-ust nuqtalarni olib tashlaymiz
    const P = [pts[0]], Rr = [];
    for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][0] - P.at(-1)[0], pts[i][1] - P.at(-1)[1]) > 0.4) { P.push(pts[i]); Rr.push(rs[i - 1]); }
    if (P.length < 2) return null;
    let len = 0;
    for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    return { pts: P, roads: Rr, len, dest: [e.x, e.z] };
  }

  // ---------- To'qnashuv: bino konturlari ----------
  const solids = new Map(), rings = [];
  const addRing = (r) => {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    put(solids, x0, z0, x1, z1, rings.length);
    rings.push(r);
  };
  for (let i = 0; i < city.count; i++) { const b = city.building(i); if (!b.holes.length) addRing(b.ring); }
  addRing(circle(KURANT.x, KURANT.z, 7.6, 16));
  addRing(circle(STATUE.x, STATUE.z, 5.5, 12));
  {
    const { a, b, w } = BRIDGE, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, h = w / 2 + 1.2, e = [b[0] + ux * 9.5, b[1] + uz * 9.5];
    addRing([[a[0] - uz * h, a[1] + ux * h], [e[0] - uz * h, e[1] + ux * h], [e[0] + uz * h, e[1] - ux * h], [a[0] + uz * h, a[1] - ux * h]]);
  }
  // Daraxt tanasi va chiroq ustunlari: kichik doiralar
  const trunks = new Map();
  for (let i = 0; i < city.trees.length; i += 3) {
    const x = city.trees[i] * city.treeQuant, z = city.trees[i + 1] * city.treeQuant, k = key(cell(x), cell(z));
    trunks.has(k) ? trunks.get(k).push(x, z) : trunks.set(k, [x, z]);
  }
  function hitTrunk(x, z, r) {
    const R = r + 0.24;
    for (let i = cell(x - R); i <= cell(x + R); i++) for (let j = cell(z - R); j <= cell(z + R); j++) {
      const t = trunks.get(key(i, j)) || [];
      for (let k = 0; k < t.length; k += 2) { const dx = x - t[k], dz = z - t[k + 1], d = Math.hypot(dx, dz); if (d < R && d > 0.001) return { nx: dx / d, nz: dz / d, depth: R - d }; }
    }
    return null;
  }
  const ringArea = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  /** r radiusli doirani binolardan chiqarish vektori yoki null. */
  function collide(x, z, r) {
    let out = null;
    for (const id of solids.get(key(cell(x), cell(z))) || []) {
      const ring = rings[id];
      let bd = 1e9, nx = 0, nz = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
        const dx = x - a[0] - ex * t, dz = z - a[1] - ez * t, d = Math.hypot(dx, dz);
        if (d < bd) { bd = d; if (d > 1e-4) { nx = dx / d; nz = dz / d; } else { const sg = ringArea(ring) > 0 ? 1 : -1, L = Math.hypot(ex, ez) || 1; nx = (ez / L) * sg; nz = (-ex / L) * sg; } }
      }
      const inn = inside(x, z, ring), depth = inn ? bd + r : r - bd;
      if (depth > 0 && (!out || depth > out.depth)) out = { nx: inn ? -nx : nx, nz: inn ? -nz : nz, depth };
    }
    return out;
  }

  // ---------- Suv ----------
  const wet = new Map(), pools = city.areas.filter((a) => a.c === 'water').map((a) => pairs(a.o)).map((r) => ({ r, x0: Math.min(...r.map((p) => p[0])), x1: Math.max(...r.map((p) => p[0])), z0: Math.min(...r.map((p) => p[1])), z1: Math.max(...r.map((p) => p[1])) }));
  for (const w of city.water) { const p = pairs(w.p); for (let i = 0; i + 1 < p.length; i++) put(wet, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], [p[i], p[i + 1], w.w / 2]); }
  function inWater(x, z) {
    for (const [a, b, h] of wet.get(key(cell(x), cell(z))) || []) {
      const ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
      if (h > 1.6 && Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t) < h - 0.8) return true;
    }
    return pools.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && inside(x, z, q.r));
  }

  // ---------- Svetoforlar: joyi OSM'dan, fazalar vaqti taxminiy ----------
  const stops = [], clusters = [];
  for (const [x, z] of city.signals) {
    const near = nearestRoad(x, z, 12, 2);
    if (!near) continue;
    const n = [near.seg.na, near.seg.nb].sort((p, q) => Math.hypot(nodes[p].x - x, nodes[p].z - z) - Math.hypot(nodes[q].x - x, nodes[q].z - z))[0], N = nodes[n];
    let c = clusters.find((k) => Math.hypot(k.x - x, k.z - z) < 50);
    if (!c) clusters.push((c = { x, z, dx: near.dx, dz: near.dz, shift: (clusters.length * 11.3) % 44 }));
    const back = N.near.size > 2 ? 9 : 1.5;
    for (const e of N.into) if (e.r.l >= 2 && !stops.some((s) => Math.hypot(s.x - (N.x - e.dx * back), s.z - (N.z - e.dz * back)) < 5 && s.dx * e.dx + s.dz * e.dz > 0.7)) {
      const al = Math.abs(e.dx * c.dx + e.dz * c.dz);
      stops.push({ x: N.x - e.dx * back, z: N.z - e.dz * back, dx: e.dx, dz: e.dz, w: e.r.w, one: e.r.one, c, phase: al > 0.707 ? 0 : 1 });
    }
  }
  /** 0 yashil, 1 sariq, 2 qizil */
  const signal = (s, t) => { const k = (t + s.c.shift + s.phase * 22) % 44; return k < 18 ? 0 : k < 21 ? 1 : 2; };

  // ---------- Ko'cha chiroqlari: joyi ko'cha shaderidagi yorug'lik doiralariga mos ----------
  function lampsNear(x, z, R, max) {
    const out = [], seen = new Set(), C = Math.ceil(R / CELL);
    for (let i = cell(x) - C; i <= cell(x) + C; i++) for (let j = cell(z) - C; j <= cell(z) + C; j++) for (const s of grid.get(key(i, j)) || []) {
      if (s.r.l < 2 || seen.has(s)) continue;
      seen.add(s);
      const gap = s.r.l > 2 ? 30 : 46;
      for (let k = Math.ceil(s.u / gap - 0.5); (k + 0.5) * gap < s.u + s.len; k++) {
        const t = (k + 0.5) * gap - s.u;
        for (const side of s.r.l > 2 ? [-1, 1] : [k % 2 ? 1 : -1]) {
          const h = s.r.w / 2 + 0.8, px = s.a[0] + s.dx * t - s.dz * h * side, pz = s.a[1] + s.dz * t + s.dx * h * side, d = Math.hypot(px - x, pz - z);
          if (d < R) out.push({ d, x: px, z: pz, a: Math.atan2(-s.dx * side, s.dz * side) });
        }
      }
    }
    out.sort((a, b) => a.d - b.d);
    const ok = [];
    for (const l of out) { if (ok.length >= max) break; const n = nearestRoad(l.x, l.z, 3); if ((!n || n.off > 0.3) && !collide(l.x, l.z, 0.2)) ok.push(l); }
    return ok;
  }
  const around = (x, z, R) => { const s = new Set(), C = Math.ceil(R / CELL); for (let i = cell(x) - C; i <= cell(x) + C; i++) for (let j = cell(z) - C; j <= cell(z) + C; j++) for (const g of grid.get(key(i, j)) || []) s.add(g); return s; };

  return { roads, nodes, nearestRoad, route, collide, hitTrunk, inWater, stops, signal, lampsNear, around };
}
