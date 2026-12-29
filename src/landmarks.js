import * as THREE from 'three';
import { LAYER, surfaced } from './textures.js';
import { buildKurant, buildStatue, buildTemurBridge } from './monuments.js';

// OSM faqat asos konturini beradi. Gumbaz, peshtoq va minoralar shu kontur
// ustiga qo'lda qo'yilgan stilizatsiya; o'lchamlari taxminiy.
const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const BRICK = surfaced(mat('#c59b68'), LAYER.brick, 1.3), BRICK_D = surfaced(mat('#a97f50'), LAYER.brick, 1.3), TILE = surfaced(mat('#1f8f9c', { roughness: 0.32, metalness: 0.08, side: THREE.DoubleSide }), LAYER.paving, 1.4, 0.6), TILE_D = surfaced(mat('#1d4f8a', { roughness: 0.4 }), LAYER.paving, 0.9, 0.6), NICHE = surfaced(mat('#5d452c'), LAYER.brick, 1.3);

function mesh(geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** Uchi sal ko'tarilgan Sharqona gumbaz. */
function dome(r, material, squash = 1) {
  const pts = [];
  for (let i = 0; i <= 20; i++) {
    const t = (i / 20) * (Math.PI / 2), bulge = 1 + 0.05 * Math.sin(t * 2);
    pts.push(new THREE.Vector2(Math.max(0.001, Math.cos(t) * r * bulge), (Math.sin(t) * r + Math.pow(i / 20, 6) * r * 0.16) * squash));
  }
  return mesh(new THREE.LatheGeometry(pts, 36), material, 0, 0, 0);
}
/** Peshtoq: ravoqli to'g'ri burchakli portal, old tomoni +z. */
function portal(w, h, d, tiled) {
  const g = new THREE.Group(), s = new THREE.Shape(), a = w * 0.31, spring = h * 0.5;
  s.moveTo(-w / 2, 0); s.lineTo(-a, 0); s.lineTo(-a, spring);
  s.quadraticCurveTo(-a, h * 0.72, 0, h * 0.83); s.quadraticCurveTo(a, h * 0.72, a, spring);
  s.lineTo(a, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 }), BRICK, 0, 0, -d / 2));
  g.add(mesh(new THREE.BoxGeometry(w * 0.98, h * 0.98, 0.4), NICHE, 0, h * 0.49, -d / 2));
  if (tiled) {
    g.add(mesh(new THREE.BoxGeometry(w * 0.96, h * 0.07, 0.25), TILE_D, 0, h * 0.92, d / 2));
    for (const x of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(w * 0.05, h * 0.86, 0.25), TILE, x * w * 0.42, h * 0.45, d / 2));
  }
  return g;
}
function domed(r, drum, material, base, segments = 24) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(r * 0.97, r * 1.02, drum, segments), BRICK, 0, base + drum / 2, 0));
  const d = dome(r, material); d.position.y = base + drum; g.add(d);
  return g;
}
const at = (g, x, z, rot = 0) => { g.position.x = x; g.position.z = z; g.rotation.y = rot; return g; };

function kokGumbaz() {
  // G'arbiy (qibla) qanot, peshtoq hovliga — sharqqa qaragan
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(17, 12, 14), BRICK, 0, 6, 0));
  g.add(mesh(new THREE.CylinderGeometry(6.9, 7.6, 2.4, 8), BRICK_D, 0, 13.2, 0));
  const drum = mesh(new THREE.CylinderGeometry(6.2, 6.2, 3.4, 36), BRICK, 0, 16, 0); g.add(drum);
  g.add(mesh(new THREE.CylinderGeometry(6.3, 6.3, 0.9, 36), TILE_D, 0, 16.9, 0));
  const d = dome(6.5, TILE); d.position.y = 17.7; g.add(d);
  g.add(mesh(new THREE.ConeGeometry(0.22, 2.2, 8), mat('#d8b04a', { metalness: 0.6, roughness: 0.35 }), 0, 26, 0));
  const p = portal(13, 16.5, 4, true); p.position.z = 8; g.add(p);
  return at(g, -506, -1518, Math.PI / 2 + 0.278);
}

/** To'rtburchak madrasa: 0-1 tomonda peshtoq, burchaklarda guldastalar. */
function madrasa(ring, wallH, size) {
  const g = new THREE.Group(), cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const [a, b] = ring, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
  g.add(at(portal(size, wallH * 1.75, 3.2, true), mx, mz, Math.atan2(nx, nz)));
  if (ring.length === 4) for (const p of ring) {
    const x = p[0] + (cx - p[0]) * 0.03, z = p[1] + (cz - p[1]) * 0.03;
    g.add(mesh(new THREE.CylinderGeometry(0.95, 1.25, wallH + 2.2, 14), BRICK_D, x, (wallH + 2.2) / 2, z));
    const d = dome(1.05, BRICK); d.position.set(x, wallH + 2.2, z); g.add(d);
  }
  for (const p of ring.slice(0, 4)) g.add(at(domed(2.1, 0.8, BRICK, wallH + 0.4), p[0] + (cx - p[0]) * 0.25, p[1] + (cz - p[1]) * 0.25));
  return g;
}

export function buildLandmarks(city) {
  const group = new THREE.Group(), kurant = buildKurant();
  group.add(kurant, buildStatue(), buildTemurBridge());
  group.userData.setTime = kurant.userData.setTime;
  group.add(kokGumbaz());
  for (const [key, rec] of Object.entries(city.info)) {
    const n = rec.n || '', i = Number(key);
    if (/madras/i.test(n)) { const b = city.building(i); group.add(madrasa(b.ring, b.h, /Odina/.test(n) ? 11 : 6.5)); }
    else if (n === 'Sardoba') { const b = city.building(i); group.add(at(domed(8.6, 0.6, BRICK, b.h), 616.5, -1957.5)); }
    else if (/masjid/i.test(n) && !/GUMBAZ/i.test(n)) {
      const b = city.building(i), x = b.ring.reduce((s, p) => s + p[0], 0) / b.ring.length, z = b.ring.reduce((s, p) => s + p[1], 0) / b.ring.length;
      group.add(at(domed(/NAVO|ARAL/.test(n) ? 5.5 : 4.2, 2, TILE, b.h), x, z));
    }
  }
  return group;
}

// Sayohat to'xtash joylari. [nom, izoh, x, z, masofa, azimut°, og'ish°]
export const TOUR = [
  ['Koʻk Gumbaz masjidi', 'XVI asr oxirida qurilgan jome masjid. Koʻk koshinli tashqi gumbazi 1898-yilgi zilziladan keyin qulagan.', -480, -1520, 170, 68, 63],
  ['Odina masjidi va Sardoba', 'Eski shahar markazidagi masjid-madrasa va uning yonidagi gumbazli suv ombori.', 575, -1960, 210, 215, 60],
  ['Eski shahar', 'Tor koʻchalar va hovlili uylardan iborat, zich qurilgan tarixiy qism.', 620, -2300, 750, 160, 58],
  ['Amir Temur koʻprigi', 'Qashqadaryo ustidagi qadimiy gʻisht koʻprik. 2016-yilda taʼmirlanib, qayta ochilgan, hozir piyodalar uchun.', 1093, -4072, 190, 285, 70],
  ['Markaziy stadion', 'Shaharning asosiy futbol maydoni.', 1430, 1290, 520, 320, 55],
  ['Kurant', 'Islom Karimov koʻchasidagi shahar soati. Millari sahna vaqtini koʻrsatadi.', -157, 1300, 95, 215, 74],
  ['Islom Karimov haykali', 'Viloyat hokimligi yonidagi maydonda, 2018-yil 30-yanvarda ochilgan.', -363, 1106, 75, 352, 76],
  ['Viloyat hokimligi', 'Maʼmuriy markaz va atrofidagi mitti tumanlar.', -240, 1150, 480, 200, 60],
  ['Qarshi City', '16 qavatli uylardan iborat yangi mavze, shaharning eng baland nuqtalari.', -2140, 1330, 520, 40, 68],
  ['Temir yoʻl vokzali', 'Buxoro, Samarqand va Termiz yoʻnalishlari tutashgan stansiya.', -1710, 3150, 430, 155, 62],
];
