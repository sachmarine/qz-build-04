// Procedural sound effects (Web Audio). No audio files needed.
// These are functional placeholders for the real sound design milestone.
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
