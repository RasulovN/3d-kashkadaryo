import * as THREE from 'three';
import { LAYER, surfaced } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Kurant, haykal va Amir Temur ko'prigi. Joylashuvi OSM'dan, shakli Wikimedia Commons'dagi
// fotosuratlarga qarab chizilgan; o'lchamlari taxminiy (rasmiy chizma topilmadi).
const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
const GRANITE = surfaced(mat('#6b2a26', { roughness: 0.4 }), LAYER.asphalt, 1.1, 0.12, 0.7), STONE = surfaced(mat('#8d8478'), LAYER.paving, 1.6), LATTICE = mat('#3a332c');
const BRONZE = surfaced(mat('#6a4526', { roughness: 0.5, metalness: 0.5 }), LAYER.plaster, 0.9, 0.5), WHITE = surfaced(mat('#ece9e2'), LAYER.plaster, 2.4, 0.6), BRICK = surfaced(mat('#b39a78'), LAYER.brick, 1.2), BRICK_D = surfaced(mat('#a08863'), LAYER.brick, 1.2), BLUE = surfaced(mat('#2a6fa8', { roughness: 0.35 }), LAYER.paving, 1.2, 0.6), DARK = mat('#23282c');

const mesh = (geo, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};
const box = (w, h, d, material, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);

/** Burchaklari kesilgan kvadrat ustun: pastda a, tepada b yarim kenglik. */
function prism(a, b, y0, y1, material, cut = 0.24) {
  const oct = (h) => [[1, -1 + cut], [1, 1 - cut], [1 - cut, 1], [-1 + cut, 1], [-1, 1 - cut], [-1, -1 + cut], [-1 + cut, -1], [1 - cut, -1]].map(([x, z]) => [x * h, z * h]);
  const lo = oct(a), hi = oct(b), pos = [];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, A = [lo[i][0], y0, lo[i][1]], B = [lo[j][0], y0, lo[j][1]], C = [hi[j][0], y1, hi[j][1]], D = [hi[i][0], y1, hi[i][1]];
    pos.push(...A, ...D, ...C, ...A, ...C, ...B, 0, y1, 0, ...C, ...D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return mesh(g, material);
}

function dialTexture() {
  const c = document.createElement('canvas'), S = (c.width = c.height = 512), g = c.getContext('2d');
  g.fillStyle = '#f7f3e6'; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#3b3630'; g.lineWidth = 10; g.strokeRect(12, 12, S - 24, S - 24);
  g.translate(S / 2, S / 2);
  g.fillStyle = '#1b1917'; g.font = '700 58px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 60; i++) {
    g.save(); g.rotate((i * Math.PI) / 30);
    if (i % 15) g.fillRect(i % 5 ? -2 : -6, -218, i % 5 ? 4 : 12, i % 5 ? 14 : 44);
    g.restore();
  }
  ['XII', 'III', 'VI', 'IX'].forEach((t, i) => g.fillText(t, Math.sin((i * Math.PI) / 2) * 188, -Math.cos((i * Math.PI) / 2) * 192));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export const KURANT = { x: -157.1, z: 1299.7 };
export function buildKurant() {
  const g = new THREE.Group(), MARBLE = surfaced(mat('#e6e2d9', { roughness: 0.6, emissive: '#ffdca0', emissiveIntensity: 0 }), LAYER.paving, 3.2, 0.5, 0.25); // tunda projektor yoritadi
  const led = mat('#d8c48c', { emissive: '#ffb01f', emissiveIntensity: 0 }), dial = new THREE.MeshStandardMaterial({ map: dialTexture(), roughness: 0.5, emissive: '#ffe9b8', emissiveIntensity: 0 });
  dial.emissiveMap = dial.map;
  g.add(mesh(new THREE.CylinderGeometry(7.5, 8, 0.5, 40), STONE, 0, 0.25), mesh(new THREE.CylinderGeometry(5.6, 6, 0.6, 32), GRANITE, 0, 0.8));
  g.add(prism(3.2, 3.05, 1.1, 7.6, MARBLE), prism(3.45, 3.6, 7.6, 8.5, MARBLE), prism(3.1, 2.3, 8.5, 9.3, MARBLE), prism(2.05, 1.95, 9.3, 23.4, MARBLE));
  g.add(prism(1.99, 1.99, 22.5, 23.2, LATTICE), prism(2.0, 2.55, 23.4, 25, MARBLE), prism(2.45, 2.45, 25, 29.2, MARBLE), prism(2.5, 2.85, 29.2, 30.4, MARBLE));
  for (const [r, y] of [[3.64, 8.4], [3.5, 7.7], [2.6, 25], [2.9, 30.3]]) g.add(prism(r, r, y, y + 0.12, led));
  g.add(mesh(new THREE.CylinderGeometry(0.07, 0.12, 9, 8), DARK, 0, 34.8));
  const hands = [], handMat = mat('#15120f', { roughness: 0.4 });
  const hand = (w, l, z) => { const o = mesh(new THREE.BoxGeometry(w, l, 0.06).translate(0, l * 0.42, 0), handMat, 0, 27.1, z); o.castShadow = false; return o; };
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group();
    f.rotation.y = (i * Math.PI) / 2;
    // poydevordagi panjarali darcha va ustundagi uzun panjara
    f.add(box(2.3, 5, 0.12, BRICK_D, 0, 4.2, 3.12), box(1.3, 4.3, 0.16, LATTICE, 0, 3.9, 3.14), box(0.95, 13, 0.14, LATTICE, 0, 16, 2.0));
    for (const s of [-1, 1]) f.add(box(0.1, 4.4, 0.1, led, s * 0.78, 3.95, 3.24), box(0.1, 13.2, 0.1, led, s * 0.55, 16, 2.08), box(0.1, 3.6, 0.1, led, s * 1.72, 27.1, 2.5));
    f.add(box(1.66, 0.1, 0.1, led, 0, 6.15, 3.24), box(3.5, 0.1, 0.1, led, 0, 28.9, 2.5), box(3.5, 0.1, 0.1, led, 0, 25.3, 2.5));
    const face = mesh(new THREE.PlaneGeometry(3.3, 3.3), dial, 0, 27.1, 2.47);
    const h = hand(0.17, 1.0, 2.53), m = hand(0.11, 1.5, 2.58);
    hands.push([h, m]);
    f.add(face, h, m);
    g.add(f);
  }
  g.position.set(KURANT.x, 0, KURANT.z);
  g.rotation.y = -0.13; // Islom Karimov ko'chasi yo'nalishi
  g.userData.setTime = (hour, night = 0) => {
    for (const [h, m] of hands) { h.rotation.z = (-hour / 12) * 2 * Math.PI; m.rotation.z = -hour * 2 * Math.PI; }
    led.emissiveIntensity = night * 1.5;
    dial.emissiveIntensity = night * 0.55;
    MARBLE.emissiveIntensity = night * 0.13;
  };
  return g;
}

export const STATUE = { x: -363.1, z: 1108.4 };
export function buildStatue() {
  const g = new THREE.Group();
  [[9, 0.35], [7.6, 0.7], [6.2, 1.05], [4.8, 1.4]].forEach(([w, y]) => g.add(box(w, 0.36, w, GRANITE, 0, y - 0.17, 0)));
  g.add(mesh(new THREE.CylinderGeometry(1.75, 1.85, 1.6, 28), GRANITE, 0, 2.2), mesh(new THREE.CylinderGeometry(1.35, 1.42, 3.4, 28), GRANITE, 0, 4.7), mesh(new THREE.CylinderGeometry(1.65, 1.5, 0.35, 28), GRANITE, 0, 6.55));
  // Kostyumdagi tik turgan qomat
  const man = new THREE.Group(), cyl = (a, b, h, x, y, z, rz = 0, sz = 1) => { const m = mesh(new THREE.CylinderGeometry(a, b, h, 16), BRONZE, x, y, z); m.rotation.z = rz; m.scale.z = sz; return m; };
  for (const s of [-1, 1]) {
    man.add(cyl(0.3, 0.24, 2.3, s * 0.3, 1.3, 0), mesh(new THREE.BoxGeometry(0.4, 0.2, 0.75), BRONZE, s * 0.32, 0.1, 0.14));
    man.add(cyl(0.21, 0.18, 1.25, s * 0.88, 3.55, 0, s * 0.1), cyl(0.18, 0.14, 1.1, s * 0.95, 2.5, 0.08), mesh(new THREE.SphereGeometry(0.17, 12, 10), BRONZE, s * 0.95, 1.86, 0.12));
    const lapel = box(0.1, 1.1, 0.05, BRONZE, s * 0.17, 3.65, 0.47); lapel.rotation.z = s * -0.24; man.add(lapel);
  }
  man.add(cyl(0.72, 0.68, 1.9, 0, 3.2, 0, 0, 0.6), mesh(new THREE.SphereGeometry(0.78, 20, 12).scale(1, 0.42, 0.62), BRONZE, 0, 4.12, 0), cyl(0.2, 0.24, 0.4, 0, 4.5, 0));
  man.add(mesh(new THREE.SphereGeometry(0.36, 20, 16).scale(0.9, 1.2, 1), BRONZE, 0, 4.95, 0.03));
  man.position.y = 6.7;
  g.add(man);
  // Orqadagi oq binoning ravoqli markaziy devori
  const wall = new THREE.Group(), s = new THREE.Shape([new THREE.Vector2(-16, 0), new THREE.Vector2(16, 0), new THREE.Vector2(16, 22), new THREE.Vector2(-16, 22)]), arch = new THREE.Path();
  arch.moveTo(-10.5, 0); arch.lineTo(-10.5, 13.5); arch.quadraticCurveTo(0, 20.5, 10.5, 13.5); arch.lineTo(10.5, 0); arch.closePath();
  s.holes.push(arch);
  wall.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false, curveSegments: 20 }), WHITE), box(22, 20, 0.3, WHITE, 0, 10, 0.2), box(33.4, 0.7, 2.4, WHITE, 0, 22.3, 0.8));
  wall.position.set(5.6, 0, -40.6);
  g.add(wall);
  g.position.set(STATUE.x, 0, STATUE.z);
  g.rotation.y = -0.141; // orqadagi bino o'qi bo'yicha, janubga qaragan
  return g;
}

export const BRIDGE = { a: [1112.9, -4017.5], b: [1074.4, -4127.7], w: 8.2 };
export function buildTemurBridge() {
  const { a, b, w } = BRIDGE, L = Math.hypot(b[0] - a[0], b[1] - a[1]), g = new THREE.Group(), H = 3.7, ramp = 13;
  // x: janubdan shimolga. Atrof tekis model bo'lgani uchun ko'prik ikki uchida pasayadi.
  const top = (x) => 0.15 + H * THREE.MathUtils.smoothstep(Math.min(x, L - x), 0, ramp);
  const s = new THREE.Shape(), n = 11, span = (L - 2 * ramp) / n, half = span * 0.33;
  s.moveTo(0, 0);
  for (let i = 0; i < n; i++) {
    const c = ramp + (i + 0.5) * span;
    s.lineTo(c - half, 0); s.lineTo(c - half, 1.2); s.quadraticCurveTo(c - half * 0.75, 2.25, c, 2.95); s.quadraticCurveTo(c + half * 0.75, 2.25, c + half, 1.2); s.lineTo(c + half, 0);
  }
  s.lineTo(L, 0);
  for (let i = 40; i >= 0; i--) s.lineTo((L * i) / 40, top((L * i) / 40));
  g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -w / 2), BRICK));
  const rail = [], posts = [], globes = [], piers = [], poles = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i <= n; i++) piers.push(new THREE.CylinderGeometry(1.15, 1.3, H + 0.1, 14).translate(ramp + i * span, (H + 0.1) / 2, side * (w / 2 + 0.1)));
    const N = 46;
    for (let i = 0; i < N; i++) {
      const x0 = (L * i) / N, x1 = (L * (i + 1)) / N, y0 = top(x0), y1 = top(x1), ang = Math.atan2(y1 - y0, x1 - x0), z = side * (w / 2 - 0.12);
      for (const [h, y, t] of [[0.14, 1.02, 0.26], [0.12, 0.2, 0.2], [0.5, 0.6, 0.06]]) rail.push(new THREE.BoxGeometry(x1 - x0, h, t).rotateZ(ang).translate((x0 + x1) / 2, (y0 + y1) / 2 + y, z));
      posts.push(new THREE.BoxGeometry(0.3, 1.25, 0.32).translate(x0, y0 + 0.62, z));
      if (i % 5 === 2) { poles.push(new THREE.CylinderGeometry(0.05, 0.08, 3, 6).translate(x0, y0 + 2.4, z)); globes.push(new THREE.SphereGeometry(0.24, 10, 8).translate(x0, y0 + 4.05, z)); }
    }
  }
  g.add(mesh(mergeGeometries(piers), BRICK_D), mesh(mergeGeometries([...rail, ...posts]), WHITE), mesh(mergeGeometries(poles), DARK), mesh(mergeGeometries(globes), mat('#fff6e0', { emissive: '#fff0cc', emissiveIntensity: 0.35 })));
  // Shimoliy uchidagi gumbazli darvoza
  const gate = new THREE.Group(), face = new THREE.Shape([new THREE.Vector2(-5.6, 0), new THREE.Vector2(5.6, 0), new THREE.Vector2(5.6, 10), new THREE.Vector2(-5.6, 10)]), door = new THREE.Path();
  door.moveTo(-3.3, 0); door.lineTo(-3.3, 4.6); door.quadraticCurveTo(-3, 6.6, 0, 8); door.quadraticCurveTo(3, 6.6, 3.3, 4.6); door.lineTo(3.3, 0); door.closePath();
  face.holes.push(door);
  gate.add(mesh(new THREE.ExtrudeGeometry(face, { depth: 9, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -4.5), BRICK), mesh(new THREE.CylinderGeometry(3.9, 4.1, 1.4, 28), BRICK_D, 0, 10.6));
  gate.add(mesh(new THREE.SphereGeometry(4, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1), BLUE, 0, 11.2), mesh(new THREE.ConeGeometry(0.16, 1.6, 8), mat('#d8b04a', { metalness: 0.6, roughness: 0.35 }), 0, 15.7));
  gate.rotation.y = Math.PI / 2;
  gate.position.x = L + 5;
  g.add(gate);
  g.position.set(a[0], 0, a[1]);
  g.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  return g;
}
