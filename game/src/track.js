// track.js — closed Catmull-Rom circuits for Bara Kart GP.
// Each circuit is a loop of control points [x, z, height]; we resample it into
// evenly spaced samples with tangents/normals so physics, AI, the minimap and
// the ribbon mesh all read the same centre line.

export const TRACKS = [
  {
    id: 'caldera',
    name: 'Ember Caldera',
    tag: 'Sunset laps around a smoking volcano',
    laps: 3,
    width: 15,
    sky: ['#2b1055', '#7b2d8b', '#ff7e47', '#ffd166'],
    fog: [0.98, 0.55, 0.38], fogNear: 120, fogFar: 520,
    sea: '#0e7c86', sand: '#f2d49b', grass: '#3f9e4d', grass2: '#2e7d3b',
    rock: '#5b4a68', lava: '#ff5a1f', tree: '#1e7a46', trunk: '#6b4226',
    asphalt: '#33313d', asphalt2: '#3c3a48',
    sun: [0.55, 0.28, -0.8],
    volcano: [0, -6], volcanoH: 64, volcanoR: 58,
    points: [
      [0, 150, 0], [62, 138, 1], [112, 104, 3], [128, 52, 5], [104, 6, 4],
      [118, -48, 2], [86, -96, 0], [34, -122, 1], [-22, -112, 3], [-66, -132, 2],
      [-112, -104, 0], [-128, -48, 2], [-104, 2, 6], [-122, 54, 4], [-88, 104, 2], [-42, 136, 0],
    ],
  },
  {
    id: 'mangrove',
    name: 'Mangrove Coast',
    tag: 'Turquoise shallows and stilt villages',
    laps: 3,
    width: 15,
    sky: ['#1d6fb8', '#3fa7d6', '#8fd8e8', '#eafaf1'],
    fog: [0.62, 0.85, 0.9], fogNear: 140, fogFar: 560,
    sea: '#12a5b4', sand: '#f7e3ac', grass: '#35b558', grass2: '#27924a',
    rock: '#7a8b99', lava: '#ffb703', tree: '#0f8a5f', trunk: '#7a4a2b',
    asphalt: '#3a3f4a', asphalt2: '#444a56',
    sun: [-0.5, 0.75, -0.45],
    volcano: [-150, -130], volcanoH: 30, volcanoR: 44,
    points: [
      [0, 150, 0], [78, 128, 0], [126, 76, 1], [96, 30, 0], [132, -22, 1],
      [104, -84, 0], [44, -116, 1], [-14, -92, 0], [-58, -126, 1], [-118, -96, 0],
      [-96, -38, 1], [-136, 8, 0], [-104, 62, 1], [-124, 112, 0], [-58, 140, 0],
    ],
  },
  {
    id: 'temple',
    name: 'Temple Ridge',
    tag: 'Dusk switchbacks past stone gates',
    laps: 3,
    width: 14,
    sky: ['#12082e', '#3b1d6e', '#8e44ad', '#ff9a76'],
    fog: [0.45, 0.3, 0.62], fogNear: 110, fogFar: 500,
    sea: '#274690', sand: '#d9c39a', grass: '#2f7d5c', grass2: '#256b4e',
    rock: '#4a3f63', lava: '#ff7b54', tree: '#14634a', trunk: '#5d3a24',
    asphalt: '#2e2a3d', asphalt2: '#38334a',
    sun: [0.75, 0.22, 0.55],
    volcano: [140, 120], volcanoH: 44, volcanoR: 50,
    points: [
      [0, 148, 0], [54, 120, 4], [44, 70, 9], [92, 34, 6], [126, -14, 2],
      [84, -58, 5], [96, -110, 1], [36, -132, 3], [-30, -108, 8], [-78, -128, 4],
      [-122, -82, 1], [-88, -30, 6], [-124, 22, 3], [-92, 76, 7], [-112, 122, 2], [-48, 142, 0],
    ],
  },
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]), f(p0[2], p1[2], p2[2], p3[2])];
}

// Build the sampled centre line. Samples are ~1.2 m apart; `s` is arc length.
export function buildTrack(def) {
  const pts = def.points, n = pts.length, raw = [];
  const per = 90;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < per; j++) raw.push(catmull(p0, p1, p2, p3, j / per));
  }
  // Resample evenly by arc length.
  const seg = [];
  let total = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i], b = raw[(i + 1) % raw.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    seg.push(d); total += d;
  }
  const count = Math.round(total / 1.2);
  const samples = [];
  let idx = 0, acc = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    while (acc + seg[idx] < target) { acc += seg[idx]; idx = (idx + 1) % raw.length; }
    const a = raw[idx], b = raw[(idx + 1) % raw.length];
    const f = seg[idx] > 0 ? (target - acc) / seg[idx] : 0;
    samples.push({
      x: a[0] + (b[0] - a[0]) * f,
      z: a[1] + (b[1] - a[1]) * f,
      y: a[2] + (b[2] - a[2]) * f,
      s: target,
    });
  }
  for (let k = 0; k < count; k++) {
    const a = samples[(k - 1 + count) % count], b = samples[(k + 1) % count], c = samples[k];
    let tx = b.x - a.x, tz = b.z - a.z;
    const m = Math.hypot(tx, tz) || 1; tx /= m; tz /= m;
    c.tx = tx; c.tz = tz; c.nx = -tz; c.nz = tx;
    c.heading = Math.atan2(tx, tz);
    // Signed curvature, used by AI braking and drift hints.
    const p = samples[(k - 6 + count) % count], q = samples[(k + 6) % count];
    let dc = Math.atan2(q.x - c.x, q.z - c.z) - Math.atan2(c.x - p.x, c.z - p.z);
    while (dc > Math.PI) dc -= Math.PI * 2;
    while (dc < -Math.PI) dc += Math.PI * 2;
    c.curve = Math.abs(dc);
  }
  return { def, samples, length: total, width: def.width };
}

// Point at arc length s (wraps), offset sideways by `lane` metres.
export function pointAt(track, s, lane = 0) {
  const L = track.length, n = track.samples.length;
  const w = ((s % L) + L) % L;
  const f = (w / L) * n, i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f);
  const a = track.samples[i], b = track.samples[j];
  const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
  const nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t;
  return {
    x: x + nx * lane, z: z + nz * lane, y,
    tx: a.tx, tz: a.tz, nx, nz, heading: a.heading, curve: a.curve, index: i,
  };
}

// Nearest sample near a hint index (karts only move a few samples per frame),
// plus signed lateral offset from the centre line.
export function nearest(track, x, z, hint = 0) {
  const n = track.samples.length;
  let best = hint, bestD = Infinity;
  for (let d = -40; d <= 40; d++) {
    const i = ((hint + d) % n + n) % n, c = track.samples[i];
    const dd = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (dd < bestD) { bestD = dd; best = i; }
  }
  const c = track.samples[best];
  const lane = (x - c.x) * c.nx + (z - c.z) * c.nz;
  return { index: best, s: c.s, lane, dist: Math.sqrt(bestD), sample: c };
}

// Deterministic RNG so shot staging and decoration are stable per seed.
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
