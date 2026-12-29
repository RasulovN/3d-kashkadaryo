import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pairs } from './data.js';

const COUNT = 900;
const key = (p) => Math.round(p[0]) + ',' + Math.round(p[1]);

/** Asosiy ko'chalar bo'ylab dekorativ harakat (real vaqtdagi tirbandlik emas). */
export function buildTraffic(city, uniforms) {
  const roads = city.roads.filter((r) => r.l >= 2 && r.l <= 5).map((r) => {
    const p = pairs(r.p), cum = [0];
    for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    return { p, cum, len: cum.at(-1), w: r.w, one: r.o, l: r.l };
  }).filter((r) => r.len > 8);
  const ends = new Map();
  roads.forEach((r, i) => {
    for (const [pt, dir] of [[r.p[0], 1], [r.p.at(-1), -1]]) {
      if (r.one && dir < 0) continue;
      if (!ends.has(key(pt))) ends.set(key(pt), []);
      ends.get(key(pt)).push([i, dir]);
    }
  });
  // Yo'l tanlanish ehtimoli: uzunlik x daraja
  const weights = []; let total = 0;
  for (const r of roads) weights.push((total += r.len * [0, 0, 0.12, 1, 2.2, 2.2][r.l]));
  const spawn = (car) => {
    const t = Math.random() * total;
    let lo = 0, hi = weights.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; weights[m] < t ? (lo = m + 1) : (hi = m); }
    const r = roads[lo];
    Object.assign(car, { r: lo, dir: r.one || Math.random() < 0.5 ? 1 : -1, s: Math.random() * r.len, side: Math.random(), v: 7 + Math.random() * 5 + r.l * 1.2 });
  };

  const strip = (g) => { g.deleteAttribute('uv'); return g; };
  const body = mergeGeometries([strip(new THREE.BoxGeometry(4.3, 0.75, 1.75).translate(0, 0.68, 0)), strip(new THREE.BoxGeometry(2.2, 0.62, 1.5).translate(-0.2, 1.34, 0))]);
  const mesh = new THREE.InstancedMesh(body, new THREE.MeshLambertMaterial(), COUNT);
  const lampColor = [], lampParts = [];
  for (const [x, z, hex] of [[2.2, 0.6, [4, 3.6, 2.8]], [2.2, -0.6, [4, 3.6, 2.8]], [-2.2, 0.6, [2.6, 0.12, 0.05]], [-2.2, -0.6, [2.6, 0.12, 0.05]]]) {
    const g = strip(new THREE.BoxGeometry(0.18, 0.3, 0.42).translate(x, 0.75, z));
    for (let i = 0; i < g.attributes.position.count; i++) lampColor.push(...hex);
    lampParts.push(g);
  }
  const lampGeo = mergeGeometries(lampParts);
  lampGeo.setAttribute('color', new THREE.Float32BufferAttribute(lampColor, 3));
  const lamps = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), COUNT);
  lamps.instanceMatrix = mesh.instanceMatrix;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = lamps.frustumCulled = false;

  // Oq va kumushrang mashinalar ko'pchilikni tashkil qiladi
  const palette = ['#f2f2ee', '#f2f2ee', '#f2f2ee', '#f2f2ee', '#c9ccce', '#8c9094', '#24262a', '#24262a', '#7a1f1f', '#28466b'];
  const cars = Array.from({ length: COUNT }, (_, i) => {
    mesh.setColorAt(i, new THREE.Color(palette[Math.floor(Math.random() * palette.length)]));
    const car = {}; spawn(car); return car;
  });

  const e = mesh.instanceMatrix.array;
  function update(dt) {
    lamps.visible = uniforms.uNight.value > 0.25;
    cars.forEach((car, i) => {
      let r = roads[car.r];
      car.s += car.dir * car.v * dt;
      if (car.s < 0 || car.s > r.len) {
        const here = car.dir > 0 ? r.p.at(-1) : r.p[0], next = (ends.get(key(here)) || []).filter(([k]) => k !== car.r);
        if (!next.length) spawn(car);
        else {
          const [k, dir] = next[Math.floor(Math.random() * next.length)];
          car.r = k; car.dir = dir; car.s = dir > 0 ? 0.01 : roads[k].len - 0.01;
        }
        r = roads[car.r];
      }
      let k = 1;
      while (k < r.cum.length - 1 && r.cum[k] < car.s) k++;
      const a = r.p[k - 1], b = r.p[k], L = r.cum[k] - r.cum[k - 1] || 1, t = (car.s - r.cum[k - 1]) / L;
      const dx = ((b[0] - a[0]) / L) * car.dir, dz = ((b[1] - a[1]) / L) * car.dir;
      // O'ng tomonlama harakat: o'ng = (-dz, dx)
      const off = r.one ? (car.side < 0.5 ? -1 : 1) * r.w * 0.23 : r.w * (r.w > 9 && car.side < 0.5 ? 0.38 : r.w > 9 ? 0.13 : 0.24);
      const o = i * 16;
      e[o] = dx; e[o + 1] = 0; e[o + 2] = dz; e[o + 4] = 0; e[o + 5] = 1; e[o + 6] = 0; e[o + 8] = -dz; e[o + 9] = 0; e[o + 10] = dx;
      e[o + 12] = a[0] + (b[0] - a[0]) * t - dz * off; e[o + 13] = 0; e[o + 14] = a[1] + (b[1] - a[1]) * t + dx * off; e[o + 15] = 1;
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  const group = new THREE.Group();
  group.add(mesh, lamps);
  group.userData.update = update;
  update(0);
  return group;
}
