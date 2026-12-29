import * as THREE from 'three';

const LAT = (38.85 * Math.PI) / 180, LON = 65.797, TZ = 5, DAY = 135; // 15-may quyoshi
const col = (h) => new THREE.Color(h);

/** Mahalliy soat -> quyosh balandligi va azimuti (radian, azimut shimoldan soat yo'nalishida). */
export function sunPosition(hour) {
  const g = ((2 * Math.PI) / 365) * (DAY - 1 + (hour - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const ha = (((hour * 60 + eq + 4 * LON - 60 * TZ) / 4 - 180) * Math.PI) / 180;
  const el = Math.asin(Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(LAT) - Math.sin(LAT) * Math.cos(ha));
  return { el, az };
}
const toDir = (el, az) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));

const KEYS = [ // quyosh balandligi°, zenit, ufq, yorug'lik rangi, kuch, osmon yorug'ligi, ekspozitsiya
  [-14, '#070b18', '#141b2e', '#8fa9d8', 0.55, 0.42, 1.15],
  [-6, '#121b3a', '#3d3a55', '#8fa9d8', 0.4, 0.6, 1.1],
  [-1, '#36507f', '#d9926c', '#ff9a5c', 0.6, 1.25, 1.15],
  [5, '#5a84b8', '#f0c29a', '#ffb273', 3.0, 1.5, 1.12],
  [18, '#4a83bf', '#d8dcd8', '#ffdfb5', 3.7, 1.55, 0.95],
  [60, '#3f7dbd', '#cbdbe4', '#fff2dc', 3.9, 1.6, 0.86],
].map(([e, z, h, l, ...n]) => [e, col(z), col(h), col(l), ...n]);

export function createSky(scene, renderer, uniforms, shadowSize = 4096) {
  const su = { zenith: { value: col('#000') }, horizon: { value: col('#000') }, sunDir: { value: new THREE.Vector3() }, moonDir: { value: new THREE.Vector3() }, sunCol: { value: col('#fff') }, night: uniforms.uNight, cyber: uniforms.uCyber };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, uniforms: su,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vDir; uniform vec3 zenith, horizon, sunDir, moonDir, sunCol; uniform float night, cyber;
      float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        vec3 d = normalize(vDir); float y = max(d.y, 0.0);
        vec3 c = mix(horizon, zenith, 1.0 - pow(1.0 - y, 3.2));
        float s = max(dot(d, sunDir), 0.0), up = smoothstep(-0.12, 0.03, sunDir.y);
        c += sunCol * up * (pow(s, 7.0) * 0.16 * (1.0 - y) + pow(s, 180.0) * 0.35 + smoothstep(0.99985, 0.99993, s) * 9.0);
        float m = dot(d, moonDir);
        c += vec3(0.72, 0.8, 1.0) * night * (smoothstep(0.99978, 0.99984, m) * 1.6 + pow(max(m, 0.0), 700.0) * 0.12);
        vec3 g = d * 210.0, id = floor(g); float r = h(id);
        float star = step(0.9972, r) * (1.0 - smoothstep(0.1, 0.42, length(fract(g) - 0.5)));
        c += star * night * smoothstep(0.02, 0.3, d.y) * (0.3 + 0.9 * fract(r * 917.0));
        if (cyber > 0.5) c = mix(vec3(0.0045, 0.0055, 0.008), vec3(0.002, 0.0025, 0.004), smoothstep(0.0, 0.22, y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -100;
  dome.frustumCulled = false;
  const sun = new THREE.DirectionalLight('#fff', 3), hemi = new THREE.HemisphereLight('#fff', '#8d7a5c', 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  scene.add(dome, sun, sun.target, hemi);
  scene.fog = new THREE.FogExp2('#fff', 0.000085);

  const lightDir = new THREE.Vector3(0, 1, 0), last = { x: 1e9, z: 0, half: 0, dirty: true };
  return {
    setTime(hour) {
      const { el, az } = sunPosition(hour), deg = (el * 180) / Math.PI;
      let k = 0;
      while (k < KEYS.length - 2 && KEYS[k + 1][0] < deg) k++;
      const a = KEYS[k], b = KEYS[k + 1], t = THREE.MathUtils.clamp((deg - a[0]) / (b[0] - a[0]), 0, 1), num = (i) => a[i] + (b[i] - a[i]) * t;
      su.zenith.value.lerpColors(a[1], b[1], t);
      su.horizon.value.lerpColors(a[2], b[2], t);
      su.sunDir.value.copy(toDir(el, az));
      su.moonDir.value.copy(toDir(0.5, az + Math.PI));
      su.sunCol.value.lerpColors(a[3], b[3], t);
      scene.fog.color.copy(su.horizon.value);
      const day = deg > -3;
      sun.color.lerpColors(a[3], b[3], t);
      // Quyosh va oy almashganda yorug'lik nolga tushadi: soya sakramaydi
      sun.intensity = num(4) * THREE.MathUtils.smoothstep(Math.abs(deg + 3), 0, 2.5);
      lightDir.copy(day ? toDir(Math.max(el, 0.045), az) : toDir(0.75, az + Math.PI));
      hemi.color.copy(su.zenith.value).lerp(su.horizon.value, 0.55);
      hemi.groundColor.set('#8d7a5c').multiplyScalar(0.25 + 0.75 * THREE.MathUtils.smoothstep(deg, -8, 15));
      hemi.intensity = num(5) * 1.5;
      renderer.toneMappingExposure = num(6);
      uniforms.uNight.value = 1 - THREE.MathUtils.smoothstep(deg, -5, 4);
      uniforms.uSkyTint.value.copy(su.zenith.value).lerp(su.horizon.value, 0.45);
      if (uniforms.uCyber.value) { renderer.toneMappingExposure = 1.25; scene.fog.color.set('#07080c'); }
      scene.fog.density = uniforms.uCyber.value ? 0.00012 : 0.000085;
      last.dirty = true;
      return { deg, night: uniforms.uNight.value };
    },
    /** Soya kamerasini ko'rinayotgan hududga moslaydi; faqat kerak bo'lganda qayta chizadi. */
    follow(target, distance) {
      if (uniforms.uCyber.value) return; // cyber rejimda soya yo'q
      const half = THREE.MathUtils.clamp(distance * 0.95, 180, 3600), moved = Math.hypot(target.x - last.x, target.z - last.z);
      if (!last.dirty && moved < half * 0.12 && Math.abs(half / last.half - 1) < 0.12) return;
      Object.assign(last, { x: target.x, z: target.z, half, dirty: false });
      const cam = sun.shadow.camera;
      cam.left = cam.bottom = -half * 1.25; cam.right = cam.top = half * 1.25;
      cam.near = 10; cam.far = half * 5 + 600;
      cam.updateProjectionMatrix();
      const texel = (half * 2.5) / shadowSize;
      sun.shadow.normalBias = texel * 1.2;
      sun.shadow.bias = -(texel * 0.8 + 0.03) / (cam.far - cam.near);
      sun.target.position.set(target.x, 0, target.z);
      sun.position.copy(sun.target.position).addScaledVector(lightDir, half * 2.5 + 200);
      sun.target.updateMatrixWorld();
      renderer.shadowMap.needsUpdate = true;
    },
    refresh() { last.dirty = true; },
  };
}
