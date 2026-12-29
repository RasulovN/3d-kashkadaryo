import * as THREE from 'three';
import { CARS, trafficGeometry } from './cars.js';

const N = 44, TYPES = ['cobalt', 'gentra', 'tracker', 'damas'], PAINT = ['#f1f1ed', '#f1f1ed', '#f1f1ed', '#f1f1ed', '#c3c6c8', '#7d8286', '#1c1e21', '#7d1a20', '#27466e'];

/** O'yinchi atrofidagi mashinalar: o'ng qatorda yuradi, masofa saqlaydi, qizilda to'xtaydi. */
export function createTraffic(world, uniforms) {
  const group = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.2, side: THREE.DoubleSide }), dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, side: THREE.DoubleSide }), glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const kinds = TYPES.map((id) => {
    const spec = CARS.find((c) => c.id === id), g = trafficGeometry(spec), per = Math.ceil(N / TYPES.length), meshes = [[g.paint, paint], [g.dark, dark], [g.lamps, glow]].map(([geo, m]) => new THREE.InstancedMesh(geo, m, per));
    for (const m of meshes) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
    meshes[1].instanceMatrix = meshes[2].instanceMatrix = meshes[0].instanceMatrix;
    return { spec, meshes };
  });
  const color = new THREE.Color(), cars = Array.from({ length: N }, (_, i) => ({ i, kind: kinds[i % TYPES.length], slot: Math.floor(i / TYPES.length), on: false, wait: 0 }));
  const paintCar = (c) => { c.kind.meshes[0].setColorAt(c.slot, color.set(PAINT[Math.floor(Math.random() * PAINT.length)])); c.kind.meshes[0].instanceColor.needsUpdate = true; };
  cars.forEach(paintCar);

  const lane = (e, c) => (e.r.one ? (e.r.w > 7 ? (c.i % 2 ? 0.24 : -0.24) * e.r.w : 0) : e.r.w * (e.r.w > 10 ? (c.i % 2 ? 0.36 : 0.14) : 0.24));
  const aim = (c) => { const e = c.e, a = world.nodes[e.from], o = lane(e, c); return [a.x + e.dx * c.s - e.dz * o, a.z + e.dz * c.s + e.dx * o]; };
  function spawn(c, px, pz, far) {
    const list = [...world.around(px, pz, 330)].filter((s) => s.r.l >= 2 && s.len > 4);
    for (let k = 0; k < 14 && list.length; k++) {
      const s = list[Math.floor(Math.random() * list.length)];
      if (s.r.l === 2 && Math.random() < 0.72) continue; // asosiy ko'chalarda ko'proq
      const out = world.nodes[s.na].out.find((e) => e.to === s.nb), back = world.nodes[s.nb].out.find((e) => e.to === s.na), e = back && Math.random() < 0.5 ? back : out;
      if (!e) continue;
      Object.assign(c, { e, s: Math.random() * e.len, v: 6, wait: 0, k: 0.8 + Math.random() * 0.25 });
      const [x, z] = aim(c), d = Math.hypot(x - px, z - pz);
      if (d < (far ? 170 : 35) || d > 380 || cars.some((o) => o !== c && o.on && Math.hypot(o.x - x, o.z - z) < 11)) continue;
      Object.assign(c, { x, z, a: Math.atan2(e.dz, e.dx), on: true });
      return;
    }
    c.on = false;
  }
  function next(c) {
    const e = c.e, opts = world.nodes[e.to].out.filter((o) => o.to !== e.from && o.r.l >= 2);
    if (!opts.length) return null;
    const w = opts.map((o) => Math.pow(Math.max(0.05, 1.1 + o.dx * e.dx + o.dz * e.dz), 1.5) * (o.r.l + 0.5));
    let t = Math.random() * w.reduce((a, b) => a + b, 0);
    return opts[w.findIndex((v) => (t -= v) <= 0)] || opts[0];
  }

  return {
    group, cars, density: 1,
    update(dt, player, time, parked, eye, others = []) {
      glow.color.setScalar(uniforms.uNight.value > 0.25 ? 3.2 : 0.75);
      for (const c of cars) {
        if (c.i >= N * this.density) { c.on = false; continue; }
        if (!c.on || Math.hypot(c.x - player.x, c.z - player.z) > 420) { spawn(c, player.x, player.z, this.ready); if (!c.on) continue; }
        c.nx ??= null;
        const fx = Math.cos(c.a), fz = Math.sin(c.a), e = c.e;
        c.next ||= next(c);
        let want = Math.min(e.r.limit / 3.6, 15) * c.k;
        if (c.next) { const bend = e.dx * c.next.dx + e.dz * c.next.dz; if (bend < 0.85 && e.len - c.s < 18) want = Math.min(want, 4.5 + Math.max(0, bend) * 4); }
        const block = (x, z, extra) => { const dx = x - c.x, dz = z - c.z, al = dx * fx + dz * fz; if (al > 0 && al < 30 && Math.abs(-dx * fz + dz * fx) < 1.75) want = Math.min(want, Math.max(0, (al - 5.6 - extra) * 0.75)); };
        for (const o of cars) if (o !== c && o.on) block(o.x, o.z, 0);
        if (!parked) block(player.x, player.z, 3);
        for (const o of others) block(o.x, o.z, 3);
        for (const p of world.stops) {
          if (p.dx * fx + p.dz * fz < 0.75) continue;
          const dx = p.x - c.x, dz = p.z - c.z, al = dx * p.dx + dz * p.dz - 2.6;
          if (al > -1.5 && al < 34 && Math.abs(-dx * p.dz + dz * p.dx) < p.w * 0.6 + 1 && world.signal(p, time)) { if (al > (c.v * c.v) / 9 - 2) want = Math.min(want, Math.max(0, al * 0.55)); }
        }
        if (c.wait > 0) { c.wait -= dt; want = 0; }
        c.v += Math.max(-7.5 * dt, Math.min(2.4 * dt, want - c.v));
        c.stuck = c.v < 0.3 ? (c.stuck || 0) + dt : 0;
        if (c.stuck > 26 && Math.hypot(c.x - player.x, c.z - player.z) > 90) { c.on = false; c.stuck = 0; }
        c.s += c.v * dt;
        while (c.s > c.e.len) { const n = c.next || next(c); if (!n) { c.on = false; break; } c.s -= c.e.len; c.e = n; c.next = null; }
        if (!c.on) continue;
        const [tx, tz] = aim(c), k = 1 - Math.exp(-dt * 5), mx = (tx - c.x) * k, mz = (tz - c.z) * k;
        c.x += mx; c.z += mz;
        if (c.v > 0.4) { const want2 = Math.hypot(mx, mz) > 1e-3 ? Math.atan2(mz, mx) : c.a, da = Math.atan2(Math.sin(want2 - c.a), Math.cos(want2 - c.a)); c.a += Math.max(-2.4 * dt, Math.min(2.4 * dt, da)); }
      }
      this.ready = true;
      for (const c of cars) {
        const m = c.kind.meshes[0].instanceMatrix.array, o = c.slot * 16, cs = Math.cos(c.a || 0), sn = Math.sin(c.a || 0), k = c.on && !(parked && Math.hypot(c.x - player.x, c.z - player.z) < 16) && Math.hypot(c.x - eye.x, c.z - eye.z) > (eye.y < 4 ? 3.3 : 0) ? 1 : 0; // garajda mashinani to'smasin
        m[o] = cs * k; m[o + 1] = 0; m[o + 2] = sn * k; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = k; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = -sn * k; m[o + 9] = 0; m[o + 10] = cs * k; m[o + 11] = 0;
        m[o + 12] = c.x || 0; m[o + 13] = 0; m[o + 14] = c.z || 0; m[o + 15] = 1;
      }
      for (const k of kinds) k.meshes[0].instanceMatrix.needsUpdate = true;
    },
    reset() { this.ready = false; for (const c of cars) c.on = false; },
    env(t) { paint.envMap = dark.envMap = t; },
  };
}
