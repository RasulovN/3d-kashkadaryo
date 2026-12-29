import * as THREE from 'three';

const LAYER = 1, REACH = 4.5, W = 512, H = 288; // yo'l chiziqlari faqat orqa kameraga ko'rinadigan qatlamda
const COLORS = { red: [1, 0.06, 0.04], yellow: [1, 0.62, 0.02], green: [0.05, 0.85, 0.2], white: [0.75, 0.8, 0.85] };
const zone = (s) => (s <= 1 ? COLORS.red : s <= 2.5 ? COLORS.yellow : COLORS.green);

/** Orqaga yurganda bamperdagi videokamera: keng burchak, linza egriligi va rul bo'yicha egiladigan yo'l chiziqlari. */
export function createRearCam(renderer, scene, world) {
  const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, stencilBuffer: true }), cam = new THREE.PerspectiveCamera(78, W / H, 0.05, 420);
  cam.layers.enable(LAYER);
  const MAX = 160 * 6, pos = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3), col = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', pos.setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', col.setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, opacity: 0.92, fog: false }));
  lines.layers.set(LAYER); lines.frustumCulled = false; lines.renderOrder = 40; lines.visible = false;
  scene.add(lines);

  const material = new THREE.ShaderMaterial({
    depthTest: true, uniforms: { map: { value: target.texture }, gain: { value: 1 }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float gain, time; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float r = dot(p, p);
        vec2 q = p * (0.80 + 0.10 * r); q.x = -q.x; // bochkasimon egrilik; ko'zgudagidek: chap tomon chapda
        vec3 c = texture2D(map, q * 0.5 + 0.5).rgb * gain;
        c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.86);
        c *= 1.0 - 0.34 * smoothstep(0.7, 2.0, r);
        c *= 0.97 + 0.03 * sin(vUv.y * 860.0);
        c += (fract(sin(dot(floor(vUv * vec2(320.0, 180.0)), vec2(12.9, 78.2)) + time) * 43758.5) - 0.5) * 0.05 * (0.02 + dot(c, vec3(0.33)));
        gl_FragColor = vec4(max(c, 0.0), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const flat = new THREE.Scene(), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.position.z = -1; flat.add(quad);
  const box = document.querySelector('#rear'), label = document.querySelector('#rear-d'), size = new THREE.Vector2();
  let rect = null, checked = 0;
  addEventListener('resize', () => { if (api.on) rect = box.getBoundingClientRect(); });

  /** Shu rul bilan s metr orqaga yurilganda bamperdagi nuqta: physics.js bilan bir xil burilish. */
  const place = (car, s, off, steer) => {
    const k = Math.tan(steer) / car.spec.wb, a = -k * s, hl = car.spec.L / 2;
    const px = Math.abs(k) < 1e-4 ? -s : -Math.sin(k * s) / k, pz = Math.abs(k) < 1e-4 ? 0 : (1 - Math.cos(k * s)) / k;
    const lx = px - Math.cos(a) * hl - Math.sin(a) * off, lz = pz - Math.sin(a) * hl + Math.cos(a) * off, c = Math.cos(car.yaw), n = Math.sin(car.yaw);
    return [car.x + c * lx - n * lz, car.z + n * lx + c * lz];
  };
  let count = 0;
  const strip = (pts, width, color) => {
    for (let i = 0; i + 1 < pts.length && count + 6 <= MAX; i++) {
      const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * width, nz = ((b[0] - a[0]) / l) * width, c = typeof color === 'function' ? color(i) : color;
      for (const [p, k] of [[a, 1], [a, -1], [b, 1], [b, 1], [a, -1], [b, -1]]) { pos.setXYZ(count, p[0] + nx * k, 0.04, p[1] + nz * k); col.setXYZ(count++, ...c); }
    }
  };
  const draw = (car) => {
    const half = car.spec.W / 2 + 0.08, N = 26, S = Array.from({ length: N + 1 }, (_, i) => 0.25 + ((REACH - 0.25) * i) / N);
    count = 0;
    for (const o of [-half, half]) {
      if (Math.abs(car.steer) > 0.03) strip([S[0], 1, 2.5, REACH].map((s) => place(car, s, o, 0)), 0.018, COLORS.white);
      strip(S.map((s) => place(car, s, o, car.steer)), 0.045, (i) => zone(S[i]));
    }
    for (const s of [1, 2.5, REACH]) strip([place(car, s, -half, car.steer), place(car, s, half, car.steer)], 0.04, zone(s));
    geo.setDrawRange(0, count); pos.needsUpdate = col.needsUpdate = true;
  };
  /** Yo'l ustidagi eng yaqin to'siqqacha masofa. */
  const obstacle = (car, others) => {
    const near = others.filter((o) => o.on && Math.hypot(o.x - car.x, o.z - car.z) < 12);
    for (let s = 0; s <= REACH; s += 0.15) for (const o of [-0.9, -0.45, 0, 0.45, 0.9]) {
      const [x, z] = place(car, s, (o * car.spec.W) / 2, car.steer);
      if (world.collide(x, z, 0.1) || world.hitTrunk(x, z, 0.1)) return s;
      for (const t of near) { const dx = x - t.x, dz = z - t.z, c = Math.cos(t.a), n = Math.sin(t.a); if (Math.abs(dx * c + dz * n) < 2.2 && Math.abs(-dx * n + dz * c) < 0.92) return s; }
    }
    return null;
  };

  const api = {
    on: false, cam, target, distance: null,
    show(on, view) {
      api.on = on; box.hidden = !on; checked = 0;
      if (on) rect = box.getBoundingClientRect();
      const s = view.cabin.screen; s.mesh.material = on ? material : s.material;
    },
    render(car, view, { night, light, others, frame }) {
      if (frame - checked > 5 || !checked) {
        checked = frame; const d = (api.distance = obstacle(car, others));
        label.textContent = d === null ? 'Orqa boʻsh' : d < 0.3 ? 'Toʻxtang!' : `${d.toFixed(1)} m`;
        label.className = d === null ? '' : d < 1 ? 'stop' : d < 2.5 ? 'warn' : '';
      }
      if (frame % (night > 0.3 ? 3 : 2)) return;
      material.uniforms.gain.value = 1 + night * 1.6; material.uniforms.time.value = (frame % 97) * 0.37;
      draw(car);
      const c = Math.cos(car.yaw), n = Math.sin(car.yaw), h = car.spec.L / 2 + 0.02, seen = view.root.visible, power = light.intensity, angle = light.angle, soft = light.penumbra;
      cam.position.set(car.x - c * h, 0.98, car.z - n * h); cam.lookAt(car.x - c * (h + 2.6), 0, car.z - n * (h + 2.6));
      // Orqaga yurish chirog'i: yangi chiroq qo'shmaslik uchun fara shu kadrda orqaga qaratiladi
      const lp = light.position.clone(), lt = light.target.position.clone();
      light.intensity = night > 0.3 ? 34 : 0; light.angle = 1.15; light.penumbra = 1; light.position.set(car.x - c * h, 0.9, car.z - n * h); light.target.position.set(car.x - c * (h + 5), 0, car.z - n * (h + 5)); light.target.updateMatrixWorld();
      view.root.visible = false; lines.visible = true;
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
      view.root.visible = seen; lines.visible = false;
      light.intensity = power; light.angle = angle; light.penumbra = soft; light.position.copy(lp); light.target.position.copy(lt); light.target.updateMatrixWorld();
    },
    overlay() {
      const auto = renderer.autoClear;
      renderer.getSize(size); renderer.autoClear = false;
      renderer.setViewport(rect.left, size.y - rect.bottom, rect.width, rect.height); renderer.clearDepth();
      renderer.render(flat, ortho);
      renderer.setViewport(0, 0, size.x, size.y); renderer.autoClear = auto;
    },
  };
  return api;
}
