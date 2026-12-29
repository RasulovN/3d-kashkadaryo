import { WebSocketServer } from 'ws';

// Onlayn haydovchilar: kim kirgani va mashinasi qayerdaligi. Hech narsa diskka yozilmaydi.
export const PATH = '/ws/qarshi';
const MAX_CLIENTS = 60, TICK = 100, MAX_PER_SECOND = 40;

const text = (v, n) => (typeof v === 'string' ? v.replace(/[\p{C}<>]/gu, '').trim().slice(0, n) : '');
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
const sameOrigin = (req) => { try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; } };

export function attachPresence(httpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 600 }), users = new Map();
  let next = 1, moved = false, rosterDirty = false;

  httpServer.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname !== PATH) return; // Vite HMR o'z ulanishini o'zi oladi
    if (!sameOrigin(req) || users.size >= MAX_CLIENTS) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
    wss.handleUpgrade(req, socket, head, (ws) => join(ws));
  });

  function join(ws) {
    const u = { id: next++, ws, name: '', car: '', color: '#ffffff', on: 'map', pos: null, alive: true, count: 0 };
    users.set(u.id, u);
    ws.send(JSON.stringify({ t: 'hi', id: u.id }));
    rosterDirty = true;
    ws.on('pong', () => { u.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => { users.delete(u.id); rosterDirty = true; });
    ws.on('message', (raw) => {
      if (++u.count > MAX_PER_SECOND) return ws.close(1008, 'juda tez');
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (m?.t === 'me') {
        u.name = text(m.name, 20); u.car = text(m.car, 12); u.on = m.on === 'drive' ? 'drive' : m.on === 'garage' ? 'garage' : 'map';
        u.color = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#ffffff';
        if (u.on !== 'drive') u.pos = null;
        rosterDirty = true;
      } else if (m?.t === 'p' && Array.isArray(m.p) && u.on === 'drive') {
        const [x, z, yaw, v, flags] = m.p;
        u.pos = [num(x, -3e4, 3e4), num(z, -3e4, 3e4), num(yaw, -1e4, 1e4), num(v, -60, 90), num(flags, 0, 15) | 0];
        moved = true;
      }
    });
  }
  const send = (m) => { const s = JSON.stringify(m); for (const u of users.values()) if (u.ws.readyState === 1 && u.ws.bufferedAmount < 1e5) u.ws.send(s); };
  const timers = [
    setInterval(() => {
      if (rosterDirty) { rosterDirty = false; send({ t: 'all', u: [...users.values()].map(({ id, name, car, color, on }) => ({ id, name, car, color, on })) }); }
      if (moved) { moved = false; send({ t: 'p', p: [...users.values()].filter((u) => u.pos).map((u) => [u.id, ...u.pos]) }); }
    }, TICK),
    setInterval(() => { for (const u of users.values()) u.count = 0; }, 1000),
    setInterval(() => { for (const u of users.values()) { if (!u.alive) { u.ws.terminate(); continue; } u.alive = false; u.ws.ping(); } }, 15000),
  ];
  httpServer.on('close', () => { timers.forEach(clearInterval); for (const u of users.values()) u.ws.terminate(); wss.close(); });
}
