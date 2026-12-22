// render3d.js — hand-rolled WebGL low-poly renderer for Bara Kart GP.
// No library, no textures, no network: every mesh (island, volcano, track
// ribbon, temple gates, trees, karts, item boxes) is built in code with
// per-vertex colours and baked directional shading, then drawn with one
// fog shader over a gradient sky.

import { pointAt, mulberry } from './track.js';

export function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
const shade = (c, f) => [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---- tiny mat4 helpers -----------------------------------------------------
function perspective(fov, asp, near, far) {
  const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
  return [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
function lookAt(e, c, up) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
  let m = Math.hypot(zx, zy, zz) || 1; zx /= m; zy /= m; zz /= m;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  m = Math.hypot(xx, xy, xz) || 1; xx /= m; xy /= m; xz /= m;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
}
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

// ---- geometry builder ------------------------------------------------------
export class Geo {
  constructor(sun) { this.v = []; this.sun = sun; }
  tri(a, b, c, col, alpha = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
    const lit = 0.52 + 0.58 * Math.max(0, nx * this.sun[0] + ny * this.sun[1] + nz * this.sun[2]);
    const cc = shade(col, lit);
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], cc[0], cc[1], cc[2], alpha);
  }
  quad(a, b, c, d, col, alpha = 1) { this.tri(a, b, c, col, alpha); this.tri(a, c, d, col, alpha); }
  // Axis-aligned box, optionally yawed around its centre.
  box(cx, cy, cz, sx, sy, sz, col, yaw = 0, alpha = 1) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, cs = Math.cos(yaw), sn = Math.sin(yaw);
    const P = (x, y, z) => [cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs];
    const c = [
      P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz),
      P(-hx, hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), P(-hx, hy, hz),
    ];
    this.quad(c[4], c[5], c[6], c[7], col, alpha);            // top
    this.quad(c[1], c[0], c[3], c[2], shade(col, 0.55), alpha); // bottom
    this.quad(c[3], c[2], c[6], c[7], col, alpha);            // front +z
    this.quad(c[1], c[0], c[4], c[5], col, alpha);            // back
    this.quad(c[2], c[1], c[5], c[6], col, alpha);            // right
    this.quad(c[0], c[3], c[7], c[4], col, alpha);            // left
  }
  cone(cx, cy, cz, r, h, col, seg = 9, colTop = null) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r];
      const p1 = [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r];
      this.tri(p0, p1, [cx, cy + h, cz], i % 2 ? shade(col, 0.88) : col);
      if (colTop) this.tri(p0, [cx, cy + h * 0.55, cz], p1, colTop);
    }
  }
  cyl(cx, cy, cz, r, h, col, seg = 10, yaw = 0) {
    for (let i = 0; i < seg; i++) {
      const a0 = yaw + (i / seg) * Math.PI * 2, a1 = yaw + ((i + 1) / seg) * Math.PI * 2;
      const x0 = Math.cos(a0) * r, z0 = Math.sin(a0) * r, x1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r;
      this.quad([cx + x0, cy, cz + z0], [cx + x1, cy, cz + z1],
        [cx + x1, cy + h, cz + z1], [cx + x0, cy + h, cz + z0], i % 2 ? shade(col, 0.85) : col);
      this.tri([cx, cy + h, cz], [cx + x0, cy + h, cz + z0], [cx + x1, cy + h, cz + z1], shade(col, 1.08));
    }
  }
  sphere(cx, cy, cz, r, col, alpha = 1, seg = 9, rings = 6) {
    const P = (i, j) => {
      const th = (j / rings) * Math.PI, ph = (i / seg) * Math.PI * 2;
      return [cx + r * Math.sin(th) * Math.cos(ph), cy + r * Math.cos(th), cz + r * Math.sin(th) * Math.sin(ph)];
    };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++)
      this.quad(P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j), col, alpha);
  }
  // Flat disc / ring on the ground (slicks, shadows, boost pads).
  disc(cx, cy, cz, r, col, alpha = 1, seg = 14) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      this.tri([cx, cy, cz], [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r],
        [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r], col, alpha);
    }
  }
}

// ---- static world ----------------------------------------------------------
function buildWorld(track) {
  const def = track.def, g = new Geo(def.sun), rng = mulberry(1234);
  const sea = hex(def.sea), sand = hex(def.sand), grass = hex(def.grass),
    grass2 = hex(def.grass2), rock = hex(def.rock), lava = hex(def.lava);

  // Sea: huge ring of quads with gentle colour bands.
  for (let i = 0; i < 40; i++) {
    const a0 = (i / 40) * Math.PI * 2, a1 = ((i + 1) / 40) * Math.PI * 2;
    g.quad([Math.cos(a0) * 190, -2.2, Math.sin(a0) * 190], [Math.cos(a1) * 190, -2.2, Math.sin(a1) * 190],
      [Math.cos(a1) * 900, -2.2, Math.sin(a1) * 900], [Math.cos(a0) * 900, -2.2, Math.sin(a0) * 900],
      i % 2 ? shade(sea, 1.06) : sea);
  }
  g.disc(0, -2.1, 0, 195, shade(sea, 0.96), 1, 40);

  // Island: radial heightfield, flattened near the circuit so the ribbon sits clean.
  const rings = 26, spokes = 64, maxR = 205;
  const heightAt = (x, z) => {
    let dMin = 1e9;
    for (let i = 0; i < track.samples.length; i += 8) {
      const c = track.samples[i], d = (c.x - x) ** 2 + (c.z - z) ** 2;
      if (d < dMin) dMin = d;
    }
    dMin = Math.sqrt(dMin);
    const r = Math.hypot(x, z);
    let h = -2 + 5.5 * Math.exp(-((r / 175) ** 2)) + Math.sin(x * 0.045) * Math.cos(z * 0.05) * 2.2;
    const flat = Math.min(1, Math.max(0, (dMin - 13) / 26));
    return -0.55 + (h + 0.55) * flat;
  };
  const grid = [];
  for (let j = 0; j <= rings; j++) {
    grid.push([]);
    for (let i = 0; i <= spokes; i++) {
      const a = (i / spokes) * Math.PI * 2, r = (j / rings) * maxR;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      grid[j].push([x, heightAt(x, z), z]);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < spokes; i++) {
    const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i + 1], d = grid[j + 1][i];
    const y = (a[1] + c[1]) / 2;
    const col = y < 0.1 ? sand : ((i + j) % 2 ? grass : grass2);
    g.quad(a, b, c, d, shade(col, 0.94 + rng() * 0.12));
  }

  // Volcano with lava cap and glowing lava streaks.
  const [vx, vz] = def.volcano;
  g.cone(vx, -1, vz, def.volcanoR, def.volcanoH, rock, 13);
  g.cone(vx, def.volcanoH * 0.62, vz, def.volcanoR * 0.42, def.volcanoH * 0.4, shade(rock, 0.8), 13);
  g.disc(vx, def.volcanoH - 0.6, vz, def.volcanoR * 0.16, lava, 1, 13);
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2;
    const top = [vx + Math.cos(a) * def.volcanoR * 0.14, def.volcanoH - 1, vz + Math.sin(a) * def.volcanoR * 0.14];
    const bot = [vx + Math.cos(a) * def.volcanoR * (0.55 + rng() * 0.3), def.volcanoH * 0.28, vz + Math.sin(a) * def.volcanoR * (0.55 + rng() * 0.3)];
    const side = [-Math.sin(a) * 1.6, 0, Math.cos(a) * 1.6];
    g.quad([top[0] - side[0], top[1], top[2] - side[2]], [top[0] + side[0], top[1], top[2] + side[2]],
      [bot[0] + side[0] * 1.8, bot[1], bot[2] + side[2] * 1.8], [bot[0] - side[0] * 1.8, bot[1], bot[2] - side[2] * 1.8], lava);
  }

  // Track ribbon: asphalt, red/white kerbs, centre dashes, start chequers.
  const W = track.width / 2, S = track.samples, n = S.length;
  const asp = hex(def.asphalt), asp2 = hex(def.asphalt2);
  const red = hex('#e63946'), white = hex('#f8f9fa');
  const edge = (c, lane, lift = 0.06) => [c.x + c.nx * lane, c.y + lift, c.z + c.nz * lane];
  for (let i = 0; i < n; i += 2) {
    const a = S[i], b = S[(i + 2) % n];
    g.quad(edge(a, -W), edge(a, W), edge(b, W), edge(b, -W), (i / 2) % 2 ? asp : asp2);
    const kerb = Math.floor(i / 6) % 2 ? red : white;
    g.quad(edge(a, -W - 1.1, 0.1), edge(a, -W, 0.1), edge(b, -W, 0.1), edge(b, -W - 1.1, 0.1), kerb);
    g.quad(edge(a, W, 0.1), edge(a, W + 1.1, 0.1), edge(b, W + 1.1, 0.1), edge(b, W, 0.1), kerb);
    if (i % 10 < 5) g.quad(edge(a, -0.28, 0.12), edge(a, 0.28, 0.12), edge(b, 0.28, 0.12), edge(b, -0.28, 0.12), hex('#ffd166'));
  }
  // Start/finish chequer strip at s = 0.
  for (let r = 0; r < 4; r++) for (let cix = 0; cix < 8; cix++) {
    const s0 = r * 0.9, lane0 = -W + (cix / 8) * track.width, lane1 = -W + ((cix + 1) / 8) * track.width;
    const p = (s, lane) => { const q = pointAt(track, s, lane); return [q.x, q.y + 0.14, q.z]; };
    g.quad(p(s0, lane0), p(s0, lane1), p(s0 + 0.9, lane1), p(s0 + 0.9, lane0),
      (r + cix) % 2 ? hex('#14141c') : white);
  }

  // Tyre stacks on corner outsides + banner poles.
  const tyreA = hex('#e63946'), tyreB = hex('#f8f9fa'), tyreC = hex('#118ab2');
  for (let i = 0; i < n; i += 14) {
    const c = S[i];
    for (const side of [-1, 1]) {
      if (rng() < 0.35) continue;
      const x = c.x + c.nx * side * (W + 2.6), z = c.z + c.nz * side * (W + 2.6);
      const cols = [tyreA, tyreB, tyreC];
      for (let t = 0; t < 3; t++) g.cyl(x, c.y + t * 0.62, z, 0.85, 0.6, cols[(t + i) % 3], 9);
    }
  }
  // Temple gates at quarter points + start gantry with banner.
  const stone = hex('#8d7b68'), stoneD = hex('#6f5f4e'), gold = hex('#ffb703');
  const gate = (s, big) => {
    const h = big ? 9.5 : 7.5, span = W + 2.2;
    for (const side of [-1, 1]) {
      const p = pointAt(track, s, side * span);
      for (let lvl = 0; lvl < 4; lvl++) {
        const wdt = 2.6 - lvl * 0.42;
        g.box(p.x, p.y + (h / 4) * (lvl + 0.5), p.z, wdt, h / 4, wdt, lvl % 2 ? stoneD : stone, p.heading);
      }
      g.cone(p.x, p.y + h, p.z, 1.15, 1.7, gold, 6);
    }
    const a = pointAt(track, s, -span), b = pointAt(track, s, span);
    const mid = [(a.x + b.x) / 2, a.y + h + 0.4, (a.z + b.z) / 2];
    g.box(mid[0], mid[1], mid[2], span * 2 + 2, 1.1, 1.4, stoneD, a.heading);
    g.box(mid[0], mid[1] - 1.15, mid[2], span * 2 - 1, 1.25, 0.28, big ? red : hex('#118ab2'), a.heading);
    for (let i = -3; i <= 3; i++) {
      const p = pointAt(track, s, i * (span / 3.4));
      g.cone(p.x, p.y + h - 2.5, p.z, 0.55, 1.0, i % 2 ? gold : white, 5);
    }
  };
  gate(0, true);
  gate(track.length * 0.25, false); gate(track.length * 0.5, false); gate(track.length * 0.75, false);

  // Grandstand by the start line: stepped rows facing the grid, crowd dots, roof.
  {
    const cols = [red, gold, hex('#118ab2'), hex('#06d6a0'), hex('#ef476f')];
    for (let row = 0; row < 5; row++) {
      const rp = pointAt(track, -14, W + 11 + row * 2.1);
      g.box(rp.x, rp.y + 0.8 + row * 1.15, rp.z, 2.1, 1.6 + row * 0.4, 32, shade(stone, 0.88), rp.heading);
      for (let i = 0; i < 22; i++) {
        const cp = pointAt(track, -14 + (rng() - 0.5) * 29, W + 11 + row * 2.1);
        g.sphere(cp.x, rp.y + 2.0 + row * 1.15, cp.z, 0.42, cols[Math.floor(rng() * cols.length)], 1, 6, 4);
      }
    }
    const roofP = pointAt(track, -14, W + 17);
    g.box(roofP.x, roofP.y + 9.6, roofP.z, 11, 0.5, 34, red, roofP.heading);
    for (const off of [-15, 15]) {
      const pp = pointAt(track, -14 + off, W + 20);
      g.cyl(pp.x, pp.y, pp.z, 0.35, 9.6, stoneD, 6);
    }
  }

  // Palms, pines, rocks, houses, clouds — scattered off the racing surface.
  const tree = hex(def.tree), trunk = hex(def.trunk);
  const clearOfTrack = (x, z, d) => {
    for (let i = 0; i < n; i += 6) {
      const c = S[i];
      if ((c.x - x) ** 2 + (c.z - z) ** 2 < d * d) return false;
    }
    return Math.hypot(x - vx, z - vz) > def.volcanoR * 0.75;
  };
  let placed = 0, guard = 0;
  while (placed < 150 && guard++ < 3000) {
    const a = rng() * Math.PI * 2, r = 26 + rng() * 150;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clearOfTrack(x, z, W + 7)) continue;
    const y = heightAt(x, z);
    if (y < -0.4) continue;
    placed++;
    if (rng() < 0.55) { // palm: leaning trunk + frond star
      const lean = (rng() - 0.5) * 0.5, h = 5 + rng() * 3;
      g.cyl(x, y, z, 0.32, h, trunk, 6);
      const tx = x + lean * h, tz = z + (rng() - 0.5) * 2;
      for (let f = 0; f < 7; f++) {
        const fa = (f / 7) * Math.PI * 2 + rng();
        const tip = [tx + Math.cos(fa) * 3.1, y + h + 0.7, tz + Math.sin(fa) * 3.1];
        g.tri([tx, y + h + 1.15, tz], tip,
          [tx + Math.cos(fa + 0.5) * 1.4, y + h + 0.2, tz + Math.sin(fa + 0.5) * 1.4], shade(tree, 0.9 + rng() * 0.25));
      }
      g.sphere(tx, y + h + 0.9, tz, 0.55, hex('#8a5a2b'), 1, 6, 4);
    } else { // pine
      const h = 4.5 + rng() * 3.5;
      g.cyl(x, y, z, 0.3, 1.6, trunk, 6);
      g.cone(x, y + 1.2, z, 2.1, h * 0.62, tree, 8);
      g.cone(x, y + 1.2 + h * 0.42, z, 1.45, h * 0.55, shade(tree, 1.12), 8);
    }
  }
  for (let i = 0; i < 42; i++) {
    const a = rng() * Math.PI * 2, r = 30 + rng() * 145;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clearOfTrack(x, z, W + 5)) continue;
    const y = heightAt(x, z); if (y < -0.3) continue;
    g.sphere(x, y + 0.4, z, 0.8 + rng() * 1.7, shade(rock, 0.85 + rng() * 0.3), 1, 7, 5);
  }
  // Stilt houses with coloured roofs.
  const roofCols = [red, hex('#118ab2'), gold, hex('#06d6a0')];
  let houses = 0; guard = 0;
  while (houses < 9 && guard++ < 600) {
    const a = rng() * Math.PI * 2, r = 95 + rng() * 75;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clearOfTrack(x, z, W + 12)) continue;
    const y = Math.max(heightAt(x, z), -0.5), yaw = rng() * Math.PI;
    houses++;
    g.box(x, y + 2.2, z, 6, 3.4, 5, hex('#f4e9d8'), yaw);
    g.cone(x, y + 3.9, z, 4.6, 2.6, roofCols[houses % 4], 4);
    g.box(x, y + 2.2, z, 1.4, 2.2, 5.3, hex('#5d3a24'), yaw);
  }
  // Clouds: flat white clusters drifting high.
  const cloud = hex('#ffffff');
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2, r = 80 + rng() * 150, y = 66 + rng() * 36;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    for (let b = 0; b < 4; b++)
      g.sphere(x + (rng() - 0.5) * 26, y + (rng() - 0.5) * 3, z + (rng() - 0.5) * 12,
        4.5 + rng() * 5, shade(cloud, 1.0), 0.96, 8, 5);
  }
  // Boost pads painted on the asphalt (visual; physics reads the same spots).
  for (const frac of [0.16, 0.41, 0.66, 0.88]) {
    for (const lane of [-3.4, 3.4]) {
      const p = pointAt(track, track.length * frac, lane);
      const q = pointAt(track, track.length * frac + 5, lane);
      g.quad([p.x - p.nx * 1.7, p.y + 0.16, p.z - p.nz * 1.7], [p.x + p.nx * 1.7, p.y + 0.16, p.z + p.nz * 1.7],
        [q.x + q.nx * 1.7, q.y + 0.16, q.z + q.nz * 1.7], [q.x - q.nx * 1.7, q.y + 0.16, q.z - q.nz * 1.7], hex('#06d6a0'));
      const m = pointAt(track, track.length * frac + 2.5, lane);
      g.tri([m.x - m.nx * 1.1, m.y + 0.18, m.z - m.nz * 1.1], [m.x + m.nx * 1.1, m.y + 0.18, m.z + m.nz * 1.1],
        [m.x + m.tx * 1.9, m.y + 0.18, m.z + m.tz * 1.9], white);
    }
  }
  return g.v;
}

// ---- kart model ------------------------------------------------------------
function drawKart(g, k, time) {
  const c = hex(k.color), dark = shade(c, 0.62), tyre = hex('#191922'), hub = hex('#e8e8f0');
  const yaw = k.heading, cs = Math.cos(yaw), sn = Math.sin(yaw);
  const bob = Math.sin(time * 18 + k.seed * 9) * 0.03 * Math.min(1, Math.abs(k.speed) / 20);
  const y = k.y + 0.42 + bob;
  const L = (x, yy, z) => [k.x + x * cs + z * sn, y + yy, k.z - x * sn + z * cs];
  const boxL = (x, yy, z, sx, sy, sz, col, alpha = 1) => {
    // local box via 8 corners (yaw only)
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const p = [
      L(x - hx, yy - hy, z - hz), L(x + hx, yy - hy, z - hz), L(x + hx, yy - hy, z + hz), L(x - hx, yy - hy, z + hz),
      L(x - hx, yy + hy, z - hz), L(x + hx, yy + hy, z - hz), L(x + hx, yy + hy, z + hz), L(x - hx, yy + hy, z + hz),
    ];
    g.quad(p[4], p[5], p[6], p[7], col, alpha);
    g.quad(p[3], p[2], p[6], p[7], col, alpha);
    g.quad(p[1], p[0], p[4], p[5], col, alpha);
    g.quad(p[2], p[1], p[5], p[6], col, alpha);
    g.quad(p[0], p[3], p[7], p[4], col, alpha);
  };
  // Shadow blob first.
  g.disc(k.x, k.y + 0.18, k.z, 1.55, hex('#000000'), 0.32, 12);
  boxL(0, 0.18, 0.1, 1.7, 0.42, 2.9, c);                 // body
  boxL(0, 0.34, 1.25, 1.35, 0.34, 0.95, dark);           // nose
  boxL(0, 0.52, 1.62, 0.9, 0.16, 0.3, hex('#ffd166'));   // nose stripe
  boxL(0, 0.55, -0.55, 1.25, 0.75, 1.15, dark);          // seat tub
  boxL(0, 0.98, -1.32, 1.85, 0.14, 0.55, c);             // spoiler wing
  boxL(-0.7, 0.72, -1.32, 0.14, 0.5, 0.3, dark);
  boxL(0.7, 0.72, -1.32, 0.14, 0.5, 0.3, dark);
  boxL(0, 0.62, 0.28, 0.95, 0.3, 0.5, hex('#22222e'));   // dash
  // Driver: suit torso, arms to wheel, helmet with visor.
  const suit = hex(k.suit);
  boxL(0, 0.95, -0.45, 0.78, 0.85, 0.55, suit);
  const hp = L(0, 1.62, -0.42);
  g.sphere(hp[0], hp[1], hp[2], 0.42, hex(k.helmet), 1, 10, 7);
  boxL(0, 1.66, -0.05, 0.62, 0.24, 0.22, hex('#101018')); // visor
  boxL(0, 1.98, -0.42, 0.2, 0.16, 0.72, c);               // helmet fin
  boxL(-0.48, 1.05, 0.02, 0.24, 0.24, 0.85, suit);
  boxL(0.48, 1.05, 0.02, 0.24, 0.24, 0.85, suit);
  // Wheels with spinning hub spokes.
  const spin = k.wheelSpin || 0;
  for (const [wx, wz, wr] of [[-0.92, 1.05, 0.44], [0.92, 1.05, 0.44], [-0.98, -1.05, 0.52], [0.98, -1.05, 0.52]]) {
    const steer = wz > 0 ? (k.steerVis || 0) * 0.42 : 0;
    const wp = L(wx, wr - 0.42, wz);
    for (let i = 0; i < 10; i++) {
      const a0 = spin + (i / 10) * Math.PI * 2, a1 = spin + ((i + 1) / 10) * Math.PI * 2;
      const pt = (a, side) => {
        const lx = wx + side, ly = (wr - 0.42) + Math.sin(a) * wr, lz = wz + Math.cos(a) * wr;
        const rx = lx * Math.cos(steer) + (lz - wz) * Math.sin(steer);
        return L(wx + (rx - wx), ly, wz + (lz - wz) * Math.cos(steer) - (lx - wx) * Math.sin(steer));
      };
      g.quad(pt(a0, -0.21), pt(a0, 0.21), pt(a1, 0.21), pt(a1, -0.21), i % 2 ? shade(tyre, 1.25) : tyre);
    }
    const hp2 = L(wx + (wx < 0 ? -0.23 : 0.23), wr - 0.42, wz);
    g.sphere(hp2[0], hp2[1], hp2[2], wr * 0.45, hub, 1, 8, 5);
  }
  // Exhaust flames while boosting.
  if (k.boostT > 0 || k.starT > 0) {
    const flame = k.starT > 0 ? hex('#ffd166') : hex('#ff7b1c');
    for (const fx of [-0.42, 0.42]) {
      const base = L(fx, 0.32, -1.55), tip = L(fx, 0.32, -1.55 - 1.5 - Math.sin(time * 40 + fx * 9) * 0.45);
      const l = L(fx - 0.2, 0.32, -1.55), r = L(fx + 0.2, 0.32, -1.55), u = L(fx, 0.55, -1.55);
      g.tri(l, r, tip, flame); g.tri(r, u, tip, shade(flame, 1.2)); g.tri(u, l, tip, shade(flame, 0.85));
      void base;
    }
  }
  if (k.shieldT > 0) g.sphere(k.x, k.y + 1.15, k.z, 2.05, hex('#4cc9f0'), 0.3, 12, 8);
  if (k.starT > 0) g.sphere(k.x, k.y + 1.15, k.z, 2.2, hex('#ffd166'), 0.22, 12, 8);
}

// ---- renderer --------------------------------------------------------------
const VS = `
attribute vec3 aPos; attribute vec4 aCol;
uniform mat4 uMvp; uniform vec3 uCam; uniform vec3 uFog; uniform vec2 uFogRange;
varying vec4 vCol; varying float vFog;
void main(){
  gl_Position = uMvp * vec4(aPos, 1.0);
  vCol = aCol;
  float d = distance(aPos, uCam);
  vFog = smoothstep(uFogRange.x, uFogRange.y, d);
}`;
const FS = `
precision mediump float;
varying vec4 vCol; varying float vFog; uniform vec3 uFog;
void main(){ gl_FragColor = vec4(mix(vCol.rgb, uFog, vFog), vCol.a); }`;
const SKY_VS = `attribute vec2 aP; varying vec2 vP; void main(){ vP = aP; gl_Position = vec4(aP, 0.999, 1.0); }`;
const SKY_FS = `
precision mediump float; varying vec2 vP;
uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform vec2 uSun;
void main(){
  float t = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 c = t < 0.42 ? mix(uC3, uC2, t / 0.42) : (t < 0.72 ? mix(uC2, uC1, (t - 0.42) / 0.30) : mix(uC1, uC0, (t - 0.72) / 0.28));
  float d = distance(vP, uSun);
  c += vec3(1.0, 0.75, 0.42) * (smoothstep(0.55, 0.0, d) * 0.55 + smoothstep(0.13, 0.10, d) * 0.9);
  gl_FragColor = vec4(c, 1.0);
}`;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;
    const prog = (vs, fs) => {
      const sh = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p); return p;
    };
    this.prog = prog(VS, FS); this.skyProg = prog(SKY_VS, SKY_FS);
    this.buf = gl.createBuffer(); this.skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.worldCache = new Map();
    gl.enable(gl.DEPTH_TEST);
  }
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(this.canvas.clientWidth * dpr), h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.gl.viewport(0, 0, w, h);
    return w / h;
  }
  upload(verts, dynamic) {
    const gl = this.gl;
    const buf = dynamic ? this.buf : gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    return { buf, count: verts.length / 7 };
  }
  drawMesh(mesh, mvp, cam, def) {
    const gl = this.gl;
    gl.useProgram(this.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    const aPos = gl.getAttribLocation(this.prog, 'aPos'), aCol = gl.getAttribLocation(this.prog, 'aCol');
    gl.enableVertexAttribArray(aPos); gl.enableVertexAttribArray(aCol);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(aCol, 4, gl.FLOAT, false, 28, 12);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, 'uMvp'), false, mvp);
    gl.uniform3fv(gl.getUniformLocation(this.prog, 'uCam'), cam);
    gl.uniform3fv(gl.getUniformLocation(this.prog, 'uFog'), def.fog);
    gl.uniform2f(gl.getUniformLocation(this.prog, 'uFogRange'), def.fogNear, def.fogFar);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    gl.disableVertexAttribArray(aPos); gl.disableVertexAttribArray(aCol);
  }
  draw(state) {
    const gl = this.gl, def = state.track.def;
    const asp = this.resize();
    // Sky gradient + sun glow.
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.useProgram(this.skyProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    const aP = gl.getAttribLocation(this.skyProg, 'aP');
    gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 0, 0);
    def.sky.forEach((c, i) => gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uC' + i), hex(c)));
    // Project sun direction to screen space roughly for the glow.
    const mvp0 = mul(perspective(1.12, asp, 0.1, 1400), lookAt(state.cam, state.target, [0, 1, 0]));
    const sd = def.sun;
    const sp = [state.cam[0] + sd[0] * 800, state.cam[1] + sd[1] * 800, state.cam[2] + sd[2] * 800];
    const clip = [0, 1, 2, 3].map(r => mvp0[r] * sp[0] + mvp0[4 + r] * sp[1] + mvp0[8 + r] * sp[2] + mvp0[12 + r]);
    const sunXY = clip[3] > 0 ? [clip[0] / clip[3], clip[1] / clip[3]] : [2, 2];
    gl.uniform2f(gl.getUniformLocation(this.skyProg, 'uSun'), sunXY[0], sunXY[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(aP);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    const mvp = mvp0;
    if (!this.worldCache.has(def.id)) this.worldCache.set(def.id, this.upload(buildWorld(state.track), false));
    gl.disable(gl.BLEND);
    this.drawMesh(this.worldCache.get(def.id), mvp, state.cam, def);

    // Dynamic geometry: karts, item boxes, projectiles, slicks, particles.
    const g = new Geo(def.sun), t = state.time;
    for (const slick of state.slicks) {
      g.disc(slick.x, slick.y + 0.2, slick.z, 1.5, hex('#2b2b3a'), 0.9, 12);
      g.disc(slick.x, slick.y + 0.22, slick.z, 0.9, hex('#6c5ce7'), 0.85, 10);
    }
    for (const box of state.boxes) {
      if (!box.active) continue;
      const bobY = box.y + 1.35 + Math.sin(t * 3 + box.phase) * 0.28;
      const spin = t * 2.2 + box.phase;
      const cols = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2'];
      g.box(box.x, bobY, box.z, 1.5, 1.5, 1.5, hex(cols[box.kind % 4]), spin, 0.92);
      g.box(box.x, bobY, box.z, 0.74, 0.74, 0.74, hex('#ffffff'), -spin, 0.95);
      g.disc(box.x, box.y + 0.2, box.z, 1.15, hex('#ffd166'), 0.4, 14);
    }
    for (const p of state.projectiles) {
      g.sphere(p.x, p.y + 0.8, p.z, 0.52, hex('#ff5a1f'), 1, 10, 7);
      g.sphere(p.x, p.y + 0.8, p.z, 0.34, hex('#ffd166'), 1, 8, 6);
    }
    const sorted = [...state.karts].sort((a, b) =>
      ((b.x - state.cam[0]) ** 2 + (b.z - state.cam[2]) ** 2) - ((a.x - state.cam[0]) ** 2 + (a.z - state.cam[2]) ** 2));
    for (const k of sorted) drawKart(g, k, t);
    for (const p of state.particles) {
      const s = p.size * (p.life / p.maxLife);
      g.box(p.x, p.y, p.z, s, s, s, p.color, p.rot, Math.min(1, p.life / p.maxLife + 0.25));
    }
    // Volcano smoke puffs.
    const [vx, vz] = def.volcano;
    for (let i = 0; i < 9; i++) {
      const f = ((t * 0.045 + i / 9) % 1);
      g.sphere(vx + f * 26, def.volcanoH + 2 + f * 34, vz + f * 8, 3.5 + f * 9,
        shade(hex('#f4f1ea'), 0.9), 0.34 * (1 - f), 8, 5);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.drawMesh(this.upload(g.v, true), mvp, state.cam, def);
    gl.disable(gl.BLEND);
  }
}
export { mix, shade };
