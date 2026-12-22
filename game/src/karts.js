// karts.js — race simulation for Bara Kart GP: player physics with drifting,
// seven AI rivals that read the circuit curvature, item boxes and weapons,
// lap/position accounting and the finish order.

import { pointAt, nearest, mulberry } from './track.js';

export const RACERS = [
  { name: 'YOU', color: '#e63946', suit: '#ffd166', helmet: '#f8f9fa' },
  { name: 'Sinta', color: '#118ab2', suit: '#f8f9fa', helmet: '#ffd166' },
  { name: 'Raka', color: '#06d6a0', suit: '#073b4c', helmet: '#ef476f' },
  { name: 'Dewi', color: '#ef476f', suit: '#ffffff', helmet: '#118ab2' },
  { name: 'Bimo', color: '#ffb703', suit: '#6a040f', helmet: '#073b4c' },
  { name: 'Ayu', color: '#8338ec', suit: '#ffd166', helmet: '#06d6a0' },
  { name: 'Joko', color: '#fb5607', suit: '#073b4c', helmet: '#ffffff' },
  { name: 'Laras', color: '#3a86ff', suit: '#ef476f', helmet: '#ffd166' },
];

export const ITEMS = {
  turbo: { name: 'Turbo Chili', icon: '⚡', blurb: 'Instant boost' },
  orb: { name: 'Ember Orb', icon: '◉', blurb: 'Fire ahead, spin a rival' },
  slick: { name: 'Ash Slick', icon: '●', blurb: 'Drop a slippery trap' },
  shield: { name: 'Bubble Shield', icon: '◎', blurb: 'Blocks one hit' },
  star: { name: 'Golden Starfruit', icon: '★', blurb: 'Fast + untouchable' },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapAngle = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export class Race {
  constructor(track, seed = 1) {
    this.track = track;
    this.rng = mulberry(seed * 7919 + 13);
    this.time = 0;
    this.state = 'countdown'; // countdown | racing | finished
    this.countdown = 3.6;
    this.message = '';
    this.messageT = 0;
    this.particles = [];
    this.projectiles = [];
    this.slicks = [];
    this.finishOrder = [];
    // Item box rows around the lap, three lanes each.
    this.boxes = [];
    const rows = 8;
    for (let r = 0; r < rows; r++) {
      for (const lane of [-4.2, 0, 4.2]) {
        const s = ((r + 0.55) / rows) * track.length;
        const p = pointAt(track, s, lane);
        this.boxes.push({ x: p.x, y: p.y, z: p.z, s, lane, active: true, respawn: 0, phase: r * 1.7 + lane, kind: r });
      }
    }
    // Boost pads match the painted pads in render3d.js.
    this.pads = [];
    for (const frac of [0.16, 0.41, 0.66, 0.88])
      for (const lane of [-3.4, 3.4]) this.pads.push({ s: track.length * frac + 2.5, lane });
    // Starting grid: two columns behind the line, player in slot 5 (of 8)
    // so the opening lap is a fight through the pack, not a parade.
    this.karts = RACERS.map((r, i) => {
      const slot = i === 0 ? 4 : (i <= 4 ? i - 1 : i);
      const row = Math.floor(slot / 2), col = slot % 2;
      const s = -7 - row * 6.5, lane = col === 0 ? -3.1 : 3.1;
      const p = pointAt(track, s, lane);
      return {
        ...r, idx: i, isPlayer: i === 0, seed: i * 1.37 + seed,
        x: p.x, y: p.y, z: p.z, heading: p.heading, speed: 0,
        s, lane, hint: p.index, lap: 1, progress: s, position: slot + 1,
        item: null, itemT: 0, boostT: 0, shieldT: 0, starT: 0, spinT: 0,
        drift: 0, driftDir: 0, steerVis: 0, wheelSpin: 0,
        skill: i === 0 ? 1 : 0.9 + this.rng() * 0.13,
        lanePref: (this.rng() - 0.5) * 6, aiItemT: 2 + this.rng() * 5,
        finished: false, finishTime: 0, bestLap: 0, lapStart: 0, offTrack: false,
      };
    });
    this.player = this.karts[0];
    this.updatePositions();
  }

  say(msg, t = 2.2) { this.message = msg; this.messageT = t; }

  burst(x, y, z, colorHex, n = 16, speed = 7, size = 0.32, up = 5) {
    const n16 = parseInt(colorHex.slice(1), 16);
    const col = [((n16 >> 16) & 255) / 255, ((n16 >> 8) & 255) / 255, (n16 & 255) / 255];
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2, v = speed * (0.35 + this.rng() * 0.85);
      this.particles.push({
        x, y, z, vx: Math.cos(a) * v, vy: up * this.rng(), vz: Math.sin(a) * v,
        life: 0.55 + this.rng() * 0.7, maxLife: 1.1, size: size * (0.6 + this.rng()),
        color: col, rot: this.rng() * 3,
      });
    }
  }

  giveItem(k) {
    // Rubber-band the item table: leaders get defence, tail-enders get speed.
    const pos = k.position, r = this.rng();
    let item;
    if (pos <= 2) item = r < 0.4 ? 'slick' : r < 0.75 ? 'shield' : 'orb';
    else if (pos <= 5) item = r < 0.3 ? 'turbo' : r < 0.6 ? 'orb' : r < 0.82 ? 'shield' : 'slick';
    else item = r < 0.42 ? 'turbo' : r < 0.68 ? 'star' : r < 0.88 ? 'orb' : 'shield';
    k.item = item; k.itemT = 0;
    if (k.isPlayer) this.say(ITEMS[item].icon + ' ' + ITEMS[item].name + ' — press E / click!', 2.6);
  }

  useItem(k) {
    if (!k.item || this.state !== 'racing' || k.spinT > 0) return;
    const item = k.item; k.item = null;
    if (item === 'turbo') { k.boostT = Math.max(k.boostT, 1.7); this.burst(k.x, k.y + 0.6, k.z, '#ff7b1c', 18, 5, 0.3, 2); }
    if (item === 'star') { k.starT = 5.5; k.boostT = Math.max(k.boostT, 5.5); this.burst(k.x, k.y + 1, k.z, '#ffd166', 26, 8, 0.36, 6); }
    if (item === 'shield') { k.shieldT = 9; this.burst(k.x, k.y + 1, k.z, '#4cc9f0', 14, 5, 0.3, 4); }
    if (item === 'orb') {
      this.projectiles.push({
        x: k.x + Math.sin(k.heading) * 2.4, y: k.y, z: k.z + Math.cos(k.heading) * 2.4,
        heading: k.heading, speed: Math.max(46, k.speed + 26), owner: k.idx, life: 4.5,
        hint: k.hint, s: k.s,
      });
    }
    if (item === 'slick') {
      const bx = k.x - Math.sin(k.heading) * 3, bz = k.z - Math.cos(k.heading) * 3;
      this.slicks.push({ x: bx, y: k.y, z: bz, owner: k.idx, life: 26 });
    }
    if (k.isPlayer) this.onItemUsed?.(item);
  }

  hitKart(k, byIdx) {
    if (k.starT > 0 || k.finished) return false;
    if (k.shieldT > 0) {
      k.shieldT = 0;
      this.burst(k.x, k.y + 1.2, k.z, '#4cc9f0', 22, 8, 0.34, 5);
      if (k.isPlayer) this.say('Shield blocked it!', 1.8);
      return true;
    }
    k.spinT = 1.25; k.boostT = 0; k.drift = 0;
    this.burst(k.x, k.y + 1, k.z, '#ffd166', 24, 8, 0.36, 7);
    if (k.isPlayer) this.say('Spun out!', 1.8);
    else if (byIdx === 0) this.say('You spun ' + k.name + '!', 1.8);
    return true;
  }

  updatePositions() {
    const sorted = [...this.karts].sort((a, b) =>
      (b.finished - a.finished) || (a.finished ? a.finishTime - b.finishTime : b.progress - a.progress));
    sorted.forEach((k, i) => { k.position = i + 1; });
    this.standings = sorted;
  }

  step(dt, input) {
    dt = Math.min(dt, 1 / 30);
    this.messageT = Math.max(0, this.messageT - dt);
    // Particles always animate (menu backdrop, countdown, finish confetti).
    for (const p of this.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= 13 * dt; p.rot += dt * 6;
      if (p.y < 0.15) { p.y = 0.15; p.vy *= -0.35; }
    }
    this.particles = this.particles.filter(p => p.life > 0);

    if (this.state === 'countdown') {
      this.countdown -= dt;
      const stage = Math.ceil(this.countdown - 0.6);
      if (stage !== this._cdStage && stage >= 0 && stage <= 3) {
        this._cdStage = stage;
        this.onCountdown?.(stage);
      }
      if (this.countdown <= 0.6) { this.state = 'racing'; this.say('GO!', 1.4); this.onCountdown?.(0); }
      // Karts rev on the grid.
      for (const k of this.karts) k.wheelSpin += dt * 2;
      return;
    }
    if (this.state === 'finished') {
      // Let AI cruise home behind the results panel.
      for (const k of this.karts) if (!k.isPlayer) this.driveAI(k, dt, true);
      this.updatePositions();
      return;
    }
    this.time += dt;

    this.drivePlayer(dt, input);
    for (const k of this.karts) if (!k.isPlayer) this.driveAI(k, dt, false);
    this.collideKarts();
    this.updateItems(dt);
    this.updatePositions();

    // Lap / finish accounting for everyone.
    for (const k of this.karts) {
      if (k.finished) continue;
      const lapsDone = Math.floor(k.progress / this.track.length);
      const lapNow = lapsDone + 1;
      if (lapNow > k.lap) {
        const lapTime = this.time - k.lapStart;
        if (k.lapStart > 0 && (!k.bestLap || lapTime < k.bestLap)) k.bestLap = lapTime;
        k.lapStart = this.time;
        k.lap = lapNow;
        if (k.isPlayer) {
          if (lapNow === this.track.def.laps) this.say('FINAL LAP!', 2.4);
          else if (lapNow < this.track.def.laps) this.say('Lap ' + lapNow + ' / ' + this.track.def.laps, 2);
          this.onLap?.(lapNow);
        }
      }
      if (k.progress >= this.track.def.laps * this.track.length) {
        k.finished = true; k.finishTime = this.time;
        this.finishOrder.push(k);
        this.burst(k.x, k.y + 2, k.z, '#ffd166', 40, 10, 0.4, 9);
        this.burst(k.x, k.y + 2, k.z, k.color, 30, 8, 0.36, 8);
        if (k.isPlayer) {
          this.state = 'finished';
          this.onFinish?.(k.position);
        }
      }
    }
  }

  drivePlayer(dt, input) {
    const k = this.player;
    k.boostT = Math.max(0, k.boostT - dt);
    k.shieldT = Math.max(0, k.shieldT - dt);
    k.starT = Math.max(0, k.starT - dt);
    if (k.item) k.itemT += dt;
    if (input.item) { this.useItem(k); input.item = false; }

    const near = nearest(this.track, k.x, k.z, k.hint);
    k.hint = near.index; k.s = near.s; k.lane = near.lane;
    k.y = near.sample.y;
    k.offTrack = Math.abs(near.lane) > this.track.width / 2 + 0.4;
    // Unwrap progress across the start line.
    const lapBase = Math.floor(k.progress / this.track.length) * this.track.length;
    let cand = lapBase + near.s;
    if (cand - k.progress > this.track.length / 2) cand -= this.track.length;
    if (k.progress - cand > this.track.length / 2) cand += this.track.length;
    k.progress = cand;

    if (k.spinT > 0) {
      k.spinT -= dt;
      k.heading += dt * 9 * (1 - k.spinT / 1.25);
      k.speed = Math.max(0, k.speed - 26 * dt);
    } else {
      const boosting = k.boostT > 0;
      let top = boosting ? 47 : 36.5;
      if (k.offTrack && !boosting) top = 17;
      if (input.up) k.speed += (boosting ? 30 : 21) * dt * (1 - Math.max(0, k.speed) / (top * 1.25));
      else k.speed -= 7.5 * dt;
      if (input.down) k.speed -= (k.speed > 1 ? 34 : 12) * dt;
      k.speed = clamp(k.speed, -9, top + (boosting ? 4 : 0));
      if (!input.up && !input.down && Math.abs(k.speed) < 0.4) k.speed = 0;

      const steer = clamp(input.steer, -1, 1);
      k.steerVis += (steer - k.steerVis) * Math.min(1, dt * 10);
      const speedFactor = clamp(Math.abs(k.speed) / 14, 0, 1) * (1 - clamp(Math.abs(k.speed) / 90, 0, 0.35));
      // Drift: hold drift while steering at speed to charge a mini-turbo.
      const wantDrift = input.drift && Math.abs(steer) > 0.25 && k.speed > 15;
      if (wantDrift && k.drift === 0) k.driftDir = Math.sign(steer);
      if (wantDrift && Math.sign(steer) === k.driftDir) {
        k.drift = Math.min(1.6, k.drift + dt);
        if (this.rng() < 0.75) {
          const col = k.drift > 0.95 ? '#ff7b1c' : k.drift > 0.5 ? '#4cc9f0' : '#f8f9fa';
          this.burst(k.x - Math.sin(k.heading) * 1.4, k.y + 0.35, k.z - Math.cos(k.heading) * 1.4, col, 2, 3.5, 0.2, 2.5);
        }
      } else if (k.drift > 0) {
        if (k.drift > 0.95) { k.boostT = Math.max(k.boostT, 1.25); this.say('DRIFT BOOST!', 1.2); }
        else if (k.drift > 0.5) k.boostT = Math.max(k.boostT, 0.65);
        k.drift = 0; k.driftDir = 0;
      }
      const turnRate = (k.drift > 0 ? 1.85 : 1.38) * speedFactor;
      k.heading += steer * turnRate * dt * (k.speed < 0 ? -1 : 1);
      if (k.drift > 0) k.speed = Math.max(14, k.speed - 3.2 * dt);
      if (k.offTrack && k.speed > 8 && this.rng() < 0.5)
        this.burst(k.x, k.y + 0.3, k.z, '#c9a86a', 2, 4, 0.3, 3);
    }
    k.x += Math.sin(k.heading) * k.speed * dt;
    k.z += Math.cos(k.heading) * k.speed * dt;
    k.wheelSpin += (k.speed / 0.48) * dt;
    // Soft barrier at the kerb edge + margin.
    const near2 = nearest(this.track, k.x, k.z, k.hint);
    const limit = this.track.width / 2 + 4.2;
    if (Math.abs(near2.lane) > limit) {
      const c = near2.sample, sign = Math.sign(near2.lane);
      k.x = c.x + c.nx * sign * limit;
      k.z = c.z + c.nz * sign * limit;
      k.speed *= 0.72;
      this.burst(k.x, k.y + 0.6, k.z, '#f8f9fa', 8, 5, 0.26, 4);
    }
    this.checkPads(k);
  }

  driveAI(k, dt, cruise) {
    k.boostT = Math.max(0, k.boostT - dt);
    k.shieldT = Math.max(0, k.shieldT - dt);
    k.starT = Math.max(0, k.starT - dt);
    if (k.item) {
      k.aiItemT -= dt;
      if (k.aiItemT <= 0 && !cruise) { this.useItem(k); k.aiItemT = 3 + this.rng() * 6; }
    }
    const look = 14 + k.speed * 0.55;
    // Lane choice: personal preference, swing wide for item rows, avoid slicks.
    let lane = k.lanePref + Math.sin(this.time * 0.23 + k.seed * 4) * 1.6;
    const ahead = pointAt(this.track, k.progress + look, lane);
    const targetHeading = Math.atan2(ahead.x - k.x, ahead.z - k.z);
    const dh = wrapAngle(targetHeading - k.heading);
    if (k.spinT > 0) {
      k.spinT -= dt;
      k.heading += dt * 9 * (1 - k.spinT / 1.25);
      k.speed = Math.max(0, k.speed - 26 * dt);
    } else {
      k.steerVis = clamp(dh * 1.6, -1, 1);
      k.heading += clamp(dh, -1.5 * dt, 1.5 * dt) * clamp(k.speed / 12, 0.25, 1);
      // Brake for curvature ahead; mild rubber-banding keeps the pack honest.
      const curveAhead = pointAt(this.track, k.progress + 26, 0).curve;
      let top = (33.5 - clamp(curveAhead * 26, 0, 11)) * k.skill;
      const gap = k.progress - this.player.progress;
      if (!cruise) top *= clamp(1 - gap / 900, 0.94, 1.07);
      if (k.boostT > 0) top = 45;
      if (cruise) top = 24;
      k.speed += clamp(top - k.speed, -30 * dt, 17 * dt);
    }
    k.x += Math.sin(k.heading) * k.speed * dt;
    k.z += Math.cos(k.heading) * k.speed * dt;
    k.wheelSpin += (k.speed / 0.48) * dt;
    const near = nearest(this.track, k.x, k.z, k.hint);
    k.hint = near.index; k.s = near.s; k.lane = near.lane; k.y = near.sample.y;
    const lapBase = Math.floor(k.progress / this.track.length) * this.track.length;
    let cand = lapBase + near.s;
    if (cand - k.progress > this.track.length / 2) cand -= this.track.length;
    if (k.progress - cand > this.track.length / 2) cand += this.track.length;
    k.progress = cand;
    this.checkPads(k);
  }

  checkPads(k) {
    if (k.boostT > 0.4) return;
    for (const pad of this.pads) {
      let ds = Math.abs(((k.s - pad.s) % this.track.length + this.track.length) % this.track.length);
      ds = Math.min(ds, this.track.length - ds);
      if (ds < 3.2 && Math.abs(k.lane - pad.lane) < 2.1) {
        k.boostT = Math.max(k.boostT, 1.15);
        if (k.isPlayer) { this.say('BOOST PAD!', 1.1); this.onPad?.(); }
        this.burst(k.x, k.y + 0.5, k.z, '#06d6a0', 14, 6, 0.3, 4);
        return;
      }
    }
  }

  collideKarts() {
    for (let i = 0; i < this.karts.length; i++) for (let j = i + 1; j < this.karts.length; j++) {
      const a = this.karts[i], b = this.karts[j];
      const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 > 7.3 || d2 === 0) continue;
      const d = Math.sqrt(d2), push = (2.7 - d) / 2, ux = dx / d, uz = dz / d;
      a.x -= ux * push; a.z -= uz * push;
      b.x += ux * push; b.z += uz * push;
      if (a.starT > 0 && b.starT <= 0) this.hitKart(b, a.idx);
      else if (b.starT > 0 && a.starT <= 0) this.hitKart(a, b.idx);
      else {
        const rel = Math.abs(a.speed - b.speed);
        if (rel > 6) this.burst((a.x + b.x) / 2, a.y + 0.7, (a.z + b.z) / 2, '#f8f9fa', 8, 5, 0.24, 4);
        const avg = (a.speed + b.speed) / 2;
        a.speed += (avg - a.speed) * 0.25; b.speed += (avg - b.speed) * 0.25;
      }
    }
  }

  updateItems(dt) {
    for (const box of this.boxes) {
      if (!box.active) { box.respawn -= dt; if (box.respawn <= 0) box.active = true; continue; }
      for (const k of this.karts) {
        if (k.item || k.finished) continue;
        const dx = k.x - box.x, dz = k.z - box.z;
        if (dx * dx + dz * dz < 5.3) {
          box.active = false; box.respawn = 6;
          this.giveItem(k);
          this.burst(box.x, box.y + 1.4, box.z, '#ffd166', 20, 7, 0.32, 6);
          if (k.isPlayer) this.onPickup?.();
          break;
        }
      }
    }
    for (const p of this.projectiles) {
      p.life -= dt;
      // Ember orbs hug the circuit: steer toward a point ahead on the line.
      const near = nearest(this.track, p.x, p.z, p.hint);
      p.hint = near.index; p.s = near.s; p.y = near.sample.y;
      const ahead = pointAt(this.track, near.s + 16, clamp(near.lane, -3, 3));
      const want = Math.atan2(ahead.x - p.x, ahead.z - p.z);
      p.heading += clamp(wrapAngle(want - p.heading), -2.4 * dt, 2.4 * dt);
      p.x += Math.sin(p.heading) * p.speed * dt;
      p.z += Math.cos(p.heading) * p.speed * dt;
      if (this.rng() < 0.9) this.burst(p.x, p.y + 0.8, p.z, '#ff7b1c', 1, 1.6, 0.3, 1.5);
      for (const k of this.karts) {
        if (k.idx === p.owner || k.finished) continue;
        const dx = k.x - p.x, dz = k.z - p.z;
        if (dx * dx + dz * dz < 4.4) {
          if (this.hitKart(k, p.owner)) p.life = 0;
          break;
        }
      }
    }
    this.projectiles = this.projectiles.filter(p => p.life > 0);
    for (const s of this.slicks) {
      s.life -= dt;
      for (const k of this.karts) {
        if (k.idx === s.owner && s.life > 24.5) continue; // grace for the dropper
        if (k.finished || k.spinT > 0) continue;
        const dx = k.x - s.x, dz = k.z - s.z;
        if (dx * dx + dz * dz < 3.6 && k.speed > 6) {
          if (this.hitKart(k, s.owner)) s.life = Math.min(s.life, 0.01);
          break;
        }
      }
    }
    this.slicks = this.slicks.filter(s => s.life > 0);
  }
}
export { clamp, wrapAngle };
