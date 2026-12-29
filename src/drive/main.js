import '@fontsource-variable/inter';
import '../style.css';
import './drive.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadCity } from '../data.js';
import { normalize } from '../text.js';
import { buildCity } from '../buildings.js';
import { buildGround } from '../ground.js';
import { buildTrees } from '../nature.js';
import { buildLandmarks, TOUR } from '../landmarks.js';
import { KURANT } from '../monuments.js';
import { SURFACE } from '../textures.js';
import { createSky } from '../sky.js';
import { createCyber } from '../cyber.js';
import { createWorld } from './world.js';
import { createCar } from './physics.js';
import { buildPlayerCar, CARS, COLORS, disposeCar } from './cars.js';
import { createTraffic } from './traffic.js';
import { createRearCam } from './rearcam.js';
import { createPeers } from './peers.js';
import { connect, FLAG, myName, onlineList, shownName } from '../online.js';
import { createProps, createRouteLine } from './props.js';
import { createAudio } from './audio.js';
import { createBigMap, drawMini } from './map.js';
import { clockText, drawGauge, MODES, som, TEMPLATE } from './hud.js';

document.title = 'Live Drive, Qarshi';
for (const n of [...document.body.children]) if (!n.matches('#scene, #loader, script')) n.remove(); // xarita interfeysi bu sahifada kerak emas
document.body.insertAdjacentHTML('beforeend', TEMPLATE);
const $ = (s) => document.querySelector(s), clamp = THREE.MathUtils.clamp;
const loader = $('#loader'), loadText = $('#load-text'), bar = loader.querySelector('progress');
const store = { car: 'cobalt', color: COLORS[0][1], plate: '70 A 777 QD', money: 50000, best: 0, sound: true, mirror: true };
try { Object.assign(store, JSON.parse(localStorage.getItem('qarshi-drive') || '{}')); } catch { /* buzilgan saqlov: standart qiymatlar */ }
const save = () => { try { localStorage.setItem('qarshi-drive', JSON.stringify(store)); } catch { /* maxfiy rejim */ } };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

async function start() {
  const canvas = $('#scene');
  canvas.setAttribute('aria-label', 'Qarshi koʻchalarida mashina haydash');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, 0.3, 7000);
  const uniforms = { uNight: { value: 0 }, uTime: { value: 0 }, uCyber: { value: 0 }, uSkyTint: { value: new THREE.Color() } };
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, stencilBuffer: true, samples: 2, resolveDepthBuffer: false, resolveStencilBuffer: false })), bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.4, 0.9);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());

  const city = await loadCity();
  loadText.textContent = 'Shahar qurilmoqda';
  const sky = createSky(scene, renderer, uniforms, 2048);
  const skyDome = scene.children.filter((o) => o.isMesh || o.isPoints);
  scene.add(buildGround(city, uniforms));
  const buildings = await buildCity(city, uniforms, (p) => { bar.value = 0.1 + p * 0.6; });
  loadText.textContent = 'Yoʻllar ulanmoqda';
  bar.value = 0.75;
  await new Promise((r) => setTimeout(r));
  const trees = buildTrees(city), landmarks = buildLandmarks(city), world = createWorld(city);
  scene.add(buildings, trees, landmarks);
  const cyber = createCyber({ scene, city, uniforms, buildings, landmarks }), traffic = createTraffic(world, uniforms), props = createProps(scene, world, uniforms), line = createRouteLine(scene, uniforms), audio = createAudio();
  scene.add(traffic.group);
  audio.set(store.sound);
  const net = connect(), peers = createPeers(scene, net);
  bar.value = 0.95;
  const headlight = new THREE.SpotLight('#fff0d2', 0, 75, 0.52, 0.65, 1.1);
  scene.add(headlight, headlight.target);

  // ---------- Mashina ----------
  let spec = CARS.find((c) => c.id === store.car) || CARS[0], view = null;
  const car = createCar(spec), L = { head: false, brake: false, blink: 0, hazard: false, tick: false, rev: false };
  let env = null;
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envMat = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 d; uniform vec3 a, b; void main(){ float y = normalize(d).y; vec3 g = vec3(0.09, 0.08, 0.065) * (0.25 + b.r); gl_FragColor = vec4(y < 0.0 ? mix(b * 0.45, g, smoothstep(0.0, 0.12, -y)) : mix(b * 1.15, a, pow(y, 0.55)), 1.0); float az = floor(atan(d.z, d.x) * 7.0), h = 0.06 + 0.13 * fract(sin(az * 12.9) * 43758.5); if (y >= 0.0 && y < h) gl_FragColor.rgb *= 0.42; }' });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), envMat));
  const applyEnv = () => { if (!env) return; if (view) for (const m of view.envMaterials) { m.envMap = env.texture; m.envMapIntensity = 1; m.needsUpdate = true; } traffic.env(env.texture); peers.env(env.texture); };
  const mirrorCam = new THREE.PerspectiveCamera(20, 3.8, 0.5, 420), mirrorRT = new THREE.WebGLRenderTarget(304, 80, { type: THREE.HalfFloatType, stencilBuffer: true });
  const rear = createRearCam(renderer, scene, world);
  mirrorRT.texture.wrapS = THREE.RepeatWrapping; mirrorRT.texture.repeat.x = -1; mirrorRT.texture.offset.x = 1;
  const loadCar = () => {
    if (rear.on) rear.show(false, view);
    if (view) { scene.remove(view.root); disposeCar(view.root); }
    car.spec = spec;
    view = buildPlayerCar(spec, store.color, store.plate);
    view.cabin.mirror.material.map = mirrorRT.texture; view.cabin.mirror.material.color.set('#ffffff');
    scene.add(view.root);
    applyEnv();
    net.me({ car: spec.id, color: store.color, plate: store.plate });
    $('#car-name').textContent = spec.name; $('#car-plant').textContent = spec.plant;
    $('#specs').innerHTML = [['Quvvat', spec.hp + ' o.k.'], ['Vazn', spec.mass + ' kg'], ['Uzunlik', spec.L.toFixed(2) + ' m']].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  };

  // ---------- Vaqt, ob-havo, cyber ----------
  let hour = 12, rain = false, fog = false, neon = false, simple = false;
  const tashkent = () => { const d = new Date(Date.now() + 5 * 3600e3); return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600; };
  const setHour = (h) => {
    hour = ((h % 24) + 24) % 24;
    const { night } = sky.setTime(hour);
    if (!neon) {
      if (rain || fog) { const g = 0.42 * (1 - night) + 0.05; scene.fog.color.setRGB(g * 0.93, g, g * 1.06); }
      scene.fog.density = fog ? 0.011 : rain ? 0.0026 : 0.00022;
    }
    // Bulutli kunda osmon gumbazi o'rniga bir tekis rang
    const cloudy = (rain || fog) && !neon;
    scene.background = cloudy ? scene.fog.color : null;
    for (const o of skyDome) o.visible = !cloudy;
    SURFACE.uWet.value = rain && !neon ? 1 : 0;
    landmarks.userData.setTime(hour, night);
    envMat.uniforms.a.value.copy(uniforms.uSkyTint.value).multiplyScalar(rain ? 0.7 : 1); envMat.uniforms.b.value.copy(scene.fog.color);
    env?.dispose(); env = pmrem.fromScene(envScene, 0.02); applyEnv();
    bloom.strength = neon ? 0.34 : 0.26; bloom.threshold = neon ? 0.35 : 0.95;
    L.head = night > 0.3 || rain || fog;
  };
  const setNeon = (on) => { neon = on; document.body.classList.toggle('neon', on); cyber.set(on, car); trees.visible = !on; setHour(hour); };
  const setRain = (on) => { rain = on; props.rain.visible = on; setHour(hour); };

  // ---------- Kiritish ----------
  const keys = new Set(), hold = {}, input = { gas: 0, brake: 0, steer: 0, hand: false };
  const typing = (e) => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  const actions = {};
  const KEY = { KeyC: 'cam', KeyM: 'map', Escape: 'pause', KeyP: 'pause', KeyR: 'reset', KeyL: 'light', KeyQ: 'left', KeyE: 'right', KeyF: 'hazard', KeyT: 'chat', Enter: 'chat' };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape' && !$('#bigmap').hidden) return actions.map();
    if (typing(e) || state === 'menu') return;
    if (/^(Arrow|Space)/.test(e.code) && !e.target.closest('button')) e.preventDefault();
    if (e.code === 'Space' && state === 'drive') { e.preventDefault(); document.activeElement?.blur(); }
    keys.add(e.code);
    if (e.code === 'KeyH') audio.horn(true);
    if (KEY[e.code]) { e.preventDefault(); if (!e.repeat) actions[KEY[e.code]]?.(); }
  });
  addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyH') audio.horn(false); });
  addEventListener('blur', () => { keys.clear(); for (const k in hold) hold[k] = false; audio.horn(false); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'drive') { actions.pause(); share(true); } });
  for (const b of document.querySelectorAll('[data-hold]')) {
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); hold[b.dataset.hold] = true; });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { hold[b.dataset.hold] = false; });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  /** Boshqalarga holatimiz. To'xtatilganda mashina joyida turgan bo'lib ko'rinadi. */
  const share = (force) => {
    const live = state === 'drive', l = L.hazard || L.blink < 0, r = L.hazard || L.blink > 0;
    net.move({ x: car.x, z: car.z, yaw: car.yaw, steer: car.steer, speed: live ? car.speed : 0 }, (L.head ? FLAG.head : 0) | (L.brake ? FLAG.brake : 0) | (l ? FLAG.left : 0) | (r ? FLAG.right : 0) | (L.rev ? FLAG.reverse : 0) | (live && keys.has('KeyH') ? FLAG.horn : 0) | (live ? 0 : FLAG.away), force);
  };
  const readInput = () => {
    const on = (...c) => c.some((k) => keys.has(k));
    let gas = on('KeyW', 'ArrowUp') || hold.gas ? 1 : 0, brake = on('KeyS', 'ArrowDown') || hold.brake ? 1 : 0, steer = (on('KeyD', 'ArrowRight') || hold.right ? 1 : 0) - (on('KeyA', 'ArrowLeft') || hold.left ? 1 : 0), hand = on('Space') || !!hold.hand;
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (pad) { gas = Math.max(gas, pad.buttons[7].value); brake = Math.max(brake, pad.buttons[6].value); if (Math.abs(pad.axes[0]) > 0.12) steer = pad.axes[0]; hand ||= pad.buttons[0].pressed; }
    Object.assign(input, { gas, brake, steer, hand });
  };

  // ---------- Kamera ----------
  const CAMS = [['chase', 'Orqadan'], ['cabin', 'Salondan'], ['hood', 'Kapotdan'], ['far', 'Yuqoridan'], ['cine', 'Kino']];
  let cam = 0, orbit = { a: 0, p: 0, t: 9, d: 1 }, menuA = 0.9, camYaw = 0, shake = 0;
  const cine = new THREE.Vector3(1e9, 0, 0), eye = new THREE.Vector3(), look = new THREE.Vector3();
  const setCam = (i) => { cam = i; const id = CAMS[i][0]; $('#cam-name').textContent = CAMS[i][1]; view.setInside(id === 'cabin' && state !== 'menu'); document.body.classList.toggle('inside', id === 'cabin'); orbit.a = orbit.p = 0; cine.x = 1e9; };
  let grab = null;
  canvas.addEventListener('pointerdown', (e) => { grab = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!grab) return; const dx = (e.clientX - grab.x) * 0.006, dy = (e.clientY - grab.y) * 0.004; grab = { x: e.clientX, y: e.clientY }; if (state === 'menu') menuA += dx; else { orbit.a += dx; orbit.p = clamp(orbit.p + dy, -0.35, 0.9); orbit.t = 0; } });
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => { grab = null; });
  canvas.addEventListener('wheel', (e) => { orbit.d = clamp(orbit.d * Math.exp(e.deltaY * 0.001), 0.6, 2.2); }, { passive: true });
  const placeCamera = (dt) => {
    const id = state === 'menu' ? 'menu' : CAMS[cam][0], s = spec;
    let fov = 58, near = 0.3;
    if (id === 'menu') {
      if (!grab && !reduced) menuA += dt * 0.12;
      const d = innerWidth < 768 ? 10 : 6.6, a = -car.yaw + menuA;
      camera.position.set(car.x + Math.cos(a) * d, 1.75, car.z - Math.sin(a) * d); look.set(car.x, s.H * 0.42, car.z); fov = 42;
    } else if (id === 'cabin' || id === 'hood') {
      orbit.t += dt; if (orbit.t > 1.2 && !grab) { orbit.a *= Math.exp(-dt * 5); orbit.p *= Math.exp(-dt * 5); }
      const p = id === 'cabin' ? view.eye : view.hood; near = id === 'cabin' ? 0.06 : 0.2; fov = id === 'cabin' ? 68 : 64;
      view.root.updateMatrixWorld(true);
      camera.position.set(...p).applyMatrix4(view.body.matrixWorld);
      const a = car.yaw + (keys.has('KeyB') ? Math.PI : 0) - orbit.a + car.steer * (id === 'cabin' ? 0.22 : 0);
      look.set(camera.position.x + Math.cos(a) * 10, camera.position.y - 0.75 - orbit.p * 9 + Math.sin(car.pitch) * 10, camera.position.z + Math.sin(a) * 10);
    } else if (id === 'cine') {
      const d = Math.hypot(cine.x - car.x, cine.z - car.z);
      if (d > 46) { const f = Math.sign(car.speed || 1) * 26, px = -Math.sin(car.yaw), pz = Math.cos(car.yaw), sd = Math.random() < 0.5 ? 1 : -1; for (const off of [6.5, 4.5, 3]) { cine.set(car.x + Math.cos(car.yaw) * f + px * off * sd, 1 + Math.random() * 1.6, car.z + Math.sin(car.yaw) * f + pz * off * sd); if (!world.collide(cine.x, cine.z, 1)) break; } }
      camera.position.copy(cine); look.set(car.x, 0.8, car.z); fov = clamp(62 - d * 0.75, 22, 58);
    } else {
      orbit.t += dt; if (orbit.t > 1.6 && !grab && Math.abs(car.speed) > 1) { orbit.a *= Math.exp(-dt * 3); orbit.p *= Math.exp(-dt * 3); }
      const back = keys.has('KeyB') ? Math.PI : 0, far = id === 'far';
      camYaw += Math.atan2(Math.sin(car.yaw - camYaw), Math.cos(car.yaw - camYaw)) * (1 - Math.exp(-dt * 5.5));
      const v = Math.abs(car.speed), a = camYaw + back - orbit.a, d = (far ? 15 : s.L * 0.5 + 3.5 + v * 0.035) * orbit.d, h = (far ? 9 : 1.0 + s.H * 0.68) + orbit.p * 6;
      eye.set(car.x - Math.cos(a) * d, Math.max(0.5, h), car.z - Math.sin(a) * d);
      // Kamera bino ichiga kirib ketmasin
      for (let k = 0; k < 6 && world.collide(eye.x, eye.z, 0.5); k++) { eye.x += (car.x - eye.x) * 0.22; eye.z += (car.z - eye.z) * 0.22; eye.y += 0.25; }
      camera.position.copy(eye); look.set(car.x + Math.cos(a) * 3, s.H * 0.62, car.z + Math.sin(a) * 3); fov = 58 + Math.min(14, v * 0.32);
    }
    if (shake > 0.01 && !reduced) { camera.position.y += (Math.random() - 0.5) * shake * 0.12; shake *= Math.exp(-dt * 7); }
    camera.lookAt(look);
    if (Math.abs(camera.fov - fov) > 0.05 || camera.near !== near) { camera.fov += (fov - camera.fov) * (state === 'menu' ? 1 : 0.18); camera.near = near; camera.updateProjectionMatrix(); }
  };

  // ---------- Xabarlar, pul, jarima ----------
  const toast = (text, kind = '') => { const d = document.createElement('div'); d.textContent = text; d.className = kind; $('#toasts').append(d); while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove(); setTimeout(() => d.remove(), 3600); };
  const showMoney = () => { $('#money').textContent = som(store.money); };
  const pay = (n, text) => { store.money = Math.max(0, store.money + n); save(); showMoney(); toast(`${text}: ${n > 0 ? '+' : '−'}${som(Math.abs(n))}`, n > 0 ? 'good' : 'bad'); n > 0 ? audio.good() : audio.bad(); };
  const cool = {};
  const fine = (id, n, text, wait = 14) => { if ((cool[id] || 0) > clock) return; cool[id] = clock + wait; if (job) job.fines = (job.fines || 0) + 1; pay(-n, text); };

  // ---------- Navigator ----------
  const nav = { route: null, at: 0, u: 0, cum: [], turns: [], dest: null, next: 0 };
  const ROT = { left: -90, right: 90, sleft: -45, sright: 45, uturn: 180, on: 0 };
  function setDest(x, z, name, quiet) {
    const r = world.route(car, { x, z }, [Math.cos(car.yaw), Math.sin(car.yaw)]);
    if (!r) { if (!quiet) toast('Bu joyga mashinada yoʻl topilmadi', 'bad'); return false; }
    nav.cum = [0]; for (let i = 1; i < r.pts.length; i++) nav.cum.push(nav.cum[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
    nav.turns = [];
    for (let i = 1; i + 1 < r.pts.length; i++) { // burilish: 14 m oldin va keyingi yo'nalish farqi
      const pick = (dir) => { let k = i; while (k + dir >= 0 && k + dir < r.pts.length && Math.abs(nav.cum[k] - nav.cum[i]) < 14) k += dir; return r.pts[k]; };
      const p = pick(-1), q = pick(1), c = r.pts[i], a = Math.atan2(c[1] - p[1], c[0] - p[0]), b = Math.atan2(q[1] - c[1], q[0] - c[0]), d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
      if (Math.abs(d) < 0.55) continue;
      const lastT = nav.turns.at(-1), t = { u: nav.cum[i], d, name: r.roads[Math.min(i + 1, r.roads.length - 1)]?.name };
      if (lastT && t.u - lastT.u < 22) { if (Math.abs(d) > Math.abs(lastT.d)) Object.assign(lastT, t); } else nav.turns.push(t);
    }
    Object.assign(nav, { route: r, at: 0, u: 0, dest: r.dest, name, goal: [x, z] });
    line.set(r); props.beam.visible = true; props.beam.position.set(r.dest[0], 0, r.dest[1]);
    return true;
  }
  const clearDest = () => { Object.assign(nav, { route: null, dest: null }); line.set(null); props.beam.visible = false; $('#nav').hidden = true; };
  function updateNav() {
    const r = nav.route; if (!r) return;
    let bd = 1e9;
    for (let i = Math.max(0, nav.at - 2); i < Math.min(r.pts.length - 1, nav.at + 40); i++) {
      const a = r.pts[i], b = r.pts[i + 1], l = nav.cum[i + 1] - nav.cum[i] || 1, t = clamp(((car.x - a[0]) * (b[0] - a[0]) + (car.z - a[1]) * (b[1] - a[1])) / (l * l), 0, 1), d = Math.hypot(a[0] + (b[0] - a[0]) * t - car.x, a[1] + (b[1] - a[1]) * t - car.z);
      if (d < bd - 0.01) { bd = d; nav.at = i; nav.u = nav.cum[i] + t * l; }
    }
    if (bd > 32 && clock > nav.next) { nav.next = clock + 2.5; return setDest(...nav.goal, nav.name, true); }
    line.trim(nav.u);
    const left = r.len - nav.u, t = nav.turns.find((q) => q.u > nav.u + 3), d = t ? t.u - nav.u : left, k = !t ? 'on' : Math.abs(t.d) > 2.6 ? 'uturn' : (Math.abs(t.d) < 0.95 ? 's' : '') + (t.d < 0 ? 'left' : 'right');
    const say = { on: nav.name ? nav.name + 'gacha toʻgʻri' : 'Manzilgacha toʻgʻri', uturn: 'Orqaga qayriling', left: 'Chapga buriling', right: 'Oʻngga buriling', sleft: 'Chaproq yuring', sright: 'Oʻngroq yuring' }[k];
    $('#nav').hidden = false;
    $('#nav i').innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="transform:rotate(${ROT[k]}deg)"><path d="M12 20V5M6 11l6-6 6 6"/></svg>`;
    $('#nav b').textContent = d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.max(10, Math.round(d / 10) * 10) + ' m';
    $('#nav span').textContent = `${say}${t?.name ? ', ' + t.name : ''}. Jami\u00a0${(left / 1000).toFixed(1)}\u00a0km`;
  }

  // ---------- Rejimlar ----------
  let mode = 'free', job = null, clock = 0;
  const near = (x, z, r) => Math.hypot(car.x - x, car.z - z) < r;
  const showJob = (t, s) => { $('#job').hidden = !t; if (t) $('#job').replaceChildren(Object.assign(document.createElement('b'), { textContent: t }), s); };
  const PASS = ['Dilshod', 'Malika', 'Sardor', 'Zuhra', 'Otabek', 'Nodira', 'Jasur', 'Gulnora'];
  const spots = city.places.filter(([n, k, x, z]) => /muassasa|sport|park|tibbiyot|ta'lim|mehmonxona|yodgorlik|ovqat/.test(k) && n.length < 30 && Math.hypot(x, z) < 5200);
  const pickSpot = (lo, hi) => { for (let i = 0; i < 90; i++) { const p = spots[Math.floor(Math.random() * spots.length)], d = Math.hypot(p[2] - car.x, p[3] - car.z); if (d > lo && d < hi && world.nearestRoad(p[2], p[3], 60, 2)) return p; } return null; };
  const taxi = () => { const p = pickSpot(180, 1300) || pickSpot(100, 4000); job = null; if (p && setDest(p[2], p[3], p[0])) job = { step: 'pick', who: PASS[Math.floor(Math.random() * PASS.length)], place: p[0] }; };
  const RACE = ['Kurant', 'Markaziy stadion', 'Eski shahar', 'Koʻk Gumbaz masjidi', 'Viloyat hokimligi'];
  const raceGo = (i) => { const t = TOUR.find((q) => q[0] === RACE[i]); job.i = i; return setDest(t[2], t[3], t[0]); };
  const tourGo = (i) => { job.i = i; const t = TOUR[i]; if (!setDest(t[2], t[3], t[0], true)) return i + 1 < TOUR.length ? tourGo(i + 1) : false; return true; };
  function startMode() {
    clearDest(); job = null; showJob('');
    if (mode === 'taxi') taxi();
    if (mode === 'tour') { job = { seen: 0 }; tourGo(0); }
    if (mode === 'race') { job = { count: 3.99, t: 0, cp: 0 }; raceGo(1); }
  }
  const time = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  function updateMode(dt) {
    const v = Math.abs(car.speed);
    if (mode === 'free') { if (nav.dest && near(...nav.dest, 13)) { toast('Manzilga yetib keldingiz', 'good'); audio.good(); clearDest(); } return; }
    if (!job) { if (mode === 'taxi' && clock > (cool.job || 0)) { cool.job = clock + 3; taxi(); } return; }
    if (mode === 'taxi') {
      const there = nav.dest && near(...nav.dest, 12);
      if (job.step === 'pick') {
        showJob(`${job.who} kutmoqda`, there && v > 0.8 ? 'Toʻliq toʻxtang' : job.place);
        if (there && v < 0.8) { const p = pickSpot(900, 4200) || pickSpot(300, 6000), who = job.who; if (p && setDest(p[2], p[3], p[0])) { job = { step: 'drop', who, place: p[0], len: nav.route.len, t: 0, hits: 0, fines: 0 }; toast(`${who}: ${p[0]}ga boramiz`); audio.good(); } }
      } else {
        job.t += dt; const plan = job.len / 9 + 25;
        showJob(`${job.who}: ${job.place}`, there && v > 0.8 ? 'Toʻliq toʻxtang' : `Vaqt ${time(job.t)}, tez yetish uchun ${time(plan)}`);
        if (there && v < 0.8) { const fare = 5000 + job.len * 3.2, bonus = job.t < plan ? 4000 : 0, clean = job.hits + job.fines ? 0 : 5000; pay(Math.round((fare + bonus + clean) / 100) * 100, clean ? 'Toza safar uchun haq' : 'Yoʻl haqi'); clearDest(); job = null; cool.job = clock + 3; showJob('Yangi buyurtma', 'Qidirilmoqda'); }
      }
    } else if (mode === 'tour') {
      const t = TOUR[job.i];
      showJob(`${job.i + 1}/${TOUR.length}. ${t[0]}`, t[1]);
      if (nav.dest && near(...nav.dest, 16)) { job.seen++; toast(`${t[0]} koʻrildi`, 'good'); audio.good(); if (job.i + 1 >= TOUR.length || !tourGo(job.i + 1)) { pay(20000, 'Sayohat yakunlandi'); clearDest(); mode = 'free'; job = null; showJob(''); } }
    } else if (mode === 'race') {
      if (job.count > 0) { const b = Math.ceil(job.count - 0.99); job.count -= dt; const n = Math.ceil(job.count - 0.99); $('#count').textContent = job.count > 0 ? (n > 0 ? n : 'Ketdik') : ''; if (n !== b) audio.tick(n < 1); return; }
      job.t += dt;
      showJob(`${time(job.t)}`, `${job.cp + 1}/5: ${RACE[job.i]}${store.best ? '. Rekord ' + time(store.best) : ''}`);
      if (nav.dest && near(...nav.dest, 16)) { job.cp++; audio.good(); if (job.cp < 5) { toast(RACE[job.i] + ' oʻtildi', 'good'); raceGo((job.i + 1) % 5); } else { const rec = !store.best || job.t < store.best; if (rec) store.best = job.t; pay(rec ? 25000 : 8000, `${rec ? 'Yangi rekord' : 'Marra'} ${time(job.t)}`); mode = 'free'; job = null; clearDest(); showJob(''); } }
    }
  }

  // ---------- Holatlar ----------
  let state = 'menu', wet = 0, last = null, bong = -1;
  const FROM = TOUR.map((t) => t[0]);
  $('#from').innerHTML = FROM.map((n) => `<option${n === 'Kurant' ? ' selected' : ''}>${n}</option>`).join('');
  /** Yo'lga qo'yadi. Joy band bo'lsa, yo'l bo'ylab eng yaqin bo'sh joy tanlanadi. */
  const spawnAt = (x, z, level = 2) => { place(x, z, level); lineUp(car.x, car.z, car.yaw, 0); };
  /** (x, z) atrofida a yo'nalishida qator turadi: avval orqada, keyin oldinda bo'sh joy qidiriladi. */
  const lineUp = (x, z, a, from) => {
    for (let i = from; i <= 24; i++) {
      const d = Math.ceil(i / 2) * 8 * (i % 2 ? -1 : 1), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, r = world.nearestRoad(px, pz, 40);
      if (peers.list.some((p) => Math.hypot(p.x - px, p.z - pz) < 7.5) || (i && (!r || r.off > 0.6 || world.collide(px, pz, 1.2)))) continue;
      if (i) { car.place(px, pz, a); camYaw = a; last = null; }
      return true;
    }
    return false;
  };
  const place = (x, z, level) => {
    let r = world.nearestRoad(x, z, 400, level) || world.nearestRoad(x, z, 900);
    const e = r.r.one ? 0.2 * r.r.w : r.r.w * 0.24, side = r.r.one ? e : e;
    car.place(r.x - r.dz * side, r.z + r.dx * side, Math.atan2(r.dz, r.dx)); camYaw = car.yaw; last = null;
  };
  const toStart = () => { const t = TOUR.find((q) => q[0] === $('#from').value); spawnAt(t[2], t[3], /Kurant|hokim|Karimov/.test(t[0]) ? 3 : 2); traffic.reset(); menuA = 0.75; };
  const menu = () => { state = 'menu'; net.me({ on: 'garage' }); $('#garage').hidden = false; $('#ride').hidden = true; $('#paused').hidden = true; clearDest(); job = null; view.setInside(false); audio.idle(); car.place(car.x, car.z, car.yaw); showMoney(); shift(); $('#go').focus({ preventScroll: true }); };
  const shift = () => { const W = innerWidth, H = innerHeight; if (state === 'menu') W < 768 ? camera.setViewOffset(W, H, 0, H * 0.31, W, H) : camera.setViewOffset(W, H, -W * 0.15, 0, W, H); else camera.clearViewOffset(); };
  $('#go').onclick = () => {
    audio.start();
    const w = $('#when').value, wt = $('#weather').value;
    fog = wt === 'fog'; rain = wt === 'rain'; props.rain.visible = rain;
    if ($('#neon').checked !== neon) setNeon($('#neon').checked);
    setHour(w === 'now' ? tashkent() : +w);
    if (peers.list.some((p) => Math.hypot(p.x - car.x, p.z - car.z) < 7.5)) spawnAt(car.x, car.z);
    traffic.cars.forEach((c) => { if (Math.hypot(c.x - car.x, c.z - car.z) < 18) c.on = false; });
    state = 'drive'; net.me({ on: 'drive', name: $('#who').value.trim() }); $('#garage').hidden = true; $('#ride').hidden = false; shift(); setCam(cam); camera.updateProjectionMatrix();
    document.activeElement?.blur(); startMode();
    $('#keys').classList.remove('off'); setTimeout(() => $('#keys').classList.add('off'), 14000);
  };
  const radio = (sel, attr, value) => { for (const b of document.querySelectorAll(sel + ' [role=radio]')) { const on = b.dataset[attr] === value; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; } };
  for (const id of ['#colors', '#modes']) $(id).addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const all = [...e.currentTarget.children], n = all[(all.indexOf(document.activeElement) + d + all.length) % all.length]; n.focus(); n.click(); });
  $('#colors').onclick = (e) => { const c = e.target.dataset.color; if (!c) return; store.color = c; save(); radio('#colors', 'color', c); view.paint.color.set(c); net.me({ color: c }); };
  $('#modes').onclick = (e) => { const b = e.target.closest('[data-mode]'); if (b) { mode = b.dataset.mode; radio('#modes', 'mode', mode); } };
  $('.pick').onclick = (e) => { const b = e.target.closest('[data-car]'); if (!b) return; spec = CARS[(CARS.indexOf(spec) + +b.dataset.car + CARS.length) % CARS.length]; store.car = spec.id; save(); loadCar(); };
  $('#plate').value = store.plate;
  $('#plate').onchange = (e) => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim(); store.plate = v.length > 3 ? v : '70 A 777 QD'; e.target.value = store.plate; save(); loadCar(); };
  $('#who').value = myName();
  $('#who').onchange = (e) => net.me({ name: e.target.value.trim() });
  const join = (u) => { if (state === 'map') return; if (state === 'paused') actions.pause(); if (!lineUp(u.pos[0], u.pos[1], u.pos[2], 1)) spawnAt(u.pos[0], u.pos[1]); if (state === 'menu') traffic.reset(); toast(state === 'menu' ? `${shownName(u)} yonidan boshlaysiz` : `${shownName(u)} yoniga oʻtdingiz`); };
  // Suhbat: matn doim textContent orqali chiqadi
  const talk = $('#say');
  net.onsay = (u, x) => {
    const li = document.createElement('li'), b = document.createElement('b'); b.textContent = (u.id === net.id ? 'Siz' : shownName(u)) + ': '; li.append(b, x);
    $('#log').append(li); while ($('#log').children.length > 5) $('#log').firstChild.remove();
    setTimeout(() => li.classList.add('old'), 11000); setTimeout(() => li.remove(), 11500);
    if (u.id !== net.id) { peers.say(u.id, x); if (state === 'drive') audio.note(); }
  };
  const closeTalk = () => { talk.hidden = true; $('#text').value = ''; document.activeElement?.blur(); };
  talk.onsubmit = (e) => { e.preventDefault(); const x = $('#text').value.trim(); if (x) net.say(x); closeTalk(); };
  talk.onclick = (e) => { const x = e.target.dataset.say; if (x) { net.say(x); closeTalk(); } };
  talk.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeTalk(); } };
  $('#online-slot').append(onlineList(net, { from: () => car, open: innerWidth >= 768, onJoin: (u) => join(u), onPick: (u) => {
    if (state === 'menu') return join(u);
    if (state !== 'drive') return;
    mode = 'free'; job = null; showJob('');
    setDest(u.pos[0], u.pos[1], shownName(u));
  } }));
  $('#from').onchange = toStart;
  $('#when').onchange = (e) => setHour(e.target.value === 'now' ? tashkent() : +e.target.value);
  $('#weather').onchange = (e) => { fog = e.target.value === 'fog'; setRain(e.target.value === 'rain'); };
  $('#neon').onchange = (e) => setNeon(e.target.checked);

  const big = createBigMap($('#bigmap canvas'), world, city, (x, z) => { if (mode !== 'free') { mode = 'free'; job = null; showJob(''); toast('Erkin haydashga oʻtildi'); } if (setDest(x, z, '')) actions.map(); });
  big.bind(() => ({ peers: peers.list, car, route: nav.route, dest: nav.dest, tour: TOUR }));
  const index = [...TOUR.map((t) => [t[0], 'obida', t[2], t[3]]), ...city.places, ...city.fuel.map((f) => [f[0], 'AYOQSH', f[1], f[2]]), ...city.streets.map((s) => [s[0], 'koʻcha', s[1], s[2]])].map((p) => ({ p, k: normalize(p[0] + ' ' + p[1]) }));
  const search = () => {
    const q = normalize($('#dq').value);
    const hits = q.length < 2 ? [] : index.filter((i) => i.k.includes(q)).sort((a, b) => b.k.startsWith(q) - a.k.startsWith(q) || Math.hypot(a.p[2] - car.x, a.p[3] - car.z) - Math.hypot(b.p[2] - car.x, b.p[3] - car.z)).slice(0, 7);
    $('#dres').replaceChildren(...hits.map(({ p }) => { const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('small'); b.type = 'button'; b.textContent = p[0]; s.textContent = `${p[1]}, ${(Math.hypot(p[2] - car.x, p[3] - car.z) / 1000).toFixed(1)} km`; b.append(s); b.onclick = () => { mode = 'free'; job = null; showJob(''); if (setDest(p[2], p[3], p[0])) actions.map(); }; li.append(b); return li; }));
    if (q.length >= 2 && !hits.length) $('#dres').innerHTML = '<li><small>Hech narsa topilmadi</small></li>';
  };
  $('#dq').oninput = search;
  $('#dq').onkeydown = (e) => { if (e.key === 'Enter') $('#dres button')?.click(); };
  $('#bigmap .side').onclick = (e) => { const z = e.target.dataset.z; if (z) big.zoom(+z); };

  Object.assign(actions, {
    chat() { if (state !== 'drive') return; talk.hidden = !talk.hidden; keys.clear(); if (!talk.hidden) $('#text').focus(); },
    cam: () => setCam((cam + 1) % CAMS.length),
    map() { const m = $('#bigmap'), open = m.hidden; if (open && state === 'menu') return; m.hidden = !open; state = open ? 'map' : 'drive'; keys.clear(); if (open) { $('#paused').hidden = true; audio.idle(); $('#dq').value = ''; search(); big.open(car); $('#dq').focus(); } },
    pause() { if (state === 'map') return; const p = $('#paused'), open = p.hidden; p.hidden = !open; state = open ? 'paused' : 'drive'; keys.clear(); if (open) { audio.idle(); p.querySelector('.main').focus(); } else document.activeElement?.blur(); },
    reset() { spawnAt(car.x, car.z); if (state === 'paused') actions.pause(); toast('Yoʻlga qaytarildi'); },
    clear() { clearDest(); mode = 'free'; job = null; showJob(''); actions.pause(); },
    light() { L.head = !L.head; }, left() { L.blink = L.blink < 0 ? 0 : -1; }, right() { L.blink = L.blink > 0 ? 0 : 1; }, hazard() { L.hazard = !L.hazard; },
    sound(b) { store.sound = audio.toggle(); save(); b.textContent = 'Ovoz: ' + (store.sound ? 'yoqilgan' : 'oʻchirilgan'); b.setAttribute('aria-pressed', String(store.sound)); },
    mirror(b) { store.mirror = !store.mirror; save(); label(b); },
    time() { setHour(hour + 3); toast('Soat ' + clockText(hour)); }, rain() { fog = false; setRain(!rain); }, neon() { setNeon(!neon); $('#neon').checked = neon; }, menu,
  });
  const label = (b) => { b.textContent = 'Salon koʻzgusi: ' + (store.mirror ? 'yoqilgan' : 'oʻchirilgan'); b.setAttribute('aria-pressed', String(store.mirror)); };
  label($('[data-do=mirror]')); { const b = $('[data-do=sound]'); b.textContent = 'Ovoz: ' + (store.sound ? 'yoqilgan' : 'oʻchirilgan'); b.setAttribute('aria-pressed', String(store.sound)); }
  $('#drive').addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) { actions[b.dataset.do]?.(b); if (state === 'drive') b.blur(); } });

  // ---------- Fizika qadami ----------
  let surf = { mu: 1, drag: 0 }, road = null, wrong = 0, over = 0, tick = 0, slowT = 0;
  const hit = (nx, nz, depth, bounce = 1.18) => { car.x += nx * depth; car.z += nz * depth; const vn = car.vx * nx + car.vz * nz; if (vn < 0) { car.vx -= vn * bounce * nx; car.vz -= vn * bounce * nz; return -vn; } return 0; };
  const crash = (p, who) => { if (p < 2.2) return; shake = Math.min(3, p * 0.3); audio.crash(p); if (job && job.hits != null) job.hits++; if (p > 4) fine('crash', Math.min(30000, Math.round(p) * 1000), who, 4); };
  function physics(dt) {
    const race = mode === 'race' && job?.count > 0;
    car.step(dt, race ? { gas: 0, brake: 0, steer: 0, hand: true } : input, surf);
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw), r = spec.W / 2 + 0.04, reach = spec.L / 2 - r;
    for (const k of [reach, 0, -reach]) {
      const wall = world.collide(car.x + c * k, car.z + s * k, r), h = wall || (!neon && world.hitTrunk(car.x + c * k, car.z + s * k, r)); // cyber rejimda daraxtlar ko'rinmaydi
      if (h) { const p = hit(h.nx, h.nz, h.depth); car.yaw += (h.nx * -s + h.nz * c) * Math.sign(k) * Math.min(0.05, p * 0.006); crash(p, wall ? 'Devorga urildingiz' : 'Daraxtga urildingiz'); }
      // O'yinchilar bir-birini turtadi: zarba ikkala mashinaga teng bo'linadi
      for (const o of peers.list) {
        if (Math.abs(o.x - car.x) > 9 || Math.abs(o.z - car.z) > 9) continue;
        for (const q of [1.25, -1.25]) {
          const dx = car.x + c * k - o.x - Math.cos(o.a) * q, dz = car.z + s * k - o.z - Math.sin(o.a) * q, d = Math.hypot(dx, dz), R = r + 0.88;
          if (d >= R || d < 0.01) continue;
          const nx = dx / d, nz = dz / d, own = -(car.vx * nx + car.vz * nz), vn = own + o.vx * nx + o.vz * nz;
          car.x += nx * (R - d) * 0.5; car.z += nz * (R - d) * 0.5;
          if (vn > 0) { car.vx += nx * vn * 0.6; car.vz += nz * vn * 0.6; if (own > 1.5) crash(vn, 'Mashinaga urildingiz'); else if (vn > 2.2) { shake = Math.min(3, vn * 0.3); audio.crash(vn); } }
        }
      }
      for (const o of traffic.cars) {
        if (!o.on || Math.abs(o.x - car.x) > 9 || Math.abs(o.z - car.z) > 9) continue;
        for (const q of [1.25, -1.25]) { const dx = car.x + c * k - o.x - Math.cos(o.a) * q, dz = car.z + s * k - o.z - Math.sin(o.a) * q, d = Math.hypot(dx, dz), R = r + 0.88; if (d < R && d > 0.01) { const p = hit(dx / d, dz / d, (R - d) * 0.6, 0.9); o.wait = 4; o.v *= 0.4; crash(p, 'Mashinaga urildingiz'); } }
      }
    }
  }
  function rules(dt) {
    road = world.nearestRoad(car.x, car.z, 40);
    const on = road && road.off < 0.6, water = !on && world.inWater(car.x, car.z), wetK = rain ? 0.68 : 1;
    surf = water ? { mu: 0.4, drag: 6 } : on ? { mu: 1.02 * wetK, drag: road.r.l === 1 ? 0.12 : 0 } : { mu: 0.66 * wetK, drag: 0.85 };
    wet = water ? wet + dt : 0;
    if (wet > 1.1) { wet = 0; toast('Suvga tushib ketdingiz', 'bad'); spawnAt(car.x, car.z); return; }
    const v = car.speed * 3.6, lim = on ? road.r.limit : 0;
    over = on && v > lim + 10 ? over + dt : 0;
    if (mode !== 'race') {
      const cam2 = city.cameras.some(([x, z]) => near(x, z, 45));
      if (over > (cam2 ? 0.1 : 5)) { over = 0; fine('speed', cam2 ? 10000 : 5000, cam2 ? 'Radar: tezlik oshirildi' : 'Tezlik oshirildi', 20); }
      wrong = on && road.r.one && road.r.l >= 3 && v > 12 && Math.cos(car.yaw) * road.dx + Math.sin(car.yaw) * road.dz < -0.6 ? wrong + dt : 0;
      if (wrong > 2) { wrong = 0; fine('wrong', 8000, 'Qarama-qarshi yoʻnalish', 15); }
      if (last) for (const p of world.stops) { // to'xtash chizig'ini kesib o'tish
        if (Math.abs(p.x - car.x) > 25 || Math.abs(p.z - car.z) > 25 || Math.cos(car.yaw) * p.dx + Math.sin(car.yaw) * p.dz < 0.7) continue;
        const f = spec.L / 2, a = (last[0] - p.x) * p.dx + (last[1] - p.z) * p.dz + f, b = (car.x - p.x) * p.dx + (car.z - p.z) * p.dz + f, lat = -(car.x - p.x) * p.dz + (car.z - p.z) * p.dx;
        if (a < 0 && b >= 0 && lat > (p.one ? -p.w / 2 - 1 : -0.6) && lat < p.w / 2 + 1.5 && world.signal(p, net.clock()) === 2 && v > 4) fine('red', 12000, 'Qizil chiroqda oʻtdingiz', 6);
      }
    }
    last = [car.x, car.z];
    if (L.blink && Math.abs(car.steer) > 0.16) L.armed = L.blink; else if (L.armed && Math.abs(car.steer) < 0.03) { L.blink = 0; L.armed = 0; }
  }
  let hudAt = 0, miniAt = 0, n = 0;
  function hud() {
    const v = Math.round(Math.abs(car.speed) * 3.6), lim = road && road.off < 0.6 ? road.r.limit : 0;
    $('#kmh').textContent = v; $('#gear').textContent = car.mode + (car.mode === 'D' ? car.gear : '');
    $('#limit').style.visibility = lim ? '' : 'hidden'; $('#limit').textContent = lim; $('#limit').classList.toggle('over', v > lim + 10);
    $('#bl').className = L.tick && (L.blink < 0 || L.hazard) ? 'on' : ''; $('#br').className = L.tick && (L.blink > 0 || L.hazard) ? 'on' : ''; $('#hl').className = L.head ? 'on' : '';
    $('#mini time').textContent = clockText(hour); $('#mini p').textContent = road?.r.name || (road && road.off < 0.6 ? 'Nomsiz koʻcha' : 'Yoʻldan tashqari');
    if (state === 'drive') updateNav();
  }

  // ---------- Sikl ----------
  let ratio = Math.min(devicePixelRatio, 1.5);
  const resize = () => { camera.aspect = innerWidth / innerHeight; shift(); camera.updateProjectionMatrix(); renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); composer.setPixelRatio(ratio); composer.setSize(innerWidth, innerHeight); bloom.setSize((innerWidth * ratio) / 3, (innerHeight * ratio) / 3); if (!$('#bigmap').hidden) big.draw(); };
  addEventListener('resize', resize);
  canvas.addEventListener('webglcontextrestored', () => { sky.refresh(); setHour(hour); });
  net.me({ on: 'garage' }); loadCar(); toStart(); setHour(tashkent()); radio('#colors', 'color', store.color); radio('#modes', 'mode', mode); showMoney(); setCam(0); resize();

  const timer = new THREE.Timer();
  let slow = 0, acc = 0;
  const frame = (now) => {
    timer.update(now);
    const raw = timer.getDelta(), dt = Math.min(raw, 0.1), live = state === 'drive';
    if (live || state === 'menu') uniforms.uTime.value += dt;
    if (live) {
      clock += dt; readInput();
      acc = Math.min(acc + dt, 0.1);
      while (acc >= 1 / 120) { physics(1 / 120); acc -= 1 / 120; }
      rules(dt); updateMode(dt);
      tick += dt; if (tick > 0.38) { tick = 0; L.tick = !L.tick; if (L.blink || L.hazard) audio.tick(L.tick); }
      slowT += dt; if (slowT > 20) { slowT = 0; setHour(hour + 20 / 3600); }
      if (Math.floor(hour) !== bong) { if (bong >= 0 && near(KURANT.x, KURANT.z, 500)) audio.chime(Math.floor(hour) % 12 || 12, clamp(1.2 - Math.hypot(car.x - KURANT.x, car.z - KURANT.z) / 420, 0.1, 1)); bong = Math.floor(hour); }
      audio.update(car, CAMS[cam][0] === 'cabin', rain);
    }
    if (live || state === 'menu') { if (state === 'menu') clock += dt; traffic.update(dt, car, net.clock(), !live, camera.position, peers.list); }
    L.brake = live && car.brake > 0.05 && Math.abs(car.speed) > 0.3 || (live && input.hand);
    revT = live && car.mode === 'R' ? Math.min(0.5, Math.max(0, revT) + dt) : live ? Math.max(-0.7, Math.min(0, revT) - dt) : -1;
    L.rev = live && car.mode === 'R';
    if (rear.on ? revT <= -0.7 : revT > 0.12) rear.show(!rear.on, view);
    view.update(car, live ? dt : 0, L);
    placeCamera(dt); camera.updateMatrixWorld();
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw), h = spec.L / 2 - 0.1;
    headlight.intensity = L.head && !neon ? 130 * (0.25 + uniforms.uNight.value * 0.75) : 0;
    headlight.position.set(car.x + c * h, 0.95, car.z + s * h); headlight.target.position.set(car.x + c * (h + 17), 0, car.z + s * (h + 17)); headlight.target.updateMatrixWorld();
    if (trees.visible) trees.userData.update(camera.position, 170, fog ? 500 : 1500);
    for (const b of buildings.children) if (b.geometry?.boundingSphere) b.visible = b.geometry.boundingSphere.distanceToPoint(camera.position) < (fog ? 600 : 4200);
    peers.update(dt, uniforms.uNight.value, camera.position);
    if (state !== 'menu') share();
    if (live) audio.farHorn(peers.list.reduce((m, p) => (p.flags & FLAG.horn ? Math.max(m, 1 / (1 + (Math.hypot(p.x - car.x, p.z - car.z) / 22) ** 2)) : m), 0));
    props.update(car, net.clock());
    if (neon) cyber.update(camera.position);
    look.set(car.x + c * 60, 0, car.z + s * 60); sky.follow(state === 'menu' ? car : look, 160);
    if ((hudAt += dt) > 0.1 && live) { hudAt = 0; hud(); }
    if ((miniAt += dt) > 0.066 && live) {
      miniAt = 0; const st = { route: nav.route, at: nav.at, dest: nav.dest, peers: peers.list };
      if (n % 2 === 0) drawMini($('#mini canvas'), world, city, car, st, 1.15);
      if (CAMS[cam][0] === 'cabin') { drawGauge(view.cabin.gauge, car, hour, L); if (n % 4 === 1) { drawMini(view.cabin.screen.c, world, city, car, st, 1.1); view.cabin.screen.t.needsUpdate = true; } }
      n++;
    }
    frameNo++;
    if (live && CAMS[cam][0] === 'cabin' && store.mirror && frameNo % (rear.on ? 9 : 3) === 0) {
      const vis = view.root.visible; view.root.visible = false;
      mirrorCam.position.set(car.x - c * h, 1.25, car.z - s * h); mirrorCam.lookAt(car.x - c * 40, 0.9, car.z - s * 40);
      renderer.setRenderTarget(mirrorRT); renderer.clear(); renderer.render(scene, mirrorCam); renderer.setRenderTarget(null); view.root.visible = vis;
    }
    if (rear.on) rear.render(car, view, { night: neon ? 0 : uniforms.uNight.value, light: headlight, others: peers.list.length ? [...traffic.cars, ...peers.list] : traffic.cars, frame: frameNo });
    if (!simple && (neon || uniforms.uNight.value > 0.25)) composer.render(); else renderer.render(scene, camera);
    if (rear.on) rear.overlay();
    // Sekin qurilmada avval zichlik, keyin bloom kamayadi
    slow = raw > 0.034 && raw < 0.5 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 40) { slow = 0; if (ratio > 0.8) { ratio = Math.max(0.7, ratio * 0.82); resize(); } else simple = true; }
  };
  let frameNo = 0, revT = -1;
  renderer.setAnimationLoop(frame);
  requestAnimationFrame(() => requestAnimationFrame(() => { loader.classList.add('done'); setTimeout(() => loader.remove(), 600); document.body.dataset.ready = '1'; }));
  if (import.meta.env.DEV) window.__drive = { rear, net, peers, car, world, traffic, nav, setHour, setCam, setDest, actions, input, keys, spawnAt, renderer, city, get state() { return state; }, get mode() { return mode; }, get job() { return job; }, get ratio() { return ratio; }, get simple() { return simple; }, store };
}
start().catch((err) => {
  console.error(err);
  bar.remove();
  loadText.textContent = /WebGL/i.test(err.message) ? 'Brauzeringiz WebGL 2 ni qoʻllamaydi. Chrome, Edge yoki Firefoxʼning yangi versiyasida oching.' : 'Maʼlumotni yuklab boʻlmadi. Internet aloqasini tekshirib, sahifani yangilang.';
});
