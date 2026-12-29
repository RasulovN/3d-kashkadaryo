import { COLORS } from './specs.js';

const ico = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  cam: ico('M4 8h3l2-3h6l2 3h3v11H4zM12 16a3 3 0 100-6 3 3 0 000 6z'), map: ico('M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14'), pause: ico('M8 5v14M16 5v14'),
  left: ico('M11 5l-7 7 7 7M4 12h16'), right: ico('M13 5l7 7-7 7M20 12H4'), reset: ico('M4 12a8 8 0 108-8H7M10 1L7 4l3 3'), light: ico('M10 6c-5 0-7 3-7 6s2 6 7 6zM14 8l6-1M14 12h7M14 16l6 1'), horn: ico('M4 10v4h4l8 4V6l-8 4zM19 9v6'), chat: ico('M4 5h16v11H10l-5 4v-4H4z'),
};
export const MODES = [['free', 'Erkin haydash', 'Istagan joyga boring'], ['taxi', 'Taksi', 'Yoʻlovchini manziliga eltib, pul toping'], ['tour', 'Obidalar sayohati', 'Shaharning 10 ta taniqli joyi'], ['race', 'Vaqtga poyga', '5 ta nazorat nuqtasi, eng yaxshi vaqt']];

const QUICK = ['Salom!', 'Ortimdan yuring', 'Kutib turing', 'Poyga qilamizmi?', 'Rahmat!'];

export const TEMPLATE = `<div id="drive">
  <section id="garage" class="dcard" aria-label="Garaj">
    <header><h1>Live Drive</h1><span id="money"></span></header>
    <div class="pick"><button type="button" data-car="-1" aria-label="Oldingi mashina">${I.left}</button><div aria-live="polite"><h2 id="car-name"></h2><p id="car-plant"></p></div><button type="button" data-car="1" aria-label="Keyingi mashina">${I.right}</button></div>
    <dl id="specs"></dl>
    <div class="row"><div id="colors" role="radiogroup" aria-label="Rang">${COLORS.map(([n, c]) => `<button type="button" role="radio" aria-checked="false" aria-label="${n}" title="${n}" data-color="${c}" style="background:${c}"></button>`).join('')}</div>
      <label class="plate"><span>Raqam</span><input id="plate" maxlength="11" autocomplete="off" spellcheck="false" /></label></div>
    <label class="who"><span>Ismingiz (boshqalarga koʻrinadi)</span><input id="who" maxlength="20" autocomplete="nickname" placeholder="Mehmon" /></label>
    <div id="modes" role="radiogroup" aria-label="Rejim">${MODES.map(([id, n, d]) => `<button type="button" role="radio" aria-checked="false" data-mode="${id}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>
    <div class="row three">
      <label><span>Boshlanish</span><select id="from"></select></label>
      <label><span>Vaqt</span><select id="when"><option value="now">Hozirgi</option><option value="7">Tong</option><option value="12">Kunduz</option><option value="19.1">Shom</option><option value="22">Tun</option></select></label>
      <label><span>Ob-havo</span><select id="weather"><option value="dry">Ochiq</option><option value="rain">Yomgʻir</option><option value="fog">Tuman</option></select></label>
    </div>
    <label class="check"><input id="neon" type="checkbox" /> Cyber koʻrinish</label>
    <footer><button id="go" class="main" type="button">Haydash</button><a href="/">Xaritaga qaytish</a></footer>
  </section>

  <div id="ride" hidden>
    <div id="top"><div id="nav" class="dcard" hidden><i></i><div><b></b><span></span></div></div><div id="job" class="dcard" role="status" hidden></div></div>
    <div id="tools"><button type="button" data-do="cam" title="C">${I.cam}<span id="cam-name"></span></button><button type="button" data-do="chat" title="T" aria-label="Yozish">${I.chat}</button><button type="button" data-do="map" title="M" aria-label="Xarita">${I.map}</button><button type="button" data-do="pause" title="Esc" aria-label="Toʻxtatish">${I.pause}</button></div>
    <div id="mini"><time></time><canvas width="380" height="380" aria-label="Kichik xarita"></canvas><p></p></div>
    <div id="dash"><span id="limit" title="Ruxsat etilgan tezlik"></span><i id="bl">${I.left}</i><div><b id="kmh">0</b><small>km/soat</small></div><i id="br">${I.right}</i><em id="gear">D1</em><i id="hl">${I.light}</i></div>
    <p id="keys"><kbd>W</kbd><kbd>S</kbd> gaz, tormoz <kbd>A</kbd><kbd>D</kbd> rul <kbd>Probel</kbd> qoʻl tormozi <kbd>C</kbd> kamera <kbd>M</kbd> xarita <kbd>H</kbd> signal <kbd>T</kbd> yozish <kbd>L</kbd> chiroq <kbd>Q</kbd><kbd>E</kbd> burilish <kbd>R</kbd> yoʻlga qaytish</p>
    <div id="touch"><div><button data-hold="left" aria-label="Chapga">${I.left}</button><button data-hold="right" aria-label="Oʻngga">${I.right}</button></div><div><button data-hold="hand">Qoʻl</button><button data-hold="brake">Tormoz</button><button data-hold="gas" class="gas">Gaz</button></div></div>
    <figure id="rear" hidden><figcaption><b>Orqa kamera</b><span id="rear-d"></span></figcaption></figure>
    <div id="chat"><ul id="log" aria-live="polite"></ul>
      <form id="say" class="dcard" hidden><div class="quick">${QUICK.map((q) => `<button type="button" data-say="${q}">${q}</button>`).join('')}</div><div class="line"><input id="text" maxlength="120" autocomplete="off" placeholder="Hammaga yozish" aria-label="Xabar" /><button class="main">Yuborish</button></div></form></div>
    <div id="count" aria-live="assertive"></div>
  </div>
  <div id="online-slot"></div>
  <div id="toasts" role="status" aria-live="polite"></div>

  <section id="bigmap" role="dialog" aria-modal="true" aria-label="Shahar xaritasi" hidden>
    <canvas aria-label="Manzil tanlash uchun xaritani bosing"></canvas>
    <div class="dcard"><input id="dq" type="search" placeholder="Joy, koʻcha yoki AYOQSH" autocomplete="off" aria-label="Manzil qidirish" /><ul id="dres"></ul></div>
    <div class="side"><button type="button" data-z="1.5" aria-label="Yaqinlashtirish">+</button><button type="button" data-z="0.66" aria-label="Uzoqlashtirish">−</button></div>
    <button type="button" class="main" data-do="map">Haydashga qaytish</button>
  </section>

  <section id="paused" class="dcard" role="dialog" aria-modal="true" aria-label="Toʻxtatildi" hidden>
    <h2>Toʻxtatildi</h2>
    <button type="button" class="main" data-do="pause">Davom etish</button>
    <button type="button" data-do="reset">Yoʻlga qaytarish</button>
    <button type="button" data-do="clear">Manzilni bekor qilish</button>
    <button type="button" data-do="sound" aria-pressed="true">Ovoz: yoqilgan</button>
    <button type="button" data-do="time">Kun vaqti: +3 soat</button>
    <button type="button" data-do="rain">Yomgʻirni almashtirish</button>
    <button type="button" data-do="neon">Cyber koʻrinish</button>
    <button type="button" data-do="mirror" aria-pressed="true">Salon koʻzgusi: yoqilgan</button>
    <button type="button" data-do="menu">Garajga qaytish</button>
  </section>
  <p id="osm">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> ishtirokchilari</p>
</div>`;

export const som = (n) => Math.round(n).toLocaleString('ru-RU') + ' soʻm';

/** Salon asboblar paneli */
export function drawGauge({ c, t }, car, hour, L) {
  const g = c.getContext('2d'), W = c.width, H = c.height, v = Math.abs(car.speed) * 3.6;
  g.fillStyle = '#07090b'; g.fillRect(0, 0, W, H);
  const dial = (x, r, k, max, step, lab) => {
    g.lineWidth = 3; g.strokeStyle = '#5b636b'; g.beginPath(); g.arc(x, 118, r, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
    g.fillStyle = '#e9edf0'; g.font = "600 15px 'Inter Variable', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i <= max; i += step) { const a = Math.PI * (0.75 + 1.5 * (i / max)); g.fillText(i, x + Math.cos(a) * (r - 17), 118 + Math.sin(a) * (r - 17)); }
    const a = Math.PI * (0.75 + 1.5 * Math.min(1, k / max));
    g.strokeStyle = '#ff4a2e'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, 118); g.lineTo(x + Math.cos(a) * (r - 28), 118 + Math.sin(a) * (r - 28)); g.stroke();
    g.fillStyle = '#9aa3ab'; g.font = "500 14px 'Inter Variable', sans-serif"; g.fillText(lab, x, 178);
  };
  dial(112, 94, car.rpm / 1000, 7, 1, 'x1000'); dial(400, 94, v, 180, 30, 'km/soat');
  g.fillStyle = '#fff'; g.font = "700 46px 'Inter Variable', sans-serif"; g.fillText(Math.round(v), 256, 92);
  g.font = "600 20px 'Inter Variable', sans-serif"; g.fillText(car.mode + (car.mode === 'D' ? car.gear : ''), 256, 136);
  g.fillStyle = '#9aa3ab'; g.fillText(clockText(hour), 256, 170);
  g.fillStyle = '#25d366'; if (L.tick && (L.blink < 0 || L.hazard)) g.fillText('◀', 222, 30); if (L.tick && (L.blink > 0 || L.hazard)) g.fillText('▶', 290, 30);
  if (L.head) { g.fillStyle = '#45a0ff'; g.fillText('●', 256, 30); }
  t.needsUpdate = true;
}
export const clockText = (h) => { const m = Math.floor(h * 60) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
