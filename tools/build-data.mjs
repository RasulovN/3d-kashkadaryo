// data-raw/*.json (Overpass) -> public/data/city.json + city.bin
// Koordinatalar: markazga nisbatan metr, x = sharq, z = janub (Three.js o'qlari).
import { readFileSync, writeFileSync } from 'node:fs';

const LAT0 = 38.85, LON0 = 65.797;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180), KZ = 110990;
const Q = 4; // binar aniqlik: 0.25 m
const load = (n) => JSON.parse(readFileSync(`data-raw/${n}.json`, 'utf8')).elements;
const px = (p) => [(p.lon - LON0) * KX, -(p.lat - LAT0) * KZ];
const round1 = (v) => Math.round(v * 10) / 10;
const flat = (pts) => pts.flatMap(([x, z]) => [round1(x), round1(z)]);
const nameOf = (t) => t['name:uz'] || t.name;

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function signedArea(p) {
  let s = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return s / 2;
}
function cleanRing(points, minStep = 0.3) {
  const out = [];
  for (const p of points) {
    const l = out.at(-1);
    if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > minStep) out.push(p);
  }
  while (out.length > 1 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) <= minStep) out.pop();
  return out;
}
function dropCollinear(p) {
  return p.filter((b, i) => {
    const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length];
    const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
    return Math.abs(ux * vz - uz * vx) > 0.03 * Math.hypot(ux, uz) * Math.hypot(vx, vz);
  });
}
const orient = (p, positive) => (signedArea(p) > 0 === positive ? p : [...p].reverse());

/** Multipolygon a'zolarini yopiq halqalarga ulaydi. */
function joinRings(members, role) {
  const segs = members.filter((m) => m.geometry?.length > 1 && (m.role || 'outer') === role).map((m) => m.geometry.map(px));
  const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;
  const rings = [];
  while (segs.length) {
    let ring = segs.pop();
    while (!same(ring[0], ring.at(-1))) {
      const i = segs.findIndex((s) => same(s[0], ring.at(-1)) || same(s.at(-1), ring.at(-1)));
      if (i < 0) break;
      const [s] = segs.splice(i, 1);
      ring = ring.concat((same(s[0], ring.at(-1)) ? s : [...s].reverse()).slice(1));
    }
    if (ring.length > 3 && same(ring[0], ring.at(-1))) rings.push(ring);
  }
  return rings;
}
function inside(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
/** way yoki relation -> [{outer, holes}] */
function polygons(el) {
  if (el.type === 'way') return el.geometry?.length > 3 ? [{ outer: el.geometry.map(px), holes: [] }] : [];
  const inner = joinRings(el.members || [], 'inner');
  return joinRings(el.members || [], 'outer').map((outer) => ({ outer, holes: inner.filter((h) => inside(h[0], outer)) }));
}

// ---------- Binolar ----------
export const KIND = { house: 0, apartments: 1, public: 2, commerce: 3, industrial: 4, greenhouse: 5, religious: 6 };
const KIND_BY_TAG = {
  house: 0, semidetached_house: 0, residential: 0, detached: 0, garages: 4, apartments: 1, dormitory: 1,
  retail: 3, commercial: 3, office: 3, industrial: 4, warehouse: 4, hangar: 4, roof: 4, construction: 4,
  greenhouse: 5, mosque: 6, church: 6, school: 2, hospital: 2, college: 2, kindergarten: 2, university: 2,
  train_station: 2, stadium: 2,
};
const RELIGIOUS = /masjid|madras|sardoba|KO'K GUMBAZ|храм|мечет/i;
function kindOf(t, area) {
  if (RELIGIOUS.test(t.name || '') && !/yotoq/i.test(t.name)) return KIND.religious;
  return KIND_BY_TAG[t.building] ?? (area < 260 && !t.name ? KIND.house : KIND.public);
}
const STOREY = [3.2, 3.0, 3.6, 4.2, 6.5, 3, 6];
function heightOf(t, kind) {
  const raw = parseInt(t['building:levels'], 10);
  const known = raw > 0 && raw < 40;
  const levels = known ? raw : kind === KIND.apartments ? 4 : kind === KIND.public ? 2 : 1;
  const tagged = parseFloat(t.height);
  // "height=54" kabi 1 qavatli uydagi xatolarni inkor qilamiz.
  const ok = tagged > 2 && tagged < levels * 7 + 4;
  return { levels, known, h: ok ? tagged : levels * STOREY[kind] + (kind === KIND.house ? 0.2 : 0.9) };
}

const xy = [], counts = [], heights = [], kinds = [], levelsArr = [], ids = [];
const info = {}, holes = {}, rings = [];
const relations = load('relations');
const ways = (n) => load(n).filter((e) => e.type === 'way');
for (const el of [...ways('buildings'), ...relations.filter((r) => r.tags?.building)]) {
  if (!el.tags || el.tags.building === 'no') continue;
  for (const { outer, holes: hs } of polygons(el)) {
    const p = orient(dropCollinear(cleanRing(outer)), true);
    const area = Math.abs(signedArea(p));
    if (p.length < 3 || area < 6) continue;
    const kind = kindOf(el.tags, area), { levels, known, h } = heightOf(el.tags, kind);
    const i = counts.length;
    for (const [x, z] of p) xy.push(Math.round(x * Q), Math.round(z * Q));
    counts.push(p.length); heights.push(Math.round(h * 10)); kinds.push(kind);
    levelsArr.push(levels | (known ? 128 : 0)); ids.push(el.id);
    rings.push(p);
    if (hs.length) holes[i] = hs.map((r) => flat(orient(dropCollinear(cleanRing(r)), false))).filter((r) => r.length > 5);
    const t = el.tags, rec = {};
    if (nameOf(t)) rec.n = nameOf(t);
    const addr = [t['addr:street'] || t['addr:place'], t['addr:housenumber']].filter(Boolean).join(', ');
    if (addr) rec.a = addr;
    if (t.building !== 'yes' && t.building !== 'house') rec.t = t.building;
    if (el.type === 'relation') rec.r = 1;
    if (Object.keys(rec).length) info[i] = rec;
  }
}

// ---------- Yo'llar ----------
const ROAD = { // tur: [kenglik, daraja]
  trunk: [15, 5], primary: [14, 4], secondary: [11, 3], tertiary: [9, 3], trunk_link: [6, 3], primary_link: [6, 3],
  secondary_link: [6, 3], tertiary_link: [6, 2], unclassified: [6.5, 2], residential: [5.5, 2], living_street: [5, 2],
  service: [3.6, 1], raceway: [6, 1], track: [3, 1], pedestrian: [5, 0], footway: [2, 0], path: [1.5, 0], steps: [2.4, 0], cycleway: [2, 0],
};
const roadNames = [], nameId = new Map(); // livedrive navigatori uchun yo'l nomlari
const roads = [], streetIndex = new Map(), paving = [];
for (const el of load('roads')) {
  const t = el.tags, spec = ROAD[t.highway];
  if (!spec || !el.geometry || (t.tunnel && t.tunnel !== 'no')) continue;
  const pts = cleanRing(el.geometry.map(px), 0.5);
  const closed = el.geometry.length > 3 && el.geometry[0].lat === el.geometry.at(-1).lat && el.geometry[0].lon === el.geometry.at(-1).lon;
  if (t.area === 'yes' && closed) { paving.push({ c: 'paving', o: flat(orient(pts, true)) }); continue; }
  if (closed) pts.push(pts[0]);
  if (pts.length < 2) continue;
  const lanes = parseInt(t.lanes, 10), oneway = t.oneway === 'yes' || t.junction === 'roundabout';
  let w = parseFloat(t.width) || spec[0];
  if (lanes) w = Math.max(3.5, lanes * 3.4 + 0.8);
  else if (oneway && spec[1] >= 4) w = 8;
  const label = spec[1] >= 1 && nameOf(t), limit = parseInt(t.maxspeed, 10);
  if (label && !nameId.has(label)) { nameId.set(label, roadNames.length); roadNames.push(label); }
  const crossing = t.footway === 'crossing' || t.path === 'crossing';
  roads.push({ l: crossing ? 6 : spec[1], w: crossing ? 3.6 : Math.min(w, 26), p: flat(pts), ...(oneway && { o: 1 }), ...(t.bridge && { b: 1 }), ...(label && { n: nameId.get(label) }), ...(limit > 0 && { s: limit }), ...(t.junction === 'roundabout' && { r: 1 }) });
  const nm = nameOf(t);
  if (nm && spec[1] >= 2) {
    const len = pts.length, mid = pts[len >> 1], cur = streetIndex.get(nm);
    if (!cur || len > cur.len) streetIndex.set(nm, { len, mid });
  }
}
const rails = load('rail').filter((e) => e.geometry).map((e) => flat(e.geometry.map(px)));

// ---------- Yashil hududlar, suv ----------
const AREA = {
  park: 'park', garden: 'park', forest: 'wood', wood: 'wood', scrub: 'grass', grass: 'grass', grassland: 'grass', meadow: 'grass',
  recreation_ground: 'grass', village_green: 'grass', orchard: 'wood', farmland: 'farm', farmyard: 'farm', vineyard: 'farm',
  pitch: 'pitch', track: 'track', cemetery: 'cemetery', water: 'water', swimming_pool: 'water', basin: 'water', reservoir: 'water',
  residential: 'residential', industrial: 'industrial', construction: 'industrial', railway: 'industrial', retail: 'residential', stadium: 'grass',
};
const areas = [...paving], water = [];
const WATER_W = { river: 26, canal: 9, ditch: 3.5, drain: 2.5, stream: 4 };
for (const el of [...ways('green'), ...relations.filter((r) => !r.tags?.building)]) {
  const t = el.tags;
  if (!t) continue;
  if (t.waterway && el.geometry && WATER_W[t.waterway] && !t.tunnel) { water.push({ w: parseFloat(t.width) || WATER_W[t.waterway], p: flat(cleanRing(el.geometry.map(px), 0.5)) }); continue; }
  const c = AREA[t.natural === 'water' ? 'water' : t.leisure] || AREA[t.natural] || AREA[t.landuse];
  if (!c) continue;
  const g = el.geometry;
  if (el.type === 'way' && (g?.length < 4 || g[0].lat !== g.at(-1).lat || g[0].lon !== g.at(-1).lon)) continue;
  for (const { outer, holes: hs } of polygons(el)) {
    const o = orient(cleanRing(outer), true);
    if (o.length < 3) continue;
    areas.push({ c, o: flat(o), ...(hs.length && { h: hs.map((r) => flat(orient(cleanRing(r), false))) }), ...(t.sport && { s: t.sport }) });
  }
}

// ---------- Daraxtlar: OSM'dagi 21 ta + taxminiy joylashtirish ----------
const CELL = 2, NX = 6700, NZ = 6400, occ = new Uint8Array(NX * NZ);
const ci = (x, z) => { const i = Math.floor(x / CELL + NX / 2), j = Math.floor(z / CELL + NZ / 2); return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i; };
function disc(x, z, r) {
  for (let a = -r; a <= r; a += CELL) for (let b = -r; b <= r; b += CELL) if (a * a + b * b <= r * r + 1) { const k = ci(x + a, z + b); if (k >= 0) occ[k] = 1; }
}
function scan(ring, cb, step = CELL) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  for (let z = z0; z <= z1; z += step) {
    const xs = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i], [xj, zj] = ring[j];
      if (zi > z !== zj > z) xs.push(((xj - xi) * (z - zi)) / (zj - zi) + xi);
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = xs[k]; x <= xs[k + 1]; x += step) cb(x, z);
  }
}
const walk = (p, step, cb) => {
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz) || 1;
    for (let s = 0; s < L; s += step) cb(p[i] + (dx * s) / L, p[i + 1] + (dz * s) / L, dx / L, dz / L);
  }
};
for (const r of rings) {
  scan(r, (x, z) => { const k = ci(x, z); if (k >= 0) occ[k] = 1; });
  walk(flat([...r, r[0]]), 2, (x, z) => disc(x, z, 1.5));
}
for (const r of roads) walk(r.p, 2, (x, z) => disc(x, z, r.w / 2 + 1));
for (const r of rails) walk(r, 2, (x, z) => disc(x, z, 4));
for (const r of water) walk(r.p, 2, (x, z) => disc(x, z, r.w / 2 + 1));
const pairs = (f) => Array.from({ length: f.length / 2 }, (_, i) => [f[2 * i], f[2 * i + 1]]);
for (const a of areas) if (/water|pitch|track|paving/.test(a.c)) scan(pairs(a.o), (x, z) => { const k = ci(x, z); if (k >= 0) occ[k] = 1; });

const trees = [];
const plant = (x, z, size, force) => {
  const k = ci(x, z);
  if (k < 0 || (occ[k] && !force)) return;
  disc(x, z, 2.5);
  trees.push([x, z, size]);
};
const points = load('points');
const osmTrees = points.filter((p) => p.tags?.natural === 'tree');
for (const p of osmTrees) plant(...px(p), 1, true);
for (const r of roads) if (r.l >= 3 && r.l <= 5) walk(r.p, 10, (x, z, dx, dz) => {
  for (const s of [-1, 1]) if (rnd() < 0.62) { const d = s * (r.w / 2 + 3.2 + rnd()); plant(x - dz * d, z + dx * d, 0.8 + rnd() * 0.5); }
});
for (const a of areas) {
  const density = { park: 0.45, wood: 0.6, cemetery: 0.12, grass: 0.06 }[a.c];
  if (density) scan(pairs(a.o), (x, z) => { if (rnd() < density) plant(x + rnd() * 5, z + rnd() * 5, 0.75 + rnd() * 0.6); }, 9);
}
rings.forEach((r, i) => {
  if (kinds[i] > 2 || rnd() > (kinds[i] === 0 ? 0.42 : 1)) return;
  for (let n = kinds[i] === 0 ? 1 : 4; n--;) {
    const v = r[Math.floor(rnd() * r.length)], a = rnd() * 6.283, d = 3.5 + rnd() * 7;
    plant(v[0] + Math.cos(a) * d, v[1] + Math.sin(a) * d, 0.45 + rnd() * 0.45);
  }
});

// ---------- Joy nomlari ----------
const PLACE_KIND = (t) =>
  t.place ? (/neighbourhood|quarter|suburb/.test(t.place) ? 'mahalla' : t.place === 'city' ? null : /county|state/.test(t.place) ? null : 'qishloq')
  : t.historic || /attraction|museum/.test(t.tourism) ? 'yodgorlik'
  : t.leisure === 'park' || t.tourism === 'theme_park' ? 'park'
  : /stadium|sports_centre/.test(t.leisure) ? 'sport'
  : t.amenity === 'place_of_worship' ? 'ibodat'
  : /university|college|school|kindergarten|library/.test(t.amenity) ? "ta'lim"
  : /hospital|clinic|pharmacy|doctors/.test(t.amenity) ? 'tibbiyot'
  : /hotel|hostel|motel|guest_house/.test(t.tourism) ? 'mehmonxona'
  : /restaurant|cafe|fast_food/.test(t.amenity) ? 'ovqatlanish'
  : /townhall|courthouse|police|post_office|bank|theatre|cinema|marketplace|bus_station/.test(t.amenity) ? 'muassasa' : null;
const seen = new Set(), places = [];
for (const p of points) {
  const nm = p.tags && nameOf(p.tags), k = nm && PLACE_KIND(p.tags), c = p.center || p;
  if (!k || c.lat == null) continue;
  const [x, z] = px(c), key = nm + Math.round(x / 200) + '/' + Math.round(z / 200);
  if (seen.has(key)) continue;
  seen.add(key);
  places.push([nm, k, Math.round(x), Math.round(z)]);
}
// Nomli binolar ham qidiruvda chiqsin
for (const [i, r] of Object.entries(info)) {
  if (!r.n || /^[\d/ A-ZА-Я]{1,6}$/.test(r.n)) continue;
  const p = rings[i], x = p.reduce((s, q) => s + q[0], 0) / p.length, z = p.reduce((s, q) => s + q[1], 0) / p.length;
  const key = r.n + Math.round(x / 200) + '/' + Math.round(z / 200);
  if (!seen.has(key)) { seen.add(key); places.push([r.n, kinds[i] === 6 ? 'ibodat' : 'bino', Math.round(x), Math.round(z)]); }
}
const streets = [...streetIndex].map(([n, { mid }]) => [n, Math.round(mid[0]), Math.round(mid[1])]);

const signalNodes = load('signals');
const at1 = (e) => px(e.center || e).map(round1);
const signals = signalNodes.filter((e) => e.tags.highway === 'traffic_signals').map(at1), cameras = signalNodes.filter((e) => e.tags.highway === 'speed_camera').map(at1);
const fuel = signalNodes.filter((e) => e.tags.amenity === 'fuel').map((e) => [nameOf(e.tags) || 'AYOQSH', ...at1(e)]);

// ---------- Yozish ----------
const n = counts.length, chunks = [];
const layout = {}; let off = 0;
const put = (name, arr) => { const b = Buffer.from(arr.buffer); layout[name] = [off, arr.length]; const pad = (4 - (b.length % 4)) % 4; chunks.push(b, Buffer.alloc(pad)); off += b.length + pad; };
put('ids', Float64Array.from(ids)); put('xy', Int16Array.from(xy)); put('counts', Uint16Array.from(counts)); put('heights', Uint16Array.from(heights));
put('kinds', Uint8Array.from(kinds)); put('levels', Uint8Array.from(levelsArr));
put('trees', Int16Array.from(trees.flatMap(([x, z, s]) => [Math.round(x * Q), Math.round(z * Q), Math.round(s * 100)])));
writeFileSync('public/data/city.bin', Buffer.concat(chunks));
writeFileSync('public/data/city.json', JSON.stringify({
  origin: [LAT0, LON0], scale: [KX, KZ], quant: Q, layout, info, holes, roads, rails, areas, water, places, streets, roadNames, signals, cameras, fuel,
  stats: { buildings: n, roads: roads.length, trees: trees.length, osmTrees: osmTrees.length, knownLevels: levelsArr.filter((l) => l & 128).length, roadKm: Math.round(roads.filter((r) => r.l <= 5).reduce((s, r) => { walk(r.p, 1e9, () => {}); for (let i = 0; i + 3 < r.p.length; i += 2) s += Math.hypot(r.p[i + 2] - r.p[i], r.p[i + 3] - r.p[i + 1]); return s; }, 0) / 1000) },
}));
const count = (a, f) => a.reduce((m, x) => ((m[f(x)] = (m[f(x)] || 0) + 1), m), {});
console.log({ n, roads: roads.length, trees: trees.length, streets: streets.length, places: places.length, kinds: count(kinds, (k) => k), areas: count(areas, (a) => a.c), maxXY: xy.reduce((m, v) => Math.max(m, Math.abs(v)), 0) });
console.log(rings.map((p, i) => [i, p, info[i]?.n]).filter(([i, , nm]) => kinds[i] === 6 || /vokzal|hokimligi|teatri/.test(nm || '')).map(([i, p, nm]) => `${i} ${nm} area=${Math.abs(signedArea(p)) | 0} n=${p.length} @${p[0].map(Math.round)}`).join('\n'));
console.log(load('roads').filter((e) => e.tags.bridge).map((e) => [e.tags.name, e.tags['bridge:name'], e.tags.highway, ...px(e.geometry[0]).map(Math.round)].join('|')).filter((s) => !s.startsWith('|')).join('; '));
