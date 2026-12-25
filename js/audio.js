// Web Audio API: all sounds synthesized, no audio files needed.
// Context is created/resumed on first user interaction (autoplay policy).
export class GameAudio {
  constructor(storage) {
    this.storage = storage;
    this.ctx = null; this.master = null; this.musicGain = null; this.sfxGain = null;
    this.musicTimer = null; this.noteIndex = 0;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.16;
      this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.8;
      this.musicGain.connect(this.master); this.sfxGain.connect(this.master);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }
  tone({ freq = 440, end = null, dur = 0.15, type = 'sine', vol = 0.3, when = 0, dest = null }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (end) osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g); g.connect(dest || this.sfxGain);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  noise({ dur = 0.12, vol = 0.25, freq = 900, q = 1, when = 0 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const filter = this.ctx.createBiquadFilter(); filter.type = 'bandpass';
    filter.frequency.value = freq; filter.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(filter); filter.connect(g); g.connect(this.sfxGain);
    src.start(t0);
  }
  get sfxOn() { return this.storage.get('sfxOn'); }
  flap(massFactor = 1) { if (this.sfxOn && this.ensure()) { this.noise({ dur: 0.1, vol: 0.18, freq: 700 }); this.tone({ freq: 320 / Math.sqrt(massFactor), end: 180, dur: 0.1, type: 'triangle', vol: 0.12 }); } }
  bite() { if (this.sfxOn && this.ensure()) { this.noise({ dur: 0.07, vol: 0.35, freq: 1600, q: 0.7 }); this.tone({ freq: 220, end: 90, dur: 0.08, type: 'square', vol: 0.1 }); } }
  chew() { if (this.sfxOn && this.ensure()) for (let i = 0; i < 3; i++) this.noise({ dur: 0.06, vol: 0.2, freq: 500 + i * 120, when: i * 0.11 }); }
  burp() { if (this.sfxOn && this.ensure()) this.tone({ freq: 140, end: 55, dur: 0.42, type: 'sawtooth', vol: 0.32 }); }
  hiccup() { if (this.sfxOn && this.ensure()) { this.tone({ freq: 500, end: 900, dur: 0.07, type: 'square', vol: 0.14 }); this.tone({ freq: 480, end: 850, dur: 0.07, type: 'square', vol: 0.12, when: 0.16 }); } }
  strain() { if (this.sfxOn && this.ensure()) this.tone({ freq: 180, end: 260, dur: 0.22, type: 'sawtooth', vol: 0.07 }); }
  thud() { if (this.sfxOn && this.ensure()) { this.tone({ freq: 110, end: 38, dur: 0.35, type: 'sine', vol: 0.55 }); this.noise({ dur: 0.18, vol: 0.3, freq: 240 }); } }
  score() { if (this.sfxOn && this.ensure()) { this.tone({ freq: 880, dur: 0.09, vol: 0.16 }); this.tone({ freq: 1318, dur: 0.14, vol: 0.16, when: 0.07 }); } }
  rankUp() { if (this.sfxOn && this.ensure()) [523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, dur: 0.16, type: 'triangle', vol: 0.22, when: i * 0.09 })); }
  newRecord() { if (this.sfxOn && this.ensure()) [659, 784, 988, 1318, 1568].forEach((f, i) => this.tone({ freq: f, dur: 0.22, type: 'triangle', vol: 0.24, when: i * 0.11 })); }
  power() { if (this.sfxOn && this.ensure()) this.tone({ freq: 600, end: 1400, dur: 0.25, type: 'sine', vol: 0.2 }); }
  heart() { // warm two-note chime + sparkle for the life pickup
    if (!this.sfxOn || !this.ensure()) return;
    this.tone({ freq: 659, dur: 0.16, type: 'triangle', vol: 0.26 });
    this.tone({ freq: 880, dur: 0.24, type: 'triangle', vol: 0.26, when: 0.10 });
    this.tone({ freq: 1318, dur: 0.30, type: 'sine', vol: 0.14, when: 0.20 });
  }

  // Original, simple Christmas-ish loop (own melody, sleigh-bell ticks).
  startMusic() {
    if (!this.storage.get('musicOn') || !this.ensure() || this.musicTimer) return;
    const melody = [784, 0, 659, 784, 880, 0, 784, 659, 587, 0, 659, 587, 523, 0, 587, 659,
      784, 0, 659, 784, 1046, 0, 880, 784, 659, 587, 523, 587, 659, 0, 0, 0];
    const step = () => {
      if (!this.storage.get('musicOn')) return this.stopMusic();
      const f = melody[this.noteIndex % melody.length];
      if (f) this.tone({ freq: f, dur: 0.24, type: 'triangle', vol: 0.5, dest: this.musicGain });
      if (this.noteIndex % 2 === 0) this.noise({ dur: 0.03, vol: 0.015, freq: 6000 });
      if (this.noteIndex % 8 === 0) this.tone({ freq: 262, dur: 0.5, type: 'sine', vol: 0.35, dest: this.musicGain });
      this.noteIndex++;
    };
    step();
    this.musicTimer = setInterval(step, 235);
  }
  stopMusic() { if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; } }
  refreshMusic() { this.storage.get('musicOn') ? this.startMusic() : this.stopMusic(); }
}
