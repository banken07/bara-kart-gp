// main.js — Bara Kart GP: menu, countdown, 3-lap races against 7 AI rivals
// on three island circuits, items, drifting, boost pads and a finish order.
// Static files only, keyboard + mouse, procedural WebGL + WebAudio.

import { TRACKS, buildTrack, pointAt } from './track.js';
import { Race } from './karts.js';
import { Renderer } from './render3d.js';
import { drawHud, drawMenu, drawResults } from './hud.js';
import { Input } from './input.js';
import { GameAudio } from './audio.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const statusEl = document.getElementById('status');
const renderer = new Renderer(glCanvas);
const hud = hudCanvas.getContext('2d');
const audio = new GameAudio();

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shot = params.get('shot'); // grid | race | drift | finish (screenshot staging)

const tracks = TRACKS.map(buildTrack);
let trackIdx = 0;
let mode = 'menu'; // menu | race
let race = null;
let paused = false;
let cameraMode = 0; // 0 chase, 1 close, 2 high
let menuTime = 0;
let camPos = [0, 26, 190], camTarget = [0, 4, 120];
let shake = 0;

function announce(msg) { if (statusEl) statusEl.textContent = msg; }

function newRace(idx) {
  trackIdx = idx;
  race = new Race(tracks[idx], seed);
  race.onCountdown = (stage) => { audio.beep(stage === 0); if (stage === 0) announce('Go! Race started.'); };
  race.onPickup = () => audio.pickup();
  race.onItemUsed = (item) => { if (item === 'turbo' || item === 'star') audio.boost(); };
  race.onPad = () => audio.pad();
  race.onLap = (lap) => { audio.lap(lap === tracks[idx].def.laps); announce('Lap ' + lap + ' of ' + tracks[idx].def.laps); };
  race.onFinish = (pos) => { audio.finish(pos === 1); announce('Finished in position ' + pos); };
  mode = 'race'; paused = false;
  announce(tracks[idx].def.name + ' — countdown. Hold W to launch.');
  // Snap camera behind the player on the grid.
  const p = race.player;
  camPos = [p.x - Math.sin(p.heading) * 13, p.y + 6, p.z - Math.cos(p.heading) * 13];
  camTarget = [p.x + Math.sin(p.heading) * 14, p.y + 1.6, p.z + Math.cos(p.heading) * 14];
}

// Screenshot staging: deterministic race moments rendered by the real game —
// start grid, mid-race item/boost action, a drift corner, and the finish.
function stageShot(kind) {
  newRace(0);
  const track = tracks[0], p = race.player;
  const place = (k, s, lane, speed) => {
    const q = pointAt(track, s, lane);
    k.x = q.x; k.y = q.y; k.z = q.z; k.heading = q.heading; k.speed = speed;
    k.hint = q.index; k.s = ((s % track.length) + track.length) % track.length;
    k.lane = lane; k.progress = s;
  };
  const itemRowAhead = (dist) => {
    // Stage a live item-box row just ahead so the pickup reads in the still.
    [-4.2, 0, 4.2].forEach((lane, i) => {
      const q = pointAt(track, p.progress + dist, lane);
      const box = race.boxes[i];
      box.x = q.x; box.y = q.y; box.z = q.z; box.active = true; box.kind = i + 1;
    });
  };
  if (kind === 'grid') {
    race.state = 'countdown'; race.countdown = 2.6; race._cdStage = 2;
    p.item = null;
    camPos = [p.x - Math.sin(p.heading) * 15.5, p.y + 7.2, p.z - Math.cos(p.heading) * 15.5];
    camTarget = [p.x + Math.sin(p.heading) * 22, p.y + 1.2, p.z + Math.cos(p.heading) * 22];
  } else if (kind === 'race') {
    race.state = 'racing'; race.time = 38.2;
    const base = track.length * 1.22; // lap 2, volcano in frame
    place(p, base, -1.6, 39); p.lap = 2; p.boostT = 1.4; p.item = 'orb'; p.bestLap = 25.4;
    const lanes = [-4.4, 2.8, 4.6, -3.2, 0.6, -5, 5.2];
    race.karts.slice(1).forEach((k, i) => {
      place(k, base + [26, 13, 4, -9, -17, -27, -38][i], lanes[i], 33);
      k.lap = 2;
    });
    race.say('BOOST PAD!', 2);
    itemRowAhead(19);
    race.burst(p.x, p.y + 0.6, p.z, '#06d6a0', 22, 7, 0.34, 5);
    race.updatePositions();
    camPos = [p.x - Math.sin(p.heading) * 13.5, p.y + 6.4, p.z - Math.cos(p.heading) * 13.5];
    camTarget = [p.x + Math.sin(p.heading) * 20, p.y + 1.4, p.z + Math.cos(p.heading) * 20];
  } else if (kind === 'drift') {
    race.state = 'racing'; race.time = 63.5;
    const base = track.length * 1.72;
    place(p, base, 2.2, 31); p.lap = 2; p.drift = 1.05; p.driftDir = -1;
    p.heading += 0.42; p.steerVis = -1; p.item = 'turbo'; p.bestLap = 24.8;
    race.karts.slice(1).forEach((k, i) => {
      place(k, base + [18, 7, -6, -14, -24, -34, -46][i], [-3.8, 3.4, -1.2, 4.4, -4.6, 1.4, -2.6][i], 30);
      k.lap = 2;
    });
    for (let i = 0; i < 30; i++) {
      const back = 1 + i * 0.2, side = (race.rng() - 0.5) * 1.6;
      race.burst(p.x - Math.sin(p.heading) * back + Math.cos(p.heading) * side,
        p.y + 0.3 + race.rng() * 0.5, p.z - Math.cos(p.heading) * back - Math.sin(p.heading) * side,
        i % 3 ? '#ff7b1c' : '#4cc9f0', 2, 2.6, 0.2, 2.0);
    }
    itemRowAhead(24);
    race.updatePositions();
    camPos = [p.x - Math.sin(p.heading) * 14.5 + 4, p.y + 7, p.z - Math.cos(p.heading) * 14.5];
    camTarget = [p.x + Math.sin(p.heading) * 16, p.y + 1.3, p.z + Math.cos(p.heading) * 16];
  } else if (kind === 'finish') {
    race.state = 'finished'; race.time = 79.3;
    const base = track.length * 3 + 3;
    place(p, base, 0, 34); p.lap = 3; p.finished = true; p.finishTime = 79.3; p.bestLap = 25.1;
    race.karts.slice(1).forEach((k, i) => {
      place(k, base - 14 - i * 13, [-3.4, 3.2, -1, 4.2, -4.4, 1.6, -2.4][i], 31);
      k.lap = 3; if (i < 2) { k.finished = false; }
    });
    race.finishOrder = [p];
    race.updatePositions();
    p.position = 1; race.standings = [p, ...race.karts.slice(1)];
    race.standings.forEach((k, i) => { k.position = i + 1; });
    const confetti = ['#ffd166', '#e63946', '#06d6a0', '#118ab2', '#ef476f'];
    for (let i = 0; i < 46; i++) {
      const a = race.rng() * Math.PI * 2, r = 1 + race.rng() * 7;
      race.burst(p.x + Math.cos(a) * r, p.y + 2.2 + race.rng() * 4.5, p.z + Math.sin(a) * r,
        confetti[i % confetti.length], 3, 2.2, 0.34, 3);
    }
    // Front-side camera: player crossing the chequers, rivals + gantry behind.
    const cp = pointAt(track, 17, 10.5);
    camPos = [cp.x, cp.y + 5.6, cp.z];
    camTarget = [p.x, p.y + 1.5, p.z];
  }
  // Freeze particles mid-air for a lively still.
  for (const pt of race.particles) { pt.life = pt.maxLife * 0.85; }
}

const input = new Input(hudCanvas, {
  onGesture: () => audio.ensure(),
  onEnter: () => {
    audio.ensure();
    if (mode === 'menu') newRace(trackIdx);
    else if (race && race.state === 'finished') newRace(trackIdx);
  },
  onClick: () => {
    if (mode === 'menu') newRace(trackIdx);
    else if (race && race.state === 'finished') newRace(trackIdx);
  },
  onCamera: () => { cameraMode = (cameraMode + 1) % 3; },
  onPause: (key) => {
    if (mode === 'race' && race.state !== 'finished') paused = !paused;
    else if (key === 'escape' && mode === 'race') { mode = 'menu'; race = null; }
  },
  onRestart: () => { if (mode === 'race') newRace(trackIdx); },
  onMute: () => { audio.ensure(); audio.setMuted(!audio.muted); announce(audio.muted ? 'Muted' : 'Sound on'); },
  onTrack: (i) => {
    if (mode === 'menu') trackIdx = i;
    else if (race && race.state === 'finished') newRace(i);
  },
});

function resizeHud() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.floor(hudCanvas.clientWidth * dpr), h = Math.floor(hudCanvas.clientHeight * dpr);
  if (hudCanvas.width !== w || hudCanvas.height !== h) { hudCanvas.width = w; hudCanvas.height = h; }
  return [w, h];
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  menuTime += dt;
  const [W, H] = resizeHud();

  if (mode === 'menu') {
    // Slow orbit over the caldera circuit behind the title.
    const track = tracks[trackIdx];
    const a = menuTime * 0.07;
    camPos = [Math.cos(a) * 168, 58 + Math.sin(menuTime * 0.23) * 10, Math.sin(a) * 168];
    camTarget = [0, 6, 0];
    if (!race || race.track !== track) {
      race = new Race(track, seed);
      race.state = 'countdown'; race.countdown = 99;
      // Park the grid under the gantry for the backdrop.
      race.karts.forEach((k) => { k.speed = 0; });
    }
    race.particles = race.particles.filter(p => (p.life -= dt) > 0);
    renderer.draw({ track, karts: race.karts, boxes: race.boxes, projectiles: [], slicks: [],
      particles: race.particles, cam: camPos, target: camTarget, time: menuTime });
    drawMenu(hud, W, H, TRACKS, trackIdx, menuTime);
    audio.update(0, false);
    return;
  }

  if (!paused && !shot) race.step(dt, input.read());
  else if (shot) { /* staged still: keep particles frozen */ }
  const p = race.player;
  if (!shot) {
    // Chase camera with speed-sensitive pullback and a little shake off-track.
    const dist = [13.5, 9.5, 26][cameraMode] + Math.abs(p.speed) * 0.09;
    const height = [6.2, 4.2, 20][cameraMode];
    const back = p.heading + Math.PI;
    const want = [p.x + Math.sin(back) * dist, p.y + height, p.z + Math.cos(back) * dist];
    const lerp = 1 - Math.exp(-dt * (cameraMode === 2 ? 3 : 5.2));
    camPos = camPos.map((v, i) => v + (want[i] - v) * lerp);
    if (p.offTrack && p.speed > 10) shake = Math.min(0.35, shake + dt);
    else shake = Math.max(0, shake - dt * 2);
    const sh = shake * 0.22;
    camTarget = [p.x + Math.sin(p.heading) * 15 + (Math.random() - 0.5) * sh,
      p.y + 1.7 + (Math.random() - 0.5) * sh, p.z + Math.cos(p.heading) * 15];
  }
  renderer.draw({ track: race.track, karts: race.karts, boxes: race.boxes,
    projectiles: race.projectiles, slicks: race.slicks, particles: race.particles,
    cam: camPos, target: camTarget, time: shot ? 12.35 : menuTime });
  if (race.state === 'finished' && !shot) drawResults(hud, W, H, race);
  else if (race.state === 'finished' && shot === 'finish') {
    drawHud(hud, W, H, race, { paused });
    // Finish banner over the live scene (results panel is one click away in play).
    hud.font = '900 84px "Trebuchet MS", Verdana, sans-serif';
    hud.textAlign = 'center'; hud.textBaseline = 'middle';
    hud.lineWidth = 12; hud.strokeStyle = 'rgba(10,6,24,0.85)';
    hud.strokeText('🏁 FINISH — 1st!', W / 2, H * 0.24);
    hud.fillStyle = '#ffd166'; hud.fillText('🏁 FINISH — 1st!', W / 2, H * 0.24);
  } else drawHud(hud, W, H, race, { paused });
  audio.update(p.speed, race.state === 'racing' && !paused);
}

if (shot) stageShot(shot);
requestAnimationFrame(frame);
