import { CARS } from './drive/specs.js';

const KEY = 'qarshi-name', $ = (t, c, x) => Object.assign(document.createElement(t), { className: c || '', textContent: x || '' });
export const carName = (id) => CARS.find((c) => c.id === id)?.name || 'Mashina';
export const shownName = (u) => u.name || 'Mehmon ' + u.id;
export const myName = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };

/** Serverga ulanish: users (ro'yxat) va har birining oxirgi holati. Uzilsa o'zi qayta ulanadi. */
export function connect() {
  const net = { id: 0, users: [], status: 'wait', onchange: () => {}, get others() { return net.users.filter((u) => u.id !== net.id); } }, me = { on: 'map', car: '', color: '#ffffff', name: myName() };
  let ws = null, wait = 1000, last = 0;
  const say = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  const open = () => {
    try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/qarshi`); } catch { net.status = 'off'; return net.onchange(); }
    const sock = ws, late = setTimeout(() => sock.close(), 6000);
    sock.onopen = () => { clearTimeout(late); say({ t: 'me', ...me }); };
    sock.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      wait = 1000;
      if (m.t === 'hi') { net.id = m.id; net.status = 'on'; }
      if (m.t === 'all') { net.users = m.u.map((u) => Object.assign(net.users.find((o) => o.id === u.id) || {}, u, u.on === 'drive' ? {} : { pos: null })); net.onchange(); }
      if (m.t === 'p') for (const [id, ...pos] of m.p) { const u = net.users.find((o) => o.id === id); if (u) { u.pos = pos; u.at = performance.now(); } }
    };
    sock.onclose = () => { clearTimeout(late); net.status = 'off'; net.users = []; net.onchange(); setTimeout(open, wait); wait = Math.min(20000, wait * 1.8); };
  };
  open();
  return Object.assign(net, {
    me(o) { Object.assign(me, o); if (o.name !== undefined) try { localStorage.setItem(KEY, o.name); } catch { /* maxfiy rejim */ } say({ t: 'me', ...me }); },
    /** Joylashuv sekundiga ko'pi bilan 10 marta yuboriladi. */
    move(car, flags) { const now = performance.now(); if (now - last < 100) return; last = now; say({ t: 'p', p: [+car.x.toFixed(2), +car.z.toFixed(2), +car.yaw.toFixed(3), +car.speed.toFixed(2), flags] }); },
  });
}

/** Ro'yxat oynasi. from(): masofa o'lchanadigan nuqta; onPick(u): haydovchi bosilganda. */
export function onlineList(net, { from, onPick, open }) {
  const box = $('details', 'online'), head = $('summary'), list = $('ul');
  box.append(head, list); box.open = open;
  const rows = new Map();
  const line = (u) => {
    if (u.on !== 'drive') return u.on === 'garage' ? 'Garajda' : 'Xaritada';
    if (!u.pos) return carName(u.car);
    const p = from(), km = p && u.id !== net.id ? Math.hypot(u.pos[0] - p.x, u.pos[1] - p.z) / 1000 : 0;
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
      li.append(btn); rows.set(u.id, { sub, btn });
      return li;
    }));
    if (net.status === 'off') list.replaceChildren($('li', 'note', 'Qayta ulanishga urinilmoqda'));
    refresh();
  };
  net.onchange();
  setInterval(refresh, 500);
  return box;
}
