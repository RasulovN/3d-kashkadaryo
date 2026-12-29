import * as THREE from 'three';

// Sirt teksturalari protsedura noise bilan yaratiladi, rasm fayli yo'q.
// Har qatlam: RG = normal map, B = roughness map, A = balandlik (ambient occlusion va rang uchun).
export const LAYER = { asphalt: 0, plaster: 1, brick: 2, grass: 3, soil: 4, metal: 5, grain: 6, paving: 7 };
const N = 256;

const rnd = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (a, n) => ((a % n) + n) % n;
/** Chetlari ulanadigan (takrorlanuvchi) value noise, p ta katak. */
function noise(u, v, p, s, q = p) {
  const x = u * p, y = v * q, i = Math.floor(x), j = Math.floor(y);
  let f = x - i, g = y - j;
  f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  const a = rnd(wrap(i, p), wrap(j, q), s), b = rnd(wrap(i + 1, p), wrap(j, q), s), c = rnd(wrap(i, p), wrap(j + 1, q), s), d = rnd(wrap(i + 1, p), wrap(j + 1, q), s);
  return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g;
}
const fbm = (u, v, p, oct, s) => { let r = 0, a = 0.5, t = 0; for (let k = 0; k < oct; k++) { r += noise(u, v, p << k, s + k) * a; t += a; a *= 0.55; } return r / t; };
/** Eng yaqin nuqtagacha masofa: shag'al, charm donasi. */
function cells(u, v, p, s) {
  const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y);
  let d = 9;
  for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
    const X = wrap(i + a, p), Y = wrap(j + b, p), dx = i + a + rnd(X, Y, s) - x, dy = j + b + rnd(X, Y, s + 9) - y;
    d = Math.min(d, dx * dx + dy * dy);
  }
  return Math.sqrt(d);
}
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const groove = (x, w) => { const f = x - Math.floor(x); return step(0, w, Math.min(f, 1 - f)); };

// [balandlik(u, v), roughness(h, u, v), bo'rtish kuchi]
const RECIPES = [
  [(u, v) => 0.3 + 0.5 * (1 - step(0.1, 0.62, cells(u, v, 52, 3))) + 0.3 * fbm(u, v, 8, 4, 5) - 0.1, (h) => 0.97 - 0.2 * h, 5],
  [(u, v) => 0.35 * fbm(u, v, 5, 4, 11) + 0.65 * fbm(u, v, 32, 3, 17), (h) => 0.86 + 0.12 * h, 4],
  [(u, v) => { const row = Math.floor(v * 16), x = u * 4 + (row % 2) * 0.5, m = Math.min(groove(x, 0.045), groove(v * 16, 0.15)); return m * (0.62 + 0.3 * rnd(wrap(Math.floor(x), 4), row, 7)) + 0.12 * fbm(u, v, 24, 3, 23); }, (h) => 0.98 - 0.12 * h, 7],
  [(u, v) => 0.55 * noise(u, v, 90, 31, 34) + 0.3 * noise(u, v, 40, 33, 96) + 0.3 * fbm(u, v, 6, 3, 35) - 0.05, () => 0.97, 9],
  [(u, v) => 0.6 * fbm(u, v, 6, 5, 41) + 0.4 * (1 - step(0.05, 0.4, cells(u, v, 20, 43))), (h) => 0.98 - 0.08 * h, 6],
  [(u, v) => 0.5 + 0.38 * Math.cos(u * Math.PI * 16) + 0.12 * fbm(u, v, 9, 3, 51), (h, u, v) => 0.42 + 0.35 * fbm(u, v, 5, 4, 53), 6],
  [(u, v) => step(0.02, 0.6, cells(u, v, 40, 61)) * 0.8 + 0.2 * noise(u, v, 64, 63), (h) => 0.88 - 0.26 * h, 4],
  [(u, v) => Math.min(groove(u * 4, 0.04), groove(v * 4, 0.04)) * (0.66 + 0.22 * rnd(Math.floor(u * 4), Math.floor(v * 4), 71)) + 0.14 * fbm(u, v, 20, 3, 73), (h) => 0.94 - 0.16 * h, 6],
];

let cache = null;
function surfaces() {
  if (cache) return cache;
  const data = new Uint8Array(N * N * 4 * RECIPES.length), H = new Float32Array(N * N), byte = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
  RECIPES.forEach(([height, rough, bump], l) => {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = Math.max(0, Math.min(1, height((i + 0.5) / N, (j + 0.5) / N)));
    const at = (i, j) => H[wrap(j, N) * N + wrap(i, N)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (at(i - 1, j) - at(i + 1, j)) * bump * 0.5, y = (at(i, j - 1) - at(i, j + 1)) * bump * 0.5, k = 1 / Math.hypot(x, y, 1), h = at(i, j);
      data.set([byte(x * k * 0.5 + 0.5), byte(y * k * 0.5 + 0.5), byte(rough(h, (i + 0.5) / N, (j + 0.5) / N)), byte(h)], (l * N * N + j * N + i) * 4);
    }
  });
  cache = new THREE.DataArrayTexture(data, N, N, RECIPES.length);
  Object.assign(cache, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return cache;
}

/** uWet: yomg'irda sirtlar silliqlashadi va osmonni aks ettiradi. */
export const SURFACE = { get uSurf() { return { value: surfaces() }; }, uWet: { value: 0 } };
export const surfaceUniforms = (s) => { s.uniforms.uSurf = SURFACE.uSurf; s.uniforms.uWet = SURFACE.uWet; };
export const SURFACE_GLSL = `
  uniform highp sampler2DArray uSurf; uniform float uWet;
  vec4 surf(vec2 uv, float layer){ vec4 t = texture(uSurf, vec3(uv, layer)); t.xy = t.xy * 2.0 - 1.0; return t; }`;
/** Yorug'likdan keyin: chuqurchalar aks yorug'likni ko'proq, quyoshnikini kamroq yo'qotadi. */
export const AO_GLSL = `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= aoS; reflectedLight.directDiffuse *= mix(1.0, aoS, 0.45); reflectedLight.directSpecular *= aoS;`;

/** Istalgan MeshStandard/Physical materialga o'z koordinatasi bo'yicha sirt qo'shadi: size metrda bitta takror. */
export function surfaced(material, layer, size = 1, bump = 1, tone = 0.35) {
  const f = (x) => Number(x).toFixed(4);
  material.customProgramCacheKey = () => `surf:${layer}:${size}:${bump}:${tone}`;
  material.onBeforeCompile = (s) => {
    surfaceUniforms(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP, vON; varying mat3 vNM;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal; vNM = normalMatrix;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOP, vON; varying mat3 vNM;${SURFACE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 an = abs(vON), oT = an.x > an.y && an.x > an.z ? vec3(0, 0, 1) : vec3(1, 0, 0), oB = an.y > an.x && an.y > an.z ? vec3(0, 0, 1) : vec3(0, 1, 0);
        vec4 sf = surf(vec2(dot(vOP, oT), dot(vOP, oB)) / ${f(size)}, ${f(layer)});
        float aoS = mix(1.0, 0.55 + 0.5 * sf.a, ${f(Math.min(1, tone * 2))});
        diffuseColor.rgb *= 1.0 + ${f(tone)} * (sf.a - 0.55);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (0.35 + 0.75 * sf.b), 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(normal + vNM * (oT * sf.x + oB * sf.y) * ${f(bump)});`)
      .replace('#include <aomap_fragment>', AO_GLSL);
  };
  return material;
}
