// audio.js — procedural WebAudio for Bara Kart GP: engine hum pitched by
// speed, countdown beeps, pickup/boost/finish jingles and a light gamelan-ish
// pentatonic loop. Starts on first user gesture; M mutes. No audio files.

export class GameAudio {
  constructor() { this.ctx = null; this.muted = false; this.noteIdx = 0; this.nextNote = 0; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows speed.
    this.engineOsc = this.ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator(); this.engineOsc2.type = 'square';
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 700;
    this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter); this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.5; }
  tone(freq, dur = 0.16, type = 'sine', vol = 0.22, when = 0, slide = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  beep(final) { this.tone(final ? 880 : 440, final ? 0.55 : 0.22, 'square', 0.18); }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.22, i * 0.07)); }
  boost() { this.tone(220, 0.45, 'sawtooth', 0.16, 0, 660); }
  pad() { this.tone(520, 0.3, 'triangle', 0.2, 0, 520); }
  spin() { this.tone(700, 0.5, 'square', 0.14, 0, -520); }
  lap(final) { (final ? [523, 659, 784, 1046] : [523, 784]).forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.22, i * 0.11)); }
  finish(win) {
    (win ? [523, 659, 784, 1046, 784, 1046, 1318] : [392, 523, 659, 784])
      .forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.24, i * 0.16));
  }
  update(speed, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 55 + Math.abs(speed) * 4.6;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(500 + Math.abs(speed) * 26, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing && !this.muted ? 0.055 : 0.0, t, 0.12);
    // Pentatonic pluck loop while racing (slendro-flavoured).
    if (racing && !this.muted && t >= this.nextNote) {
      const scale = [262, 294, 349, 392, 440, 523, 587];
      const seq = [0, 2, 4, 3, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 3, 2];
      this.tone(scale[seq[this.noteIdx % seq.length]], 0.32, 'triangle', 0.05);
      if (this.noteIdx % 4 === 0) this.tone(131, 0.4, 'sine', 0.07);
      this.noteIdx++;
      this.nextNote = t + 0.24;
    }
  }
}
