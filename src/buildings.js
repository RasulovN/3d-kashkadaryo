import * as THREE from 'three';
import { AO_GLSL, surfaceUniforms, SURFACE_GLSL } from './textures.js';
import { hash } from './data.js';

export const CHUNK = 900;
const ROOF = 255;
const HOUSE = 0, APARTMENTS = 1, INDUSTRIAL = 4, GREENHOUSE = 5, RELIGIOUS = 6;
const c = (list) => list.map((h) => new THREE.Color(h).convertLinearToSRGB().toArray().map((v) => Math.round(v * 255)));
// Ranglar sRGB bayt sifatida saqlanadi, shaderda chiziqli fazoga o'tkaziladi.
const WALLS = [
  c(['#d9cdb8', '#e3dccd', '#cdb892', '#c9a877', '#d8d2c6', '#bfae95', '#e6d9bd', '#b9c4c6']),
  c(['#d8d2c4', '#cfc6b4', '#e0d6c2', '#c8c4bb', '#d9c3a3', '#cbd0cf']),
  c(['#e2d8c3', '#d9c7a4', '#e8e2d6', '#cdbfa8', '#d6cfc4']),
  c(['#dcd8d0', '#c7c9c9', '#d9c9ad', '#b7bcc0', '#e4ded2']),
  c(['#b9b6ae', '#a9aeb0', '#c4b9a4', '#9fa8ab']),
  c(['#e4ebe6', '#dbe6e1']),
  c(['#c8a273', '#c39a69', '#cfae82']),
];
const HOUSE_ROOFS = c(['#9b9a95', '#8d8c88', '#a6a39a', '#b4b9bc', '#98614c', '#8a4f41', '#5b7690', '#6b8270', '#a8957a', '#84807a']);
const FLAT_ROOFS = c(['#8b8780', '#7b7874', '#9a958b', '#a39c8e']);
const pick = (list, seed) => list[Math.floor(hash(seed) * list.length)];

class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.fac = []; this.idx = []; this.starts = []; this.owners = []; }
  begin(i) { this.starts.push(this.idx.length / 3); this.owners.push(i); }
  vert(x, y, z, nx, ny, nz, color, u, v, f) {
    this.pos.push(x, y, z); this.nor.push(nx * 127, ny * 127, nz * 127, 0);
    this.col.push(...color, 255); this.uv.push(u, v); this.fac.push(...f);
    return this.pos.length / 3 - 1;
  }
  wall(a, b, y0, y1, color, bays, floors, f) {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = dz / L, nz = -dx / L;
    const p = this.vert(a[0], y0, a[1], nx, 0, nz, color, 0, 0, f);
    this.vert(b[0], y0, b[1], nx, 0, nz, color, bays, 0, f);
    this.vert(b[0], y1, b[1], nx, 0, nz, color, bays, floors, f);
    this.vert(a[0], y1, a[1], nx, 0, nz, color, 0, floors, f);
    this.idx.push(p, p + 3, p + 2, p, p + 2, p + 1);
  }
  /** Tekis yoki qiya poligon; nuqtalar [x,y,z], yuqoridan qaraganda bir xil yo'nalishda. */
  face(pts, color, f) {
    const [a, b, d] = pts;
    let nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]);
    let ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]);
    let nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    if (Math.hypot(nx, ny, nz) < 1e-3) return; // yuzasi nol: normal NaN bo'lib, bloom'da dog' beradi
    const L = Math.hypot(nx, ny, nz), flip = ny < 0 ? -1 : 1;
    nx *= flip / L; ny *= flip / L; nz *= flip / L;
    const s = this.pos.length / 3;
    for (const p of pts) this.vert(p[0], p[1], p[2], nx, ny, nz, color, 0, 0, f);
    for (let k = 1; k + 1 < pts.length; k++) flip < 0 ? this.idx.push(s, s + k + 1, s + k) : this.idx.push(s, s + k, s + k + 1);
  }
  cap(ring, holes, y, color, f) {
    if (ring.length === 4 && !holes.length && isConvex(ring)) return this.face(ring.map(([x, z]) => [x, y, z]), color, f);
    const V = (r) => r.map(([x, z]) => new THREE.Vector2(x, z));
    const s = this.pos.length / 3;
    for (const [x, z] of [ring, ...holes].flat()) this.vert(x, y, z, 0, 1, 0, color, 0, 0, f);
    const all = [ring, ...holes].flat();
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(V(ring), holes.map(V))) {
      const area = (all[j][0] - all[i][0]) * (all[k][1] - all[i][1]) - (all[k][0] - all[i][0]) * (all[j][1] - all[i][1]);
      area > 0 ? this.idx.push(s + i, s + k, s + j) : this.idx.push(s + i, s + j, s + k);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.nor), 4, true));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aFac', new THREE.BufferAttribute(new Uint8Array(this.fac), 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Builder bilan bir xil interfeys, lekin yuzalar o'rniga qirralarni yig'adi (cyber rejim). */
export class EdgeCollector {
  pos = [];
  begin() {}
  line(a, b) { this.pos.push(...a, ...b); }
  wall(a, b, y0, y1, _color, bays, floors) {
    this.line([a[0], y1, a[1]], [b[0], y1, b[1]]);
    this.line([a[0], y0, a[1]], [a[0], y1, a[1]]);
    if (y0 === 0 && floors >= 2) this.line([a[0], 0.05, a[1]], [b[0], 0.05, b[1]]);
    if (floors >= 4) for (let k = 2; k < bays; k += 2) { // baland uylarda vertikal chiziqlar
      const t = k / bays, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      this.line([x, y0, z], [x, y1, z]);
    }
  }
  /** Qiya tom: faqat cho'qqi va qirra chiziqlari, har biri bir marta. */
  face(pts) {
    const low = Math.min(...pts.map((p) => p[1]));
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      if ((p[1] > low || q[1] > low) && (p[0] < q[0] || (p[0] === q[0] && p[2] < q[2]))) this.line(p, q);
    });
  }
  cap() {}
}

function isConvex(r) {
  return r.every((b, i) => {
    const a = r[(i + r.length - 1) % r.length], d = r[(i + 1) % r.length];
    return (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) > 0;
  });
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** To'rt burchakli uylarga to'rt nishabli tom. */
function hipRoof(B, ring, y, color, f, seed) {
  const cx = (ring[0][0] + ring[2][0]) / 2, cz = (ring[0][1] + ring[2][1]) / 2, over = 0.45;
  let r = ring.map(([x, z]) => { const L = Math.hypot(x - cx, z - cz) || 1; return [x + ((x - cx) / L) * over * 1.4, z + ((z - cz) / L) * over * 1.4]; });
  if (dist(r[0], r[1]) < dist(r[1], r[2])) r = [r[1], r[2], r[3], r[0]];
  const short = Math.min(dist(r[1], r[2]), dist(r[3], r[0])), long = Math.min(dist(r[0], r[1]), dist(r[2], r[3]));
  const top = y + Math.min(short * (0.17 + hash(seed) * 0.08), 3.2), inset = Math.min((short / long) * (hash(seed + 5) > 0.45 ? 0.5 : 0.06), 0.48);
  const m1 = [(r[1][0] + r[2][0]) / 2, (r[1][1] + r[2][1]) / 2], m2 = [(r[3][0] + r[0][0]) / 2, (r[3][1] + r[0][1]) / 2];
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, top, a[1] + (b[1] - a[1]) * t];
  const R1 = lerp(m1, m2, inset), R2 = lerp(m2, m1, inset), P = r.map(([x, z]) => [x, y - 0.05, z]);
  B.face([P[0], P[1], R1, R2], color, f);
  B.face([P[2], P[3], R2, R1], color, f);
  B.face([P[1], P[2], R1], color, f);
  B.face([P[3], P[0], R2], color, f);
}

const BAY = [3.6, 3.1, 3.4, 4.2, 6, 2.2, 5];

export function addBuilding(B, b) {
  B.begin(b.i);
  const seed = Math.floor(hash(b.i) * 250), wall = pick(WALLS[b.kind], b.i + 1), fac = [b.kind, seed, 0, 0], roofFac = [ROOF, seed, b.kind, 0];
  const quad = b.ring.length === 4 && !b.holes.length && isConvex(b.ring);
  const pitched = b.kind === HOUSE && quad;
  const y1 = pitched || b.kind === GREENHOUSE ? b.h : b.h + 0.5; // tekis tomga parapet
  for (const ring of [b.ring, ...b.holes]) {
    ring.forEach((a, k) => {
      const n = ring[(k + 1) % ring.length], L = dist(a, n);
      B.wall(a, n, 0, b.h, wall, L < 2 ? 0 : Math.max(1, Math.round(L / BAY[b.kind])), Math.max(1, b.levels), fac);
      if (y1 > b.h) B.wall(a, n, b.h, y1, wall, 0, 0, fac);
    });
  }
  if (pitched) return hipRoof(B, b.ring, b.h, pick(HOUSE_ROOFS, b.i + 2), roofFac, b.i + 3);
  if (b.kind === GREENHOUSE && quad) return hipRoof(B, b.ring, b.h, WALLS[5][0], roofFac, b.i);
  const roof = b.kind === HOUSE ? pick(HOUSE_ROOFS, b.i + 2) : b.kind === RELIGIOUS ? wall : pick(FLAT_ROOFS, b.i + 2);
  B.cap(b.ring, b.holes, b.h + 0.15, roof, roofFac);
  // Ko'p qavatli uylar tomida zinapoya/lift xonalari
  if (b.kind === APARTMENTS && b.levels >= 3 && b.ring.length === 4) {
    const r = b.ring, along = dist(r[0], r[1]) > dist(r[1], r[2]) ? 0 : 1;
    const A = r[along], C = r[along + 1], D = r[(along + 2) % 4], E = r[(along + 3) % 4], len = dist(A, C), n = Math.max(1, Math.round(len / 18));
    const at = (u, v) => [0, 1].map((q) => (A[q] * (1 - u) + C[q] * u) * (1 - v) + (E[q] * (1 - u) + D[q] * u) * v);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, du = 1.9 / len, box = [at(u - du, 0.36), at(u + du, 0.36), at(u + du, 0.68), at(u - du, 0.68)];
      box.forEach((p, i) => B.wall(p, box[(i + 1) % 4], b.h, b.h + 2.6, wall, 0, 0, fac));
      B.face(box.map(([x, z]) => [x, b.h + 2.6, z]), roof, roofFac);
    }
  }
}

export function facadeMaterial(uniforms) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    surfaceUniforms(s);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aColor; attribute vec2 aUv; attribute vec4 aFac;
        varying vec3 vTint, vWN; varying vec2 vCell; varying vec3 vW; flat varying vec4 vFac;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTint = pow(aColor.rgb, vec3(2.2)); vCell = aUv; vFac = aFac; vW = position; vWN = normal;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight, uCyber; uniform vec3 uSkyTint;
        varying vec3 vTint, vWN; varying vec2 vCell; varying vec3 vW; flat varying vec4 vFac;${SURFACE_GLSL}
        float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float band(float x, float a, float b, float w){ w = max(w, 1e-4); return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 tint = vTint; vec3 glow = vec3(0.0); float kind = vFac.x;
        // Sirt: devorda gorizontal/vertikal, tomda nishab bo'ylab
        vec3 gN = normalize(vWN); bool isRoof = kind > 250.0, pitched = isRoof && gN.y < 0.985;
        vec3 tT = isRoof && !pitched ? vec3(1, 0, 0) : normalize(vec3(gN.z, 0.0, -gN.x) + 1e-5), tB = isRoof ? cross(tT, gN) : vec3(0, 1, 0);
        vec2 sUv = vec2(dot(vW, tT), dot(vW, tB));
        float brick = kind < 0.5 && h21(vec2(vFac.y, 3.7)) > 0.5 ? 1.0 : 0.0;
        vec4 sf = surf(sUv / (pitched ? 1.6 : isRoof ? 2.4 : brick > 0.5 ? 1.15 : 2.6), pitched ? 5.0 : isRoof ? 4.0 : 1.0 + brick);
        float macro = surf(sUv * vec2(0.085, 0.05), 1.0).a, aoS = 0.6 + 0.45 * sf.a, rgh = sf.b; vec3 nW = tT * sf.x + tB * sf.y;
        if (!isRoof) { float foot = 1.0 - smoothstep(0.0, 1.8, vW.y); aoS *= 1.0 - 0.45 * foot; tint *= 1.0 - 0.3 * foot; } // yerga tutashgan joy: soya va chang
        tint *= (0.8 + 0.36 * sf.a) * (0.7 + 0.6 * macro);
        if (kind > 250.0) { // tom
          float n = h21(floor(vW.xz * 0.6) + vFac.y);
          tint *= 0.93 + 0.1 * n;
        } else {
          vec2 cell = fract(vCell), id = floor(vCell), fw = fwidth(vCell);
          // x: chap/o'ng, y: past/yuqori chegaralar
          vec4 win = kind < 0.5 ? vec4(0.27, 0.73, 0.34, 0.78)
                   : kind < 1.5 ? vec4(0.2, 0.8, 0.32, 0.8)
                   : kind < 2.5 ? vec4(0.16, 0.84, 0.27, 0.82)
                   : kind < 3.5 ? (id.y < 0.5 ? vec4(0.07, 0.93, 0.06, 0.72) : vec4(0.12, 0.88, 0.25, 0.85))
                   : kind < 4.5 ? vec4(0.1, 0.9, 0.62, 0.84)
                   : kind < 5.5 ? vec4(0.04, 0.96, 0.05, 0.96) : vec4(0.36, 0.64, 0.2, 0.62);
          float hasWin = step(0.5, max(fw.x, vCell.x) * 1e4) * step(0.01, vCell.y + fw.y);
          float sharp = band(cell.x, win.x, win.y, fw.x * 0.6) * band(cell.y, win.z, win.w, fw.y * 0.6);
          float cover = (win.y - win.x) * (win.w - win.z);
          float far = smoothstep(0.35, 0.95, max(fw.x, fw.y));
          float rnd = h21(id + vFac.y * 1.37);
          float blank = kind < 0.5 ? step(0.62, h21(id + vFac.y * 2.1)) : kind > 3.5 && kind < 4.5 ? step(0.6, rnd) : 0.0;
          float mask = mix(sharp * (1.0 - blank), cover * (kind < 0.5 ? 0.62 : 1.0), far) * hasWin;
          // qavatlararo chok va ayvonlar
          if (kind > 0.5 && kind < 2.5) {
            tint *= 1.0 - 0.16 * (1.0 - smoothstep(0.02, 0.05 + fw.y, cell.y)) * (1.0 - far) * step(0.5, id.y);
            float balcony = kind < 1.5 ? step(0.52, h21(vec2(id.x, vFac.y))) * step(0.5, id.y) : 0.0;
            float panel = balcony * band(cell.x, 0.06, 0.94, fw.x) * band(cell.y, 0.05, 0.36, fw.y) * (1.0 - far);
            tint = mix(tint, tint * vec3(0.78, 0.84, 0.9), panel);
            mask *= 1.0 - panel;
          }
          float frame = mask * (1.0 - band(cell.x, win.x + 0.04, win.y - 0.04, fw.x)) * (1.0 - far);
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(clamp(1.0 - abs(dot(V, normalize(vNormal))), 0.0, 1.0), 2.0);
          vec3 glass = mix(vec3(0.035, 0.05, 0.065), uSkyTint, 0.16 + 0.3 * rnd * fres);
          if (kind > 4.5 && kind < 5.5) glass = tint * 0.82;
          tint = mix(tint, glass, mask * 0.92);
          tint = mix(tint, vec3(0.75), frame * 0.5);
          float litShare = kind < 0.5 ? 0.34 : kind < 1.5 ? 0.46 : kind < 2.5 ? 0.2 : kind < 3.5 ? 0.55 : 0.12;
          float lit = mix(step(1.0 - litShare, rnd), litShare * 0.65, far);
          vec3 warm = mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.86, 0.66), h21(id * 1.7 + vFac.y));
          warm = mix(warm, vec3(0.75, 0.88, 1.0), step(0.86, h21(id * 2.3 + vFac.y)));
          // Deraza chuqurchasi: qirralarda qiyalik, tepasida soya; oyna silliq
          float hard = mask * (1.0 - far);
          nW = mix(nW, tT * -sign(cell.x - 0.5 * (win.x + win.y)) * 0.55 * step(0.01, frame), hard);
          rgh = mix(rgh, 0.1 + 0.4 * step(0.01, frame), hard);
          aoS = mix(aoS, 1.0 - 0.6 * smoothstep(win.w - 0.13, win.w, cell.y), hard);
          tint *= 1.0 - 0.4 * hard * smoothstep(win.w - 0.1, win.w, cell.y);
          float drip = (1.0 - mask) * smoothstep(0.55, 0.9, surf(vec2(sUv.x * 0.6, sUv.y * 0.03), 1.0).a) * (1.0 - far);
          tint *= 1.0 - 0.3 * drip; // yomg'ir izlari
          glow = warm * lit * mask * uNight * (kind > 4.5 ? 0.25 : 1.35);
          tint *= mix(0.68, 1.0, smoothstep(0.0, 3.5, vW.y)); // yer yaqinidagi soyalanish
          glow += vec3(1.0, 0.55, 0.22) * uNight * 0.05 * exp(-vW.y * 0.28) * vTint; // ko'cha chirog'i aksi
        }
        diffuseColor.rgb = tint;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rgh * (1.0 - 0.35 * uWet), 0.06, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(nW, 0.0)).xyz * 1.1);')
      .replace('#include <aomap_fragment>', AO_GLSL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += glow;')
      // Bitta buzuq piksel ham bloom'da katta dog'ga aylanadi
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 4.0);\n if (uCyber > 0.5) gl_FragColor.rgb = vec3(0.0035, 0.004, 0.0055) * (kind > 250.0 ? 1.0 : 1.7 + normalize(vNormal).x);');
  };
  return mat;
}

/** Barcha binolarni bo'laklarga ajratib quradi; onProgress(0..1) orasida brauzerga nafas beradi. */
export async function buildCity(city, uniforms, onProgress) {
  const group = new THREE.Group(), buckets = new Map(), material = facadeMaterial(uniforms);
  for (let i = 0; i < city.count; i++) {
    const b = city.building(i), key = Math.floor(b.ring[0][0] / CHUNK) + ',' + Math.floor(b.ring[0][1] / CHUNK);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(b);
  }
  let done = 0, last = performance.now();
  for (const list of buckets.values()) {
    const B = new Builder();
    for (const b of list) addBuilding(B, b);
    const mesh = new THREE.Mesh(B.geometry(), material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData = { starts: B.starts, owners: B.owners };
    group.add(mesh);
    done += list.length;
    if (performance.now() - last > 40) {
      onProgress(done / city.count);
      await new Promise((r) => setTimeout(r));
      last = performance.now();
    }
  }
  onProgress(1);
  return group;
}

/** Raycaster natijasidan bino raqamini topadi. */
export function ownerOf(hit) {
  const { starts, owners } = hit.object.userData;
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; starts[m] <= hit.faceIndex ? (lo = m) : (hi = m - 1); }
  return owners[lo];
}

/** Tanlangan binoni ajratib ko'rsatuvchi qobiq. */
export function highlightGeometry(b) {
  const B = new Builder(), y = b.h + (b.kind === HOUSE ? 3.4 : b.kind === APARTMENTS ? 3 : 1), out = b.ring.map((p, i) => {
    const a = b.ring[(i + b.ring.length - 1) % b.ring.length], n = b.ring[(i + 1) % b.ring.length];
    const d1 = dist(a, p) || 1, d2 = dist(p, n) || 1;
    const nx = (p[1] - a[1]) / d1 + (n[1] - p[1]) / d2, nz = -(p[0] - a[0]) / d1 - (n[0] - p[0]) / d2, L = Math.hypot(nx, nz) || 1;
    return [p[0] + (nx / L) * 0.8, p[1] + (nz / L) * 0.8];
  });
  B.begin(0);
  out.forEach((a, i) => B.wall(a, out[(i + 1) % out.length], 0, y, [255, 255, 255], 0, 0, [0, 0, 0, 0]));
  B.cap(out, [], y, [255, 255, 255], [ROOF, 0, 0, 0]);
  return B.geometry();
}
