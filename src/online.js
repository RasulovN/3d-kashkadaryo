import { CARS } from './drive/specs.js';

const KEY = 'qarshi-name', $ = (t, c, x) => Object.assign(document.createElement(t), { className: c || '', textContent: x || '' });
export const carName = (id) => CARS.find((c) => c.id === id)?.name || 'Mashina';
export const shownName = (u) => u.name || 'Mehmon ' + u.id;
export const myName = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };

export const FLAG = { head: 1, brake: 2, left: 4, right: 8, reverse: 16, horn: 32, away: 64 };
const DELAY = 140; // ms: shuncha kechikib ko'rsatiladi, evaziga harakat uzilmaydi

/** Yangi nuqtani xotiraga qo'yadi. off: jo'natuvchi soati bilan bizniki orasidagi farq (eng kam kechikish bo'yicha). */
function push(u, [x, z, yaw, v, flags, steer = 0, t]) {
  const d = performance.now() - t, b = (u.buf ||= []);
  if (b.length && t < b.at(-1).t - 1000) b.length = 0; // jo'natuvchi sahifani yangilagan
  if (b.length && t <= b.at(-1).t) return;
  u.off = u.off === undefined || !b.length || Math.abs(d - u.off) > 400 ? d : u.off + (d - u.off) * (d < u.off ? 0.12 : 0.01);
  b.push({ x, z, yaw, v, flags, steer, t });
  if (b.length > 24) b.shift();
}
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Haydovchining ayni damdagi holati: ikki nuqta orasi tezlikni hisobga olib silliqlanadi. */
export function sample(u, now = performance.now()) {
  const b = u.buf;
  if (!b?.length) return null;
  const t = now - u.off - DELAY;
  let i = b.length - 1;
  while (i > 0 && b[i].t > t) i--;
  const p = b[i], q = b[i + 1];
  if (!q || t <= p.t) { // yangi xabar kechiksa, ko'pi bilan 0,25 s oldinga davom etadi
    const s = Math.max(0, Math.min(0.25, (t - p.t) / 1000));
    return { ...p, x: p.x + Math.cos(p.yaw) * p.v * s, z: p.z + Math.sin(p.yaw) * p.v * s };
  }
  const h = (q.t - p.t) / 1000, s = (t - p.t) / 1000 / h, d = Math.hypot(q.x - p.x, q.z - p.z);
  if (d > 6 + 70 * h) return { ...q }; // boshqa joyga ko'chgan
  const s2 = s * s, s3 = s2 * s, a = 2 * s3 - 3 * s2 + 1, m0 = (s3 - 2 * s2 + s) * h * p.v, c = 3 * s2 - 2 * s3, m1 = (s3 - s2) * h * q.v, yaw = p.yaw + turn(p.yaw, q.yaw) * s;
  return { x: a * p.x + m0 * Math.cos(p.yaw) + c * q.x + m1 * Math.cos(q.yaw), z: a * p.z + m0 * Math.sin(p.yaw) + c * q.z + m1 * Math.sin(q.yaw), yaw, v: p.v + (q.v - p.v) * s, steer: p.steer + (q.steer - p.steer) * s, flags: p.flags, t };
}

/** Serverga ulanish: users (ro'yxat) va har birining oxirgi holati. Uzilsa o'zi qayta ulanadi. */
export function connect() {
  const net = { id: 0, users: [], status: 'wait', lan: '', skew: 0, onchange: () => {}, onsay: () => {}, get others() { return net.users.filter((u) => u.id !== net.id); } }, me = { on: 'map', car: '', color: '#ffffff', plate: '', name: myName() };
  let ws = null, wait = 1000, last = 0, sent = -1;
  const say = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  const open = () => {
    try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/qarshi`); } catch { net.status = 'off'; return net.onchange(); }
    const sock = ws, late = setTimeout(() => sock.close(), 6000);
    sock.onopen = () => { clearTimeout(late); say({ t: 'me', ...me }); };
    sock.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      wait = 1000;
      if (m.t === 'hi') { net.id = m.id; net.status = 'on'; net.lan = m.lan || ''; net.skew = m.now ? m.now - Date.now() : 0; }
      if (m.t === 'all') { net.users = m.u.map((u) => Object.assign(net.users.find((o) => o.id === u.id) || {}, u, u.on === 'drive' ? {} : { pos: null, buf: null })); net.onchange(); }
      if (m.t === 'p') for (const [id, ...pos] of m.p) { const u = net.users.find((o) => o.id === id); if (u && id !== net.id) { u.pos = pos; push(u, pos); } }
      if (m.t === 'say') { const u = net.users.find((o) => o.id === m.id); if (u) net.onsay(u, m.x); }
    };
    sock.onclose = () => { clearTimeout(late); net.status = 'off'; net.users = []; net.onchange(); setTimeout(open, wait); wait = Math.min(20000, wait * 1.8); };
  };
  open();
  return Object.assign(net, {
    me(o) { Object.assign(me, o); if (o.name !== undefined) try { localStorage.setItem(KEY, o.name); } catch { /* maxfiy rejim */ } say({ t: 'me', ...me }); },
    say(x) { say({ t: 'say', x }); },
    /** Hamma uchun bir xil vaqt (sekund): svetoforlar shunga qarab yonadi. */
    clock: () => (Date.now() + net.skew) / 1000,
    /** Joylashuv yurganda sekundiga 20 marta, turganda 4 marta yuboriladi. */
    move(car, flags, force) {
      const now = performance.now(), gap = Math.abs(car.speed) < 0.05 && flags === sent ? 250 : 45;
      if (now - last < gap && !force) return;
      last = now; sent = flags;
      const p = [+car.x.toFixed(2), +car.z.toFixed(2), +car.yaw.toFixed(3), +car.speed.toFixed(2), flags, +car.steer.toFixed(2), Math.round(now)], u = net.users.find((o) => o.id === net.id);
      if (u) u.pos = p;
      say({ t: 'p', p });
    },
  });
}

/** Ro'yxat oynasi. from(): masofa o'lchanadigan nuqta; onPick(u): haydovchi bosilganda; onJoin(u): "Yoniga" tugmasi. */
export function onlineList(net, { from, onPick, onJoin, open }) {
  const box = $('details', 'online'), head = $('summary'), list = $('ul');
  box.append(head, list); box.open = open;
  const rows = new Map();
  const line = (u) => {
    if (u.on !== 'drive') return u.on === 'garage' ? 'Garajda' : 'Xaritada';
    if (!u.pos) return carName(u.car);
    const p = from(), km = p && u.id !== net.id ? Math.hypot(u.pos[0] - p.x, u.pos[1] - p.z) / 1000 : 0;
    if (u.pos[4] & FLAG.away) return `${carName(u.car)}, toʻxtab turibdi`;
    return `${carName(u.car)}, ${Math.round(Math.abs(u.pos[3]) * 3.6)} km/soat${km ? `, ${km < 1 ? Math.round(km * 100) * 10 + ' m' : km.toFixed(1) + ' km'}` : ''}`;
  };
  const refresh = () => { for (const u of net.users) { const r = rows.get(u.id); if (r) { const s = line(u); if (r.sub.textContent !== s) r.sub.textContent = s; r.btn.disabled = u.id === net.id || !u.pos; } } };
  net.onchange = () => {
    head.textContent = net.status === 'on' ? `Onlayn: ${net.users.length}` : net.status === 'off' ? 'Onlayn aloqa yoʻq' : 'Ulanmoqda';
    rows.clear();
    list.replaceChildren(...[...net.users].sort((a, b) => (b.id === net.id) - (a.id === net.id) || a.id - b.id).map((u) => {
      const li = $('li'), btn = $('button'), dot = $('i'), sub = $('small');
      btn.type = 'button'; dot.style.background = u.color; dot.hidden = u.on === 'map';
      const name = $('b', '', shownName(u) + (u.id === net.id ? ' (siz)' : ''));
      btn.append(dot, name, sub); btn.onclick = () => u.pos && onPick(u);
      li.append(btn);
      if (onJoin && u.id !== net.id && u.on === 'drive') { const j = $('button', 'join', 'Yoniga'); j.type = 'button'; j.title = `${shownName(u)} yoniga oʻtish`; j.onclick = () => u.pos && onJoin(u); li.append(j); }
      rows.set(u.id, { sub, btn });
      return li;
    }));
    if (net.status === 'off') list.replaceChildren($('li', 'note', 'Qayta ulanishga urinilmoqda'));
    refresh();
  };
  // Taklif havolasi: boshqa qurilma localhost manzilini ocha olmaydi
  const invite = $('button', 'invite', 'Doʻstni taklif qilish'), hint = $('p', 'note');
  invite.type = 'button'; hint.hidden = true;
  invite.onclick = async () => {
    const local = /^(localhost|127\.|\[::1\])/.test(location.host), base = local ? net.lan : location.origin;
    hint.hidden = false;
    if (!base) { hint.textContent = 'Hozir faqat shu kompyuterdan kirish mumkin. Boshqalar kirishi uchun serverni npm run dev:lan bilan ishga tushiring.'; return; }
    const url = base + '/livedrive';
    try { await navigator.clipboard.writeText(url); hint.textContent = `Nusxalandi: ${url}`; } catch { hint.textContent = url; }
  };
  box.append(invite, hint);
  net.onchange();
  setInterval(refresh, 500);
  return box;
}
