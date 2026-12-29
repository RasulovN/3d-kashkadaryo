const TYPES = { ids: Float64Array, xy: Int16Array, counts: Uint16Array, heights: Uint16Array, kinds: Uint8Array, levels: Uint8Array, trees: Int16Array };

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

/** Shahar ma'lumotini yuklaydi va binolar uchun qulay o'qish funksiyalarini qo'shadi. */
export async function loadCity() {
  const base = import.meta.env.BASE_URL + 'data/';
  const [meta, buf] = await Promise.all([get(base + 'city.json').then((r) => r.json()), get(base + 'city.bin').then((r) => r.arrayBuffer())]);
  const raw = {};
  for (const [name, [offset, length]] of Object.entries(meta.layout)) raw[name] = new TYPES[name](buf, offset, length);

  const starts = new Uint32Array(raw.counts.length + 1);
  for (let i = 0; i < raw.counts.length; i++) starts[i + 1] = starts[i] + raw.counts[i];
  const q = 1 / meta.quant;

  const ring = (i) => {
    const out = [];
    for (let k = starts[i]; k < starts[i + 1]; k++) out.push([raw.xy[2 * k] * q, raw.xy[2 * k + 1] * q]);
    return out;
  };
  return {
    ...meta,
    count: raw.counts.length,
    trees: clearTrees(raw.trees, q),
    treeQuant: q,
    building(i) {
      return {
        i, id: raw.ids[i], ring: ring(i), h: raw.heights[i] / 10, kind: raw.kinds[i],
        levels: raw.levels[i] & 127, levelsKnown: raw.levels[i] > 127,
        holes: (meta.holes[i] || []).map(pairs), ...(meta.info[i] || {}),
      };
    },
    fromLatLon: (lat, lon) => [(lon - meta.origin[1]) * meta.scale[0], -(lat - meta.origin[0]) * meta.scale[1]],
    toLatLon: (x, z) => [meta.origin[0] - z / meta.scale[1], meta.origin[1] + x / meta.scale[0]],
  };
}

// Kurant aylanasi va unga kirish yo'llari ochiq turadi: daraxtlar shu doiradan tashqarida [x, z, radius]
const CLEAR = [-157.1, 1299.7, 90];
function clearTrees(t, q) {
  const out = [];
  for (let i = 0; i < t.length; i += 3) if (Math.hypot(t[i] * q - CLEAR[0], t[i + 1] * q - CLEAR[1]) > CLEAR[2]) out.push(t[i], t[i + 1], t[i + 2]);
  return Int16Array.from(out);
}

export const pairs = (f) => Array.from({ length: f.length / 2 }, (_, i) => [f[2 * i], f[2 * i + 1]]);

export function hash(n) {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
}
