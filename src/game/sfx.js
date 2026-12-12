// Procedural sound effects (Web Audio). No audio files needed.
// These are functional placeholders for the real sound design milestone.
// where each sob sits in assets/sfx/sobs.mp3: [start, length] in seconds
const SOBS = { short: [[0.0, 0.9], [1.15, 0.8], [2.2, 0.94], [3.39, 1.37], [5.01, 1.38], [6.64, 1.23], [8.12, 1.25]],
               long: [[9.62, 2.02], [11.89, 1.97], [14.11, 2.45], [16.81, 2.21]] };

export class Sfx {
  constructor() { this.ctx = null; }

  start() {
    if (this.ctx) return;
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = i % 2 ? w : b * 3.5; }
    // train rumble bed
    this.rumble = this.loopNoise(140, 0.16);
    // continuous layers whose volume the game sets each frame
    this.breath = this.loopNoise(900, 0, 'bandpass');
    this.hum = ctx.createGain(); this.hum.gain.value = 0; this.hum.connect(this.master);
    for (const f of [50, 100, 150]) { const o = ctx.createOscillator(); o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 1 / f * 20; o.connect(g).connect(this.hum); o.start(); }
    this.nextClack = 0;
    this.nextBeat = 0;
    // ominous bed under every chase: detuned drone + a rising dissonant cluster, faded in by setChase
    this.dread = ctx.createGain(); this.dread.gain.value = 0; this.dread.connect(this.master);
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 320; dlp.connect(this.dread);
    const swell = ctx.createGain(); swell.gain.value = 0.6; swell.connect(dlp);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.35; lg.gain.value = 0.35;
    lfo.connect(lg).connect(swell.gain); lfo.start();
    for (const [f, type, gn] of [[41.2, 'sawtooth', 0.5], [43.65, 'sawtooth', 0.45], [61.7, 'triangle', 0.35], [82.4, 'sawtooth', 0.18]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = gn; o.connect(g).connect(swell); o.start();
    }
    this.cluster = ctx.createGain(); this.cluster.gain.value = 0; this.cluster.connect(this.master);
    const cbp = ctx.createBiquadFilter(); cbp.type = 'bandpass'; cbp.frequency.value = 900; cbp.Q.value = 0.8; cbp.connect(this.cluster);
    const trem = ctx.createGain(); trem.gain.value = 0.7; trem.connect(cbp);
    const tl = ctx.createOscillator(), tg = ctx.createGain(); tl.frequency.value = 7; tg.gain.value = 0.3; tl.connect(tg).connect(trem.gain); tl.start();
    this.clusterOsc = [440, 466.2, 493.9, 523.3].map(f => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.25; o.connect(g).connect(trem); o.start(); return o; });
    // recorded bone crack for the moment she drops onto all fours
    fetch('./assets/sfx/bone_crack.mp3').then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))
      .then(buf => { this.crackBuf = buf; }).catch(() => {});
    // her shriek when she tries to break into the washroom
    fetch('./assets/sfx/screech.mp3').then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))
      .then(buf => { this.screechBuf = buf; }).catch(() => {});
    // carriage 3's old piano (two real piano notes, re-pitched to the octave that still plays)
    fetch('./assets/sfx/crunch.mp3').then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))
      .then(buf => { this.crunchBuf = buf; }).catch(() => {});
    fetch('./assets/sfx/nails.mp3').then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))
      .then(buf => { this.nailsBuf = buf; }).catch(() => {});
    // her crying (a real recording, pitched a little too low) and a light bulb bursting: waited for by carriage 3's loading
    const get = f => fetch(f).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).catch(() => null);
    this.recReady = Promise.all([get('./assets/sfx/sobs.mp3').then(b => { this.sobBuf = b; }), get('./assets/sfx/bulb.mp3').then(b => { this.bulbBuf = b; }),
      get('./assets/sfx/her_scream_far.mp3').then(b => { this.screamFarBuf = b; }), get('./assets/sfx/rip.mp3').then(b => { this.ripBuf = b; }), get('./assets/sfx/her_whine.mp3').then(b => { this.whineBuf = b; }), get('./assets/sfx/her_whine_scream.mp3').then(b => { this.whineScreamBuf = b; }), get('./assets/sfx/her_scream_close.mp3').then(b => { this.screamCloseBuf = b; })]);
    this.pianoBuf = {};
    for (const n of ['C5', 'A5']) fetch(`./assets/sfx/piano_${n}.mp3`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))
      .then(buf => { this.pianoBuf[n] = buf; }).catch(() => {});
  }
  /** One key of the lounge piano: k = 0 (C5) … 12 (C6). cents: out of tune. */
  piano(k, gain = 0.7, pan = 0, cents = 0, delay = 0) {
    if (!this.ctx) return;
    const hi = k >= 7, buf = this.pianoBuf?.[hi ? 'A5' : 'C5'];
    const t = this.ctx.currentTime + delay;
    if (!buf) { this.tone([523.25 * 2 ** (k / 12)], { type: 'triangle', gain: 0.12 * gain, dur: 1.4, cutoff: 3000 }); return; }
    const s = this.ctx.createBufferSource(); s.buffer = buf;
    s.playbackRate.value = 2 ** ((k - (hi ? 9 : 0)) / 12 + cents / 1200);
    const g = this.ctx.createGain(); g.gain.value = gain;
    const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(g).connect(p).connect(this.master); s.start(t);
  }
  /** Soft noise with a slow swell (cloth, a body shifting): no sharp attack, unlike burst(). */
  swell({ freq = 700, q = 0.7, type = 'bandpass', gain = 0.12, attack = 0.15, dur = 0.6, delay = 0, pan = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = this.ctx.createStereoPanner(); p.pan.value = pan;
    src.connect(f).connect(g).connect(p).connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  /** Fabric: a tablecloth brushed aside, a coat dragged across the floor. */
  cloth(len = 0.6) {
    this.swell({ freq: 1800, q: 0.5, gain: 0.07, attack: 0.12, dur: len });
    this.swell({ freq: 500, q: 0.6, gain: 0.05, attack: 0.2, dur: len * 0.9, delay: 0.08 });
  }
  /** A folded paper slipped out and opened: a few small dry crinkles. */
  paper() {
    for (let i = 0; i < 6; i++) this.swell({ freq: 3500 + Math.random() * 2500, q: 3, gain: 0.04 + Math.random() * 0.03, attack: 0.01, dur: 0.05 + Math.random() * 0.06, delay: i * 0.05 + Math.random() * 0.04 });
  }
  /** A wrong note: sour, louder, clanging (it carries). */
  sourNote(k) {
    this.piano(k, 1.0, 0, 38); this.piano(Math.min(12, k + 1), 0.8, 0, -30); this.piano(Math.max(0, k - 6), 0.6, 0, 20);
    this.burst({ freq: 120, gain: 0.7, dur: 0.25 }); this.burst({ freq: 2200, q: 6, type: 'bandpass', gain: 0.25, dur: 0.2 });
  }
  /** The music box: two tiny bell notes, over and over, slowing down as the spring runs out. */
  musicBox(keys) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    let t = 0.2;
    for (let rep = 0; rep < 4; rep++) for (const k of keys) {
      const f = 1046.5 * 2 ** (k / 12), at = t0 + t;
      for (const [mul, gn] of [[1, 0.12], [4.2, 0.03]]) {
        const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gn, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
        o.connect(g).connect(this.master); o.start(at); o.stop(at + 1);
      }
      t += 0.42 + rep * 0.12;
    }
  }
  /** The uncoupling lever's hum: level 0..1, pan -1..1 (set every frame while it matters). */
  leverHum(level, pan = 0) {
    if (!this.ctx) return;
    if (!this.lhum) {
      const ctx = this.ctx;
      this.lhum = ctx.createGain(); this.lhum.gain.value = 0;
      this.lhumPan = ctx.createStereoPanner();
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      this.lhum.connect(lp).connect(this.lhumPan).connect(this.master);
      const wob = ctx.createGain(); wob.gain.value = 0.6; wob.connect(this.lhum);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.8; lg.gain.value = 0.35; lfo.connect(lg).connect(wob.gain); lfo.start();
      for (const [f, ty, gn] of [[98, 'sawtooth', 0.12], [98.7, 'sawtooth', 0.1], [196, 'triangle', 0.14], [294, 'sine', 0.05]]) {
        const o = ctx.createOscillator(); o.type = ty; o.frequency.value = f;
        const g = ctx.createGain(); g.gain.value = gn; o.connect(g).connect(wob); o.start();
      }
    }
    const t = this.ctx.currentTime;
    this.lhum.gain.setTargetAtTime(Math.max(0, level), t, 0.08);
    this.lhumPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.08);
  }
  /** She drops onto all fours: the recorded crack, loud (louder the closer she is). */
  dropCrack(dist, pan = 0) {
    if (!this.ctx) return;
    if (!this.crackBuf) return this.boneCrack(dist, pan);              // not loaded yet: the synthesized one
    const v = Math.max(0.55, 1 - dist / 35);
    const src = this.ctx.createBufferSource(); src.buffer = this.crackBuf;
    const g = this.ctx.createGain(); g.gain.value = 2.2 * v;
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); src.connect(g).connect(p).connect(this.master); }
    else src.connect(g).connect(this.master);
    src.start();
  }

  loopNoise(freq, gain, type = 'lowpass') {
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(this.master); src.start();
    return g;
  }

  burst({ freq = 400, q = 1, type = 'lowpass', gain = 0.5, dur = 0.15, delay = 0, pan = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(f).connect(g).connect(p).connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  tone(freqs, { type = 'sawtooth', gain = 0.12, dur = 2, cutoff = 900, slide = 1 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = this.ctx.createBiquadFilter(); f.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.master);
    for (const fr of freqs) {
      const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(fr, t);
      o.frequency.exponentialRampToValueAtTime(fr * slide, t + dur);
      o.connect(f); o.start(t); o.stop(t + dur + 0.1);
    }
  }

  // ---- named effects
  /** Your own footsteps: loud sprinting, normal walking, almost silent sneaking. */
  growl(dist = 0, pan = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, v = Math.max(0.6, 1 - dist / 30);   // loud everywhere, deafening up close
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(1.5 * v, t + 0.06);
    out.gain.setValueAtTime(1.5 * v, t + 1.3); out.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
    const ws = c.createWaveShaper(), k = new Float32Array(1024);                 // gritty, distorted throat
    for (let i = 0; i < 1024; i++) k[i] = Math.tanh((i / 512 - 1) * 7);
    ws.curve = k;
    const trem = c.createGain(); trem.gain.value = 0.6;                          // rattling flutter
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 19; lg.gain.value = 0.4;
    lfo.connect(lg).connect(trem.gain); lfo.start(t); lfo.stop(t + 2.4);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    for (const f of [86, 91, 129, 172, 258]) {
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 1.2, t); o.frequency.exponentialRampToValueAtTime(f * 0.78, t + 2.2);
      o.connect(ws); o.start(t); o.stop(t + 2.4);
    }
    ws.connect(trem).connect(lp).connect(out).connect(this.master);
    for (let i = 0; i < 22; i++)                                                  // wet rasp
      this.burst({ freq: 320 + Math.random() * 380, q: 1.6, type: 'bandpass', gain: 1.8 * v * (1 - i / 26), dur: 0.09, delay: 0.03 + i * 0.07, pan });
    this.tone([760, 805, 1130], { gain: 0.2 * v, dur: 0.9, cutoff: 4200, slide: 0.55 });   // a shriek riding on top
  }
  lubDub(v, delay) {                                               // one heart thump you can actually hear
    this.burst({ freq: 85, gain: 1.1 * v, dur: 0.14, delay });
    this.burst({ freq: 160, q: 1.2, type: 'bandpass', gain: 0.45 * v, dur: 0.08, delay });
    if (!delay) this.tone([62], { type: 'sine', gain: 0.25 * v, dur: 0.16, cutoff: 300 });
  }
  /** Carriage cleared: a big, ringing station bell. */
  ding() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, base = 660;
    for (const [m, g, d] of [[1, 0.42, 3.8], [2.0, 0.2, 2.6], [2.76, 0.16, 2.0], [5.4, 0.08, 1.2], [8.93, 0.04, 0.7]]) {   // bell partials
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * m;
      const gn = this.ctx.createGain();
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(g, t + 0.006); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(gn).connect(this.master); o.start(t); o.stop(t + d + 0.05);
    }
    this.burst({ freq: 5200, q: 3, type: 'bandpass', gain: 0.25, dur: 0.03 });                          // the strike
  }
  boneCrack(dist, pan = 0, snaps = 9, thud = true) {
    const v = Math.max(0, 1 - dist / 30);          // heard from about two carriages away
    if (v <= 0) return;
    const g = 0.35 + 1.4 * v;
    let t = 0;
    for (let i = 0; i < snaps; i++) {              // a run of sharp snaps, irregular like joints giving way
      t += 0.025 + Math.random() * (i < 4 ? 0.06 : 0.11);
      this.burst({ freq: 2200 + Math.random() * 2600, q: 4, type: 'bandpass', gain: g * (0.6 + 0.6 * Math.random()), dur: 0.025, delay: t, pan });
      this.burst({ freq: 260 + Math.random() * 200, gain: g * 0.5, dur: 0.06, delay: t, pan });
    }
    if (thud) this.burst({ freq: 120, gain: g * 0.9, dur: 0.35, delay: 0.05, pan });          // the body hitting the floor
    this.burst({ freq: 900, q: 1.2, type: 'bandpass', gain: g * 0.3, dur: 0.4, delay: 0.1, pan }); // wet tearing
  }
  playerStep(kind) {
    const g = kind === 'sprint' ? 0.55 : kind === 'walk' ? 0.22 : 0.035;
    this.burst({ freq: kind === 'sprint' ? 220 : 180, gain: g, dur: 0.12 });
    this.burst({ freq: 900, q: 1.5, type: 'bandpass', gain: g * 0.5, dur: 0.05, delay: 0.01 });
  }
  creatureStep(dist, pan, loud = 1) {             // loud > 1: she's jogging (heavier, carries further)
    const v = Math.max(0, 1 - dist / (18 * loud));  // audible from a bit over a carriage away: listen for her
    if (v <= 0) return;
    const g = 2.3 * v * loud;                      // louder the closer it is, fading as it walks away
    this.burst({ freq: 150, gain: g, dur: 0.28, pan });                                  // heavy thud
    this.burst({ freq: 700, q: 2, type: 'bandpass', gain: g * 0.45, dur: 0.09, pan });    // wooden floor knock
    this.burst({ freq: 2600, q: 3, type: 'bandpass', gain: g * 0.12, dur: 0.05, delay: 0.03, pan }); // creak
  }
  rattle(violent = false) {
    for (let i = 0; i < (violent ? 7 : 4); i++) {
      this.burst({ freq: 1800 + Math.random() * 1500, q: 6, type: 'bandpass', gain: violent ? 0.9 : 0.6, dur: 0.07, delay: i * 0.09 });
      this.burst({ freq: 120, gain: violent ? 0.8 : 0.3, dur: 0.12, delay: i * 0.09 });
    }
  }
  surge() {
    this.tone([55, 110, 220, 440], { type: 'square', gain: 0.18, dur: 1.4, cutoff: 3000, slide: 1.8 });
    this.burst({ freq: 5000, q: 1, type: 'highpass', gain: 0.5, dur: 0.6 });
    this.tone([620, 655, 900], { gain: 0.12, dur: 2.5, cutoff: 2500, slide: 0.6 });      // its shriek
  }
  /** Washroom time limit: beeps at 3, 2, 1 and a harsher tone at 0. */
  countdown(n) {
    if (n > 0) this.tone([n === 1 ? 1175 : 880], { type: 'sine', gain: 0.25, dur: 0.25, cutoff: 4000 });
    else this.tone([440, 466], { type: 'square', gain: 0.18, dur: 0.6, cutoff: 2000 });
  }
  /** Something heavy slamming against a door, metal shuddering, now and then a shriek. */
  bang(power = 1) {
    this.burst({ freq: 95, gain: 1.1 * power, dur: 0.45 });
    this.burst({ freq: 380, q: 2, type: 'bandpass', gain: 0.5 * power, dur: 0.2 });
    for (let i = 0; i < 3; i++) this.burst({ freq: 2000 + Math.random() * 2500, q: 7, type: 'bandpass', gain: 0.35 * power, dur: 0.06, delay: 0.04 + i * 0.05 });
    if (Math.random() < 0.3) this.tone([520 + Math.random() * 200, 560 + Math.random() * 200], { gain: 0.08 * power, dur: 1.2, cutoff: 2200, slide: 0.55 });
  }
  crash() {
    this.burst({ freq: 70, gain: 1.4, dur: 1.0 });
    this.burst({ freq: 1500, q: 0.7, type: 'bandpass', gain: 0.9, dur: 0.6 });
    this.tone([600, 640, 910], { gain: 0.16, dur: 2.2, cutoff: 2600, slide: 0.5 });
  }
  drawer() { this.burst({ freq: 600, q: 1.5, type: 'bandpass', gain: 0.45, dur: 0.35 }); this.burst({ freq: 180, gain: 0.3, dur: 0.15, delay: 0.3 }); }
  click() { this.burst({ freq: 3200, q: 6, type: 'bandpass', gain: 0.35, dur: 0.04 }); }
  clank() { this.burst({ freq: 140, gain: 1.0, dur: 0.5 }); this.burst({ freq: 2400, q: 5, type: 'bandpass', gain: 0.6, dur: 0.25 }); this.tone([180, 191], { type: 'square', gain: 0.12, dur: 0.6, cutoff: 1200 }); }
  railScreech() {
    this.tone([1900, 2150, 2600], { gain: 0.2, dur: 2.4, cutoff: 5000, slide: 0.7 });
    for (let i = 0; i < 6; i++) this.burst({ freq: 160, gain: 0.6, dur: 0.2, delay: i * 0.18 });
  }
  doorOpen() { this.burst({ freq: 1400, q: 5, type: 'bandpass', gain: 0.25, dur: 0.08 }); this.tone([180, 240], { type: 'triangle', gain: 0.05, dur: 0.6, cutoff: 900, slide: 1.35 }); }
  doorClose() { this.burst({ freq: 300, gain: 0.6, dur: 0.25 }); this.burst({ freq: 2500, q: 4, type: 'bandpass', gain: 0.3, dur: 0.05, delay: 0.05 }); }
  sting() { this.tone([110, 116.5, 164.8, 233], { gain: 0.16, dur: 3.5, cutoff: 1400, slide: 0.94 }); }
  death() { this.tone([70, 74, 103.8], { gain: 0.3, dur: 4, cutoff: 600, slide: 0.5 }); this.burst({ freq: 900, gain: 1, dur: 0.6 }); }
  /** The kill: an instant distorted shriek on top of a sub hit and a noise blast. */
  jumpscare() {
    if (!this.ctx) return;
    if (this.screamCloseBuf) {                                                            // her real scream, right in your face
      this.scream(false, 1.6);
      this.burst({ freq: 2600, q: 0.6, type: 'bandpass', gain: 1.2, dur: 0.35 });
      this.burst({ freq: 70, gain: 2.2, dur: 0.9 });
      this.tone([41, 43.6], { gain: 0.5, dur: 1.6, cutoff: 200, slide: 0.6 });
      return true;
    }
    const ctx = this.ctx, t = ctx.currentTime;
    const sh = ctx.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 6); }
    sh.curve = curve;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.55, t + 0.008);
    g.gain.setValueAtTime(0.55, t + 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.7;
    sh.connect(bp).connect(g).connect(this.master);
    for (const [f0, f1] of [[740, 1480], [777, 1620], [1110, 2100], [523, 1046]]) {      // a dissonant, rising shriek
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.9);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 23 + Math.random() * 9; lg.gain.value = f0 * 0.05;
      lfo.connect(lg).connect(o.frequency);
      o.connect(sh); o.start(t); lfo.start(t); o.stop(t + 1.35); lfo.stop(t + 1.35);
    }
    this.burst({ freq: 2600, q: 0.6, type: 'bandpass', gain: 1.6, dur: 0.5 });           // blast of noise
    this.burst({ freq: 70, gain: 2.2, dur: 0.9 });                                          // sub hit
    this.tone([41, 43.6], { gain: 0.5, dur: 1.6, cutoff: 200, slide: 0.6 });
  }

  win() { this.tone([220, 277, 330, 440], { type: 'sine', gain: 0.12, dur: 5, cutoff: 3000 }); }
  lever() { this.burst({ freq: 200, gain: 0.8, dur: 0.4 }); this.burst({ freq: 3000, q: 8, type: 'bandpass', gain: 0.4, dur: 0.1, delay: 0.12 }); }

  /** Chase music: a driving low ostinato (half-step motif), metallic hits and a screeching cluster. */
  setChase(on) {
    if (!this.ctx || on === this.chasing) return;
    this.chasing = on;
    const t = this.ctx.currentTime;
    this.dread.gain.setTargetAtTime(on ? 0.55 : 0, t, on ? 0.4 : 1.2);          // the dread swells in, and lingers after
    this.cluster.gain.setTargetAtTime(on ? 0.05 : 0, t, on ? 1.5 : 1.0);
    if (on) { this.beat = 0; this.nextNote = t + 0.05; this.riseAt = t; this.nextWhisper = t + 1.5; this.nextHeart = t + 0.2; }
  }

  chaseMusic() {
    const ctx = this.ctx, step = 60 / 152 / 2;           // 8th notes at 152 bpm
    while (this.nextNote < ctx.currentTime + 0.12) {
      const t = this.nextNote, i = this.beat % 16;
      const motif = [55, 55, 58.27, 55, 55, 55, 61.74, 58.27];
      this.note(motif[i % 8], t, step * 0.9, i % 4 === 0 ? 0.22 : 0.13);
      if (i % 8 === 0) this.hit(t, 0.7);
      if (i % 8 === 4) this.hit(t, 0.35);
      if (i === 0 && (this.beat / 16) % 2 === 0) this.screech(t);
      this.nextNote += step; this.beat++;
    }
    const now = ctx.currentTime;
    // the cluster keeps climbing (resets every 8 s), so the tension never settles
    const k = ((now - this.riseAt) % 8) / 8;
    this.clusterOsc.forEach((o, j) => o.frequency.setTargetAtTime([440, 466.2, 493.9, 523.3][j] * (1 + 0.5 * k), now, 0.1));
    // a heavy heartbeat under everything
    while (this.nextHeart < now + 0.12) {
      const d = Math.max(0, this.nextHeart - now);
      this.burst({ freq: 55, gain: 0.9, dur: 0.16, delay: d }); this.burst({ freq: 48, gain: 0.6, dur: 0.2, delay: d + 0.17 });
      setTimeout(() => this.chasing && this.onBeat?.(1), d * 1000);                 // the screen pulses with it
      this.nextHeart += 0.62;
    }
    // breathy whispers from either side
    if (now > this.nextWhisper) {
      const pan = Math.random() * 2 - 1;
      for (let w = 0; w < 5; w++) this.burst({ freq: 1800 + Math.random() * 2600, q: 6, type: 'bandpass', gain: 0.22, dur: 0.18 + Math.random() * 0.2, delay: w * 0.11, pan });
      this.nextWhisper = now + 1.8 + Math.random() * 3.5;
    }
  }

  note(f, t, dur, gain) {
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const o2 = this.ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 2.005;
    const flt = this.ctx.createBiquadFilter(); flt.frequency.setValueAtTime(900, t); flt.frequency.exponentialRampToValueAtTime(160, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(flt); o2.connect(flt); flt.connect(g).connect(this.master);
    o.start(t); o2.start(t); o.stop(t + dur); o2.stop(t + dur);
  }

  hit(t, gain) {
    const d = t - this.ctx.currentTime;
    this.burst({ freq: 90, gain, dur: 0.3, delay: Math.max(0, d) });
    this.burst({ freq: 4200, q: 9, type: 'bandpass', gain: gain * 0.5, dur: 0.18, delay: Math.max(0, d) });
  }

  screech(t) {
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 1.2); g.gain.linearRampToValueAtTime(0, t + 3);
    const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 2400; flt.Q.value = 2;
    flt.connect(g).connect(this.master);
    for (const f of [1244, 1318, 1396]) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.94, t + 3);
      o.connect(flt); o.start(t); o.stop(t + 3.05);
    }
  }

  // ---- the washroom door: knocks, scratching, the handle, her shriek
  /** One knock on the washroom door. power ~0.4 polite knuckles, ~1.3 a fist slamming it. */
  knock(power = 0.5, pan = 0) {
    const v = Math.min(1.6, power);
    this.burst({ freq: 520 + Math.random() * 120, q: 3, type: 'bandpass', gain: 0.9 * v, dur: 0.07, pan });   // knuckle on wood
    this.burst({ freq: 140, gain: 0.7 * v, dur: 0.12 + 0.2 * v, pan });                                     // the door's body
    if (v > 0.9) {
      this.burst({ freq: 85, gain: 1.2 * v, dur: 0.5, pan });                                               // a heavy slam
      this.burst({ freq: 1800 + Math.random() * 900, q: 4, type: 'bandpass', gain: 0.35 * v, dur: 0.12, delay: 0.02, pan });   // the frame rattles
      this.burst({ freq: 3600, q: 6, type: 'bandpass', gain: 0.2 * v, dur: 0.06, delay: 0.07, pan });       // the latch
    }
  }
  /** A needle dragged slowly down the wood. */
  scratch(dur = 1.2, pan = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 9;
    f.frequency.setValueAtTime(2300 + Math.random() * 600, t); f.frequency.linearRampToValueAtTime(3800 + Math.random() * 1200, t + dur);
    const body = this.ctx.createBiquadFilter(); body.type = 'bandpass'; body.frequency.value = 900; body.Q.value = 2;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t);
    for (let x = 0; x < dur; x += 0.012 + Math.random() * 0.02) {          // stick-slip: it catches on the grain
      const env = Math.sin(Math.PI * x / dur) ** 0.5;
      g.gain.setValueAtTime(env * (Math.random() < 0.18 ? 0.05 : 0.55 + Math.random() * 0.6), t + x);
    }
    g.gain.setValueAtTime(0, t + dur);
    const pn = this.ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
    const bg = this.ctx.createGain(); bg.gain.value = 0.4;
    src.connect(f).connect(g); src.connect(body).connect(bg).connect(g);
    g.connect(pn).connect(this.master);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  /** The handle turning slowly against the latch (or rattled hard when she's breaking in). */
  handle(hard = false, pan = 0) {
    if (hard) { for (let i = 0; i < 3; i++) this.burst({ freq: 2600 + Math.random() * 1200, q: 7, type: 'bandpass', gain: 0.5, dur: 0.05, delay: i * 0.07, pan }); return; }
    this.burst({ freq: 3100, q: 8, type: 'bandpass', gain: 0.3, dur: 0.05, pan });
    this.tone([210, 216], { type: 'triangle', gain: 0.035, dur: 1.1, cutoff: 1400, slide: 0.85 });   // the spring creaking
  }
  /** The handle rattled hard and fast, for dur seconds. */
  knobRattle(dur = 1.4, pan = 0) {
    for (let x = 0; x < dur; x += 0.055 + Math.random() * 0.04) {
      this.burst({ freq: 2400 + Math.random() * 1600, q: 7, type: 'bandpass', gain: 0.32 + Math.random() * 0.2, dur: 0.04, delay: x, pan });
      if (Math.random() < 0.3) this.burst({ freq: 700, q: 3, type: 'bandpass', gain: 0.15, dur: 0.05, delay: x, pan });   // the latch in its plate
    }
  }
  handleRelease(pan = 0) {
    this.burst({ freq: 3500, q: 8, type: 'bandpass', gain: 0.45, dur: 0.05, pan });
    this.burst({ freq: 1200, q: 3, type: 'bandpass', gain: 0.2, dur: 0.08, delay: 0.03, pan });
  }
  /** Her shriek as she starts breaking the door in (a recorded one-shot, slightly different each time). */
  doorScreech() {
    if (!this.ctx || !this.screechBuf) return;
    const src = this.ctx.createBufferSource(); src.buffer = this.screechBuf;
    src.playbackRate.value = 0.92 + Math.random() * 0.14;
    const g = this.ctx.createGain(); g.gain.value = 1.5;
    src.connect(g).connect(this.master); src.start();
  }

  // ---- the track-switch cutscene
  /** Deep tunnel roar under the whole cutscene. */
  cineRumble(dur = 9) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.4);
    g.gain.setValueAtTime(0.9, t + dur - 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + dur + 0.1);
  }
  /** The points throwing: a motor whine, a heavy clunk as the rails lock over, a scrape. */
  pointsThrow() {
    this.tone([90, 140], { type: 'sawtooth', gain: 0.08, dur: 0.4, cutoff: 600, slide: 1.6 });
    this.burst({ freq: 120, gain: 1.3, dur: 0.6, delay: 0.32 });
    this.burst({ freq: 2600, q: 4, type: 'bandpass', gain: 0.55, dur: 0.3, delay: 0.32 });
    this.burst({ freq: 5200, q: 6, type: 'bandpass', gain: 0.25, dur: 0.18, delay: 0.36 });
  }
  /** Wheels hammering over a rail joint. */
  wheelClack() {
    for (const d of [0, 0.09]) { this.burst({ freq: 260, gain: 0.9, dur: 0.12, delay: d }); this.burst({ freq: 1900, q: 5, type: 'bandpass', gain: 0.45, dur: 0.05, delay: d }); }
  }
  /** The train thundering past the camera. */
  trainPass(dur = 4.2) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(400, t); f.frequency.linearRampToValueAtTime(2600, t + 0.6); f.frequency.linearRampToValueAtTime(500, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.1, t); g.gain.linearRampToValueAtTime(1.6, t + 0.5); g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f).connect(g).connect(this.master); src.start(t, Math.random()); src.stop(t + dur + 0.1);
  }

  /** Called every frame. */
  // ---- her notes (carriage 3 washrooms)
  /** A sheet of paper pushed under the door: the edge catches, a long smooth slide over the tiles, a soft settle. */
  paperSlide(pan = 0) {
    if (!this.ctx) return;
    this.burst({ freq: 4200, q: 9, type: 'bandpass', gain: 0.32, dur: 0.035, pan });                 // the edge catches the door
    this.burst({ freq: 2600, q: 6, type: 'bandpass', gain: 0.18, dur: 0.05, delay: 0.05, pan });
    const t = this.ctx.currentTime + 0.22, dur = 1.15;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.6;
    f.frequency.setValueAtTime(1500, t); f.frequency.linearRampToValueAtTime(4600, t + dur);          // rising as it comes towards you
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.25); g.gain.setValueAtTime(0.16, t + dur - 0.05); g.gain.linearRampToValueAtTime(0, t + dur);   // stops dead
    const pn = this.ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(hp).connect(f).connect(g).connect(pn).connect(this.master); src.start(t, Math.random()); src.stop(t + dur + 0.05);
    this.swell({ freq: 700, q: 0.8, gain: 0.05, attack: 0.02, dur: 0.18, delay: 0.22 + dur + 0.02, pan });   // it settles flat
  }
  /** Her voice, humming (no words): a breathy, wavering tone per note. keys: semitones above C5; lower = an octave down. */
  humTune(keys, { pan = 0, gap = 0.7, gain = 0.05, octave = -1, delay = 0 } = {}) {
    if (!this.ctx) return;
    keys.forEach((k, i) => {
      const t = this.ctx.currentTime + delay + i * gap, fr = 523.25 * 2 ** (k / 12 + octave);
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(fr * 0.985, t); o.frequency.linearRampToValueAtTime(fr, t + 0.12);
      const vib = this.ctx.createOscillator(), vg = this.ctx.createGain(); vib.frequency.value = 5.2; vg.gain.value = fr * 0.012; vib.connect(vg).connect(o.frequency);
      const f1 = this.ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 420; f1.Q.value = 3;   // a closed-mouth "mm"
      const lp = this.ctx.createBiquadFilter(); lp.frequency.value = 900;
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.1); g.gain.linearRampToValueAtTime(gain * 0.7, t + gap * 0.9); g.gain.linearRampToValueAtTime(0, t + gap * 1.05);
      const pn = this.ctx.createStereoPanner(); pn.pan.value = pan;
      o.connect(f1).connect(lp).connect(g).connect(pn).connect(this.master);
      o.start(t); vib.start(t); o.stop(t + gap * 1.1); vib.stop(t + gap * 1.1);
    });
  }
  /** One voiced breath (a sob or a laugh): a pitched, breathy pulse. */
  voice(freq, dur, gain = 0.06, pan = 0, delay = 0, glide = 0.85) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * glide, t + dur);
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 800; f.Q.value = 2;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + dur * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pn = this.ctx.createStereoPanner(); pn.pan.value = pan;
    o.connect(f).connect(g).connect(pn).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
    this.swell({ freq: 1500, q: 0.7, gain: gain * 0.5, attack: dur * 0.2, dur, delay, pan });         // the breath in it
  }
  sob(pan = 0, delay = 0) { for (let i = 0; i < 3; i++) this.voice(300 - i * 15 + Math.random() * 20, 0.28 + Math.random() * 0.15, 0.045, pan, delay + i * 0.42 + Math.random() * 0.1, 0.8); }
  laugh(pan = 0, delay = 0) { for (let i = 0; i < 5; i++) this.voice(340 + Math.random() * 40, 0.13, 0.05, pan, delay + i * 0.19, 0.92); }
  /** Everything goes quiet (the train included) for dur seconds, then comes back. */
  duck(dur = 3) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, g = this.master.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.004, t + 0.25);
    g.setValueAtTime(0.004, t + dur); g.linearRampToValueAtTime(0.8, t + dur + 0.4);
  }
  /** Your heartbeat, heard even when everything else has gone silent (it skips the master volume). */
  soloBeat(v = 0.8) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [dt, g0] of [[0, v], [0.16, v * 0.7]]) {
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(62, t + dt); o.frequency.exponentialRampToValueAtTime(38, t + dt + 0.16);
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(g0, t + dt + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.22);
      o.connect(g).connect(this.ctx.destination); o.start(t + dt); o.stop(t + dt + 0.25);
    }
  }
  /** The recorded nails: a random stretch of the recording, as long as the drag, heard THROUGH the door: quieter,
   *  the brightness taken off, a little of the wood's own ring and the cubicle's echo, like the knocks. */
  nailsRec(dur, pan) {
    const ctx = this.ctx, buf = this.nailsBuf, t = ctx.currentTime, len = Math.min(dur, buf.duration - 0.1);
    const off = Math.random() * Math.max(0, buf.duration - len - 0.1);
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = 0.92 + Math.random() * 0.1;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 220;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3000; lp.Q.value = 0.6;    // the door takes the air off it
    const wood = ctx.createBiquadFilter(); wood.type = 'peaking'; wood.frequency.value = 850; wood.Q.value = 1.4; wood.gain.value = 5;   // the panel rings
    const g = ctx.createGain(), lvl = 0.075;   // about as loud as her knocks
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lvl, t + 0.12);
    g.gain.setValueAtTime(lvl, t + len - 0.25); g.gain.linearRampToValueAtTime(0, t + len);
    const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
    // a short echo off the tiles (wet, quiet)
    const dl = ctx.createDelay(0.2); dl.delayTime.value = 0.045; const fb = ctx.createGain(); fb.gain.value = 0.28; const wet = ctx.createGain(); wet.gain.value = 0.22;
    src.connect(hp).connect(lp).connect(wood).connect(g);
    g.connect(pn); g.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(pn);
    pn.connect(this.master);
    src.start(t, off); src.stop(t + len + 0.05);
  }
  /** Her crying, from the recording: kind 'short' (one sob) or 'long' (a stretch of crying). Never the same slice twice
   *  running. through: heard through a door (muffled). Returns how long it lasts (0 if the recording isn't loaded). */
  sobRec(kind = 'short', pan = 0, gain = 1, delay = 0, through = false) {
    if (!this.ctx || !this.sobBuf) return 0;
    const list = SOBS[kind] || SOBS.short, last = this.lastSob?.[kind];
    let i = Math.floor(Math.random() * list.length); if (list.length > 1 && i === last) i = (i + 1) % list.length;
    (this.lastSob ||= {})[kind] = i;
    const [off, len] = list[i], ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.sobBuf; src.playbackRate.value = 0.97 + Math.random() * 0.06;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = through ? 1500 : 7000;
    const g = ctx.createGain(); g.gain.value = 0.32 * gain;
    const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(lp).connect(g).connect(pn).connect(this.master);
    src.start(t, off, len);
    const v = { src, g }; (this.sobVoices ||= new Set()).add(v); src.onended = () => this.sobVoices.delete(v);
    return len;
  }
  /** Her scream (a real recording, pitched down like her sobs). far: echoing down the train, with a deep tail. */
  scream(far = true, gain = 1, pan = 0, delay = 0) {
    const buf = far ? this.screamFarBuf : this.screamCloseBuf;
    if (!this.ctx || !buf) return false;
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = 0.97 + Math.random() * 0.05;
    const g = ctx.createGain(); g.gain.value = (far ? 0.9 : 1.25) * gain; const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(g).connect(pn).connect(this.master); s.start(ctx.currentTime + delay); return true;
  }
  /** Her breathy whine through the door (a real recording, CC0); scream: the one that breaks into a scream at the end. */
  whine(scream = false, pan = 0, gain = 1, delay = 0) {
    const buf = scream ? this.whineScreamBuf : this.whineBuf;
    if (!this.ctx || !buf) return 0;
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = buf;
    const g = ctx.createGain(); g.gain.value = gain; const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(g).connect(pn).connect(this.master); s.start(ctx.currentTime + delay); (this.sobVoices ||= new Set()).add({ src: s, g });
    return buf.duration;
  }
  /** A page torn out (a real recording, CC0). */
  rip(pan = 0, gain = 1, delay = 0) {
    if (!this.ctx || !this.ripBuf) return false;
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.ripBuf; s.playbackRate.value = 0.9 + Math.random() * 0.15;
    const g = ctx.createGain(); g.gain.value = 0.75 * gain; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;   // (through the door)
    const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(lp).connect(g).connect(pn).connect(this.master); s.start(ctx.currentTime + delay); return true;
  }
  /** She stops crying, at once (you looked at her). */
  stopSobs(fade = 0.06) {
    if (!this.ctx || !this.sobVoices) return;
    const t = this.ctx.currentTime;
    for (const v of this.sobVoices) { try { v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(v.g.gain.value, t); v.g.gain.linearRampToValueAtTime(0, t + fade); v.src.stop(t + fade + 0.02); } catch { /* not started yet */ try { v.src.stop(); } catch { /* fine */ } } }
    this.sobVoices.clear();
  }
  /** A light bulb bursting (the recording). */
  bulbBurst(pan = 0, gain = 1) {
    if (!this.ctx) return;
    if (!this.bulbBuf) { this.glassTap?.(pan); return; }
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.bulbBuf;
    const g = ctx.createGain(); g.gain.value = 0.55 * gain; const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(g).connect(pn).connect(this.master); s.start();
  }
  /** Fingernails (four of them, slightly apart) dragged slowly down a wooden door: hard keratin skipping over the grain,
   *  with a thin squeal where they bite, and the dull wood underneath. */
  nails(dur = 2.6, pan = 0) {
    if (!this.ctx) return;
    if (this.nailsBuf) return this.nailsRec(dur, pan);
    const T = this.ctx.currentTime;
    const pn = this.ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan)); pn.connect(this.master);
    for (let n = 0; n < 4; n++) {
      const t0 = T + n * 0.03 + Math.random() * 0.02;
      // the scrape: bright, narrow noise; stick-slip chatter (it catches and jumps)
      const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6;
      bp.frequency.setValueAtTime(3800 + n * 500, t0); bp.frequency.linearRampToValueAtTime(2600 + n * 400, t0 + dur);
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t0);
      // the squeal: a thin pitched whine that wavers as the nail bends
      const o = this.ctx.createOscillator(); o.type = 'sawtooth';
      const f0 = 2100 + n * 330 + Math.random() * 200;
      o.frequency.setValueAtTime(f0, t0);
      const og = this.ctx.createGain(); og.gain.setValueAtTime(0, t0);
      const ohp = this.ctx.createBiquadFilter(); ohp.type = 'bandpass'; ohp.frequency.value = f0 * 1.5; ohp.Q.value = 3;
      for (let x = 0; x < dur; x += 0.018 + Math.random() * 0.03) {
        const env = Math.min(1, x / 0.15) * Math.min(1, (dur - x) / 0.3);
        const caught = Math.random() < 0.22;                              // a catch on the grain: a burst, then a jump
        g.gain.setValueAtTime(env * (caught ? 0.55 + Math.random() * 0.3 : 0.12 + Math.random() * 0.18), t0 + x);
        og.gain.setValueAtTime(env * (caught ? 0.0 : 0.012 + Math.random() * 0.02) * (n === 1 || n === 2 ? 1 : 0.5), t0 + x);
        o.frequency.setValueAtTime(f0 * (0.97 + Math.random() * 0.06) * (1 - 0.12 * x / dur), t0 + x);
      }
      g.gain.setValueAtTime(0, t0 + dur); og.gain.setValueAtTime(0, t0 + dur);
      src.connect(bp).connect(g).connect(pn);
      o.connect(ohp).connect(og).connect(pn);
      src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.05); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    // the wood under it: a low, dry rub
    this.swell({ freq: 420, q: 1.2, gain: 0.09, attack: 0.2, dur: dur + 0.1, pan });
  }
  /** A fingernail tapping glass. */
  glassTap(pan = 0, delay = 0) {
    this.burst({ freq: 5200, q: 14, type: 'bandpass', gain: 0.35, dur: 0.06, delay, pan });
    this.burst({ freq: 7400, q: 16, type: 'bandpass', gain: 0.15, dur: 0.12, delay: delay + 0.005, pan });
  }
  /** Slow, close breathing (in, out). */
  breathe(pan = 0, delay = 0) {
    this.swell({ freq: 1100, q: 0.8, gain: 0.05, attack: 0.7, dur: 1.1, delay, pan });
    this.swell({ freq: 700, q: 0.8, gain: 0.06, attack: 0.3, dur: 1.4, delay: delay + 1.2, pan });
  }
  /** Something wet being chewed, far off. With the recording: real crunches (CC0, "7 Eating Crunches" by StarNinjas,
   *  opengameart.org), random order, uneven pauses, pitched a little down and muffled by distance, over the wet sounds. */
  chew(dur = 6, pan = 0) {
    if (this.crunchBuf && this.ctx) {
      const ctx = this.ctx, T = ctx.currentTime, C = [[0, 1.463], [1.763, 1.103], [3.166, 0.848], [4.313, 0.685], [5.298, 0.789], [6.388, 0.789], [7.477, 0.859]];
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      const g = ctx.createGain(); g.gain.value = 0.55; const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan));
      lp.connect(g).connect(pn).connect(this.master);
      let last = -1;
      for (let x = 0.1; x < dur - 0.4;) {
        let i; do i = Math.floor(Math.random() * C.length); while (i === last); last = i;
        const [off, len] = C[i], rate = 0.82 + Math.random() * 0.12;
        const src = ctx.createBufferSource(); src.buffer = this.crunchBuf; src.playbackRate.value = rate;
        const e = ctx.createGain(); e.gain.value = 0.7 + Math.random() * 0.3;
        src.connect(e).connect(lp); src.start(T + x, off, len); src.stop(T + x + len / rate + 0.05);
        x += len / rate * (0.55 + Math.random() * 0.35) + (Math.random() < 0.3 ? 0.5 + Math.random() * 0.6 : 0.05 + Math.random() * 0.2);   // overlapping bites, then a pause
      }
      for (let x = 0; x < dur; x += 0.5 + Math.random() * 0.5) this.burst({ freq: 420 + Math.random() * 200, q: 2.5, type: 'bandpass', gain: 0.035, dur: 0.14, delay: x, pan });   // wet, under it
      return;
    }
    for (let x = 0; x < dur; x += 0.32 + Math.random() * 0.2) {
      this.burst({ freq: 420 + Math.random() * 200, q: 2.5, type: 'bandpass', gain: 0.09, dur: 0.14, delay: x, pan });
      if (Math.random() < 0.45) this.burst({ freq: 1600 + Math.random() * 900, q: 5, type: 'bandpass', gain: 0.04, dur: 0.06, delay: x + 0.07, pan });
      if (Math.random() < 0.2) this.burst({ freq: 160, gain: 0.08, dur: 0.1, delay: x + 0.1, pan });
    }
  }
  update(dt, { attention = 0, exhausted = 0, panelDist = 99, moving = 0, near = 99, door = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.chasing) this.chaseMusic();
    this.breath.gain.setTargetAtTime(exhausted ? 0.35 * (0.6 + 0.4 * Math.sin(t * 5)) : 0, t, 0.05);
    this.hum.gain.setTargetAtTime(0, t, 0.1);                          // the override makes no sound: find it by its glow
    if (t > this.nextClack) {          // rail joints
      this.burst({ freq: 220, gain: 0.25, dur: 0.12 }); this.burst({ freq: 220, gain: 0.2, dur: 0.12, delay: 0.16 });
      this.nextClack = t + 1.25 + Math.random() * 0.1;
    }
    // heartbeat: never a radar for where she is (listen for her footsteps). It's YOUR panic:
    // slow and low while she's at your washroom door, pounding while she breaks in, racing when you're spent.
    // (In a chase the chase music has its own heartbeat.)
    if (!this.chasing && t > this.nextBeat) {
      if (door === 2) { this.lubDub(0.8, 0); this.lubDub(0.6, 0.15); this.onBeat?.(0.8); this.nextBeat = t + 0.42; }
      else if (door === 1) { this.lubDub(0.3, 0); this.lubDub(0.22, 0.17); this.nextBeat = t + 0.9; }
      else if (exhausted) { this.lubDub(0.4, 0); this.lubDub(0.3, 0.15); this.nextBeat = t + 0.55; }
    }
  }
}
