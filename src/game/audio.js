// All sound is synthesised with WebAudio: no asset files. The context is created on the
// first user gesture (required by iOS) and everything is routed through one low-pass
// filter that closes when the camera goes under water.
export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.under = false;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.filter = ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 18000;
      this.filter.connect(this.master);
      this.master.connect(ctx.destination);
      // shared noise buffer (2 s of white noise)
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      // ambience: the low murmur of a big hall with water lapping
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.5;
      const g = ctx.createGain();
      g.gain.value = 0.035;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.23;
      const lg = ctx.createGain();
      lg.gain.value = 0.016;
      lfo.connect(lg); lg.connect(g.gain);
      src.connect(bp); bp.connect(g); g.connect(this.filter);
      src.start(); lfo.start();
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { this.ctx = null; }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  setUnderwater(u) {
    if (!this.ctx || u === this.under) return;
    this.under = u;
    this.filter.frequency.setTargetAtTime(u ? 520 : 18000, this.ctx.currentTime, 0.08);
  }

  burst(freq, q, gain, dur, type, attack, freqEnd) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type || 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + (attack || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.filter);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  tone(freq, freqEnd, gain, dur, type, delay) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.filter);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // size: 0.2 (a toe) .. 1.5 (a 10 m dive)
  splash(size) {
    if (!this.ctx) return;
    const s = Math.min(1.6, Math.max(0.15, size));
    this.burst(900 + 900 * s, 0.6, 0.5 * s, 0.25 + 0.75 * s, 'bandpass', 0.008, 300);
    this.burst(3800, 0.8, 0.16 * s, 0.5 + 1.3 * s, 'highpass', 0.03);
    if (s > 0.5) this.tone(95, 38, 0.5 * s, 0.3 + 0.2 * s, 'sine');
    // the droplets coming back down
    if (s > 0.7) setTimeout(() => this.burst(5200, 1.2, 0.07 * s, 0.9, 'bandpass', 0.2), 350);
  }
  step(wet) {
    if (!this.ctx) return;
    if (wet) this.burst(1500, 0.9, 0.05, 0.09, 'bandpass', 0.004);
    else this.burst(420, 1.4, 0.045, 0.06, 'bandpass', 0.003);
  }
  quack() {
    if (!this.ctx) return;
    for (let i = 0; i < 2; i++) {
      const d = i * 0.13;
      this.tone(520, 330, 0.12, 0.1, 'sawtooth', d);
      this.tone(780, 500, 0.05, 0.09, 'square', d);
    }
  }
  blip(f) { this.tone(f || 660, 0, 0.07, 0.08, 'triangle'); }
  chime() {
    this.tone(660, 0, 0.09, 0.22, 'triangle', 0);
    this.tone(880, 0, 0.09, 0.26, 'triangle', 0.1);
    this.tone(1320, 0, 0.08, 0.4, 'triangle', 0.2);
  }
  boing() { this.tone(120, 260, 0.16, 0.28, 'sine'); this.tone(240, 520, 0.05, 0.22, 'triangle'); }
  bubble() { this.tone(300 + Math.random() * 300, 900, 0.03, 0.08, 'sine'); }
}
