// hud.js — 2D overlay for Bara Kart GP: position, lap counter, minimap,
// standings tower, item slot, speedometer, countdown, menus and results.
// Everything is drawn big and high-contrast so the race reads at thumbnail size.

import { ITEMS } from './karts.js';

const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
export const fmtTime = (t) => {
  if (!t && t !== 0) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
};

function panel(ctx, x, y, w, h, r = 14, fill = 'rgba(12,10,28,0.72)') {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)'; ctx.lineWidth = 2; ctx.stroke();
}
function text(ctx, str, x, y, size, color = '#ffffff', align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = 'rgba(10,6,24,0.85)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

export function drawHud(ctx, W, H, race, ui) {
  const p = race.player, def = race.track.def;
  ctx.clearRect(0, 0, W, H);

  // Top-left: standings tower.
  panel(ctx, 16, 16, 196, 34 + race.standings.length * 27);
  text(ctx, '🏁 ' + def.name.toUpperCase(), 30, 36, 17, '#ffd166');
  race.standings.forEach((k, i) => {
    const y = 66 + i * 27;
    if (k.isPlayer) { ctx.fillStyle = 'rgba(230,57,70,0.5)'; ctx.beginPath(); ctx.roundRect(22, y - 12, 184, 24, 7); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.roundRect(30, y - 8, 16, 16, 4); ctx.fill();
    text(ctx, `${i + 1}. ${k.name}`, 54, y, 17, k.isPlayer ? '#ffffff' : '#e8e6f5');
    if (k.finished) text(ctx, fmtTime(k.finishTime), 202, y, 14, '#ffd166', 'right');
  });

  // Top-right: lap counter + race clock (the brief's lap counter, unmissable).
  panel(ctx, W - 252, 16, 236, 96);
  text(ctx, 'LAP ' + Math.min(p.lap, def.laps) + ' / ' + def.laps, W - 134, 48, 40, '#ffffff', 'center', 900);
  text(ctx, '⏱ ' + fmtTime(race.time) + (p.bestLap ? '   best ' + fmtTime(p.bestLap) : ''), W - 134, 90, 18, '#ffd166', 'center');

  // Bottom-left: giant position.
  panel(ctx, 16, H - 132, 178, 116);
  text(ctx, ordinal(p.position), 105, H - 88, 62, p.position === 1 ? '#ffd166' : '#ffffff', 'center', 900);
  text(ctx, 'of 8 racers', 105, H - 40, 17, '#cfcbe8', 'center');

  // Bottom-right: speedometer + item slot.
  const kmh = Math.round(Math.abs(p.speed) * 3.6);
  panel(ctx, W - 252, H - 132, 236, 116);
  text(ctx, String(kmh), W - 196, H - 88, 56, p.boostT > 0 ? '#ff9f1c' : '#ffffff', 'center', 900);
  text(ctx, 'km/h', W - 196, H - 42, 17, '#cfcbe8', 'center');
  // Item slot.
  const ix = W - 112, iy = H - 116, is = 84;
  ctx.beginPath(); ctx.roundRect(ix, iy, is, is, 14);
  ctx.fillStyle = p.item ? 'rgba(255,183,3,0.92)' : 'rgba(255,255,255,0.14)'; ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
  if (p.item) {
    text(ctx, ITEMS[p.item].icon, ix + is / 2, iy + 34, 42, '#1c1030', 'center', 900);
    text(ctx, ITEMS[p.item].name, ix + is / 2, iy + 68, 13.5, '#1c1030', 'center', 900);
  } else {
    text(ctx, '?', ix + is / 2, iy + 34, 40, 'rgba(255,255,255,0.55)', 'center', 900);
    text(ctx, 'ITEM', ix + is / 2, iy + 68, 13.5, 'rgba(255,255,255,0.55)', 'center', 900);
  }
  if (p.shieldT > 0) text(ctx, '◎ SHIELD', W - 134, H - 146, 17, '#4cc9f0', 'center', 900);
  if (p.starT > 0) text(ctx, '★ STARFRUIT ' + p.starT.toFixed(0) + 's', W - 134, H - 146, 17, '#ffd166', 'center', 900);

  // Drift charge bar under the kart view centre.
  if (p.drift > 0) {
    const bw = 260, bx = W / 2 - bw / 2, by = H - 92;
    panel(ctx, bx - 8, by - 20, bw + 16, 44, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.roundRect(bx, by - 8, bw, 16, 8); ctx.fill();
    ctx.fillStyle = p.drift > 0.95 ? '#ff7b1c' : p.drift > 0.5 ? '#4cc9f0' : '#f8f9fa';
    ctx.beginPath(); ctx.roundRect(bx, by - 8, bw * Math.min(1, p.drift / 1.15), 16, 8); ctx.fill();
    text(ctx, p.drift > 0.95 ? 'RELEASE FOR BOOST!' : 'DRIFTING…', W / 2, by + 16, 14, '#ffffff', 'center', 900);
  }
  if (p.offTrack && race.state === 'racing' && p.speed > 8)
    text(ctx, 'OFF TRACK — SLOW!', W / 2, H - 128, 20, '#ff9f1c', 'center', 900);

  // Minimap bottom-centre-left.
  drawMinimap(ctx, race, 216, H - 132, 150, 116);

  // Centre message + countdown lights.
  if (race.state === 'countdown') {
    const stage = Math.ceil(race.countdown - 0.6);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(W / 2 - 74 + i * 74, 128, 30, 0, Math.PI * 2);
      ctx.fillStyle = stage <= 3 - i ? '#e63946' : 'rgba(20,16,40,0.75)'; ctx.fill();
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
    }
    text(ctx, stage > 0 ? String(stage) : 'GO!', W / 2, H * 0.34, 120, '#ffd166', 'center', 900);
    text(ctx, 'Hold W to launch — drift with SHIFT!', W / 2, H * 0.34 + 92, 24, '#ffffff', 'center');
  } else if (race.messageT > 0 && race.message) {
    const big = race.message === 'GO!' || race.message === 'FINAL LAP!';
    text(ctx, race.message, W / 2, H * 0.26, big ? 84 : 38, big ? '#ffd166' : '#ffffff', 'center', 900);
  }
  if (ui.paused) {
    ctx.fillStyle = 'rgba(8,6,20,0.55)'; ctx.fillRect(0, 0, W, H);
    text(ctx, 'PAUSED', W / 2, H / 2 - 30, 72, '#ffffff', 'center', 900);
    text(ctx, 'P / Esc to resume · R restart · M mute', W / 2, H / 2 + 34, 22, '#ffd166', 'center');
  }
}

function drawMinimap(ctx, race, x, y, w, h) {
  panel(ctx, x, y, w, h);
  const S = race.track.samples;
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const c of S) { minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x); minZ = Math.min(minZ, c.z); maxZ = Math.max(maxZ, c.z); }
  const sc = Math.min((w - 22) / (maxX - minX), (h - 22) / (maxZ - minZ));
  const px = (vx) => x + w / 2 + (vx - (minX + maxX) / 2) * sc;
  const pz = (vz) => y + h / 2 + (vz - (minZ + maxZ) / 2) * sc;
  ctx.beginPath();
  S.forEach((c, i) => { if (i === 0) ctx.moveTo(px(c.x), pz(c.z)); else ctx.lineTo(px(c.x), pz(c.z)); });
  ctx.closePath();
  ctx.strokeStyle = '#f8f9fa'; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#33313d'; ctx.lineWidth = 2.6; ctx.stroke();
  // Start tick.
  const s0 = S[0];
  ctx.fillStyle = '#ffd166'; ctx.fillRect(px(s0.x) - 4, pz(s0.z) - 4, 8, 8);
  for (const k of race.karts) {
    ctx.beginPath(); ctx.arc(px(k.x), pz(k.z), k.isPlayer ? 6 : 4.2, 0, Math.PI * 2);
    ctx.fillStyle = k.color; ctx.fill();
    ctx.strokeStyle = k.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  }
}

export function drawMenu(ctx, W, H, tracks, selected, time) {
  ctx.clearRect(0, 0, W, H);
  const grad = ctx.createLinearGradient(0, H * 0.45, 0, H);
  grad.addColorStop(0, 'rgba(10,6,28,0)'); grad.addColorStop(1, 'rgba(10,6,28,0.82)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  text(ctx, 'BARA KART GP', W / 2, 86, 92, '#ffd166', 'center', 900);
  text(ctx, '🏎  Kart racing around a smoking volcano  🌋', W / 2, 146, 27, '#ffffff', 'center');
  // Track cards.
  const cw = 330, ch = 118, gap = 22, x0 = W / 2 - (cw * 3 + gap * 2) / 2, y0 = H - 300;
  tracks.forEach((t, i) => {
    const x = x0 + i * (cw + gap);
    panel(ctx, x, y0, cw, ch, 16, i === selected ? 'rgba(230,57,70,0.82)' : 'rgba(12,10,28,0.72)');
    text(ctx, (i + 1) + ' · ' + t.name, x + cw / 2, y0 + 34, 27, '#ffffff', 'center', 900);
    text(ctx, t.tag, x + cw / 2, y0 + 68, 17.5, '#ffe8b3', 'center');
    text(ctx, t.laps + ' laps · 8 racers · items + drift', x + cw / 2, y0 + 94, 15.5, '#cfcbe8', 'center');
  });
  const pulse = 1 + Math.sin(time * 4) * 0.03;
  ctx.save(); ctx.translate(W / 2, H - 128); ctx.scale(pulse, pulse);
  text(ctx, '▶  CLICK OR PRESS ENTER TO RACE', 0, 0, 38, '#06d6a0', 'center', 900);
  ctx.restore();
  text(ctx, 'W/↑ drive · S/↓ brake · A D / ← → or mouse steer · SHIFT drift · E / click item · C camera · P pause',
    W / 2, H - 76, 19, '#ffffff', 'center');
  text(ctx, 'Grab item boxes, hit boost pads, drift corners for mini-turbo — cross the finish first!',
    W / 2, H - 44, 18, '#ffd166', 'center');
}

export function drawResults(ctx, W, H, race) {
  const p = race.player;
  ctx.fillStyle = 'rgba(8,6,20,0.42)'; ctx.fillRect(0, 0, W, H);
  const bw = 560, bh = 470, x = W / 2 - bw / 2, y = H / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 22, 'rgba(14,10,34,0.9)');
  text(ctx, p.position === 1 ? '🏆 YOU WIN!' : 'FINISH — ' + ordinal(p.position), W / 2, y + 56, 56,
    p.position === 1 ? '#ffd166' : '#ffffff', 'center', 900);
  text(ctx, race.track.def.name + ' · your time ' + fmtTime(p.finishTime) +
    (p.bestLap ? ' · best lap ' + fmtTime(p.bestLap) : ''), W / 2, y + 104, 20, '#cfcbe8', 'center');
  race.standings.forEach((k, i) => {
    const ry = y + 146 + i * 34;
    if (k.isPlayer) { ctx.fillStyle = 'rgba(230,57,70,0.55)'; ctx.beginPath(); ctx.roundRect(x + 26, ry - 15, bw - 52, 30, 8); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.roundRect(x + 44, ry - 10, 20, 20, 5); ctx.fill();
    text(ctx, `${i + 1}. ${k.name}`, x + 78, ry, 22, '#ffffff');
    text(ctx, k.finished ? fmtTime(k.finishTime) : 'Lap ' + Math.min(k.lap, race.track.def.laps) + '…',
      x + bw - 44, ry, 20, '#ffd166', 'right');
  });
  text(ctx, 'ENTER / click — race again · 1-3 pick track · Esc menu', W / 2, y + bh - 30, 19, '#06d6a0', 'center', 900);
}
export { ordinal };
