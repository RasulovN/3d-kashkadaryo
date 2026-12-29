import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash } from './data.js';

const CHUNK = 700, FAR = 3600, NEAR = 650;

function paint(geo, hex, keepUv = false) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!keepUv) geo.deleteAttribute('uv');
  return geo;
}
/** Barg to'dasi: alfa kesimli tekstura. Pastki chap burchagi tana uchun to'liq qoplangan. */
function leafTexture() {
  const c = document.createElement('canvas'), S = (c.width = c.height = 512), g = c.getContext('2d');
  let k = 0;
  const r = () => hash(++k * 7 + 3);
  g.translate(S * 0.56, S * 0.56);
  for (let i = 0; i < 620; i++) { // ichkaridan tashqariga: chetdagi barglar yorug'roq
    const t = i / 620, a = r() * 6.283, d = Math.pow(r(), 0.6) * (0.35 + 0.65 * t) * S * 0.37 * (0.8 + 0.2 * Math.sin(a * 5 + 1)), v = Math.round(105 + 130 * t * (0.6 + 0.4 * r()));
    g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); g.rotate(r() * 6.283);
    g.fillStyle = `rgb(${v},${v},${Math.round(v * 0.9)})`;
    g.beginPath(); g.ellipse(0, 0, 17 + 9 * r(), 7 + 4 * r(), 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(-16, -0.8, 32, 1.6);
    g.restore();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#8b8b8b'; g.fillRect(0, S - 56, 56, 56);
  for (let i = 0; i < 26; i++) { const v = 70 + r() * 120; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * 52, S - 56, 1 + r() * 3, 56); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function treeGeometry(tall) {
  const cards = [], n = tall ? 13 : 17, q = new THREE.Quaternion(), dir = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3(), nrm = new THREE.Vector3();
  const R = tall ? [0.8, 3.9, 0.8] : [1.75, 1.55, 1.75], cy = tall ? 6.2 : 5, size = tall ? 2.7 : 3.5;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, s = Math.sqrt(1 - y * y);
    dir.set(Math.cos(a) * s, y, Math.sin(a) * s);
    p.set(dir.x * R[0], cy + dir.y * R[1], dir.z * R[2]);
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nrm.copy(dir).add(v.set(hash(i) - 0.5, hash(i + 40) - 0.5, hash(i + 80) - 0.5)).normalize());
    const g = new THREE.PlaneGeometry(size, size), T = g.attributes.uv, P = g.attributes.position, N = g.attributes.normal, col = new Float32Array(P.count * 3);
    for (let k = 0; k < P.count; k++) {
      T.setXY(k, 0.12 + T.getX(k) * 0.88, T.getY(k) * 0.88); // burchakdagi po'stloq qismiga tegmaydi
      v.fromBufferAttribute(P, k).applyQuaternion(q).add(p); P.setXYZ(k, v.x, v.y, v.z);
      nrm.set(v.x / R[0], (v.y - cy) / R[1] + 0.35, v.z / R[2]).normalize(); N.setXYZ(k, nrm.x, nrm.y, nrm.z); // sharsimon normal: yumshoq hajm
      const ao = 0.62 + 0.5 * THREE.MathUtils.smoothstep((v.y - cy) / R[1], -1.3, 1.2); col.set([ao, ao, ao], k * 3); // toj ostida AO
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    cards.push(g.toNonIndexed());
  }
  const trunk = new THREE.CylinderGeometry(0.13, 0.26, tall ? 4 : 4.4, 7, 1, true).translate(0, tall ? 2 : 2.2, 0).toNonIndexed(), uv = trunk.attributes.uv;
  paint(trunk, '#ffffff', true);
  for (let i = 0, c = trunk.attributes.color; i < c.count; i++) c.setXYZ(i, 7.5, 3.9, 6); // nusxa rangi yashil: uni jigarrangga qaytaradi
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.012 + uv.getX(i) * 0.09, 0.012 + uv.getY(i) * 0.08);
  return mergeGeometries([...cards, trunk]);
}

const farGeometry = (tall) => {
  const g = tall ? new THREE.IcosahedronGeometry(1, 0).scale(1.15, 4.6, 1.15).translate(0, 5.4, 0) : new THREE.IcosahedronGeometry(1, 0).scale(2.8, 2.7, 2.8).translate(0, 4.6, 0);
  return paint(g, '#ffffff');
};

export function buildTrees(city) {
  const group = new THREE.Group(), buckets = new Map(), t = city.trees, q = city.treeQuant;
  const kinds = [treeGeometry(false), treeGeometry(true)], low = [farGeometry(false), farGeometry(true)], leaves = new THREE.MeshLambertMaterial({ vertexColors: true, map: leafTexture(), alphaTest: 0.42, side: THREE.DoubleSide }), mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // Barg varag'ining orqasi ham toj sirti kabi yoritiladi
  leaves.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); };
  for (let i = 0; i < t.length; i += 3) {
    const x = t[i] * q, z = t[i + 1] * q, kind = hash(i) > 0.86 ? 1 : 0; // terak va chinor/tut nisbati
    const key = `${kind},${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    if (!buckets.has(key)) buckets.set(key, { kind, list: [] });
    buckets.get(key).list.push([x, z, t[i + 2] / 100, i]);
  }
  const m = new THREE.Matrix4(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  for (const { kind, list } of buckets.values()) {
    const mesh = new THREE.InstancedMesh(kinds[kind], mat, list.length);
    list.forEach(([x, z, s, i], k) => {
      quat.setFromAxisAngle(up, hash(i + 1) * 6.283);
      m.compose(new THREE.Vector3(x, 0, z), quat, new THREE.Vector3(s, s * (0.85 + hash(i + 2) * 0.35), s));
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, col.setHSL(0.215 + hash(i + 3) * 0.07, 0.34 + hash(i + 4) * 0.14, 0.17 + hash(i + 5) * 0.1));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    mesh.userData.kind = kind;
    group.add(mesh);
  }
  group.userData.update = (cam, near = NEAR, far = FAR) => {
    for (const c of group.children) {
      const d = c.boundingSphere.distanceToPoint(cam);
      c.visible = d < far;
      c.geometry = (d < near ? kinds : low)[c.userData.kind];
      c.material = d < near ? leaves : mat;
    }
  };
  return group;
}
