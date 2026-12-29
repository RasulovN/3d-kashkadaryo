import * as THREE from 'three';
import { buildPlayerCar, CARS, disposeCar, trafficGeometry } from './cars.js';
import { FLAG, sample, shownName } from '../online.js';

const cache = new Map();
/** Ekrandagi o'lchami masofaga bog'liq bo'lmagan yozuv. */
function sprite(c, k, lift = 0.5) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, depthTest: false, sizeAttenuation: false, toneMapped: false, fog: false }));
  s.scale.set(c.width * k, c.height * k, 1); s.center.y = lift; s.renderOrder = 20;
  return s;
}
function bubble(text) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), F = "500 32px 'Inter Variable', sans-serif", lines = [];
  g.font = F;
  for (const w of text.split(' ')) { const l = lines.at(-1); if (l !== undefined && g.measureText(l + ' ' + w).width < 460) lines[lines.length - 1] = l + ' ' + w; else lines.push(w); }
  if (lines.length > 3) { lines.length = 3; lines[2] += '…'; }
  const w = (c.width = Math.min(560, Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 48)), h = (c.height = lines.length * 42 + 26);
  g.font = F; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, w, h, 22); g.fill();
  g.fillStyle = '#0c0d0f'; g.textBaseline = 'middle'; lines.forEach((l, i) => g.fillText(l, 24, 35 + i * 42, w - 48));
  return sprite(c, 0.034 / 60, -0.75 * (60 / h));
}
function nameTag(text, color) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), F = "600 34px 'Inter Variable', sans-serif";
  g.font = F; const w = (c.width = Math.ceil(g.measureText(text).width) + 74); c.height = 60;
  g.font = F; g.fillStyle = 'rgba(12,13,15,.85)'; g.beginPath(); g.roundRect(0, 0, w, 60, 30); g.fill();
  g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(32, 30, 11, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(text, 54, 32);
  return sprite(c, 0.034 / 60);
}

const FULL = 4, NEAR = 55; // eng yaqin 4 ta mashina to'liq model bilan chiziladi
/** Boshqa haydovchilarning mashinalari: yaqindagilari o'yinchinikidek batafsil, uzoqdagilari yengil. */
export function createPeers(scene, net) {
  const live = new Map(), list = [], dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, side: THREE.DoubleSide }), lamp = new THREE.MeshBasicMaterial({ vertexColors: true });
  let envMap = null;
  const keyOf = (u) => [u.car, u.color, u.name, u.plate].join('|');
  const freeSprite = (s) => { s.material.map.dispose(); s.material.dispose(); };
  const envFull = (p) => { for (const m of p.full.envMaterials) { m.envMap = envMap; m.needsUpdate = true; } };
  const dropFull = (p) => { if (!p.full) return; scene.remove(p.full.root); disposeCar(p.full.root); p.full = null; };
  const hush = (p) => { if (p.talk) { p.root.remove(p.talk); freeSprite(p.talk); p.talk = null; } };
  const drop = (id, p) => { hush(p); dropFull(p); scene.remove(p.root); p.paint.dispose(); freeSprite(p.tag); live.delete(id); list.splice(list.indexOf(p), 1); };
  return {
    list,
    env(t) { envMap = dark.envMap = t; for (const p of list) { p.paint.envMap = t; if (p.full) envFull(p); } },
    say(id, text) { const p = live.get(id); if (!p) return; hush(p); p.talk = bubble(text); p.talk.position.y = p.tag.position.y; p.root.add(p.talk); p.quiet = performance.now() + 7000; },
    update(dt, night, eye) {
      lamp.color.setScalar(night > 0.25 ? 3.2 : 0.75);
      const now = performance.now(), others = net.others;
      for (const [id, p] of live) { const u = others.find((o) => o.id === id); if (!u?.buf?.length || p.key !== keyOf(u)) drop(id, p); }
      for (const u of others) {
        const s = sample(u, now);
        if (!s) continue;
        let p = live.get(u.id);
        if (!p) {
          const spec = CARS.find((c) => c.id === u.car) || CARS[0];
          if (!cache.has(spec.id)) cache.set(spec.id, trafficGeometry(spec));
          const g = cache.get(spec.id), root = new THREE.Group(), light = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ color: u.color, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide, envMap }), tag = nameTag(shownName(u), u.color);
          tag.position.y = spec.H + 0.85;
          light.add(new THREE.Mesh(g.paint, paint), new THREE.Mesh(g.dark, dark), new THREE.Mesh(g.lamps, lamp));
          root.add(light, tag); scene.add(root);
          p = { id: u.id, spec, plate: u.plate, root, light, paint, tag, full: null, talk: null, quiet: 0, roll: 0, pitch: 0, key: keyOf(u), name: shownName(u), color: u.color, on: true, wait: 0, x: s.x, z: s.z, a: s.yaw, v: s.v, vx: 0, vz: 0 };
          live.set(u.id, p); list.push(p);
        }
        if (dt > 0) {
          const k = 1 - Math.exp(-dt * 7), w = Math.atan2(Math.sin(s.yaw - p.a), Math.cos(s.yaw - p.a)) / dt, acc = (s.v - p.v) / dt;
          p.roll += (Math.max(-0.07, Math.min(0.07, w * s.v * 0.0068)) - p.roll) * k; p.pitch += (Math.max(-9, Math.min(5, acc)) * 0.0042 - p.pitch) * k;
        }
        Object.assign(p, { x: s.x, z: s.z, a: s.yaw, v: s.v, vx: Math.cos(s.yaw) * s.v, vz: Math.sin(s.yaw) * s.v, steer: s.steer, flags: s.flags });
        p.root.position.set(p.x, 0, p.z); p.light.rotation.y = -p.a;
        p.dist = Math.hypot(p.x - eye.x, eye.y - 1, p.z - eye.z);
        if (p.talk && now > p.quiet) hush(p);
      }
      const tick = now % 760 < 380, near = [...list].sort((a, b) => a.dist - b.dist);
      let built = false;
      near.forEach((p, i) => {
        if (p.full ? i >= FULL + 1 || p.dist > NEAR + 15 : i < FULL && p.dist < NEAR && !built) {
          if (p.full) dropFull(p);
          else { built = true; p.full = buildPlayerCar(p.spec, p.color, p.plate || '70 A 000 AA', false); scene.add(p.full.root); if (envMap) envFull(p); } // bir kadrda bittadan
        }
        p.light.visible = !p.full;
        if (!p.full) return;
        const f = p.flags, l = f & FLAG.left, r = f & FLAG.right;
        p.full.update({ x: p.x, z: p.z, yaw: p.a, roll: p.roll, pitch: p.pitch, steer: p.steer, speed: p.v }, dt, { head: f & FLAG.head, brake: f & FLAG.brake, rev: f & FLAG.reverse, blink: l ? -1 : r ? 1 : 0, hazard: l && r, tick });
      });
    },
  };
}
