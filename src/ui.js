import { normalize } from './text.js';

const $ = (s) => document.querySelector(s);
const fmt = (n) => Math.round(n).toLocaleString('ru-RU');
const TYPE = {
  apartments: 'Koʻp qavatli uy', dormitory: 'Yotoqxona', retail: 'Savdo binosi', commercial: 'Tijorat binosi', office: 'Ofis', industrial: 'Sanoat binosi',
  greenhouse: 'Issiqxona', semidetached_house: 'Turar joy', residential: 'Turar joy', school: 'Maktab', hospital: 'Shifoxona', college: 'Kollej',
  kindergarten: 'Bogʻcha', university: 'Universitet', garages: 'Garajlar', construction: 'Qurilish', mosque: 'Masjid', church: 'Cherkov', train_station: 'Vokzal', stadium: 'Stadion', roof: 'Ayvon', hangar: 'Angar',
};
const KIND = ['Turar joy', 'Koʻp qavatli uy', 'Bino', 'Savdo binosi', 'Sanoat binosi', 'Issiqxona', 'Diniy bino'];

/** "38.86, 65.79" yoki Yandex Maps havolasi -> [lat, lon]. Yandex havolalarida tartib lon,lat. */
export function parsePoint(text) {
  let s = text.trim();
  try { s = decodeURIComponent(s); } catch { /* buzuq % kodlash: matnni o'zicha o'qiymiz */ }
  const num = '(-?\\d{1,3}\\.\\d+)';
  if (/yandex\.|^https?:/i.test(s)) {
    for (const key of ['whatshere\\[point\\]', 'poi\\[point\\]', 'pt', 'll']) {
      const m = s.match(new RegExp('[?&]' + key + '=' + num + ',' + num));
      if (m) return [+m[2], +m[1]];
    }
    return null;
  }
  const m = s.match(new RegExp('^' + num + '\\s*[,; ]\\s*' + num + '$'));
  return m ? [+m[1], +m[2]] : null;
}

/** Rasmiy Yandex vidjeti faqat foydalanuvchi so'raganda yuklanadi. */
export const yandex = {
  el: $('#yandex'),
  open({ text, lat = 38.85, lon = 65.797, z = 13, pin }) {
    const p = new URLSearchParams({ ll: lon.toFixed(6) + ',' + lat.toFixed(6), z });
    if (text) p.set('text', text);
    if (pin) p.set('pt', p.get('ll'));
    this.el.querySelector('iframe').src = 'https://yandex.com/map-widget/v1/?' + p;
    this.el.querySelector('a').href = 'https://yandex.com/maps/?' + p;
    this.el.hidden = false;
  },
  close() { this.el.hidden = true; this.el.querySelector('iframe').removeAttribute('src'); },
};
$('#yandex .close').onclick = () => yandex.close();

export function setupSearch(city, tour, onPick) {
  const input = $('#q'), box = $('#results');
  const index = [
    ...tour.map(([n, , x, z]) => ({ n, k: 'diqqatga sazovor', x, z, d: 260 })),
    ...city.places.map(([n, k, x, z]) => ({ n, k, x, z, d: /mahalla|qishloq/.test(k) ? 800 : 260 })),
    ...city.streets.map(([n, x, z]) => ({ n, k: 'koʻcha', x, z, d: 480 })),
  ].map((e) => ({ ...e, key: normalize(e.n) }));
  let hits = [], sel = 0;
  const close = () => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const mark = () => {
    [...box.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === sel && hits.length > 0)));
    if (hits.length) { input.setAttribute('aria-activedescendant', 'r' + sel); box.children[sel].scrollIntoView({ block: 'nearest' }); }
  };
  const choose = (h) => {
    if (h.bad) return;
    if (!h.yandex) input.value = h.n;
    close(); input.blur();
    h.yandex ? yandex.open({ text: h.yandex }) : onPick(h);
  };
  const render = () => {
    const q = normalize(input.value);
    if (!q) return close();
    hits = index.filter((e) => e.key.includes(q)).sort((a, b) => a.key.indexOf(q) - b.key.indexOf(q) || a.n.length - b.n.length).slice(0, 7);
    const point = parsePoint(input.value);
    if (point) {
      const [x, z] = city.fromLatLon(...point), ok = Math.abs(x) < 7000 && Math.abs(z) < 7000;
      hits = [ok ? { n: point.map((v) => v.toFixed(5)).join(', '), k: 'koordinata', x, z, d: 260 } : { n: 'Bu nuqta Qarshi xaritasidan tashqarida', k: '', bad: true }];
    } else if (/^https?:/i.test(input.value.trim())) hits = [{ n: 'Havolada koordinata yoʻq. Yandexʼdan koordinatani nusxalang', k: '', bad: true }];
    else hits.push({ n: 'Yandex Mapsʼda qidirish', k: input.value.trim().slice(0, 18), yandex: input.value.trim() + (/qarshi|карши/i.test(input.value) ? '' : ', Qarshi') });
    sel = 0;
    box.replaceChildren(...(hits.length ? hits.map((h, i) => {
      const li = document.createElement('li'), s = document.createElement('span');
      li.id = 'r' + i; if (h.yandex) li.className = 'more'; li.role = 'option'; li.textContent = h.n; s.textContent = h.k; li.append(s);
      li.onpointerdown = (e) => { e.preventDefault(); choose(h); };
      return li;
    }) : [Object.assign(document.createElement('li'), { className: 'empty', textContent: 'Hech narsa topilmadi. Boshqacha yozib koʻring.' })]));
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    mark();
  };
  input.oninput = input.onfocus = render;
  input.onblur = close;
  input.onkeydown = (e) => {
    if (e.key === 'Escape') return close();
    if (box.hidden || !hits.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; mark(); }
    if (e.key === 'Enter') choose(hits[sel]);
  };
}

export const info = {
  el: $('#info'),
  point: null,
  show(title, lead, rows = [], link, point = null) {
    this.point = point;
    $('#info-yandex').hidden = !point;
    this.el.querySelector('h2').textContent = title;
    this.el.querySelector('.lead').textContent = lead || '';
    this.el.querySelector('dl').replaceChildren(...rows.flatMap(([k, v]) => [Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })]));
    const a = this.el.querySelector('a');
    a.hidden = !link;
    if (link) a.href = link;
    this.el.hidden = false;
  },
  building(b, city) {
    let area = 0, x = 0, z = 0;
    b.ring.forEach(([px, pz], i) => { const [qx, qz] = b.ring[(i + 1) % b.ring.length]; area += px * qz - qx * pz; x += px / b.ring.length; z += pz / b.ring.length; });
    const type = TYPE[b.t] || KIND[b.kind], [lat, lon] = city.toLatLon(x, z);
    this.show(b.n || type, b.n ? type : '', [
      ...(b.a ? [['Manzil', b.a]] : []),
      ['Qavatlar', b.levels + (b.levelsKnown ? '' : ' (taxminiy)')],
      ['Asos maydoni', fmt(Math.abs(area / 2)) + ' m²'],
      ['Koordinata', lat.toFixed(5) + ', ' + lon.toFixed(5)],
    ], `https://www.openstreetmap.org/${b.r ? 'relation' : 'way'}/${b.id}`, [lat, lon]);
  },
  hide() { this.el.hidden = true; },
};
$('#info-yandex').onclick = () => { const [lat, lon] = info.point; yandex.open({ lat, lon, z: 17, pin: true }); };

export const stats = (s) => { $('#stats').textContent = `${fmt(s.buildings)} bino, ${fmt(s.roadKm)} km yoʻl`; };
export { $ };
