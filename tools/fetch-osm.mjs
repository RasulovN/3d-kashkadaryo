// Qarshi OSM ma'lumotini Overpass API'dan yuklab, data-raw/ ga saqlaydi.
// Ishlatish: node tools/fetch-osm.mjs [--force]
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';

const BBOX = '38.80,65.72,38.91,65.87'; // janub,g'arb,shimol,sharq
const HOSTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const LAYERS = {
  buildings: `(way["building"](${BBOX}););out tags geom;`,
  roads: `way["highway"](${BBOX});out tags geom;`,
  rail: `way["railway"~"^(rail|light_rail|disused)$"](${BBOX});out tags geom;`,
  green: `(way["leisure"](${BBOX});way["landuse"](${BBOX});way["natural"~"wood|scrub|grassland|water"](${BBOX});way["waterway"](${BBOX}););out tags geom;`,
  // "out geom" (tags emas): relation a'zolarining konturlari ham kerak
  relations: `(relation["building"](${BBOX});relation["leisure"](${BBOX});relation["landuse"](${BBOX});relation["natural"="water"](${BBOX}););out geom;`,
  points: `(node["natural"="tree"](${BBOX});node["name"]["place"](${BBOX});node["name"]["tourism"](${BBOX});node["name"]["amenity"](${BBOX});node["name"]["historic"](${BBOX});way["name"]["amenity"](${BBOX});way["name"]["tourism"](${BBOX});way["name"]["historic"](${BBOX});way["name"]["leisure"](${BBOX});way["name"]["aeroway"](${BBOX}););out tags center;`,
  signals: `(node["highway"~"^(traffic_signals|speed_camera)$"](${BBOX});nwr["amenity"="fuel"](${BBOX}););out center tags;`,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(host, query, signal) {
  const res = await fetch(host, {
    method: 'POST',
    headers: { 'User-Agent': 'city3d-build/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: `[out:json][timeout:50];${query}` }),
    signal,
  });
  if (!res.ok) throw new Error(`${new URL(host).host}: HTTP ${res.status}`);
  const json = JSON.parse(await res.text());
  if (json.remark?.includes('error')) throw new Error(json.remark);
  return json;
}

async function fetchLayer(name, query, offset) {
  const file = `data-raw/${name}.json`;
  if (existsSync(file) && !process.argv.includes('--force')) return console.log(`= ${name}: mavjud`);
  for (let i = 0; i < HOSTS.length * 2; i++) {
    const host = HOSTS[(i + offset) % HOSTS.length];
    try {
      const json = await ask(host, query, AbortSignal.timeout(55_000));
      writeFileSync(file, JSON.stringify(json));
      return console.log(`+ ${name}: ${json.elements.length} ta obyekt (${new URL(host).host})`);
    } catch (e) {
      console.log(`! ${name}: ${e.message.slice(0, 120)}`);
      await sleep(2500);
    }
  }
  process.exitCode = 1;
  console.log(`x ${name}: yuklanmadi`);
}
mkdirSync('data-raw', { recursive: true });
await Promise.all(Object.entries(LAYERS).map(([n, q], i) => fetchLayer(n, q, i)));
