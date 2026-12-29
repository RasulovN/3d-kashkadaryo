const COL = { 1: '#4a4d52', 2: '#6d7178', 3: '#a9adb3', 4: '#e3e5e8', 5: '#e3e5e8' };

/** Kichik xarita: mashina yo'nalishi doim yuqoriga. */
export function drawMini(c, world, city, car, state, scale) {
  const g = c.getContext('2d'), W = c.width, H = c.height, R = Math.hypot(W, H) / 2 / scale;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#17191c'; g.fillRect(0, 0, W, H);
  g.translate(W / 2, H * 0.62); g.rotate(-car.yaw - Math.PI / 2); g.scale(scale, scale); g.translate(-car.x, -car.z);
  g.lineCap = 'round';
  const segs = [...world.around(car.x, car.z, R * 1.25)].sort((a, b) => a.r.l - b.r.l);
  for (let l = 1; l <= 5; l++) {
    g.strokeStyle = COL[l]; g.lineWidth = [0, 3, 6, 9, 11, 11][l]; g.beginPath();
    for (const s of segs) if (s.r.l === l) { g.moveTo(s.a[0], s.a[1]); g.lineTo(s.b[0], s.b[1]); }
    g.stroke();
  }
  if (state.route) { g.strokeStyle = '#2f8bff'; g.lineWidth = 7; g.lineJoin = 'round'; g.beginPath(); state.route.pts.slice(Math.max(0, state.at - 1)).forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }
  const dot = (x, z, r, col) => { if (Math.abs(x - car.x) < R * 1.3 && Math.abs(z - car.z) < R * 1.3) { g.fillStyle = col; g.beginPath(); g.arc(x, z, r / scale, 0, 7); g.fill(); } };
  for (const s of world.stops) dot(s.c.x, s.c.z, 4, '#e0483e');
  for (const [, x, z] of city.fuel) dot(x, z, 5, '#f0a92b');
  for (const p of state.peers) dot(p.x, p.z, 8, '#ffffff'), dot(p.x, p.z, 6, p.color);
  if (state.dest) dot(state.dest[0], state.dest[1], 7, '#2f8bff');
  g.setTransform(1, 0, 0, 1, W / 2, H * 0.62);
  g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke();
}

/** To'liq xarita: surish, kattalashtirish, bosib manzil tanlash. */
export function createBigMap(canvas, world, city, onPick) {
  const v = { x: 0, z: 0, k: 0.1 }, g = canvas.getContext('2d');
  let get = () => null, drag = null;
  const pts = new Map();
  const draw = () => {
    const dpr = Math.min(devicePixelRatio, 2), W = (canvas.width = canvas.clientWidth * dpr), H = (canvas.height = canvas.clientHeight * dpr), k = v.k * dpr, st = get();
    if (!W) return;
    g.fillStyle = '#101214'; g.fillRect(0, 0, W, H);
    g.setTransform(k, 0, 0, k, W / 2 - v.x * k, H / 2 - v.z * k);
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = '#1f5a72'; for (const w of city.water) { g.lineWidth = w.w; g.beginPath(); for (let i = 0; i < w.p.length; i += 2) i ? g.lineTo(w.p[i], w.p[i + 1]) : g.moveTo(w.p[0], w.p[1]); g.stroke(); }
    for (let l = v.k > 0.16 ? 1 : 2; l <= 5; l++) {
      g.strokeStyle = COL[l]; g.lineWidth = Math.max([0, 3, 5, 9, 13, 13][l], (l > 2 ? 1.8 : 0.7) / v.k); g.beginPath();
      for (const r of world.roads) if (r.l === l) r.p.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
    }
    if (st.route) { g.strokeStyle = '#2f8bff'; g.lineWidth = 5 / v.k; g.beginPath(); st.route.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }
    const S = (x, z) => [(x - v.x) * k + W / 2, (z - v.z) * k + H / 2];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.font = `600 ${13 * dpr}px 'Inter Variable', sans-serif`; g.textAlign = 'center';
    const taken = [], label = (t, x, z, col, dy = -10) => { const [a, b] = S(x, z), w = g.measureText(t).width / 2 + 6 * dpr, box = [a - w, b + (dy - 13) * dpr, a + w, b + 6 * dpr]; if (a < 0 || b < 0 || a > W || b > H || taken.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])) return; taken.push(box); g.lineWidth = 4 * dpr; g.strokeStyle = '#101214'; g.strokeText(t, a, b + dy * dpr); g.fillStyle = col; g.fillText(t, a, b + dy * dpr); g.beginPath(); g.arc(a, b, 3.5 * dpr, 0, 7); g.fill(); };
    for (const t of st.tour) label(t[0], t[2], t[3], '#ffffff');
    if (v.k > 0.2) for (const p of city.places) if (p[0].length < 34) label(p[0], p[2], p[3], '#b9bdc3');
    if (v.k > 0.09) for (const f of city.fuel) { const [a, b] = S(f[1], f[2]); g.fillStyle = '#f0a92b'; g.beginPath(); g.arc(a, b, 4 * dpr, 0, 7); g.fill(); }
    for (const p of st.peers) label(p.name, p.x, p.z, '#7fe0a2', -12);
    if (st.dest) { const [a, b] = S(...st.dest); g.fillStyle = '#2f8bff'; g.strokeStyle = '#fff'; g.lineWidth = 3 * dpr; g.beginPath(); g.arc(a, b, 9 * dpr, 0, 7); g.fill(); g.stroke(); }
    const [a, b] = S(st.car.x, st.car.z);
    g.save(); g.translate(a, b); g.rotate(st.car.yaw + Math.PI / 2); g.scale(dpr, dpr); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -15); g.lineTo(10, 11); g.lineTo(0, 6); g.lineTo(-10, 11); g.closePath(); g.fill(); g.stroke(); g.restore();
  };
  const zoom = (f, cx, cy) => { const r = canvas.getBoundingClientRect(), mx = cx - r.left - r.width / 2, my = cy - r.top - r.height / 2, k = Math.max(0.03, Math.min(1.6, v.k * f)); v.x += mx / v.k - mx / k; v.z += my / v.k - my / k; v.k = k; draw(); };
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY); }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); drag = { x: e.clientX, y: e.clientY, moved: pts.size > 1 }; });
  canvas.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    const old = pts.get(e.pointerId);
    if (pts.size === 2) { const o = [...pts.entries()].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(old.clientX - o.clientX, old.clientY - o.clientY), b = Math.hypot(e.clientX - o.clientX, e.clientY - o.clientY); pts.set(e.pointerId, e); if (a > 5) zoom(b / a, (e.clientX + o.clientX) / 2, (e.clientY + o.clientY) / 2); drag.moved = true; return; }
    v.x -= (e.clientX - old.clientX) / v.k; v.z -= (e.clientY - old.clientY) / v.k;
    pts.set(e.pointerId, e);
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
    draw();
  });
  const up = (e) => { if (!pts.delete(e.pointerId) || pts.size || e.type === 'pointercancel' || drag.moved) return; const r = canvas.getBoundingClientRect(); onPick((e.clientX - r.left - r.width / 2) / v.k + v.x, (e.clientY - r.top - r.height / 2) / v.k + v.z); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  return { bind(f) { get = f; }, open(car) { v.x = car.x; v.z = car.z; v.k = 0.13; draw(); }, zoom: (f) => { const r = canvas.getBoundingClientRect(); zoom(f, r.left + r.width / 2, r.top + r.height / 2); }, draw };
}
