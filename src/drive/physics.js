const G = 9.81, GEARS = [0, 7, 13, 20, 29, 70]; // uzatmalar almashadigan tezlik, m/s

/** Soddalashtirilgan avtomobil: quvvat, tormoz, aerodinamika, yon sirpanish. Oldinga = (cos yaw, sin yaw). */
export function createCar(spec) {
  return {
    spec, x: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, speed: 0, side: 0, gear: 1, mode: 'D', rpm: 800, pitch: 0, roll: 0, slip: 0, throttle: 0, brake: 0,
    place(x, z, yaw) { Object.assign(this, { x, z, yaw, vx: 0, vz: 0, steer: 0, speed: 0, side: 0, slip: 0, pitch: 0, roll: 0 }); },
    /** input: {gas, brake, steer, hand}; surface: {mu, drag} */
    step(dt, input, surface) {
      const s = this.spec, m = s.mass, fx = Math.cos(this.yaw), fz = Math.sin(this.yaw);
      let f = this.vx * fx + this.vz * fz, r = this.vx * -fz + this.vz * fx;
      // S/pastga: avval tormoz, to'xtagach orqaga
      let gas = input.gas, brake = input.brake, rev = false;
      if (brake > 0 && f < 0.6 && !gas) { rev = true; }
      if (gas > 0 && f < -0.6) { brake = gas; gas = 0; }
      const power = s.hp * 735.5 * 0.86, grip = surface.mu * G;
      let a = 0;
      if (gas) a += Math.min(s.pull, grip * 0.62, power / Math.max(Math.abs(f), 4) / m) * gas;
      if (rev) a -= f > -7 ? 2.6 * brake : 0;
      else if (brake) a -= Math.sign(f) * Math.min(8.6, grip * 0.92) * brake * Math.min(1, Math.abs(f));
      if (input.hand) a -= Math.sign(f) * grip * 0.45 * Math.min(1, Math.abs(f));
      a -= (0.5 * 1.2 * s.cda * f * Math.abs(f)) / m + Math.sign(f) * Math.min(1, Math.abs(f)) * (0.16 + surface.drag * Math.min(4, Math.abs(f) * 0.22) + (gas ? 0 : 0.35));
      f += a * dt;
      if (!gas && !rev && Math.abs(f) < 0.12) f = 0;

      const lim = 0.62 / (1 + (f * f) / 130), want = input.steer * lim, rate = (Math.abs(want) < Math.abs(this.steer) ? 3.2 : 1.9) * dt;
      this.steer += Math.max(-rate, Math.min(rate, want - this.steer));
      let w = (f * Math.tan(this.steer)) / s.wb;
      const wMax = (grip * (input.hand ? 1.7 : 0.98)) / Math.max(Math.abs(f), 2);
      this.slip = Math.max(0, Math.abs(w) / wMax - 0.92);
      w = Math.max(-wMax, Math.min(wMax, w));
      this.vx = fx * f - fz * r; this.vz = fz * f + fx * r;
      this.yaw += w * dt;
      // Yon tezlik: shinalar uni ishqalanish chegarasida so'ndiradi
      const nx = Math.cos(this.yaw), nz = Math.sin(this.yaw);
      f = this.vx * nx + this.vz * nz; r = this.vx * -nz + this.vz * nx;
      const hold = Math.min(Math.abs(r), grip * (input.hand ? 0.32 : 1.25) * dt);
      r -= Math.sign(r) * hold;
      this.slip = Math.min(1, this.slip * 2 + Math.max(0, Math.abs(r) - 0.8) * 0.3 + (input.hand && Math.abs(f) > 2 ? 0.5 : 0) + (brake > 0.9 && !rev && f > 9 ? 0.25 : 0));
      this.vx = nx * f - nz * r; this.vz = nz * f + nx * r;
      this.x += this.vx * dt; this.z += this.vz * dt;
      this.speed = f; this.side = r; this.throttle = rev ? brake : gas; this.brake = rev ? 0 : brake;

      const k = 1 - Math.exp(-dt * 7);
      this.pitch += (Math.max(-9, Math.min(5, a)) * 0.0042 - this.pitch) * k;
      this.roll += (w * f * 0.0068 - this.roll) * k;
      const v = Math.abs(f);
      this.mode = rev || f < -0.3 ? 'R' : 'D';
      if (this.mode === 'R') this.gear = 1;
      else { if (v > GEARS[this.gear] + (gas > 0.8 ? 1.5 : 0) && this.gear < 5) this.gear++; if (this.gear > 1 && v < GEARS[this.gear - 1] - 2) this.gear--; }
      const lo = GEARS[this.gear - 1] * 0.55, target = 850 + ((v - lo) / (Math.min(GEARS[this.gear], 46) - lo)) * 4300 + this.throttle * 500;
      this.rpm += (Math.max(800, Math.min(6200, target)) - this.rpm) * (1 - Math.exp(-dt * 9));
    },
  };
}
