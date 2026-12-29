/** Barcha ovozlar WebAudio bilan sintez qilinadi, audio fayl yo'q. */
export function createAudio() {
  let ctx = null, out, eng, noise, wind, skid, rainG, horn, far, on = true;
  const buffer = () => { const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
  const loop = (type, freq, q) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(out); s.start(); return { f, g }; };
  const tone = (f, t, dur, vol, type = 'sine') => { if (!ctx || !on) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + dur); o.connect(g).connect(out); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + dur); };
  return {
    start() {
      if (ctx) return ctx.resume();
      try { ctx = new AudioContext(); } catch { return; }
      out = ctx.createGain(); out.gain.value = on ? 0.5 : 0; out.connect(ctx.destination);
      noise = buffer();
      const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.frequency.value = 400; g.gain.value = 0; f.connect(g).connect(out);
      const os = [[1, 'sawtooth', 0.5], [0.5, 'square', 0.35], [2, 'triangle', 0.3]].map(([k, type, v]) => { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; a.gain.value = v; o.connect(a).connect(f); o.start(); return [o, k]; });
      eng = { f, g, os };
      wind = loop('lowpass', 500, 0.3); skid = loop('bandpass', 1500, 3); rainG = loop('highpass', 2500, 0.2);
      const hg = ctx.createGain(), fg = ctx.createGain(); hg.gain.value = fg.gain.value = 0; hg.connect(out); fg.connect(out); far = fg;
      for (const h of [415, 523]) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = h; const a = ctx.createGain(); a.gain.value = 0.14; o.connect(a); a.connect(hg); a.connect(fg); o.start(); }
      horn = hg;
    },
    update(car, inside, rain) {
      if (!ctx) return;
      const t = ctx.currentTime, hz = (car.rpm / 60) * 2, v = Math.abs(car.speed);
      for (const [o, k] of eng.os) o.frequency.setTargetAtTime(hz * k, t, 0.03);
      eng.f.frequency.setTargetAtTime((inside ? 220 : 380) + car.throttle * 700 + car.rpm * 0.08, t, 0.05);
      eng.g.gain.setTargetAtTime(0.055 + car.throttle * 0.075, t, 0.05);
      wind.g.gain.setTargetAtTime(Math.min(0.22, v * 0.0058), t, 0.1); wind.f.frequency.setTargetAtTime(280 + v * 26, t, 0.1);
      skid.g.gain.setTargetAtTime(v > 3 ? car.slip * 0.2 : 0, t, 0.04);
      rainG.g.gain.setTargetAtTime(rain ? 0.06 : 0, t, 0.3);
    },
    idle() { if (ctx) for (const n of [eng, wind, skid, rainG]) n.g.gain.setTargetAtTime(0, ctx.currentTime, 0.08); if (horn) horn.gain.value = far.gain.value = 0; },
    horn(v) { if (horn) horn.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.01); },
    /** Boshqa haydovchining signali, uzoqlashgan sari pasayadi. */
    farHorn(v) { if (far) far.gain.setTargetAtTime(v, ctx.currentTime, 0.02); },
    note() { tone(880, 0, 0.16, 0.1); tone(1320, 0.07, 0.2, 0.08); },
    tick(hi) { tone(hi ? 1500 : 1100, 0, 0.03, 0.12, 'square'); },
    crash(p) { tone(70, 0, 0.25, Math.min(0.7, 0.2 + p * 0.05), 'triangle'); if (!ctx || !on) return; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = noise; g.gain.setValueAtTime(Math.min(0.6, p * 0.05), ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3); s.connect(g).connect(out); s.start(); s.stop(ctx.currentTime + 0.3); },
    good() { [659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.3, 0.16)); },
    bad() { [330, 247].forEach((f, i) => tone(f, i * 0.13, 0.3, 0.18, 'triangle')); },
    /** Kurant bongi */
    chime(n, vol) { for (let i = 0; i < n; i++) for (const [k, a] of [[1, 1], [2.01, 0.5], [2.76, 0.3], [5.4, 0.12]]) tone(196 * k, i * 1.5, 2.6, 0.3 * a * vol); },
    toggle() { on = !on; if (out) out.gain.value = on ? 0.5 : 0; return on; },
    set(v) { if (on !== v) this.toggle(); },
  };
}
