import * as THREE from 'three';
import { CARS, trafficGeometry } from './cars.js';
import { shownName } from '../online.js';

const cache = new Map();
function nameTag(text, color) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), F = "600 34px 'Inter Variable', sans-serif";
  g.font = F; const w = (c.width = Math.ceil(g.measureText(text).width) + 74); c.height = 60;
  g.font = F; g.fillStyle = 'rgba(12,13,15,.85)'; g.beginPath(); g.roundRect(0, 0, w, 60, 30); g.fill();
  g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(32, 30, 11, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(text, 54, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, depthTest: false, sizeAttenuation: false, toneMapped: false, fog: false }));
  s.scale.set((w / 60) * 0.034, 0.034, 1); s.renderOrder = 20;
  return s;
}

/** Boshqa haydovchilarning mashinalari. Tarmoqdan sekundiga 10 ta nuqta keladi, orasi silliqlanadi. */
export function createPeers(scene, net) {
  const live = new Map(), list = [], dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, side: THREE.DoubleSide }), lamp = new THREE.MeshBasicMaterial({ vertexColors: true });
  let envMap = null;
  const drop = (id, p) => { scene.remove(p.root); p.paint.dispose(); p.tag.material.map.dispose(); p.tag.material.dispose(); live.delete(id); list.splice(list.indexOf(p), 1); };
  return {
    list,
    env(t) { envMap = dark.envMap = t; for (const p of list) p.paint.envMap = t; },
    update(dt, night) {
      lamp.color.setScalar(night > 0.25 ? 3.2 : 0.75);
      const others = net.others;
      for (const [id, p] of live) { const u = others.find((o) => o.id === id); if (!u?.pos || p.key !== u.car + u.color + u.name) drop(id, p); }
      for (const u of others) {
        if (!u.pos) continue;
        let p = live.get(u.id);
        if (!p) {
          const spec = CARS.find((c) => c.id === u.car) || CARS[0];
          if (!cache.has(spec.id)) cache.set(spec.id, trafficGeometry(spec));
          const g = cache.get(spec.id), root = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ color: u.color, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide, envMap }), tag = nameTag(shownName(u), u.color);
          tag.position.y = spec.H + 0.85;
          root.add(new THREE.Mesh(g.paint, paint), new THREE.Mesh(g.dark, dark), new THREE.Mesh(g.lamps, lamp), tag);
          scene.add(root);
          p = { root, paint, tag, key: u.car + u.color + u.name, name: shownName(u), color: u.color, on: true, x: u.pos[0], z: u.pos[1], a: u.pos[2], v: 0, wait: 0 };
          live.set(u.id, p); list.push(p);
        }
        const [x, z, yaw, v] = u.pos, ahead = Math.min(0.3, (performance.now() - u.at) / 1000 + 0.05), tx = x + Math.cos(yaw) * v * ahead, tz = z + Math.sin(yaw) * v * ahead;
        const k = Math.hypot(tx - p.x, tz - p.z) > 25 ? 1 : 1 - Math.exp(-dt * 9);
        p.x += (tx - p.x) * k; p.z += (tz - p.z) * k; p.a += Math.atan2(Math.sin(yaw - p.a), Math.cos(yaw - p.a)) * k; p.v = v;
        p.root.position.set(p.x, 0, p.z); p.root.rotation.y = -p.a;
      }
    },
  };
}
