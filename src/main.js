import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadCity } from './data.js';
import { buildCity, ownerOf, highlightGeometry } from './buildings.js';
import { buildGround } from './ground.js';
import { buildTrees } from './nature.js';
import { buildTraffic } from './traffic.js';
import { buildLandmarks, TOUR } from './landmarks.js';
import { connect, onlineList } from './online.js';
import { createSky } from './sky.js';
import { createCyber, createHud } from './cyber.js';
import { createLabels } from './labels.js';
import { $, info, setupSearch, stats } from './ui.js';

const RAD = Math.PI / 180;
const HOME = { x: 420, z: -1500, dist: 1500, az: 205, tilt: 62 };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const loader = $('#loader'), loadText = $('#load-text'), bar = loader.querySelector('progress');

async function start() {
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 60000);
  const uniforms = { uNight: { value: 0 }, uTime: { value: 0 }, uCyber: { value: 0 }, uSkyTint: { value: new THREE.Color() } };

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, stencilBuffer: true, samples: 2, resolveDepthBuffer: false, resolveStencilBuffer: false });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.4, 0.5, 0.85);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const city = await loadCity();
  stats(city.stats);
  loadText.textContent = 'Binolar qurilmoqda';
  const sky = createSky(scene, renderer, uniforms);
  scene.add(buildGround(city, uniforms));
  const buildings = await buildCity(city, uniforms, (p) => { bar.value = 0.1 + p * 0.8; });
  const trees = buildTrees(city), traffic = buildTraffic(city, uniforms);
  const landmarks = buildLandmarks(city);
  scene.add(buildings, trees, traffic, landmarks);
  const cyber = createCyber({ scene, city, uniforms, buildings, landmarks }), hud = createHud(city);

  const highlight = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.42, depthWrite: false }));
  highlight.visible = false;
  scene.add(highlight);

  // ---------- Kamera ----------
  const controls = new MapControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.09, minDistance: 40, maxDistance: 9000, maxPolarAngle: 86 * RAD, zoomSpeed: 1.4, zoomToCursor: true, keyPanSpeed: 40 });
  controls.listenToKeyEvents(canvas);
  const setView = (v) => {
    controls.target.set(v.x, 0, v.z);
    const p = v.tilt * RAD, a = v.az * RAD;
    camera.position.set(v.x + Math.sin(a) * Math.sin(p) * v.dist, Math.cos(p) * v.dist, v.z + Math.cos(a) * Math.sin(p) * v.dist);
    camera.lookAt(controls.target);
  };
  const getView = () => ({ x: controls.target.x, z: controls.target.z, dist: controls.getDistance(), az: controls.getAzimuthalAngle() / RAD, tilt: controls.getPolarAngle() / RAD });
  let flight = null;
  const flyTo = (to, ms = 2200) => {
    const from = getView();
    to = { ...from, ...to };
    to.az = from.az + ((((to.az - from.az) % 360) + 540) % 360) - 180;
    if (reduced) { setView(to); return Promise.resolve(); }
    const travel = Math.hypot(to.x - from.x, to.z - from.z);
    return new Promise((done) => { flight = { from, to, t: 0, ms: ms + Math.min(travel * 0.35, 1800), hop: Math.max(0, Math.min(travel * 0.45, 2600) - Math.max(from.dist, to.dist) * 0.3), done }; });
  };
  const stopFlight = () => { flight?.done(); flight = null; };

  // ---------- Vaqt ----------
  const slider = $('#hour'), clock = $('#clock'), play = $('#play');
  let hour = 0, playing = false, isCyber = false;
  const setHour = (h) => {
    hour = ((h % 24) + 24) % 24;
    const m = Math.round(hour * 60) % 1440, text = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    clock.textContent = text;
    slider.value = hour;
    slider.setAttribute('aria-valuetext', text);
    const { night } = sky.setTime(hour);
    landmarks.userData.setTime(hour, night);
    document.body.classList.toggle('night', !isCyber && night > 0.5);
    bloom.enabled = isCyber || night > 0.02;
    bloom.strength = isCyber ? 0.36 : 0.42 * night;
    bloom.threshold = isCyber ? 0.35 : 0.85;
  };
  const setPlaying = (on) => { playing = on; play.setAttribute('aria-pressed', String(on)); play.setAttribute('aria-label', on ? 'Vaqtni toʻxtatish' : 'Vaqtni yurgizish'); };
  slider.oninput = () => { setPlaying(false); setHour(Math.min(+slider.value, 23.99)); };
  play.onclick = () => setPlaying(!playing);
  $('#now').onclick = () => { setPlaying(false); const d = new Date(Date.now() + 5 * 3600e3); setHour(d.getUTCHours() + d.getUTCMinutes() / 60); };

  // ---------- Cyber rejim ----------
  const cyberBtn = $('#cyber'), layerOn = { trees: true, traffic: true };
  const applyLayers = () => { trees.visible = layerOn.trees && !isCyber; traffic.visible = layerOn.traffic && !isCyber; };
  const setCyber = (on) => {
    isCyber = on;
    setPlaying(false);
    document.body.classList.toggle('cyber', on);
    cyberBtn.setAttribute('aria-pressed', String(on));
    highlight.material.color.set(on ? '#ff7a35' : '#ffd23f');
    cyber.set(on, controls.target);
    applyLayers();
    setHour(hour);
  };
  cyberBtn.onclick = () => setCyber(!isCyber);
  addEventListener('keydown', (e) => { if (e.code === 'KeyC' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input')) setCyber(!isCyber); });

  // ---------- Sayohat ----------
  const tourBtn = $('#tour'), TOUR_TEXT = tourBtn.innerHTML;
  let tourId = 0;
  const stopTour = () => { if (!tourId) return; tourId = 0; tourBtn.innerHTML = TOUR_TEXT; stopFlight(); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  tourBtn.onclick = async () => {
    if (tourId) return stopTour();
    const id = (tourId = Date.now());
    highlight.visible = false;
    tourBtn.textContent = 'Toʻxtatish';
    for (const [name, text, x, z, dist, az, tilt] of TOUR) {
      info.hide();
      await flyTo({ x, z, dist, az, tilt }, 3000);
      if (tourId !== id) return;
      info.show(name, text, [], null, city.toLatLon(x, z));
      flyTo({ az: az + 28 }, 6500);
      await wait(6500);
      if (tourId !== id) return;
    }
    stopTour();
  };
  for (const ev of ['pointerdown', 'wheel', 'keydown']) canvas.addEventListener(ev, () => { stopTour(); stopFlight(); }, { passive: true, capture: true });

  // ---------- Bosish va qidiruv ----------
  const ray = new THREE.Raycaster();
  const select = (i) => {
    const b = city.building(i);
    highlight.geometry.dispose();
    highlight.geometry = highlightGeometry(b);
    highlight.visible = true;
    info.building(b, city);
  };
  const clear = () => { info.hide(); highlight.visible = false; };
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || e.button || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
    const hit = ray.intersectObjects(buildings.children, false)[0];
    hit ? select(ownerOf(hit)) : clear();
  });
  $('#info .close').onclick = clear;
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { stopTour(); clear(); } });
  setupSearch(city, TOUR, (h) => {
    stopTour(); clear();
    flyTo({ x: h.x, z: h.z, dist: h.d, tilt: 56 });
    info.show(h.n, h.k[0].toUpperCase() + h.k.slice(1), [], null, city.toLatLon(h.x, h.z));
  });

  // ---------- Onlayn haydovchilar ----------
  const net = connect();
  let peers = null, peersLoading = false;
  $('#online-slot').append(onlineList(net, { from: () => null, open: false, onPick: (u) => { stopTour(); clear(); flyTo({ x: u.pos[0], z: u.pos[1], dist: 120, tilt: 62 }); } }));
  const updatePeers = (dt) => {
    if (peers) return peers.update(dt, uniforms.uNight.value, camera.position);
    if (peersLoading || !net.others.some((u) => u.pos)) return;
    peersLoading = true; // mashina modellari birinchi haydovchi chiqqandagina yuklanadi
    import('./drive/peers.js').then((m) => { peers = m.createPeers(scene, net); });
  };

  // ---------- Tugmalar va qatlamlar ----------
  const labels = createLabels($('#labels'), city, TOUR);
  const act = {
    in: () => flyTo({ dist: Math.max(controls.getDistance() / 1.8, 60) }, 450),
    out: () => flyTo({ dist: Math.min(controls.getDistance() * 1.8, 9000) }, 450),
    north: () => flyTo({ az: 0 }, 700),
    tilt: () => flyTo({ tilt: controls.getPolarAngle() / RAD < 20 ? 62 : 0.5 }, 900),
  };
  $('#view').onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) { stopTour(); stopFlight(); act[b.dataset.act](); } };
  const tiltBtn = $('[data-act="tilt"]'), northIcon = $('[data-act="north"] svg');
  $('#layers').onchange = (e) => {
    const on = e.target.checked;
    ({ labels: () => { labels.visible = on; }, trees: () => { layerOn.trees = on; applyLayers(); }, traffic: () => { layerOn.traffic = on; applyLayers(); },
      shadows: () => { scene.traverse((o) => { if (o.isDirectionalLight) o.castShadow = on; }); } })[e.target.dataset.layer]();
    sky.refresh();
  };

  // ---------- Havola holati (#x,z,masofa,azimut,og'ish,soat[,cyber]) ----------
  const parsed = location.hash.slice(1).split(',').map(Number), valid = (parsed.length === 6 || parsed.length === 7) && parsed.every(Number.isFinite);
  setView(valid ? { x: parsed[0], z: parsed[1], dist: parsed[2], az: parsed[3], tilt: parsed[4] } : HOME);
  setHour(valid ? parsed[5] : 16.8);
  if (valid && parsed[6]) setCyber(true);
  setInterval(() => {
    const v = getView(), hash = '#' + [v.x, v.z, v.dist, v.az, v.tilt, hour * 10].map((n, i) => (i === 5 ? Math.round(n) / 10 : Math.round(n))).join(',') + (isCyber ? ',1' : '');
    if (!flight && hash !== location.hash) history.replaceState(null, '', hash);
  }, 1200);

  // ---------- O'lcham va sikl ----------
  let ratio = Math.min(devicePixelRatio, 1.75);
  const resize = () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setPixelRatio(ratio);
    composer.setSize(innerWidth, innerHeight);
    bloom.setSize((innerWidth * ratio) / 2, (innerHeight * ratio) / 2);
  };
  addEventListener('resize', resize);
  canvas.addEventListener('webglcontextrestored', () => sky.refresh());
  resize();

  const timer = new THREE.Timer();
  let slow = 0;
  const frame = (now) => {
    timer.update(now);
    const raw = timer.getDelta(), dt = Math.min(raw, 0.1);
    if (!(reduced && isCyber)) uniforms.uTime.value += dt;
    if (playing) setHour(hour + dt * 0.6);
    if (flight) {
      const f = flight, { from, to } = f;
      f.t = Math.min(1, f.t + (dt * 1000) / f.ms);
      const k = f.t * f.t * f.t * (f.t * (f.t * 6 - 15) + 10), mix = (a, b) => a + (b - a) * k;
      setView({ x: mix(from.x, to.x), z: mix(from.z, to.z), dist: Math.exp(mix(Math.log(from.dist), Math.log(to.dist))) + Math.sin(k * Math.PI) * f.hop, az: mix(from.az, to.az), tilt: mix(from.tilt, to.tilt) });
      if (f.t === 1) { flight = null; f.done(); }
    }
    controls.update();
    controls.target.x = THREE.MathUtils.clamp(controls.target.x, -7000, 7000);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, -7000, 7000);
    const dist = controls.getDistance(), near = Math.max(1, camera.position.y * 0.08);
    if (Math.abs(near / camera.near - 1) > 0.1) { camera.near = near; camera.updateProjectionMatrix(); }
    if (trees.visible) trees.userData.update(camera.position);
    if (traffic.visible) traffic.userData.update(dt);
    updatePeers(dt);
    if (isCyber) { cyber.update(camera.position); hud(getView()); }
    sky.follow(controls.target, dist);
    camera.updateMatrixWorld();
    labels.update(camera, controls.target, innerWidth, innerHeight);
    northIcon.style.transform = `rotate(${controls.getAzimuthalAngle()}rad)`;
    const flatView = controls.getPolarAngle() / RAD < 20;
    if (tiltBtn.textContent !== (flatView ? '3D' : '2D')) { tiltBtn.textContent = flatView ? '3D' : '2D'; tiltBtn.setAttribute('aria-label', flatView ? 'Qiya koʻrinish' : 'Tepadan koʻrinish'); }
    // Bloom faqat tunda kerak; kunduzi to'g'ridan-to'g'ri chizish ancha arzon
    if (bloom.enabled) composer.render();
    else renderer.render(scene, camera);
    // Sekin qurilmada piksel zichligini asta kamaytiramiz
    slow = raw > 0.034 && raw < 0.5 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 45 && ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.8); slow = 0; resize(); }
  };
  bar.value = 1;
  renderer.setAnimationLoop(frame);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    loader.classList.add('done');
    setTimeout(() => loader.remove(), 600);
    document.body.dataset.ready = '1';
  }));
  if (import.meta.env.DEV) window.__city = { net, get peers() { return peers; }, renderer, city, flyTo, setView, setHour, setCyber, buildings, getRatio: () => ratio };
}

start().catch((err) => {
  console.error(err);
  bar.remove();
  loadText.textContent = /WebGL/i.test(err.message) ? 'Brauzeringiz WebGL 2 ni qoʻllamaydi. Chrome, Edge yoki Firefoxʼning yangi versiyasida oching.' : 'Maʼlumotni yuklab boʻlmadi. Internet aloqasini tekshirib, sahifani yangilang.';
});
