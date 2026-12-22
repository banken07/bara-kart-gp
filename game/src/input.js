// input.js — keyboard + mouse controls for Bara Kart GP.
// W/↑ drive, S/↓ brake/reverse, A D / ← → steer, mouse position steers too,
// SHIFT/Space drift, E or mouse click uses the item, C camera, P/Esc pause,
// R restart, M mute, 1-3 track select, Enter start.

export class Input {
  constructor(canvas, hooks = {}) {
    this.hooks = hooks;
    this.keys = new Set();
    this.mouseSteer = 0; this.mouseActive = false; this.mouseSeen = 0;
    this.itemQueued = false;
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      if (k === 'e' || k === 'enter') { if (k === 'e') this.itemQueued = true; }
      if (k === 'enter') hooks.onEnter?.();
      if (k === 'c') hooks.onCamera?.();
      if (k === 'p' || k === 'escape') hooks.onPause?.(k);
      if (k === 'r') hooks.onRestart?.();
      if (k === 'm') hooks.onMute?.();
      if (['1', '2', '3'].includes(k)) hooks.onTrack?.(Number(k) - 1);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouseSteer = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2.4));
      this.mouseActive = true; this.mouseSeen = performance.now();
    });
    canvas.addEventListener('mousedown', (e) => {
      hooks.onGesture?.();
      if (e.button === 0) { this.itemQueued = true; hooks.onClick?.(); }
    });
    canvas.addEventListener('touchstart', (e) => { hooks.onGesture?.(); hooks.onClick?.(); e.preventDefault(); }, { passive: false });
  }
  read() {
    const k = this.keys;
    let steer = 0;
    if (k.has('a') || k.has('arrowleft')) steer -= 1;
    if (k.has('d') || k.has('arrowright')) steer += 1;
    // Mouse steering only when the keyboard is not steering and mouse moved recently.
    if (steer === 0 && this.mouseActive && performance.now() - this.mouseSeen < 4000 && Math.abs(this.mouseSteer) > 0.14)
      steer = this.mouseSteer;
    const out = {
      up: k.has('w') || k.has('arrowup'),
      down: k.has('s') || k.has('arrowdown'),
      steer,
      drift: k.has('shift') || k.has(' '),
      item: this.itemQueued,
    };
    this.itemQueued = false;
    return out;
  }
}
