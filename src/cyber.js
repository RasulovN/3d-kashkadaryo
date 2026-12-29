import * as THREE from 'three';
import { EdgeCollector, addBuilding, CHUNK } from './buildings.js';
import { TOUR } from './landmarks.js';

const FAR = 6500;
const LINE = {
  vertexShader: `varying float vY, vD;
    void main(){ vY = position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying float vY, vD; uniform vec3 color;
    void main(){
      float fade = exp(-vD * 0.00042);
      float tall = smoothstep(3.0, 26.0, vY);
      gl_FragColor = vec4(color * (0.15 + 0.3 * tall) * (0.12 + fade) + 0.008, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** Bezak uchun oqim yoylari: haqiqiy qatnov ma'lumoti emas. */
function arcs(uniforms) {
  const group = new THREE.Group();
  const material = (seed, hex) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: uniforms.uTime, seed: { value: seed }, color: { value: new THREE.Color(hex) } },
    // Yaqindan qaralganda ham ingichka qolishi uchun radius masofaga bog'langan
    vertexShader: `varying float vU; void main(){ vU = uv.x; vec3 c = position - normal * 1.5;
      float r = clamp(distance(cameraPosition, c) * 0.0009, 0.12, 2.2);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(c + normal * r, 1.0); }`,
    fragmentShader: `varying float vU; uniform float uTime, seed; uniform vec3 color;
      void main(){
        float p = fract(vU - uTime * 0.09 + seed), tail = pow(p, 5.0);
        float ends = smoothstep(0.0, 0.06, vU) * smoothstep(1.0, 0.94, vU);
        gl_FragColor = vec4(color * (0.1 + 1.5 * tail) * ends, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  let n = 0;
  for (let i = 0; i < TOUR.length; i++) for (const step of [1, 3]) {
    const a = TOUR[i], b = TOUR[(i + step) % TOUR.length], L = Math.hypot(a[2] - b[2], a[3] - b[3]);
    if (L < 300) continue;
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(a[2], 8, a[3]), new THREE.Vector3((a[2] + b[2]) / 2, 40 + L * 0.2, (a[3] + b[3]) / 2), new THREE.Vector3(b[2], 8, b[3]));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 72, 1.5, 4), material((n * 0.37) % 1, n++ % 3 ? '#ffe2bd' : '#ff7a35')));
  }
  return group;
}

export function createCyber({ scene, city, uniforms, buildings, landmarks }) {
  const group = new THREE.Group(), lineMat = new THREE.ShaderMaterial({ ...LINE, uniforms: { color: { value: new THREE.Color('#dfe6f2') } } });
  const landmarkLine = new THREE.ShaderMaterial({ ...LINE, uniforms: { color: { value: new THREE.Color('#ff9a5c').multiplyScalar(2.2) } } });
  const solid = new THREE.MeshBasicMaterial({ color: '#030405', polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4 });
  group.visible = false;
  scene.add(group);
  let built = false;
  const original = new Map();

  async function build(focus) {
    built = true;
    group.add(arcs(uniforms));
    landmarks.updateMatrixWorld(true);
    const meshes = [];
    landmarks.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const o of meshes) {
      original.set(o, o.material);
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 4), landmarkLine);
      l.applyMatrix4(o.matrixWorld);
      group.add(l);
    }
    const buckets = new Map();
    for (let i = 0; i < city.count; i++) {
      const b = city.building(i), x = Math.floor(b.ring[0][0] / CHUNK), z = Math.floor(b.ring[0][1] / CHUNK), key = x + ',' + z;
      if (!buckets.has(key)) buckets.set(key, { d: Math.hypot((x + 0.5) * CHUNK - focus.x, (z + 0.5) * CHUNK - focus.z), list: [] });
      buckets.get(key).list.push(b);
    }
    // Yaqin bo'laklar birinchi: chiziqlar markazdan tashqariga tarqaladi
    let last = performance.now();
    for (const { list } of [...buckets.values()].sort((p, q) => p.d - q.d)) {
      const E = new EdgeCollector();
      for (const b of list) addBuilding(E, b);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(E.pos, 3));
      g.computeBoundingSphere();
      const l = new THREE.LineSegments(g, lineMat);
      l.matrixAutoUpdate = false;
      l.userData.city = true;
      group.add(l);
      if (performance.now() - last > 12) { await new Promise((r) => requestAnimationFrame(r)); last = performance.now(); }
    }
  }

  return {
    set(on, focus) {
      uniforms.uCyber.value = on ? 1 : 0;
      group.visible = on;
      const fill = buildings.children[0].material;
      Object.assign(fill, { polygonOffset: on, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4 });
      if (on && !built) build(focus);
      for (const [mesh, mat] of original) mesh.material = on ? solid : mat;
    },
    update(cam) {
      for (const c of group.children) if (c.userData.city) c.visible = c.geometry.boundingSphere.distanceToPoint(cam) < FAR;
    },
  };
}

const el = (s) => document.querySelector(s);
/** HUD: barcha qiymatlar kamera, soat va OSM nomlaridan olinadi. */
export function createHud(city) {
  const near = city.places.filter(([n, k]) => n.length < 30 && !/ovqat|bino/.test(k));
  let at = 0;
  return (view) => {
    if (performance.now() - at < 200) return;
    at = performance.now();
    const d = new Date(Date.now() + 5 * 3600e3), [lat, lon] = city.toLatLon(view.x, view.z);
    el('#hud-clock').textContent = d.toISOString().slice(11, 19);
    el('#hud-date').textContent = d.toISOString().slice(0, 10);
    el('#hud-pos').textContent = `${lat.toFixed(4)} N  ${lon.toFixed(4)} E`;
    el('#hud-cam').textContent = `MASOFA ${String(Math.round(view.dist)).padStart(4, '0')} M`;
    el('#hud-az').textContent = `AZIMUT ${(((-view.az % 360) + 360) % 360).toFixed(1).padStart(5, '0')}`;
    const top = near.map((p) => [p[0], Math.hypot(p[2] - view.x, p[3] - view.z)]).sort((a, b) => a[1] - b[1]).slice(0, 4);
    el('#hud-near').replaceChildren(...top.flatMap(([n, m]) => [Object.assign(document.createElement('dt'), { textContent: n }), Object.assign(document.createElement('dd'), { textContent: Math.round(m) + ' m' })]));
  };
}
