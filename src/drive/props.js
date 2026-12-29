import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LAMPS = 150, RAIN = 1400;
export function createProps(scene, world, uniforms) {
  const metal = new THREE.MeshLambertMaterial({ color: '#4b5157' }), o = new THREE.Object3D();
  const pole = mergeGeometries([new THREE.CylinderGeometry(0.06, 0.11, 7.6, 7).translate(0, 3.8, 0), new THREE.CylinderGeometry(0.045, 0.05, 2, 6).rotateX(Math.PI / 2 - 0.12).translate(0, 7.6, 0.95)]);
  const lamps = new THREE.InstancedMesh(pole, metal, LAMPS), bulbMat = new THREE.MeshBasicMaterial({ color: '#d9d6cc' }), bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.09, 0.62).translate(0, 7.68, 1.9), bulbMat, LAMPS);
  bulbs.instanceMatrix = lamps.instanceMatrix;
  lamps.frustumCulled = bulbs.frustumCulled = false;
  // Svetoforlar
  const S = world.stops, posts = new THREE.InstancedMesh(mergeGeometries([new THREE.CylinderGeometry(0.06, 0.08, 3.4, 8).translate(0, 1.7, 0), new THREE.BoxGeometry(0.3, 0.98, 0.36).translate(0, 3.7, 0)]), new THREE.MeshLambertMaterial({ color: '#24282b' }), S.length);
  const lights = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.115, 0.115, 0.05, 16).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial(), S.length * 3), state = new Array(S.length).fill(-1);
  const lines = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#c9c9c4', depthTest: false, depthWrite: false }), S.length);
  lines.renderOrder = -52; // yo'l ustida, binolar ostida
  S.forEach((s, i) => {
    const h = s.w / 2 + 0.9, x = s.x - s.dz * h, z = s.z + s.dx * h, a = Math.atan2(-s.dz, s.dx) + Math.PI;
    o.scale.set(1, 1, 1); o.position.set(x, 0, z); o.rotation.set(0, a, 0); o.updateMatrix(); posts.setMatrixAt(i, o.matrix);
    for (let k = 0; k < 3; k++) { o.position.set(x - s.dx * 0.17, 4.0 - k * 0.3, z - s.dz * 0.17); o.updateMatrix(); lights.setMatrixAt(i * 3 + k, o.matrix); }
    const half = s.one ? s.w : s.w / 2, off = s.one ? 0 : s.w / 4;
    o.position.set(s.x - s.dz * off, 0.01, s.z + s.dx * off); o.scale.set(1, 1, half - 0.6); o.updateMatrix(); lines.setMatrixAt(i, o.matrix);
  });
  posts.frustumCulled = lights.frustumCulled = lines.frustumCulled = false;
  // Yomg'ir: kamera atrofida takrorlanadigan quti
  const rp = new Float32Array(RAIN * 6), ra = new Float32Array(RAIN * 2);
  for (let i = 0; i < RAIN; i++) { const p = [Math.random() * 40, Math.random() * 18, Math.random() * 40]; rp.set([...p, ...p], i * 6); ra[i * 2 + 1] = 1; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('aEnd', new THREE.BufferAttribute(ra, 1));
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: uniforms.uTime, vel: { value: new THREE.Vector3() } },
    vertexShader: `attribute float aEnd; uniform float uTime; uniform vec3 vel; void main(){ vec3 b = vec3(40.0, 18.0, 40.0), p = position; p.y -= uTime * 17.0; p = mod(p - cameraPosition, b) - b * 0.5 + cameraPosition; p += aEnd * (vec3(0.0, 0.42, 0.0) + vel * 0.022); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.62, 0.68, 0.74, 0.34); }' }));
  rain.frustumCulled = false; rain.visible = false;
  // Manzil belgisi
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 16, 40, 1, true).translate(0, 8, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: uniforms.uTime, color: { value: new THREE.Color('#2f8bff') } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vU; uniform float uTime; uniform vec3 color; void main(){ float a = pow(1.0 - vU.y, 2.2) * (0.5 + 0.22 * step(0.5, fract(vU.y * 9.0 - uTime * 0.7))); gl_FragColor = vec4(color, a); }' }));
  beam.visible = false; beam.frustumCulled = false;
  scene.add(lamps, bulbs, posts, lights, lines, rain, beam);
  const last = { x: 1e9, z: 0 }, OFF = [new THREE.Color('#0d2a14'), new THREE.Color('#2c2408'), new THREE.Color('#300c0a')], ON = [new THREE.Color(0.1, 3.4, 0.9), new THREE.Color(3.6, 2.0, 0.1), new THREE.Color(4.2, 0.18, 0.1)];
  return {
    beam, rain,
    update(car, time) {
      if (Math.hypot(car.x - last.x, car.z - last.z) > 45) {
        Object.assign(last, { x: car.x, z: car.z });
        const list = world.lampsNear(car.x, car.z, 300, LAMPS);
        o.scale.set(1, 1, 1);
        list.forEach((l, i) => { o.position.set(l.x, 0, l.z); o.rotation.set(0, l.a, 0); o.updateMatrix(); lamps.setMatrixAt(i, o.matrix); });
        lamps.count = bulbs.count = list.length;
        lamps.instanceMatrix.needsUpdate = true;
      }
      const n = uniforms.uNight.value;
      bulbMat.color.setRGB(0.8 + n * 3.4, 0.78 + n * 2.5, 0.72 + n * 1.3);
      S.forEach((s, i) => {
        const st = world.signal(s, time);
        if (st === state[i]) return;
        state[i] = st;
        for (let k = 0; k < 3; k++) { const c = 2 - k; lights.setColorAt(i * 3 + k, c === st ? ON[c] : OFF[c]); }
        lights.instanceColor.needsUpdate = true;
      });
      rain.material.uniforms.vel.value.set(car.vx, 0, car.vz);
    },
  };
}

/** Yo'l ustidagi navigator chizig'i. */
export function createRouteLine(scene, uniforms) {
  const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: uniforms.uTime, from: { value: 0 } },
    vertexShader: 'attribute vec2 aU; varying vec2 vU; void main(){ vU = aU; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vU; uniform float uTime, from; void main(){ if (vU.x < from) discard; float c = step(fract((vU.x + abs(vU.y) * 1.3 - uTime * 5.0) / 9.0), 0.16) * step(abs(vU.y), 0.72);
      gl_FragColor = vec4(mix(vec3(0.03, 0.3, 0.95), vec3(0.85, 0.93, 1.0), c), 1.0);
      #include <colorspace_fragment>
    }` });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.renderOrder = -51; mesh.frustumCulled = false; mesh.visible = false;
  scene.add(mesh);
  return {
    mesh,
    set(route) {
      mesh.visible = !!route;
      if (!route) return;
      const pos = [], u = [], idx = [], p = route.pts, H = 0.95;
      let L = 0;
      p.forEach((b, i) => {
        const a = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / l, nz = (c[0] - a[0]) / l;
        if (i) L += Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (const s of [-1, 1]) { pos.push(b[0] + nx * H * s, 0, b[1] + nz * H * s); u.push(L, s); }
        if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx);
      mesh.geometry.dispose(); mesh.geometry = g;
      mat.uniforms.from.value = 0;
    },
    trim(u) { mat.uniforms.from.value = u; },
  };
}
