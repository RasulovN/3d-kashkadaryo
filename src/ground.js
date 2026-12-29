import * as THREE from 'three';
import { pairs } from './data.js';
import { AO_GLSL, surfaceUniforms, SURFACE_GLSL } from './textures.js';

// Shahar deyarli tekis, shuning uchun yer qatlamlari chuqurlik testisiz chiziladi: z-fighting bo'lmaydi.
// Tartib yuqoridan pastga, stencil bilan: har piksel faqat bir marta hisoblanadi.
const ORDER = { rails: -90, roads: -85, casing: -80, water: -75, areas: -70, base: -65 };

const NOISE = `
  float gh(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }`;

const CYBER = `
  vec3 cyGround(vec2 p){ // 250 m li xira to'r
    vec2 g = abs(fract(p / 250.0 - 0.5) - 0.5) * 250.0, w = fwidth(p);
    float l = max(1.0 - smoothstep(0.0, w.x * 1.3, g.x), 1.0 - smoothstep(0.0, w.y * 1.3, g.y));
    return vec3(0.0025, 0.003, 0.0045) + vec3(0.012, 0.014, 0.018) * l * (1.0 - smoothstep(4.0, 14.0, max(w.x, w.y)));
  }`;

function groundMaterial(uniforms, { attrs = '', varyings = '', assign = '', color, emissive = '', cyber = 'cy = cyGround(vXZ);' }) {
  const m = new THREE.MeshStandardMaterial({ depthTest: false, depthWrite: false, side: THREE.DoubleSide, roughness: 1, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp });
  // Kalitsiz Three.js bir xil matnli onBeforeCompile'lar uchun bitta dasturni qayta ishlatadi
  m.customProgramCacheKey = () => 'ground:' + color + emissive + varyings + cyber;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    surfaceUniforms(s);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${attrs}\nvarying vec2 vXZ;${varyings}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvXZ = (modelMatrix * vec4(position, 1.0)).xz;${assign}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNight, uTime, uCyber; uniform vec3 uSkyTint; varying vec2 vXZ;${varyings}${NOISE}${CYBER}${SURFACE_GLSL}
        // Ikki masshtab aralashadi: takror naqsh ko'rinmaydi
        vec4 ground(float size, float layer){ vec4 a = surf(vXZ / size, layer), b = surf(vec2(vXZ.y, -vXZ.x) * 0.231 / size + 0.37, layer); return vec4(a.xy + b.xy * 0.6, mix(a.zw, b.zw, 0.4)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 tint; vec3 glow = vec3(0.0); vec4 sf = vec4(0.0, 0.0, 0.95, 0.6); float puddle = 0.0;\n${color}\nfloat aoS = 0.6 + 0.5 * sf.a;\ndiffuseColor.rgb = tint;`)
      // DoubleSide orqa yuzlarda normalni ag'daradi; yer uchun u doim yuqoriga qaraydi
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(sf.b, 0.14, uWet * (0.35 + 0.65 * puddle)), 0.05, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(sf.x, 0.0, sf.y, 0.0)).xyz * (1.0 - 0.9 * uWet * puddle));')
      .replace('#include <aomap_fragment>', AO_GLSL)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
${emissive}
{ vec3 wv = normalize(cameraPosition - vec3(vXZ.x, 0.0, vXZ.y)); // ho'l sirtda osmon aksi
  diffuseColor.rgb *= 1.0 - 0.42 * uWet; glow += uSkyTint * uWet * (0.15 + 0.85 * puddle) * (0.04 + 0.8 * pow(1.0 - clamp(wv.y, 0.0, 1.0), 4.0)); }
totalEmissiveRadiance += glow;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\nif (uCyber > 0.5) { vec3 cy; ${cyber}\ngl_FragColor.rgb = cy; }`);
  };
  return m;
}

function makeMesh(geo, mat, order) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = order;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
function upGeometry(pos, idx, extra) {
  const g = new THREE.BufferGeometry(), n = new Int8Array((pos.length / 3) * 4);
  for (let i = 1; i < n.length; i += 4) n[i] = 127;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(n, 4, true));
  for (const [k, [arr, size]] of Object.entries(extra)) g.setAttribute(k, new THREE.Float32BufferAttribute(arr, size));
  const top = new Uint32Array(idx.length); // ustki uchburchaklar birinchi
  for (let i = 0; i < idx.length; i += 3) { const j = idx.length - 3 - i; top[i] = idx[j]; top[i + 1] = idx[j + 1]; top[i + 2] = idx[j + 2]; }
  g.setIndex(new THREE.BufferAttribute(top, 1));
  return g;
}

const AREA_STYLE = { // chizilish tartibi muhim
  farm: ['#8f9a5c', 1], residential: ['#b3a083', 0], industrial: ['#a59b8a', 0], grass: ['#8b955c', 1], cemetery: ['#94925f', 1],
  wood: ['#647a40', 1], park: ['#708a48', 1], paving: ['#c4b69d', 0], track: ['#a8573f', 0], pitch: ['#5f8f45', 2],
};

function areasMesh(city, uniforms) {
  const pos = [], idx = [], col = [], V = (r) => r.map(([x, z]) => new THREE.Vector2(x, z));
  const order = Object.keys(AREA_STYLE);
  const list = city.areas.filter((a) => AREA_STYLE[a.c]).sort((a, b) => order.indexOf(a.c) - order.indexOf(b.c));
  for (const a of list) {
    const outer = pairs(a.o), holes = (a.h || []).map(pairs), s = pos.length / 3, [hex, type] = AREA_STYLE[a.c], c = new THREE.Color(hex);
    for (const [x, z] of [outer, ...holes].flat()) { pos.push(x, 0, z); col.push(c.r, c.g, c.b, type); }
    for (const t of THREE.ShapeUtils.triangulateShape(V(outer), holes.map(V))) idx.push(s + t[0], s + t[1], s + t[2]);
  }
  return makeMesh(upGeometry(pos, idx, { aCol: [col, 4] }), groundMaterial(uniforms, {
    attrs: 'attribute vec4 aCol;', varyings: 'varying vec4 vCol;', assign: 'vCol = aCol;',
    color: `float n = gn(vXZ * 0.045) * 0.6 + gn(vXZ * 0.31) * 0.4; tint = vCol.rgb * (0.82 + 0.36 * n);
      bool lawn = vCol.a > 0.5; sf = ground(lawn ? 1.7 : 2.6, lawn ? 3.0 : 4.0); tint *= 0.62 + 0.68 * sf.a;
      if (lawn) tint = mix(tint, tint * vec3(1.28, 1.12, 0.7), smoothstep(0.55, 0.8, gn(vXZ * 0.09 + 7.0)) * 0.55);
      if (vCol.a > 1.5) tint *= 0.95 + 0.1 * step(0.5, fract(vXZ.x * 0.1));`,
  }), ORDER.areas);
}

/** Chiziqni miter ulanishli lentaga aylantiradi. */
function ribbon(out, p, half, extra, capped) {
  const n = p.length, s0 = out.pos.length / 3;
  let u = 0;
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[Math.min(n - 1, i + 1)];
    let d1x = b[0] - a[0], d1z = b[1] - a[1], d2x = c[0] - b[0], d2z = c[1] - b[1];
    const l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z);
    if (l1) { d1x /= l1; d1z /= l1; } else { d1x = d2x / l2; d1z = d2z / l2; }
    if (l2) { d2x /= l2; d2z /= l2; } else { d2x = d1x; d2z = d1z; }
    let tx = d1x + d2x, tz = d1z + d2z;
    const L = Math.hypot(tx, tz) || 1;
    tx /= L; tz /= L;
    const m = half / Math.max(0.5, tx * d1x + tz * d1z);
    u += i ? l1 : 0;
    for (const s of [-1, 1]) { out.pos.push(b[0] - tz * m * s, 0, b[1] + tx * m * s); out.road.push(u, half * s, half, extra); }
    if (i) { const k = s0 + i * 2; out.idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  }
  if (capped) for (const [q, r, dir] of [[p[0], p[1], 0], [p[n - 1], p[n - 2], u]]) {
    const ang = Math.atan2(q[1] - r[1], q[0] - r[0]), s = out.pos.length / 3;
    out.pos.push(q[0], 0, q[1]); out.road.push(dir, half * 0.5, half, extra);
    for (let k = 0; k <= 6; k++) {
      const t = ang - Math.PI / 2 + (k / 6) * Math.PI;
      out.pos.push(q[0] + Math.cos(t) * half, 0, q[1] + Math.sin(t) * half); out.road.push(dir, half * 0.5, half, extra);
      if (k) out.idx.push(s, s + k, s + k + 1);
    }
  }
}
const ribbonMesh = (out, mat, order) => makeMesh(upGeometry(out.pos, out.idx, { aRoad: [out.road, 4] }), mat, order);
const newRibbon = () => ({ pos: [], idx: [], road: [] });
const ROAD_IO = { attrs: 'attribute vec4 aRoad;', varyings: 'varying vec4 vRoad;', assign: 'vRoad = aRoad;' };

function roadMeshes(city, uniforms) {
  const casing = newRibbon(), fill = newRibbon();
  const list = city.roads.map((r) => ({ ...r, pts: pairs(r.p) })).sort((a, b) => a.l - b.l);
  for (const r of list) {
    if (r.l >= 3 && r.l <= 5) ribbon(casing, r.pts, r.w / 2 + 2.2, r.l, true);
    // yo'l turi + bir tomonlama belgisi (0.5)
    ribbon(fill, r.pts, r.w / 2, r.l + (r.o ? 0.5 : 0), r.l > 0 && r.l < 6);
  }
  const walk = groundMaterial(uniforms, { ...ROAD_IO, color: 'sf = surf(vXZ / 1.6, 7.0); tint = vec3(0.47, 0.42, 0.35) * (0.72 + 0.42 * sf.a) * (0.82 + 0.36 * gn(vXZ * 0.35)); puddle = 0.3;' });
  const asphalt = groundMaterial(uniforms, {
    ...ROAD_IO,
    color: `
      float lv = floor(vRoad.w + 0.01), one = step(0.25, fract(vRoad.w + 0.01));
      float n = gn(vXZ * 0.12) * 0.6 + gn(vXZ * 1.7) * 0.4, au = fwidth(vRoad.x), av = fwidth(vRoad.y);
      tint = lv < 0.5 ? vec3(0.47, 0.42, 0.34) : lv < 1.5 ? vec3(0.27, 0.25, 0.22) : lv < 2.5 ? vec3(0.19, 0.18, 0.165) : vec3(0.105, 0.107, 0.112);
      tint *= 0.85 + 0.3 * n;
      sf = lv < 1.5 ? ground(2.6, 4.0) : ground(1.9, 0.0); sf.xy *= 0.6; tint *= 0.7 + 0.5 * sf.a;
      if (lv > 1.5) {
        float near = 1.0 - smoothstep(0.06, 0.3, av), patchy = smoothstep(0.62, 0.66, gn(vXZ * vec2(0.11, 0.07) + 31.0));
        tint *= 1.0 - 0.17 * patchy; // yamalgan joylar
        float lane = abs(fract((vRoad.y + vRoad.z) / 3.4) - 0.5) * 3.4, track = exp(-pow((lane - 0.85) * 3.0, 2.0));
        tint *= 1.0 - 0.12 * track; sf.b -= 0.13 * track; // g'ildirak silliqlagan izlar
        float cr = abs(gn(vXZ * 0.55) - 0.5) + 0.35 * abs(gn(vXZ * 2.3) - 0.5), crack = (1.0 - smoothstep(0.004, 0.02, cr)) * near * smoothstep(0.45, 0.7, gn(vXZ * 0.05 + 3.0));
        tint *= 1.0 - 0.55 * crack; sf.a *= 1.0 - 0.6 * crack;
        puddle = smoothstep(0.52, 0.72, gn(vXZ * 0.19) * 0.75 + (1.0 - sf.a) * 0.3 + 0.12 * track);
      }
      if (lv > 5.5) { // piyodalar o'tish joyi
        float far = smoothstep(0.3, 0.9, au);
        tint = mix(vec3(0.1), vec3(0.72), mix(step(0.5, fract(vRoad.x * 0.9)), 0.5, far));
      } else if (lv > 2.5) {
        float dash = step(0.45, fract(vRoad.x / 9.0)), w = 0.09 + av * 0.5, vis = 1.0 - smoothstep(0.25, 1.2, av);
        float mid = (1.0 - smoothstep(w, w + av, abs(vRoad.y))) * (vRoad.z > 5.0 && one < 0.5 && lv > 3.5 ? 1.0 : dash);
        float q = vRoad.z * 0.5, side = vRoad.z > 4.8 && one < 0.5 ? (1.0 - smoothstep(w, w + av, abs(abs(vRoad.y) - q))) * dash : 0.0;
        float edge = 1.0 - smoothstep(w, w + av, abs(abs(vRoad.y) - vRoad.z + 0.45));
        tint = mix(tint, vec3(0.68), max(max(mid, side), edge * 0.7) * vis * (0.55 + 0.42 * smoothstep(0.25, 0.6, sf.a + 0.25 * n))); // yeyilgan bo'yoq
      }
      if (lv > 0.5 && lv < 5.5) { // tungi ko'cha chiroqlari
        float gap = lv > 2.5 ? 30.0 : 46.0, x = (fract(vRoad.x / gap) - 0.5) * gap, y = abs(vRoad.y) - vRoad.z;
        float pool = mix(exp(-(x * x + y * y) / (lv > 2.5 ? 85.0 : 40.0)), 0.42, smoothstep(0.9, 4.0, au));
        float power = lv > 3.5 ? 0.62 : lv > 2.5 ? 0.48 : lv > 1.5 ? 0.17 : 0.05;
        glow = mix(vec3(1.0, 0.56, 0.2), vec3(1.0, 0.78, 0.5), step(3.5, lv)) * pool * power * uNight;
      }`,
    cyber: `
      float cl = floor(vRoad.w + 0.01), oneW = step(0.25, fract(vRoad.w + 0.01)), wv = max(fwidth(vRoad.y), 0.01), wu = fwidth(vRoad.x);
      cy = cyGround(vXZ);
      if (cl > 2.5 && cl < 5.5) {
        float laneW = 2.4, k = floor((vRoad.y + vRoad.z) / laneW), ly = fract((vRoad.y + vRoad.z) / laneW) * laneW - laneW * 0.5;
        float line = 1.0 - smoothstep(0.12, 0.12 + wv * 1.1, abs(ly)), blur = smoothstep(1.0, 2.6, wv);
        line = mix(line, 0.5, blur);
        float dir = oneW > 0.5 ? 1.0 : (vRoad.y > 0.0 ? 1.0 : -1.0), r = gh(vec2(k, cl) + dir);
        float len = 70.0 + 90.0 * r, p = fract(vRoad.x * dir / len - uTime * (13.0 + 14.0 * r) / len + r * 7.0);
        float tail = mix(pow(p, 7.0), 0.13, smoothstep(12.0, 50.0, wu));
        vec3 hue = r > 0.8 ? vec3(1.0, 0.42, 0.14) : mix(vec3(0.62, 0.82, 1.0), vec3(1.0, 0.95, 0.88), r);
        cy += hue * line * (0.075 + 1.25 * tail) * (cl > 3.5 ? 1.0 : 0.62);
      } else if (cl > 0.5 && cl < 2.5) {
        float mid = mix(1.0 - smoothstep(0.1, 0.1 + wv * 1.1, abs(vRoad.y)), 0.35, smoothstep(1.0, 3.0, wv));
        float p2 = fract(vRoad.x / 240.0 - uTime * 0.05 + gh(vec2(vRoad.z, 3.0)));
        cy += vec3(0.7, 0.8, 0.95) * mid * (cl > 1.5 ? 0.035 + 0.35 * pow(p2, 22.0) : 0.018);
      }`,
  });
  return [ribbonMesh(casing, walk, ORDER.casing), ribbonMesh(fill, asphalt, ORDER.roads)];
}

function waterMesh(city, uniforms) {
  const out = newRibbon(), V = (r) => r.map(([x, z]) => new THREE.Vector2(x, z));
  for (const w of city.water) ribbon(out, pairs(w.p), w.w / 2, 0, true);
  for (const a of city.areas.filter((q) => q.c === 'water')) {
    const outer = pairs(a.o), holes = (a.h || []).map(pairs), s = out.pos.length / 3;
    for (const [x, z] of [outer, ...holes].flat()) { out.pos.push(x, 0, z); out.road.push(0, 0, 1, 0); }
    for (const t of THREE.ShapeUtils.triangulateShape(V(outer), holes.map(V))) out.idx.push(s + t[0], s + t[1], s + t[2]);
  }
  return ribbonMesh(out, groundMaterial(uniforms, {
    ...ROAD_IO,
    color: `float r = gn(vXZ * 0.35 + uTime * 0.25) * 0.5 + gn(vXZ * 0.9 - uTime * 0.4) * 0.5;
      vec4 w1 = surf(vXZ / 9.0 + uTime * vec2(0.012, 0.02), 1.0), w2 = surf(vXZ.yx / 5.3 - uTime * vec2(0.021, 0.011), 1.0);
      sf = vec4((w1.xy + w2.xy) * 0.8, 0.16, 0.85); puddle = 0.0; tint = vec3(0.075, 0.15, 0.15);`,
    cyber: `float s = sin((vXZ.y + gn(vXZ * 0.03) * 30.0) * 0.45 + uTime * 0.6);
      cy = vec3(0.004, 0.011, 0.018) + vec3(0.02, 0.075, 0.1) * smoothstep(0.86, 1.0, s) * (1.0 - smoothstep(2.0, 7.0, fwidth(vXZ.y)));`,
    emissive: `vec3 V = normalize(cameraPosition - vec3(vXZ.x, 0.0, vXZ.y));
      float fr = 0.12 + 0.75 * pow(clamp(1.0 - V.y, 0.0, 1.0), 3.0);
      glow = uSkyTint * fr * (0.6 + 0.55 * r) * (0.8 + 1.6 * dot(sf.xy, V.xz));`,
  }), ORDER.water);
}

function railMesh(city, uniforms) {
  const out = newRibbon();
  for (const r of city.rails) { const p = pairs(r); if (p.length > 1) ribbon(out, p, 1.9, 0, false); }
  return ribbonMesh(out, groundMaterial(uniforms, {
    ...ROAD_IO,
    color: `float av = fwidth(vRoad.y), au = fwidth(vRoad.x), y = abs(vRoad.y);
      sf = ground(1.3, 0.0); tint = vec3(0.24, 0.215, 0.19) * (0.5 + 0.9 * sf.a);
      float tie = step(0.55, fract(vRoad.x / 1.1)) * step(y, 1.3);
      tint = mix(tint, vec3(0.42, 0.4, 0.37), tie * (1.0 - smoothstep(0.3, 0.9, au)) * 0.7);
      tint = mix(tint, vec3(0.5, 0.48, 0.46), (1.0 - smoothstep(0.06, 0.08 + av, abs(y - 0.76))) * 0.85);`,
    cyber: `float wy = max(fwidth(vRoad.y), 0.01), rail = mix(1.0 - smoothstep(0.08, 0.08 + wy * 1.1, abs(abs(vRoad.y) - 0.76)), 0.4, smoothstep(0.8, 2.4, wy));
      cy = cyGround(vXZ) + vec3(0.9, 0.93, 1.0) * rail * (0.2 + 0.9 * pow(fract(vRoad.x / 900.0 - uTime * 0.035), 14.0));`,
  }), ORDER.rails);
}

export function buildGround(city, uniforms) {
  const group = new THREE.Group();
  const plane = new THREE.CircleGeometry(70000, 64).rotateX(-Math.PI / 2);
  group.add(makeMesh(plane, groundMaterial(uniforms, {
    color: `float n = gn(vXZ * 0.0021) * 0.45 + gn(vXZ * 0.013) * 0.35 + gn(vXZ * 0.12) * 0.2;
      tint = mix(vec3(0.36, 0.295, 0.205), vec3(0.30, 0.285, 0.155), smoothstep(0.35, 0.68, n)) * (0.86 + 0.28 * gn(vXZ * 0.4));
      sf = ground(3.1, 4.0); tint *= 0.66 + 0.6 * sf.a;`,
  }), ORDER.base));
  group.add(areasMesh(city, uniforms), waterMesh(city, uniforms), ...roadMeshes(city, uniforms), railMesh(city, uniforms));
  return group;
}
