import { clamp, smoothstep } from './math.js';

// The score: generative ambient music written in Web Audio, no recordings. A slow progression in
// D major plays as soft pads; a plucked arpeggio, a bass line and a light beat come and go with the
// part of the story you are in, and the Kármán line opens into one long held chord. Free flight
// gets a busier loop. The wind, chimes and whooshes sit on top, tuned to the same key.

const BPM = 84;
const STEP = 60 / BPM / 4; // one sixteenth note (~0.18 s)
const LOOKAHEAD = 0.35; // seconds of music scheduled ahead of the clock
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Four chords of two bars each: Dmaj9, Bm11, G6/9, A6 (MIDI notes).
const PROG = [
  { bass: 38, pad: [50, 57, 61, 64, 66], arp: [62, 66, 69, 73, 76, 73, 69, 66] },
  { bass: 35, pad: [47, 54, 57, 62, 64], arp: [59, 62, 66, 69, 71, 69, 66, 62] },
  { bass: 31, pad: [43, 50, 54, 59, 64], arp: [55, 59, 62, 66, 69, 66, 62, 59] },
  { bass: 33, pad: [45, 52, 57, 61, 66], arp: [57, 61, 64, 69, 71, 69, 64, 61] },
];
// The open chord held at the Kármán line.
const SPACE = { bass: 26, pad: [50, 57, 64, 66, 69, 74], arp: [74, 78, 81, 85, 88, 85, 81, 78] };

// How much of each layer plays in each part of the story (0 runway … 4 Kármán line) and in free
// flight. arpRate is the number of sixteenths between plucks.
const MIX = {
  0: { pad: 0.85, arp: 0.4, bass: 0, kick: 0, hats: 0, shimmer: 0, arpRate: 4 },
  1: { pad: 0.9, arp: 0.7, bass: 0.5, kick: 0, hats: 0, shimmer: 0, arpRate: 2 },
  2: { pad: 0.8, arp: 0.75, bass: 0.85, kick: 0.6, hats: 0.4, shimmer: 0, arpRate: 2 },
  3: { pad: 0.9, arp: 0.7, bass: 0.65, kick: 0.45, hats: 0.3, shimmer: 0.25, arpRate: 2 },
  4: { pad: 1, arp: 0.4, bass: 0, kick: 0, hats: 0, shimmer: 0.7, arpRate: 4 },
  flight: { pad: 0.7, arp: 0.85, bass: 0.9, kick: 0.75, hats: 0.55, shimmer: 0, arpRate: 1 },
};
const LAYERS = ['pad', 'arp', 'bass', 'kick', 'hats', 'shimmer'];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.on = false;
    this.section = 0;
    this.mode = 'story';
    this.mix = MIX[0];
    this.lastTick = 0;
    this.step = 0;
    this.nextTime = 0;
    this.arpIndex = 0;
    this.lastChord = null;
  }

  build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.setup(new AC());
    return true;
  }

  // Wires the graph into any audio context (an OfflineAudioContext renders the score for tests).
  setup(ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    this.bus = ctx.createGain();
    this.bus.connect(comp).connect(this.master).connect(ctx.destination);

    // Reverb: a long, slightly different tail in each ear.
    const len = Math.floor(ctx.sampleRate * 3.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    this.verb = ctx.createConvolver();
    this.verb.buffer = ir;
    const verbOut = ctx.createGain();
    verbOut.gain.value = 0.42;
    this.verb.connect(verbOut).connect(this.bus);

    // A dotted-eighth echo for the plucks, a little darker on every repeat.
    this.delay = ctx.createDelay(2);
    this.delay.delayTime.value = STEP * 3;
    const fb = ctx.createGain();
    fb.gain.value = 0.36;
    const dark = ctx.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 2400;
    this.delay.connect(dark).connect(fb).connect(this.delay);
    const delayOut = ctx.createGain();
    delayOut.gain.value = 0.3;
    dark.connect(delayOut).connect(this.bus);

    // One gain per layer, so a part of the story can bring a layer in or out smoothly.
    this.layer = {};
    for (const k of LAYERS) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.bus);
      this.layer[k] = g;
    }
    this.layer.pad.connect(this.verb);
    this.layer.arp.connect(this.verb);
    this.layer.arp.connect(this.delay);
    this.layer.shimmer.connect(this.verb);

    // Pads share one low-pass that opens as you climb, with a slow breath on top.
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 800;
    this.padFilter.Q.value = 0.5;
    this.padFilter.connect(this.layer.pad);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 180;
    lfo.connect(lfoDepth).connect(this.padFilter.frequency);
    lfo.start();

    // Noise: pink for the wind and whooshes, white for the hi-hats.
    const nlen = ctx.sampleRate * 3;
    const pink = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const pd = pink.getChannelData(0);
    let b0 = 0; let b1 = 0; let b2 = 0;
    for (let i = 0; i < nlen; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      pd[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
    }
    this.noiseBuffer = pink;
    const white = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const wd = white.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.white = white;

    // Wind under everything, opening with speed and gone in space.
    const wind = ctx.createBufferSource();
    wind.buffer = pink;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.bus);
    wind.start();

    // Shimmer: two high voices (A5 and D6) breathing slowly, for the stratosphere and orbit.
    const shimmer = ctx.createGain();
    shimmer.gain.value = 0.045;
    const trem = ctx.createOscillator();
    trem.frequency.value = 0.18;
    const tremDepth = ctx.createGain();
    tremDepth.gain.value = 0.02;
    trem.connect(tremDepth).connect(shimmer.gain);
    trem.start();
    for (const m of [81, 86]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = mtof(m);
      o.connect(shimmer);
      o.start();
    }
    shimmer.connect(this.layer.shimmer);
  }

  async enable() {
    if (!this.ctx && !this.build()) return false;
    try { await this.ctx.resume(); } catch { return false; }
    this.on = true;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.85, now, 0.6);
    // Start the progression from its first chord, just ahead of the clock.
    this.step = 0;
    this.arpIndex = 0;
    this.lastChord = null;
    this.nextTime = now + 0.08;
    this.applyMix(true);
    return true;
  }

  disable() {
    this.on = false;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0, now, 0.25);
    clearTimeout(this.suspendTimer);
    this.suspendTimer = setTimeout(() => { if (!this.on) this.ctx.suspend(); }, 900);
  }

  pause() { if (this.ctx && this.on) this.ctx.suspend(); }
  resume() { if (this.ctx && this.on) this.ctx.resume(); }

  setSection(i, force = false) {
    if (i === this.section && !force) return;
    this.section = i;
    this.applyMix();
  }

  // 'story' or 'flight'.
  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.applyMix();
  }

  applyMix(immediate = false) {
    this.mix = this.mode === 'flight' ? MIX.flight : (MIX[this.section] || MIX[0]);
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    for (const k of LAYERS) this.layer[k].gain.setTargetAtTime(this.mix[k], now, immediate ? 0.4 : 1.4);
  }

  // Called every frame. speed01: 0..1, alt01: 0..1.
  update(speed01, alt01) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const space = smoothstep(0.72, 0.95, alt01);
    this.windGain.gain.setTargetAtTime((0.008 + clamp(speed01) * 0.07) * (1 - space), now, 0.25);
    this.windFilter.frequency.setTargetAtTime(280 + clamp(speed01) * 1500, now, 0.3);
    this.padFilter.frequency.setTargetAtTime(700 + alt01 * 1800 + space * 900, now, 1.5);
    this.schedule();
  }

  // ---------- The sequencer ----------

  schedule() {
    const now = this.ctx.currentTime;
    // After a pause the clock has moved on: pick up from now instead of racing through old notes.
    if (this.nextTime < now - 0.05) this.nextTime = now + 0.05;
    this.scheduleUntil(now + LOOKAHEAD);
  }

  scheduleUntil(end) {
    while (this.nextTime < end) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += STEP;
      this.step += 1;
    }
  }

  playStep(step, t) {
    const m = this.mix;
    const space = this.mode === 'story' && this.section === 4;
    const chordLen = space ? 64 : 32;
    const chord = space ? SPACE : PROG[Math.floor(step / 32) % PROG.length];
    const inBar = step % 16;
    if (chord !== this.lastChord || step % chordLen === 0) {
      this.padChord(chord, t, chordLen * STEP);
      this.lastChord = chord;
    }
    if (m.arp > 0.01 && step % m.arpRate === 0) {
      const notes = chord.arp;
      this.pluck(mtof(notes[this.arpIndex % notes.length]), t, Math.sin(this.arpIndex * 0.9) * 0.35);
      this.arpIndex += 1;
    }
    if (m.bass > 0.01 && (inBar === 0 || inBar === 8)) this.bassNote(mtof(chord.bass), t);
    if (m.kick > 0.01) {
      const beat = this.mode === 'flight' ? inBar % 4 === 0 : inBar === 0 || inBar === 8;
      if (beat) this.kick(t);
    }
    if (m.hats > 0.01) {
      if (this.mode === 'flight') this.hat(t, inBar % 2 ? 0.05 : 0.025);
      else if (inBar % 4 === 2) this.hat(t, 0.05);
    }
  }

  padChord(chord, t, dur) {
    const ctx = this.ctx;
    const attack = 1.6;
    const release = 3.2;
    const level = 0.032;
    for (const n of chord.pad) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level, t + attack);
      g.gain.setValueAtTime(level, t + dur);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
      g.connect(this.padFilter);
      // The two detuned saws sit apart, one left and one right, so the pad surrounds you.
      for (const [cents, pan] of [[-7, -0.45], [7, 0.45]]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(n);
        o.detune.value = cents;
        if (ctx.createStereoPanner) {
          const p = ctx.createStereoPanner();
          p.pan.value = pan;
          o.connect(p).connect(g);
        } else {
          o.connect(g);
        }
        o.start(t);
        o.stop(t + dur + release + 0.05);
      }
    }
  }

  pluck(freq, t, pan) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(5200, t);
    f.frequency.exponentialRampToValueAtTime(900, t + 0.3);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.35;
    o.connect(f);
    o2.connect(o2g).connect(f);
    let out = f.connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      out = out.connect(p);
    }
    out.connect(this.layer.arp);
    o.start(t);
    o2.start(t);
    o.stop(t + 0.5);
    o2.stop(t + 0.5);
  }

  bassNote(freq, t) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.3, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + STEP * 7);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = freq * 2;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.18;
    o.connect(g);
    o2.connect(o2g).connect(g);
    g.connect(this.layer.bass);
    o.start(t);
    o2.start(t);
    o.stop(t + STEP * 7 + 0.05);
    o2.stop(t + STEP * 7 + 0.05);
  }

  kick(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.55, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g).connect(this.layer.kick);
    o.start(t);
    o.stop(t + 0.45);
  }

  hat(t, level) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(hp).connect(g).connect(this.layer.hats);
    src.start(t, Math.random() * 0.4);
    src.stop(t + 0.07);
  }

  // ---------- Sound effects ----------

  env(freq, dur, type = 'sine', vol = 0.06, toVerb = true, at = 0) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g).connect(this.bus);
    if (toVerb) g.connect(this.verb);
    o.start(now);
    o.stop(now + dur + 0.05);
  }

  tick() {
    const t = performance.now();
    if (t - this.lastTick < 70) return;
    this.lastTick = t;
    this.env(2400, 0.035, 'square', 0.012, false);
  }

  blip(freq = 660) { this.env(freq, 0.18, 'sine', 0.05); }

  // D, F♯, A an octave up: in key with the music.
  chime() {
    if (!this.ctx || !this.on) return;
    [1174.66, 1479.98, 1760].forEach((f, i) => this.env(f, 0.9, 'sine', 0.045, true, i * 0.085));
  }

  whoosh(strength = 0.6) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, now);
    f.frequency.exponentialRampToValueAtTime(2400, now + 0.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.45 * strength, now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    src.connect(f).connect(g).connect(this.bus);
    g.connect(this.verb);
    src.start(now, Math.random() * 2);
    src.stop(now + 0.9);
  }

  thud() {
    if (!this.ctx || !this.on) return;
    this.env(70, 0.5, 'sine', 0.25, true);
    this.whoosh(0.8);
  }
}
