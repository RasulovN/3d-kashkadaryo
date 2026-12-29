import * as THREE from 'three';

const POI = new Set(['yodgorlik', 'park', 'sport', 'ibodat']);
const MAX = 30;

/** Joy nomlarini ekranga proyeksiya qiladi; ustma-ust tushganlarini yashiradi. */
export function createLabels(root, city, tourNames) {
  const items = city.places
    .filter(([n]) => n.length < 38)
    .map(([name, kind, x, z]) => {
      const poi = POI.has(kind), area = kind === 'mahalla' || kind === 'qishloq';
      return { name: name.replace(/ mahallasi$/, ''), x, z, poi, y: area ? 26 : 22, max: area ? 5200 : poi ? 1900 : 750, min: area ? 420 : 0, rank: poi ? 1 : area ? 2 : 3 };
    });
  for (const [name, , x, z] of tourNames) items.push({ name, x, z, poi: true, y: 34, max: 9000, min: 0, rank: 0 });
  // Sayohat nuqtasi yonidagi takroriy OSM nomlari kerak emas
  const list = items.filter((a) => a.rank === 0 || !(a.rank !== 2 && tourNames.some((t) => Math.hypot(t[2] - a.x, t[3] - a.z) < 95)) && !(a.rank && tourNames.some((t) => t[0] === a.name)));
  const v = new THREE.Vector3(), pool = new Map();
  const canvas = document.createElement('canvas').getContext('2d');
  canvas.font = "500 14px 'Inter Variable', sans-serif";
  for (const it of list) it.w = canvas.measureText(it.name).width + (it.poi ? 24 : 6);

  return {
    visible: true,
    update(camera, target, W, H) {
      const taken = [], shown = new Set();
      if (this.visible) {
        const dist = camera.position.distanceTo(target), cand = [];
        for (const it of list) {
          const d = Math.hypot(it.x - camera.position.x, camera.position.y, it.z - camera.position.z);
          if (d > it.max || dist < it.min) continue;
          v.set(it.x, it.y, it.z).project(camera);
          if (v.z > 1 || Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02) continue;
          cand.push([it.rank * 1500 + d - (pool.has(it) ? 250 : 0), it, ((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]);
        }
        cand.sort((a, b) => a[0] - b[0]);
        for (const [, it, x, y] of cand) {
          if (shown.size >= (W < 768 ? 12 : MAX)) break;
          const box = [x - it.w / 2 - 6, y - 18, x + it.w / 2 + 6, y + 18];
          if (box[0] < 0 || box[2] > W) continue;
          if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
          taken.push(box); shown.add(it);
          let el = pool.get(it);
          if (!el) {
            el = document.createElement('div');
            el.textContent = it.name;
            el.className = it.poi ? 'poi' : 'area';
            root.append(el);
            pool.set(it, el);
          }
          el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
          el.classList.add('on');
        }
      }
      for (const [it, el] of pool) if (!shown.has(it)) { el.remove(); pool.delete(it); }
    },
  };
}
