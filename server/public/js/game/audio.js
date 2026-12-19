// Tiny synthesized sound effects (no audio files needed)
export class Sfx {
  constructor(enabled = true) { this.enabled = enabled; this.ctx = null; }
  _ctx() {
    if (!this.enabled) return null;
    try { this.ctx ||= new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  _noise(dur, { freq = 1000, q = 1, gain = 0.3, type = 'bandpass', attack = 0.005 } = {}) {
    const c = this._ctx(); if (!c) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); const t = c.currentTime;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(c.destination); src.start();
  }
  _tone(freq, dur, { type = 'sine', gain = 0.2, slide = 0 } = {}) {
    const c = this._ctx(); if (!c) return;
    const o = c.createOscillator(); const g = c.createGain(); const t = c.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(c.destination); o.start(); o.stop(t + dur);
  }
  bounce() { this._tone(110, 0.09, { type: 'sine', gain: 0.35, slide: -60 }); this._noise(0.04, { freq: 400, gain: 0.08 }); }
  swish() { this._noise(0.35, { freq: 3500, q: 0.7, gain: 0.25, type: 'highpass', attack: 0.04 }); }
  rim() { this._tone(820, 0.25, { type: 'triangle', gain: 0.12 }); this._tone(1230, 0.18, { type: 'sine', gain: 0.06 }); }
  block() { this._noise(0.12, { freq: 600, gain: 0.4 }); this._tone(160, 0.12, { type: 'square', gain: 0.08 }); }
  whistle() { this._tone(2900, 0.35, { type: 'sine', gain: 0.12 }); this._tone(3100, 0.35, { type: 'sine', gain: 0.08 }); }
  buzzer() { this._tone(180, 0.9, { type: 'square', gain: 0.12 }); this._tone(184, 0.9, { type: 'sawtooth', gain: 0.06 }); }
  cheer(big = false) { this._noise(big ? 2.2 : 1.2, { freq: 1200, q: 0.4, gain: big ? 0.22 : 0.12, attack: 0.25 }); }
  perfect() { this._tone(880, 0.12, { type: 'triangle', gain: 0.12 }); setTimeout(() => this._tone(1320, 0.18, { type: 'triangle', gain: 0.12 }), 80); }
  // continuous crowd bed; level 0..1
  crowd(level) {
    const c = this.enabled ? this._ctx() : this.ctx; if (!c) return;
    if (!this._crowd) {
      const len = c.sampleRate * 2; const buf = c.createBuffer(1, len, c.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 900));
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.5;
      const g = c.createGain(); g.gain.value = 0; src.connect(f).connect(g).connect(c.destination); src.start();
      this._crowd = { src, g, f };
    }
    const t = c.currentTime; const v = this.enabled ? 0.025 + level * 0.12 : 0;
    this._crowd.g.gain.setTargetAtTime(v, t, 0.25); this._crowd.f.frequency.setTargetAtTime(800 + level * 700, t, 0.3);
  }
  stopCrowd() { try { this._crowd?.src.stop(); } catch {} this._crowd = null; }
  fire() { [440, 660, 880, 1320].forEach((f, i) => setTimeout(() => this._tone(f, 0.16, { type: 'sawtooth', gain: 0.07 }), i * 70)); this._noise(0.8, { freq: 900, q: 0.5, gain: 0.12, attack: 0.1 }); }
  steal() { this._tone(500, 0.14, { type: 'triangle', gain: 0.15, slide: 400 }); }
}
