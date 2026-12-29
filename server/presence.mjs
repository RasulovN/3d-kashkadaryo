import { networkInterfaces } from 'node:os';
import { WebSocketServer } from 'ws';

// Onlayn haydovchilar: kim kirgani va mashinasi qayerdaligi. Hech narsa diskka yozilmaydi.
export const PATH = '/ws/qarshi';
const MAX_CLIENTS = 60, TICK = 50, MAX_PER_SECOND = 80, NEAR = 700, SAY_GAP = 700;

const text = (v, n) => (typeof v === 'string' ? v.replace(/[\p{C}<>]/gu, '').trim().slice(0, n) : '');
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
const sameOrigin = (req) => { try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; } };

/** Server tarmoqqa ochiq bo'lsa (--host), shu Wi-Fi'dagilar uchun manzil. */
function lanUrl(httpServer) {
  const a = httpServer.address();
  if (!a || typeof a === 'string' || !['::', '0.0.0.0'].includes(a.address)) return '';
  const all = Object.entries(networkInterfaces()).flatMap(([n, l]) => l.filter((i) => i.family === 'IPv4' && !i.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(i.address)).map((i) => ({ n, ip: i.address })));
  const best = all.find((i) => !/virtual|vethernet|vmware|vbox|wsl|docker/i.test(i.n)) || all[0];
  return best ? `http://${best.ip}:${a.port}` : '';
}

export function attachPresence(httpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 600 }), users = new Map();
  let next = 1, tick = 0, rosterDirty = false;

  httpServer.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname !== PATH) return; // Vite HMR o'z ulanishini o'zi oladi
    if (!sameOrigin(req) || users.size >= MAX_CLIENTS) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
    wss.handleUpgrade(req, socket, head, (ws) => join(ws, /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(req.headers.host)));
  });

  function join(ws, local) {
    const u = { id: next++, ws, name: '', car: '', color: '#ffffff', plate: '', on: 'map', pos: null, fresh: false, said: 0, alive: true, count: 0 };
    users.set(u.id, u);
    ws.send(JSON.stringify({ t: 'hi', id: u.id, now: Date.now(), lan: local ? lanUrl(httpServer) : '' }));
    rosterDirty = true;
    ws.on('pong', () => { u.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => { users.delete(u.id); rosterDirty = true; });
    ws.on('message', (raw) => {
      if (++u.count > MAX_PER_SECOND) return ws.close(1008, 'juda tez');
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (m?.t === 'me') {
        u.name = text(m.name, 20); u.car = text(m.car, 12); u.plate = text(m.plate, 12).toUpperCase().replace(/[^A-Z0-9 ]/g, ''); u.on = m.on === 'drive' ? 'drive' : m.on === 'garage' ? 'garage' : 'map';
        u.color = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#ffffff';
        if (u.on !== 'drive') u.pos = null;
        rosterDirty = true;
      } else if (m?.t === 'p' && Array.isArray(m.p) && u.on === 'drive') {
        const [x, z, yaw, v, flags, steer, t] = m.p;
        u.pos = [num(x, -3e4, 3e4), num(z, -3e4, 3e4), num(yaw, -1e4, 1e4), num(v, -60, 90), num(flags, 0, 127) | 0, num(steer, -1, 1), num(t, 0, 1e13) || Date.now()];
        u.fresh = true;
      } else if (m?.t === 'say') {
        const x = text(m.x, 120), now = Date.now();
        if (!x || now - u.said < SAY_GAP) return;
        u.said = now; send({ t: 'say', id: u.id, x });
      }
    });
  }
  const send = (m) => { const s = JSON.stringify(m); for (const u of users.values()) if (u.ws.readyState === 1 && u.ws.bufferedAmount < 1e5) u.ws.send(s); };
  const timers = [
    setInterval(() => {
      if (rosterDirty) { rosterDirty = false; send({ t: 'all', u: [...users.values()].map(({ id, name, car, color, plate, on }) => ({ id, name, car, color, plate, on })) }); }
      // Yaqindagilar sekundiga 20 marta, uzoqdagilar 4 marta: tarmoq bekorga band bo'lmaydi
      tick++;
      const cars = [...users.values()].filter((u) => u.pos).map((u) => ({ u, s: JSON.stringify([u.id, ...u.pos]) }));
      if (!cars.length) return;
      for (const r of users.values()) {
        if (r.ws.readyState !== 1 || r.ws.bufferedAmount > 1e5) continue;
        const list = cars.filter(({ u }) => u !== r && (tick % 20 === 0 || (r.pos && Math.hypot(u.pos[0] - r.pos[0], u.pos[1] - r.pos[1]) > NEAR ? tick % 5 === 0 : u.fresh)));
        if (list.length) r.ws.send(`{"t":"p","p":[${list.map((c) => c.s)}]}`);
      }
      for (const { u } of cars) u.fresh = false;
    }, TICK),
    setInterval(() => { for (const u of users.values()) u.count = 0; }, 1000),
    setInterval(() => { for (const u of users.values()) { if (!u.alive) { u.ws.terminate(); continue; } u.alive = false; u.ws.ping(); } }, 5000),
  ];
  httpServer.on('close', () => { timers.forEach(clearInterval); for (const u of users.values()) u.ws.terminate(); wss.close(); });
}
