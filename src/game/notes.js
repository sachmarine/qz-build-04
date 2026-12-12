// Her notes: in carriage 3, while you hide in a washroom, she sometimes comes to the door and slides a page under it.
// No prompt: you hear it, look down, and pick it up (E). Every note has its own aftermath.
import * as THREE from 'three';
import { Reflector } from '../../vendor/addons/objects/Reflector.js';
import { MEL } from '../world/carriage3.js';

export const NOTES = [
  { id: 'face', text: 'come out, i like your face, let me wear it', rare: true },
  { id: 'sweetie', text: 'come out and play with me, sweetie' },
  { id: 'since', text: "ever since the last carriage, i know what you've been trying to do" },
  { id: 'know', text: "i know what you're trying to do", nearPiano: true, when: g => !g.c3.solved },   // she goes and plays your notes back: only where you'd hear it
  // once you've started on the piano, she writes about it (these come first)
  { id: 'like', text: 'you play like him', nearPiano: true, piano: true, when: g => (g.state.c3played || []).length > 0 && !g.c3.solved },
  { id: 'stopped', text: g => `you stopped at note ${g.c3.progress}`, nearPiano: true, piano: true, when: g => g.c3.progress > 0 && !g.c3.solved },
  { id: 'almost', text: 'almost', piano: true, when: g => g.c3.progress >= 8 && !g.c3.solved },
  { id: 'boxknow', text: 'i know where the music box is', piano: true, when: g => g.c3.found.note && !g.c3.found.box && (g.state.c3played || []).length > 0 && !g.c3.solved },
  { id: 'dontfinish', text: "don't finish it", piano: true, when: g => g.c3.progress >= 8 && !g.c3.solved },
  { id: 'areyou', text: 'are you in there?' },
  { id: 'extremes', text: "if you make it past this carriage, i swear you don't know the extremes i'll go to", after: true },
  { id: 'worry', text: "don't worry, i won't hurt you" },
  { id: 'cords', text: 'it was so quiet once i took out their vocal cords', rare: true },
  { id: 'mirror', text: "don't look at the mirror" },
  { id: 'hush', late: true, text: "hush now, sweetie, it's nearly over" },
  { id: 'please', late: true, text: "please don't make me open it" },
  { id: 'time', text: 'take your time, i have all of it' },
  { id: 'forty', text: 'there were forty passengers. count again' },
  { id: 'neck', text: "my neck doesn't bend that way anymore. it bends every way" },
  { id: 'monster', text: "i'm not a monster. i'm just what's left" },
  { id: 'hungry', text: 'i cried when the last one stopped moving. then i got hungry', rare: true, nearPiano: true },   // Hale's body is in the lounge
  { id: 'c2', text: "i wish you'd stayed in carriage two" },
  { id: 'blink', text: 'you blink a lot. i did too, when i cried. i made the tears stop. i can fix yours' },
  { id: 'behind', late: true, text: 'behind you' },
  // how YOU play: she's been listening (these only come when the game has seen it)
  { id: 'pause', text: g => `you always pause before the ${ORD[pauseAt(g)]} note. so did he`, nearPiano: true, piano: true, when: g => pauseAt(g) > 0 && !g.c3.solved },
  { id: 'missed', text: 'you missed the same note he did', nearPiano: true, piano: true, when: g => (g.state.c3wrong || []).length > 0 && !g.c3.solved },
  { id: 'hidtoo', text: 'he hid in this washroom too', when: (g, wc) => favWc(g) === wc },
  // what she wants: to keep you
  { id: 'keep', text: 'every one of you stays with me. i keep them all' },
  { id: 'stay', text: "stay. it doesn't hurt if you stay" },
  { id: 'lose', late: true, text: "don't make me lose another one" },
  { id: 'left', late: true, text: "the last one left. don't you leave too" },
  { id: 'light', late: true, text: "the light hurts. you're taking me to the light" },
  { id: 'cryfor', late: true, text: "i'll cry for you too. i always do" },
  // ---- after the tune (the lever hunt): her last tries to keep you
  { id: 'leaveme', after: true, text: "don't you leave me now" },
  { id: 'reward', after: true, text: 'you played very nicely, come outside, let me give you a nice reward' },
  { id: 'perfect', after: true, text: g => `you had ${g.state.c3wrong.length ? 'one wrong note' : 'no wrong notes'}, come out for a reward`, when: g => (g.state.c3wrong || []).length < 2 },
  { id: 'tux', after: true, text: 'the little boy in the blue tux was the youngest i ever ate. i feel the worst about him, but it had to be done' },
  { id: 'humming', after: true, text: 'i can hear it humming. i always could' },
  { id: 'alone', after: true, text: "if you pull it, i'll be alone in the dark again" },
  // ---- after the lever: she's lost. Torn out, shoved under hard. Only if you hide on the run to the door; one at most
  { id: 'putback', pull: true, style: 'caps', text: 'PUT IT BACK' },
  { id: 'leaveh', pull: true, style: 'torn', text: "don't leave me h" },
  { id: 'alonenot', pull: true, text: "you'll be the one alone. not me" },
  { id: 'greendoor', pull: true, text: 'the green door is for him. not you' },
  { id: 'handprint', pull: true, style: 'hand', text: '' },
  { id: 'before', text: 'he played it for me before the dark. you play it wrong', nearPiano: true, rare: true, when: g => !g.c3.solved },
];
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
/** The note you keep breaking off before (1-based), if you've done it at least twice; else 0. */
const pauseAt = g => { let best = 0, n = 1; for (const [k, c] of Object.entries(g.state.c3breaks || {})) if (c > n) { n = c; best = +k + 1; } return best; };
/** The washroom you hide in most (at least twice). */
const favWc = g => { let best = null, n = 1; for (const [k, c] of Object.entries(g.state.wcCount || {})) if (c > n) { n = c; best = k; } return best && g.train.washrooms.find(w => 'wc:' + w.id === best); };
const TOLD = "i told you not to look", GOOD = "good. you listen. he didn't.";
const SEEN_KEY = 'lt_herNotesSeen';
const smooth = k => k * k * (3 - 2 * k);
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export class HerNotes {
  /** g: { camera, scene, creature, sfx, state, train, c3, pan(pos), showHer(text), flash(), getHalePos() } */
  constructor(g) {
    this.g = g; this.ev = null; this.count = 0; this.scraps = [];
    const c = document.createElement('canvas'); c.width = 128; c.height = 160;           // her paper: faded lavender, red-brown scrawl, torn edges
    const x = c.getContext('2d');
    x.fillStyle = '#b9a4cc'; x.beginPath(); x.moveTo(4, 6);
    for (let i = 0; i <= 12; i++) x.lineTo(4 + i * 10 + Math.random() * 4, 2 + Math.random() * 7);
    for (let i = 0; i <= 14; i++) x.lineTo(122 + Math.random() * 5, 8 + i * 10.5);
    for (let i = 12; i >= 0; i--) x.lineTo(4 + i * 10 + Math.random() * 4, 152 + Math.random() * 7);
    x.closePath(); x.fill();
    x.strokeStyle = '#5a1810'; x.lineWidth = 2;
    for (let l = 0; l < 6; l++) { x.beginPath(); x.moveTo(16, 34 + l * 20); for (let k = 0; k < 9; k++) x.lineTo(16 + k * 11, 34 + l * 20 + Math.sin(k * 2.3 + l) * 3 + k * 0.4); x.stroke(); }
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.paperMat = new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, alphaTest: 0.5, roughness: 0.85, side: THREE.DoubleSide, emissive: 0x2a2033, emissiveMap: this.tex, emissiveIntensity: 0.6 });
    this.scrapMat = new THREE.MeshStandardMaterial({ color: 0x8a6fa6, roughness: 0.9, side: THREE.DoubleSide });
  }

  get active() { return !!this.ev; }
  get reading() { return this.ev?.phase === 'reading'; }
  get timerUp() { return this.ev?.timerUp > 0; }
  get ajar() { return !!this.ev?.ajar; }
  /** The hide timer stops while she's at your door with a note (she's the one deciding when this ends). */
  get holdTimer() { return false; }                       // your 45 s keep running: the note doesn't buy you time

  // ------------------------------------------------------------ starting
  /** Each frame while you hide in carriage 3. Sometimes, a while after you've shut yourself in, she comes with a note. */
  maybeStart(dt, wc) {
    const { creature, state } = this.g;
    // (the lever's pulled: a torn page every time you hide, each one once. When she's used them all, no more notes: back to her door)
    if (this.ev || (this.g.c3?.pulled && NOTES.every(n => !n.pull || this.used?.has(n.id)))) return;
    const hide = state.wcUses;                                 // a new roll every time you shut yourself in (same washroom or not)
    if (hide !== this.wcSeen) {
      this.wcSeen = hide; this.wait = 3 + Math.random() * 4; this.tried = false;
      this.echo = this.mirrorSeen && Math.random() < 0.35 ? { wc, done: false } : null;   // she may already be in the glass
    }
    if (this.tried || state.trans || (!this.g.c3?.pulled && this.count >= (this.g.c3?.solved ? 8 : 5))) return;   // (3 of her 8 are kept for the lever hunt)
    const coming = creature.state === 'toDoor' && creature.wc === wc;   // she's already on her way to your door: the note can take the place of the visit
    if (!coming && (this.wait -= dt) > 0) return;
    this.tried = true;
    if (!['wander', 'investigate', 'search', 'stalk', 'hunt'].includes(creature.state) && !coming) return;
    if (!creature.root.visible) return;
    if (Math.random() > (this.count ? 0.85 : 0.95)) return;   // in carriage 3, notes are her main way of visiting
    const n = this.pick(wc); if (n) this.start(wc, n);
  }
  pick(wc) {
    let seen = []; try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch {}
    const used = this.used || (this.used = new Set());
    const solved = !!this.g.c3?.solved, pulled = !!this.g.c3?.pulled;
    const pz = this.g.c3?.pianoPos?.z, fits = n => (pulled ? n.pull : !n.pull && (solved ? (n.after || n.late) : !n.after)) && (!n.nearPiano || (!this.g.c3?.haleAway && wc && pz != null && Math.round(wc.inside.z / 15) === Math.round(pz / 15))) && (!n.when || n.when(this.g, wc));
    const ok = NOTES.filter(fits);
    let pool = ok.filter(n => !seen.includes(n.id) && !used.has(n.id));
    if (!pool.length) pool = ok.filter(n => !used.has(n.id));
    if (!pool.length && pulled) return null;                  // (no torn pages left)
    if (!pool.length) pool = ok;
    if (solved) { const A = pool.filter(n => n.after), B = pool.filter(n => !n.after); if (A.length && B.length) pool = Math.random() < 0.75 ? A : B; }   // after the tune: mostly the new ones
    const w = pool.map(n => n.rare ? 0.35 : n.piano ? 3 : 1), tot = w.reduce((a, b) => a + b, 0);
    let r = Math.random() * tot, n = pool[0];
    for (let i = 0; i < pool.length; i++) if ((r -= w[i]) <= 0) { n = pool[i]; break; }
    used.add(n.id);
    seen = [n.id, ...seen.filter(i => i !== n.id)].slice(0, 12);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch {}
    return n;
  }
  /** She already left you a note during this hide: no ordinary knock / rattle on top of it. */
  get visitedThisHide() { return this.noteHide === this.g.state.wcUses; }
  start(wc, note) {
    const { creature } = this.g;
    this.count++; this.noteHide = this.wcSeen = this.g.state.wcUses; this.tried = true;   // one note per hide, however it started
    this.ev = { wc, note, text: typeof note.text === 'function' ? note.text(this.g) : note.text, phase: 'approach', t: 0, papers: [], acts: [] };
    creature.wc = null;
    creature.sendTo(wc.standPos, false, wc.doorPos);
  }

  // ------------------------------------------------------------ the page
  slide(text) {
    const { sfx, scene } = this.g, E = this.ev, wc = E.wc;
    const torn = !!E.note?.pull, style = E.note?.style;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.25), torn ? this.tornMat(style) : this.paperMat);
    m.rotation.x = -Math.PI / 2; m.rotation.z = (Math.random() - 0.5) * 0.8;
    const old = this.floorPages(wc);
    const fy = this.floorY(wc) + 0.003 + old.length * 0.0015;
    const from = wc.doorFace.clone().setY(fy), to = wc.doorFace.clone().addScaledVector(wc.normal, -(torn ? (style === 'caps' ? 0.55 : 0.32) + Math.random() * 0.1 : 0.2 + Math.random() * 0.08)).setY(fy);   // (torn ones: shoved, they skid)
    to.z += (Math.random() - 0.5) * 0.12; from.z = to.z;
    m.position.copy(from); scene.add(m);
    E.papers.push(m);
    // the pages still lying there from before get shoved further in by this one
    const push = old.map(o => ({ mesh: o, from: o.position.clone(), to: o.position.clone().addScaledVector(wc.normal, -(0.1 + Math.random() * 0.05)).add(new THREE.Vector3(0, 0, (Math.random() - 0.5) * 0.08)), spin: (Math.random() - 0.5) * 0.4, r0: o.rotation.z }));
    E.paper = { mesh: m, from, to, t: 0, text, push, style, fast: torn, trail: style === 'hand' && this.g.c3?.goreKit ? { last: from.clone(), y: fy - 0.002 } : null };
    E.slidAt = E.t;
    if (torn) sfx.rip?.(this.g.pan(wc.doorPos), 1);           // she tears it out first, right outside
    sfx.paperSlide(this.g.pan(wc.doorPos), torn ? 0.35 : 0);
  }
  /** The washroom's floor height (its tiles sit a little above the carriage floor). */
  floorY(wc) {
    if (wc.floorY != null) return wc.floorY;
    const p = wc.doorFace.clone().addScaledVector(wc.normal, -0.3).setY(1.2);
    const hit = new THREE.Raycaster(p, new THREE.Vector3(0, -1, 0), 0, 2).intersectObjects(this.g.scene.children, true).find(h => h.object.isMesh && h.object.visible && h.point.y < 0.4);
    return (wc.floorY = hit ? hit.point.y : 0);
  }
  /** Looking down at the page on the floor, close enough to reach it. */
  canPick() {
    const P = this.ev?.paper; if (!P || P.t < 1.4 || this.ev.phase === 'reading') return false;
    const { camera } = this.g, to = P.mesh.position.clone().sub(camera.position);
    if (to.length() > 1.7) return false;
    return camera.getWorldDirection(new THREE.Vector3()).dot(to.normalize()) > 0.82;   // looking down at it
  }
  read() {
    const E = this.ev, P = E.paper;
    this.g.sfx.paper();
    P.mesh.visible = false; E.paper = null;
    E.phase = 'reading'; E.readText = P.text;
    this.g.showHer(P.text, P.style ? P.style : P.fast ? 'ripped' : null);
  }
  /** You put the page down: now it happens. */
  onClosed() {
    const E = this.ev; if (!E || E.phase !== 'reading') return;
    if (E.readText === TOLD || E.readText === GOOD) return this.leave(2);
    E.phase = 'after'; E.t = 0;
    this['fx_' + E.note.id]?.(E);
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    this.updateEcho(dt);
    if (this.deadBulb && this.g.state.hiding !== this.deadBulb.wc && !this.ev) { this.deadBulb.L.mode = this.deadBulb.prev; this.deadBulb = null; }
    if (this.dark && this.g.state.hiding !== this.dark.wc) this.undark();
    const E = this.ev; if (!E) return;
    const { creature, camera } = this.g;
    E.t += dt;
    if (E.paper && E.paper.t < 1.4) {
      const P = E.paper; P.t += dt * (P.fast ? 1.7 : 1);
      P.mesh.position.lerpVectors(P.from, P.to, smooth(Math.min(1, Math.max(0, (P.t - 0.22) / 1.15))));
      if (P.trail) this.bleed(P);
      if (P.push) { const k = smooth(Math.min(1, Math.max(0, (P.t - 0.75) / 0.6))); for (const q of P.push) { q.mesh.position.lerpVectors(q.from, q.to, k); q.mesh.rotation.z = q.r0 + q.spin * k; } }
    }
    if (E.timerUp > 0) E.timerUp -= dt;
    if (E.phase === 'approach') {
      if (creature.state === 'atSpot') { E.phase = 'pause'; E.t = 0; }
      else if (creature.state !== 'toSpot' || E.t > 12) return this.abort();
    } else if (E.phase === 'pause') {
      if (E.t > 1.6) { E.phase = 'slid'; E.t = 0; this.slide(E.text); }
    } else if (E.phase === 'slid') {
      if (E.t - (E.slidAt ?? 0) > 8) this.leave(0);         // you didn't pick it up: she walks off after a few seconds (the page stays)
    }
    for (const a of E.acts) if (!a.done && E.t >= a.t) { a.done = true; a.fn(); }
    E.tick?.(dt, E.t);
    if (E.leaveAt != null && E.t >= E.leaveAt) { E.leaveAt = null; this.release(); }
    if (E.endAt != null && E.t >= E.endAt) this.finish();
    if (E.shake > 0) { const k = Math.min(1, E.shake) * 1.6; E.shake -= dt; this.g.state.yaw += (Math.random() - 0.5) * 0.03 * k; this.g.state.pitch += (Math.random() - 0.5) * 0.025 * k; camera.position.y += (Math.random() - 0.5) * 0.025 * k; }
  }
  at(t, fn) { this.ev.acts.push({ t, fn }); }

  /** After the mirror note: in a later hide, glance at the mirror and she's in it, behind you, for a blink. No note, no sound. */
  updateEcho(dt) {
    const X = this.echo, { state, camera, creature, scene } = this.g;
    if (!X || X.done || this.ev || state.hiding !== X.wc || state.trans) return;
    if (X.on) {
      X.t += dt;
      if (X.t > 0.22) {                                                   // gone: put her back exactly as she was
        X.done = true; X.refl.removeFromParent(); X.refl.dispose?.();
        const S = X.saved; creature.root.position.copy(S.pos); creature.yaw = S.yaw; creature.root.rotation.y = S.yaw;
        creature.state = S.state; creature.target = S.target; creature.root.visible = S.vis;
      }
      return;
    }
    if (creature.busy() || creature.state === 'hunt' || (creature.ceilK || 0) > 0.1) return;
    const M = X.M || (X.M = this.mirrorFor(X.wc)); if (!M) { X.done = true; return; }
    const to = M.pos.clone().sub(camera.position);
    if (to.length() > 2.4 || camera.getWorldDirection(new THREE.Vector3()).dot(to.normalize()) < 0.9) return;
    X.on = true; X.t = 0;
    X.saved = { pos: creature.root.position.clone(), yaw: creature.yaw, state: creature.state, target: creature.target, vis: creature.root.visible };
    const refl = new Reflector(new THREE.ShapeGeometry(new THREE.Shape().absellipse(0, 0, Math.min(0.24, M.rx), Math.min(0.31, M.ry), 0, Math.PI * 2), 32),
      { textureWidth: 512, textureHeight: 640, color: 0x8a8a90, clipBias: 0.003 });
    refl.position.copy(M.pos).addScaledVector(M.n, 0.006); refl.lookAt(M.pos.clone().add(M.n)); scene.add(refl); X.refl = refl;
    const away = camera.position.clone().sub(M.pos).setY(0).normalize();
    creature.scarePose('Loom'); creature.root.visible = true;
    creature.placeFace(camera.position.clone().addScaledVector(away, -0.4), away, 0.72, 0.1);
  }

  // ------------------------------------------------------------ she was there the whole time
  /** You're crouched in a booth. Across the aisle, in the booth facing yours, she is sitting perfectly still, looking at you.
   *  Once per carriage. Keep your eyes off her and, after a while, she gets up and walks away. Stare at her face (the game's
   *  "she can feel you looking" rule) or stand up while she's there, and she has you. */
  get watching() { return !!this.watch && !this.watch.over; }
  /** You stared at her: she gets up and comes for you. */
  feltYou() {
    const { state, camera, creature, sfx } = this.g, W = this.watch; if (!W || W.over) return;
    W.over = true; creature.mixer && (creature.mixer.timeScale = 1);
    creature.state = 'wander'; creature.notice(0.25); state.att = 100; state.lastKnown = camera.position.clone(); state.perceiveT = 0; sfx.sting();
  }
  updateBooth(dt) {
    const { state, camera, creature, c3, sfx } = this.g, p = camera.position, W = this.watch;
    if (W && !W.over) {
      W.t += dt;
      const to = creature.root.position.clone().setY(1.0).sub(p), looking = camera.getWorldDirection(new THREE.Vector3()).dot(to.normalize()) > 0.9;
      if (looking) W.seen += dt;
      if (!state.sneaking || state.hiding) {                               // you got up: she's on you
        W.over = true; creature.mixer && (creature.mixer.timeScale = 1);
        creature.state = 'wander'; creature.notice(0.25); state.att = 100; state.lastKnown = p.clone(); state.perceiveT = 0; sfx.sting();
        return;
      }
      if (W.t > (W.stay ??= 7 + Math.random() * 4)) {                    // she gets up, and goes
        W.over = true; creature.mixer && (creature.mixer.timeScale = 1);
        creature.state = 'wander'; creature.target = new THREE.Vector3(0, 0, p.z + (p.z > -15 ? -8 : 8)); creature.pace = 0.8;
      }
      return;
    }
    if (W || state.desperate || state.hiding || state.under || !state.sneaking || Math.abs(p.x) < 0.55) { this.boothT = 0; return; }
    if (c3.coverAt(p) !== 'booth') { this.boothT = 0; return; }
    this.boothT = (this.boothT || 0) + dt;
    if (this.boothT < 4 || !['wander', 'search'].includes(creature.state)) return;
    if (Math.hypot(creature.pos.x - p.x, creature.pos.z - p.z) < 10 || Math.random() > dt * 0.12) return;
    const seat = new THREE.Vector3(-Math.sign(p.x) * 0.98, 0, p.z);
    if (c3.coverAt(seat) !== 'booth') return;
    const away = seat.clone().sub(p); away.y = 0;
    if (camera.getWorldDirection(new THREE.Vector3()).dot(away.normalize()) > 0.3) return;   // only while you're looking elsewhere
    this.watch = { t: 0, seen: 0, over: false };
    creature.root.position.copy(seat); creature.root.visible = true; creature.ceiling = false; creature.ceilK = 0; creature.root.rotation.z = 0;
    creature.sendTo(seat, false, new THREE.Vector3(p.x, 0, p.z)); creature.state = 'atSpot';
    creature.yaw = Math.atan2(p.x - seat.x, p.z - seat.z); creature.root.rotation.y = creature.yaw;
    creature.play?.('Idle'); if (creature.mixer) creature.mixer.timeScale = 0;   // perfectly still
  }
  /** She walks off (the effect may still be playing). */
  release() {
    const { creature } = this.g;
    creature.forceAnim = null;
    if (['atSpot', 'toSpot', 'lunge'].includes(creature.state)) { creature.state = 'wander'; creature.target = null; creature.root.visible = true; }
  }
  leave(after = 0) { const E = this.ev; E.phase = 'done'; E.leaveAt = E.t + after; E.endAt = Math.max(E.endAt ?? 0, E.t + after + 0.1); }
  finish() {
    const E = this.ev; if (!E) return;
    E.cleanup?.(); this.release();
    if (E.paper) { E.paper.mesh.position.copy(E.paper.to); if (E.paper.push) for (const q of E.paper.push) q.mesh.position.copy(q.to); }   // (never left half under the door)
    for (const m of E.papers) if (!m.visible) m.removeFromParent(); else this.floorPages(E.wc).push(m);
    this.ev = null;
  }
  /** You came out of the washroom: stop whatever was happening at the door (but not her at the piano). */
  leftWashroom() {
    if (this.dark) this.undark();                                       // (the lights come back when you step out)
    const E = this.ev;
    if (E?.trapUntil != null && E.t < E.trapUntil) { this.abort(); this.g.hunt?.(); return; }   // the reward: she was right beside the door
    if (this.ev && !this.ev.keepOnLeave) this.abort(); else if (this.ev) { for (const m of this.ev.papers) m.removeFromParent(); this.ev.paper = null; } }
  /** The carriage reset: stop at once. */
  abort() {
    const E = this.ev; if (!E) return;
    E.cleanup?.(); for (const m of E.papers) m.removeFromParent();
    if (E.paper?.push) for (const q of E.paper.push) q.mesh.position.copy(q.to);
    if (E.wc && E.ajar) E.wc.door.rotation.y = E.wc.baseRot;
    this.release(); this.ev = null;
  }
  reset() {
    if (this.watch && !this.watch.over && this.g.creature.mixer) this.g.creature.mixer.timeScale = 1;
    this.watch = null; this.boothT = 0; this.echo = null; this.mirrorSeen = false;
    if (this.deadBulb) { this.deadBulb.L.mode = this.deadBulb.prev; this.deadBulb = null; }
    this.undark(); if (this.g.state) this.g.state.humBoost = 0;
    this.abort(); this.clearFloor(); this.clearBlood(); this.count = 0; this.used = null; this.wcSeen = null; for (const s of this.scraps) s.removeFromParent(); this.scraps = []; }

  /** Her torn pages (after the lever): ragged, ripped across, smeared. Same shader as her other pages: only the picture differs. */
  tornMat(style) {
    this.tornMats ||= {};
    if (this.tornMats[style || 'ripped']) return this.tornMats[style || 'ripped'];
    const c = document.createElement('canvas'); c.width = 128; c.height = 160;
    const x = c.getContext('2d'), J = (a, b) => a + Math.random() * b;
    x.fillStyle = '#b3a0c4'; x.beginPath(); x.moveTo(6, 10);
    for (let i = 0; i <= 12; i++) x.lineTo(6 + i * 9.5, J(2, 14));
    const right = style === 'torn' ? 82 : 120;                       // torn across: a strip ripped off the side
    for (let i = 0; i <= 15; i++) x.lineTo(right + (style === 'torn' ? J(-14, 28) : J(0, 7)), 10 + i * 9.6);
    for (let i = 12; i >= 0; i--) x.lineTo(6 + i * (right - 6) / 12, J(146, 12));
    x.lineTo(J(0, 8), 120); x.lineTo(J(4, 10), 60);
    x.closePath(); x.fill();
    x.fillStyle = 'rgba(70,30,50,0.25)'; for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse(J(20, 80), J(20, 120), J(6, 14), J(3, 8), J(0, 3), 0, 7); x.fill(); }   // creased, dirty
    if (style === 'hand') this.drawHand(x, 64, 92, 1);
    else {
      x.strokeStyle = '#5a1810'; x.lineWidth = style === 'caps' ? 6 : 2.5;
      const lines = style === 'caps' ? 2 : 4;
      for (let l = 0; l < lines; l++) { x.beginPath(); x.moveTo(14, 40 + l * (style === 'caps' ? 34 : 22)); for (let k = 0; k < 9; k++) x.lineTo(14 + k * (right - 24) / 8, 40 + l * (style === 'caps' ? 34 : 22) + Math.sin(k * 2.7 + l) * (style === 'caps' ? 7 : 3)); x.stroke(); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = this.paperMat.clone(); m.map = t; m.emissiveMap = t;
    return (this.tornMats[style || 'ripped'] = m);
  }
  // ---- after the lever: what she does once you've read her torn page
  /** PUT IT BACK: her whine, rising... three slams on the door, each harder, the last with the scream. Then the coupling groans. */
  fx_putback(E) {
    const { sfx, state } = this.g, wc = E.wc, p = this.panDoor(), L = this.wcLamp(), m0 = L?.mode;
    sfx.whine(true, p, 1.1, 0.2);
    let jolt = 0;
    [[1.3, 0.45], [2.5, 0.7], [3.95, 1.0]].forEach(([t, k]) => this.at(t, () => {
      sfx.bang(k); sfx.knock(0.5 + 0.5 * k, p); jolt = k;
      if (L && L.mode !== 'dead') { L.mode = 'faulty'; this.at(t + 0.35, () => { if (L.mode === 'faulty') L.mode = m0; }); }
      if (k === 1) { state.shake2 = Math.max(state.shake2 || 0, 0.5); }
    }));
    E.tick = (dt) => { jolt = Math.max(0, jolt - dt * 4); wc.door.rotation.y = wc.baseRot - 0.08 * jolt * Math.abs(Math.sin(jolt * 20)); };
    E.cleanup = () => { wc.door.rotation.y = wc.baseRot; if (L) L.mode = m0; };
    this.at(5.2, () => {                                                // ...and in the quiet after, the coupling groans: what you did
      sfx.burst({ freq: 55, gain: 0.7, dur: 1.8 }); sfx.tone?.([92, 68], { gain: 0.12, dur: 2, cutoff: 420, slide: 0.8 });
      this.release();
    });
    E.endAt = 9;
  }
  /** don't leave me h: she tears up the rest of the page, whining... one sob... and walks away, slowly. */
  fx_leaveh(E) {
    const { sfx, creature } = this.g, p = this.panDoor();
    sfx.whine(false, p, 0.9, 0.2);
    [0.5, 1.3, 2.2, 3.0, 3.6].forEach((t, i) => this.at(t, () => sfx.rip(p, 0.5 - i * 0.05)));
    this.at(6.4, () => sfx.sobRec?.('short', p, 1, 0, true));
    this.at(7.6, () => { this.release(); creature.pace = 0.45; });
    E.endAt = 10;
  }
  /** you'll be the one alone: every lamp in your car dies at once, yours last. She walks off, in no hurry. Dark until you leave. */
  fx_alonenot(E) {
    const { sfx, creature, state } = this.g, wc = E.wc, mine = this.wcLamp();
    const car = Math.round(-wc.inside.z / 15);
    const list = this.lamps(L => L !== mine && L.mode !== 'dead' && Math.round(-L.pos.z / 15) === car);
    if (mine) list.push(mine);
    const M = this.mirrorFor(wc), bulbs = M ? M.bulbs : [];
    this.undark();
    this.dark = { wc, list, prev: list.map(L => L.mode), bulbs, b0: bulbs.map(b => b.material.emissiveIntensity) };
    const D = this.dark;
    this.at(0.8, () => { if (this.dark !== D) return; list.forEach(L => { if (L !== mine) L.mode = 'dead'; }); sfx.burst({ freq: 70, gain: 0.6, dur: 0.6 }); sfx.burst({ freq: 300, q: 4, type: 'bandpass', gain: 0.25, dur: 0.08 }); });
    this.at(1.6, () => { if (this.dark !== D) return; if (mine) mine.mode = 'dead'; bulbs.forEach(b => { b.material.emissiveIntensity = 0; }); state.noteDark = 0.9; sfx.burst({ freq: 300, q: 4, type: 'bandpass', gain: 0.18, dur: 0.06 }); });
    this.at(2.6, () => { this.release(); creature.pace = 0.6; });
    E.endAt = 4;
  }
  /** the green door is for him: down the train, the green door goes red for a moment. A breath at your door, like a laugh. */
  fx_greendoor(E) {
    const { sfx } = this.g, p = this.panDoor();
    this.at(1.0, () => { this.g.exitDoor?.(false); sfx.burst({ freq: 120, q: 3, type: 'bandpass', gain: 0.15, dur: 0.3 }); });
    this.at(2.3, () => this.g.exitDoor?.(true));
    this.at(2.8, () => { sfx.breathe?.(p); sfx.breathe?.(p, 0.35); });
    E.cleanup = () => this.g.exitDoor?.(true);
    this.at(4, () => this.release());
    E.endAt = 5;
  }
  /** the handprint: a wet slap on the door. The blood keeps coming under the gap, creeping in towards you. She drags her hand
   *  down the door, and it drips from the top of the frame on your side. */
  fx_handprint(E) {
    const { sfx, c3 } = this.g, wc = E.wc, p = this.panDoor(), K = c3?.goreKit;
    this.at(0.5, () => { sfx.burst({ freq: 700, q: 1.2, type: 'bandpass', gain: 0.55, dur: 0.1 }); sfx.knock(0.35, p); });
    if (K) {
      const y = this.floorY(wc) + 0.001, grp = c3.group, toward = this.g.camera.position;
      const from = wc.doorFace.clone().addScaledVector(wc.normal, -0.05), path = toward.clone().setY(0).sub(from.clone().setY(0)).multiplyScalar(0.7);
      for (let i = 1; i <= 10; i++) this.at(1.2 + i * 0.45, () => {           // it seeps in, slowly, towards your feet
        const q = from.clone().addScaledVector(path, i / 10), n0 = grp.children.length;
        K.pool(q.x + K.rnd(-0.03, 0.03), y, q.z + K.rnd(-0.03, 0.03), K.rnd(0.03, 0.05), K.rnd(0.04, 0.07), 0.0014, Math.atan2(path.x, path.z), true);
        (this.blood ||= []).push(...grp.children.slice(n0));
      });
      for (let i = 0; i < 4; i++) this.at(3 + i * 0.9, () => {               // dripping from the top of the frame, your side
        const q = wc.doorFace.clone().addScaledVector(wc.normal, -K.rnd(0.06, 0.14)), n0 = grp.children.length;
        K.pool(q.x, y, q.z + K.rnd(-0.25, 0.25), 0.008, 0.008, 0.0012, 0, false);
        (this.blood ||= []).push(...grp.children.slice(n0));
        sfx.burst({ freq: 1700, q: 12, type: 'bandpass', gain: 0.12, dur: 0.03, pan: p });
      });
    }
    this.at(2.0, () => sfx.burst({ freq: 900, q: 0.8, type: 'bandpass', gain: 0.18, dur: 1.4, pan: p }));   // her hand dragged down the door
    this.at(6.5, () => this.release());
    E.endAt = 8;
  }
  /** The handprint page leaves a wet smear behind it as it slides in (the same blood as round Hale). */
  bleed(P) {
    const T = P.trail, K = this.g.c3.goreKit, grp = this.g.c3.group, at = P.mesh.position;
    const step = at.distanceTo(T.last); if (step < 0.025) return;
    const dir = at.clone().sub(T.last), rot = Math.atan2(dir.x, dir.z), mid = T.last.clone().lerp(at, 0.5);
    const n0 = grp.children.length;
    K.pool(mid.x + K.rnd(-0.012, 0.012), T.y, mid.z + K.rnd(-0.012, 0.012), K.rnd(0.045, 0.07), step * 0.9, 0.0014, rot, true);   // the smear
    if (Math.random() < 0.6) { const s = K.rnd(-1, 1) > 0 ? 1 : -1; K.pool(mid.x, T.y, mid.z + s * K.rnd(0.05, 0.09), 0.006, 0.006, 0.001, 0, false); }   // a drip beside it
    (this.blood ||= []).push(...grp.children.slice(n0));
    T.last.copy(at);
  }
  clearBlood() { for (const m of this.blood || []) { m.removeFromParent(); m.geometry.dispose(); } this.blood = []; }
  /** A smeared handprint in red paint. */
  drawHand(x, cx, cy, s) {                                              // her hand: fills the page, fingers far too long
    x.save(); x.translate(cx, cy); x.rotate(-0.12); x.scale(s * 0.5, s * 0.5);
    const hand = () => {
      x.beginPath(); x.moveTo(-55, -20); x.quadraticCurveTo(-62, 30, -40, 52); x.quadraticCurveTo(0, 74, 40, 50); x.quadraticCurveTo(60, 28, 52, -26); x.quadraticCurveTo(30, -44, 0, -42); x.quadraticCurveTo(-34, -44, -55, -20); x.fill();
      for (const [fx, fy, w, l, a] of [[-46, -38, 13, 64, -0.62], [-24, -70, 12, 92, -0.2], [0, -80, 12.5, 104, 0], [23, -72, 12, 94, 0.17], [43, -50, 11, 74, 0.42]]) {
        x.save(); x.translate(fx, fy); x.rotate(a); x.beginPath(); x.roundRect(-w / 2, -l, w, l + 18, w / 2); x.fill(); x.restore();
      }
    };
    x.fillStyle = 'rgba(46,4,3,0.5)'; x.save(); x.translate(3, 4); hand(); x.restore();
    x.fillStyle = 'rgba(108,13,8,0.95)'; hand();
    x.fillStyle = 'rgba(90,9,6,0.6)';                                    // dragged down, dripping
    for (const [dx, dy, l] of [[-30, 44, 60], [-14, 52, 80], [2, 50, 56], [18, 48, 76], [33, 40, 46]]) { x.beginPath(); x.roundRect(dx - 3, dy, 6, l, 3); x.fill(); }
    x.restore();
  }
  // ------------------------------------------------------------ helpers
  /** The unread pages lying on a washroom's floor. */
  floorPages(wc) { this.floor ||= new Map(); if (!this.floor.has(wc)) this.floor.set(wc, []); return this.floor.get(wc); }
  /** You go into a washroom: if five or more of her pages were piled on its floor, they've gone (cleared while you were out). */
  enteredWashroom(wc) { const f = this.floorPages(wc); if (f.length >= 5) { for (const m of f) m.removeFromParent(); f.length = 0; } }
  clearFloor() { if (this.floor) for (const f of this.floor.values()) { for (const m of f) m.removeFromParent(); f.length = 0; } }
  panDoor() { return this.g.pan(this.ev.wc.doorPos); }
  lamps(fn) { return this.g.train.lamps.filter(fn); }
  dimLamps(list, dur) { const prev = list.map(L => L.mode); list.forEach(L => { L.mode = 'dead'; }); const back = () => list.forEach((L, i) => { L.mode = prev[i]; }); return back; }
  /** Put her face somewhere for a moment, then back to the door. */
  flashFace(eye, dir, dist, secs, pose = 'Loom', lift = -0.07) {
    const { creature } = this.g, E = this.ev;
    const back = creature.root.position.clone(), yaw = creature.yaw;
    creature.scarePose(pose); creature.placeFace(eye, dir, dist, lift);
    const t0 = E.t;
    const prevTick = E.tick;
    E.tick = (dt, t) => {
      prevTick?.(dt, t);
      if (t - t0 >= secs && E.faceOn) {
        E.faceOn = false; creature.root.position.copy(back); creature.yaw = yaw; creature.root.rotation.y = yaw;
        creature.state = 'atSpot';
      }
    };
    E.faceOn = true;
  }

  // ------------------------------------------------------------ what happens after each note
  fx_face(E) { this.at(0.8, () => { this.g.sfx.nails(2.8, this.panDoor()); this.g.creature.fx?.scratchMarks(E.wc); }); this.at(4.2, () => this.g.sfx.nails(2.2, this.panDoor())); this.leave(7); }
  fx_sweetie(E) {
    const s = this.g.sfx, p = this.panDoor();
    this.at(0.5, () => s.knock(0.35, p)); this.at(0.8, () => s.knock(0.35, p));
    this.at(1.8, () => s.humTune(MEL.slice(0, 6), { pan: p, gap: 0.8 }));
    this.at(4.6, () => this.release());
    this.at(5.5, () => s.humTune(MEL.slice(6), { pan: p * 0.4, gap: 0.9, gain: 0.03 }));
    E.endAt = 10;
  }
  fx_since(E) {
    const wc = E.wc, s = this.g.sfx, st = this.g.state;
    // your washroom goes dark: its own lamp, the lamps just outside (their light comes under the door), the mirror bulbs, the fill light
    const flat = L => Math.hypot(L.pos.x - wc.inside.x, L.pos.z - wc.inside.z);
    const lamps = this.lamps(L => flat(L) < 4.5), prev = lamps.map(L => L.mode);
    const M = this.mirrorFor(wc), bulbs = M ? M.bulbs : [], b0 = bulbs.map(b => b.material.emissiveIntensity);
    let dark = 0, target = 0;
    const back = () => { lamps.forEach((L, i) => { L.mode = prev[i]; }); bulbs.forEach((b, i) => { b.material.emissiveIntensity = b0[i]; }); st.noteDark = 0; };
    E.cleanup = back;
    lamps.forEach(L => { if (L.mode !== 'dead') L.mode = 'faulty'; });   // it stutters...
    s.burst({ freq: 120, q: 3, type: 'bandpass', gain: 0.2, dur: 0.5 });   // (a buzz in the wiring)
    this.at(0.7, () => {                                               // ...and dies
      lamps.forEach(L => { L.mode = 'dead'; }); bulbs.forEach(b => { b.material.emissiveIntensity = 0; }); target = 1;
      s.burst({ freq: 300, q: 4, type: 'bandpass', gain: 0.3, dur: 0.08 });
    });
    this.at(2.4, () => { s.burst({ freq: 70, gain: 0.45, dur: 0.9 }); s.burst({ freq: 1900, q: 6, type: 'bandpass', gain: 0.08, dur: 0.3 }); });   // the relay, far behind the train
    this.at(4, () => this.release());
    this.at(9.2, () => { lamps.forEach((L, i) => { L.mode = prev[i] === 'dead' ? 'dead' : 'faulty'; }); target = 0; });   // it flickers back
    this.at(9.9, () => { back(); E.cleanup = null; });
    E.tick = (dt) => { dark += (target - dark) * Math.min(1, dt * 12); st.noteDark = dark; };
    E.endAt = 10;
  }
  fx_know(E) {
    const played = (this.g.state.c3played || []).slice(-10);
    const seq = played.length ? played : MEL.slice(0, 3).map(k => ({ k, wrong: false }));
    this.playPiano(E, seq.map(n => n.k), { cents: seq.map(n => n.wrong ? 60 : 0), gap: 0.75 });
  }
  fx_like(E) {                                                         // the way Hale played it: three notes, a little wrong
    this.playPiano(E, [MEL[0], MEL[1] + 1, MEL[2] - 1], { cents: [-35, 25, -40], gap: 1.1, gain: 0.14 });
  }
  fx_stopped(E) { const N = Math.max(1, this.g.c3.progress); this.playPiano(E, [MEL[N - 1]], { gap: 1.5, gain: 0.18 }); }
  fx_almost(E) {                                                       // she hums the next one, right outside the door... and stops
    const k = MEL[this.g.c3.progress] ?? MEL[9];
    this.at(1.2, () => this.g.sfx.humTune([k], { pan: this.panDoor(), gap: 1.6, gain: 0.06 }));
    this.leave(4);
  }
  fx_boxknow(E) {                                                      // a real hint, and a horrible one: the box starts on its own
    const { c3, sfx } = this.g, P = c3.musicPos;
    this.at(0.3, () => this.release());
    this.at(2.5, () => { if (P) sfx.musicBox([5, 4], this.g.pan(P)); });
    E.endAt = 7;
  }
  fx_dontfinish(E) {                                                   // she begs. the handle goes down very, very slowly
    const s = this.g.sfx, p = this.panDoor();
    this.at(0.8, () => { s.handle(false, p); this.g.creature.fx?.turnHandle(E.wc, 4.5); });
    this.at(5.6, () => s.handleRelease(p));
    this.leave(6.5);
  }
  fx_areyou(E) {                                                       // she doesn't leave. her feet stay under the door. then, without a sound, she goes
    this.leave(7 + Math.random() * 8);                                 // (15 s at the most: you only have 45)
  }
  fx_extremes(E) {                                                     // the whole train shudders; for a moment the lights are red
    const { sfx } = this.g, rf = document.getElementById('redfilter');
    this.at(0.4, () => { sfx.clank(); sfx.bang(1.0); sfx.burst({ freq: 55, gain: 0.8, dur: 1.4 }); E.shake = 1.2; if (rf) { rf.style.transition = 'opacity .15s'; rf.style.opacity = 0.55; } });
    this.at(1.4, () => { if (rf) { rf.style.transition = 'opacity .8s'; rf.style.opacity = 0; } });
    E.cleanup = () => { if (rf) { rf.style.opacity = 0; rf.style.transition = ''; } };
    this.leave(2.5);
  }
  // ---- after the tune
  fx_leaveme(E) {                                                      // one long, slow scratch, all the way down the door
    const s = this.g.sfx, p = this.panDoor();
    this.at(0.9, () => { s.nails(3.4, p); this.g.creature.fx?.scratchMarks(E.wc); });
    this.at(4.1, () => s.nails(2.8, p * 0.8));
    this.leave(8);
  }
  /** Soft knock... and she steps to the side of the door and waits. Come out in the next 10 s and she's right there. */
  trap(E) {
    const { sfx, creature } = this.g, wc = E.wc, p = this.panDoor();
    this.at(0.6, () => sfx.knock(0.16, p)); this.at(0.95, () => sfx.knock(0.12, p));
    this.at(1.6, () => {
      const n = wc.normal.clone().setY(0).normalize(), side = new THREE.Vector3(-n.z, 0, n.x);
      const spot = wc.doorPos.clone().setY(0).addScaledVector(n, 0.5).addScaledVector(side, Math.random() < 0.5 ? 0.75 : -0.75);
      creature.sendTo(spot, false, wc.doorPos.clone().setY(0));
    });
    E.trapUntil = E.t + 11.6;
    this.leave(11.6);
  }
  fx_reward(E) { this.trap(E); }
  fx_perfect(E) { this.trap(E); }
  fx_tux(E) { this.leave(5 + Math.random() * 3); }                    // nothing. she stays a while
  fx_humming(E) {                                                      // the lever's hum swells, wherever it is... then sinks back
    const st = this.g.state, prev = E.tick;
    E.tick = (dt, t) => { prev?.(dt, t); const k = Math.min(1, Math.max(0, (t - 1) / 2.5)) * Math.min(1, Math.max(0, (9.5 - t) / 2)); st.humBoost = 0.6 * smooth(k); };
    E.cleanup = () => { st.humBoost = 0; };
    this.at(3.5, () => this.release());
    E.endAt = 10;
  }
  fx_alone(E) {                                                        // the lamps around you die one by one, yours last. dark until you leave
    const { sfx, train } = this.g, wc = E.wc, mine = this.wcLamp();
    const flat = L => Math.hypot(L.pos.x - wc.inside.x, L.pos.z - wc.inside.z);
    const list = train.lamps.filter(L => L !== mine && L.mode !== 'dead' && flat(L) < 9).sort((a, b) => flat(a) - flat(b)).slice(0, 6).reverse();   // the nearest few, farthest first
    if (mine) list.push(mine);
    const M = this.mirrorFor(wc), bulbs = M ? M.bulbs : [];
    this.undark();
    this.dark = { wc, list, prev: list.map(L => L.mode), bulbs, b0: bulbs.map(b => b.material.emissiveIntensity) };
    const D = this.dark, st = this.g.state;
    list.forEach((L, i) => this.at(1.0 + i * 1.1, () => {
      if (this.dark !== D) return;
      L.mode = 'dead'; sfx.burst({ freq: 300, q: 4, type: 'bandpass', gain: 0.12 + 0.12 * (i / list.length), dur: 0.07, pan: this.g.pan(L.pos) });
      if (L === mine) { bulbs.forEach(b => { b.material.emissiveIntensity = 0; }); st.noteDark = 0.85; }
    }));
    this.at(2.0, () => this.release());
    E.endAt = 1.0 + list.length * 1.1 + 1;
  }
  undark() {
    const D = this.dark; if (!D) return; this.dark = null;
    D.list.forEach((L, i) => { L.mode = D.prev[i]; }); D.bulbs.forEach((b, i) => { b.material.emissiveIntensity = D.b0[i]; });
    if (this.g.state) this.g.state.noteDark = 0;
  }
  // ---- how you play: she's been listening
  fx_pause(E) {                                                        // the tune as far as you always get... a long silence... one soft wrong note
    const N = pauseAt(this.g), keys = MEL.slice(0, N - 1).slice(-6), times = keys.map((_, j) => j * 0.85);
    const last = times.length ? times[times.length - 1] : 0;
    keys.push(MEL[N - 1] + (MEL[N - 1] > 6 ? -1 : 1)); times.push(last + 4.5);
    this.playPiano(E, keys, { times, gain: 0.16, cents: keys.map((_, j) => (j === keys.length - 1 ? -30 : 0)) });
  }
  fx_missed(E) {                                                       // your wrong note, then the right one, slowly: correcting you. then a sob
    const W = this.g.state.c3wrong[this.g.state.c3wrong.length - 1];
    this.playPiano(E, [W.got, W.want], { times: [0, 2.2], gain: 0.17, cents: [0, 0], after: p => this.g.sfx.sobRec('short', p, 0.8, 0.6) });
  }
  fx_hidtoo(E) {                                                       // the handle, very slowly... then a scratch right beside you
    const s = this.g.sfx, p = this.panDoor(), fx = this.g.creature.fx;
    this.at(0.8, () => { s.handle(false, p); fx?.turnHandle(E.wc, 3.2); });
    this.at(4.2, () => s.handleRelease(p));
    this.at(5.4, () => { s.nails(3.2, p); fx?.scratchMarks(E.wc); });
    this.leave(9);
  }
  // ---- what she wants: to keep you
  fx_keep(E) {                                                         // knocking, from every other washroom in the carriage. dying away, one by one
    const { train, sfx, camera } = this.g;
    const others = train.washrooms.filter(w => w !== E.wc).sort((a, b) => a.doorPos.distanceTo(camera.position) - b.doorPos.distanceTo(camera.position)).slice(0, 5);
    others.forEach((w, i) => {
      const d = w.doorPos.distanceTo(camera.position), v = Math.max(0.08, 0.5 / (1 + d / 6)) * (1 - i * 0.12);
      for (let j = 0; j < 3; j++) this.at(1.0 + i * 0.9 + j * 0.32 + Math.random() * 0.1, () => sfx.knock(v * (1 - j * 0.15), this.g.pan(w.doorPos)));
    });
    this.leave(1.0 + others.length * 0.9 + 2.5);
  }
  fx_stay(E) {                                                         // her breath at the gap, slow and calm; your light grows warm and bright
    const { sfx } = this.g, L = this.wcLamp();
    for (let t = 0.8; t < 10; t += 2.3) this.at(t, () => sfx.breathe(this.panDoor()));
    if (L) {
      const d0 = L.dim ?? 1; let k = 0;
      const prev = E.tick;
      E.tick = (dt, t) => { prev?.(dt, t); k = Math.min(1, Math.max(0, (t - 1) / 3)) * (t < 10 ? 1 : Math.max(0, 1 - (t - 10) / 1.2)); L.dim = d0 * (1 + 0.75 * smooth(k)); };
      E.cleanup = () => { L.dim = d0; };
    }
    this.leave(11.5);
  }
  fx_lose(E) {                                                         // one sob through the door. no knock. and she doesn't go
    this.at(1.0, () => this.g.sfx.sobRec('short', this.panDoor(), 1, 0, true));
    this.leave(11 + Math.random() * 3);
  }
  fx_left(E) {                                                         // she walks away down the carriage... far off, a door closes softly. the lights flicker
    const { creature, camera, sfx, train } = this.g;
    const dir = Math.sign(E.wc.doorPos.z - camera.position.z) || 1;
    const zs = train.washrooms.map(w => w.doorPos.z), z0 = Math.min(...zs), z1 = Math.max(...zs);
    let fz = E.wc.doorPos.z + dir * 11; if (fz < z0 || fz > z1) fz = E.wc.doorPos.z - dir * 11;   // (away from you, but still in the carriage)
    const far = new THREE.Vector3(0, 0, THREE.MathUtils.clamp(fz, z0, z1));
    let gone = null;
    this.at(0.6, () => creature.sendTo(far, false));
    const prev = E.tick;
    E.tick = (dt, t) => {
      prev?.(dt, t);
      if (gone == null && t > 1 && (creature.state === 'atSpot' || t > 11)) {
        gone = t; sfx.burst({ freq: 260, gain: 0.16, dur: 0.35, pan: this.g.pan(far) }); sfx.burst({ freq: 1400, q: 3, type: 'bandpass', gain: 0.05, dur: 0.06, delay: 0.05, pan: this.g.pan(far) });
        const near = train.lamps.filter(L => !L.wc && L.mode !== 'dead' && L.pos.distanceTo(camera.position) < 12);
        const d0 = near.map(L => L.dim ?? 1);
        this.at(t + 0.6, () => near.forEach(L => { L.dim = 0.05; }));
        this.at(t + 0.75, () => near.forEach((L, i) => { L.dim = d0[i]; }));
        E.cleanup = () => near.forEach((L, i) => { L.dim = d0[i]; });
        this.at(t + 1.4, () => this.release()); E.endAt = t + 1.5;
      }
    };
  }
  fx_light(E) {                                                        // your bulb flares, she hisses and pulls back from the door... and it bursts
    const { sfx, creature } = this.g, L = this.wcLamp(), p = this.panDoor();
    const d0 = L?.dim ?? 1;
    if (L) { const prev = E.tick; E.tick = (dt, t) => { prev?.(dt, t); if (t > 0.5 && t < 1.7) L.dim = d0 * (1 + 2.2 * smooth(Math.min(1, (t - 0.5) / 0.6))); }; }
    this.at(1.0, () => {
      sfx.burst({ freq: 3600, q: 0.7, type: 'bandpass', gain: 0.4, dur: 0.85, pan: p }); sfx.burst({ freq: 900, q: 1.2, type: 'bandpass', gain: 0.18, dur: 0.6, pan: p });
      sfx.breathe(p);
      const back = E.wc.standPos.clone().add(E.wc.doorPos.clone().sub(E.wc.inside).setY(0).normalize().multiplyScalar(0.9));
      creature.sendTo(back, false, E.wc.doorPos);
    });
    this.at(1.7, () => {
      sfx.bulbBurst(0);
      if (L) { const prev = L.mode; L.dim = d0; L.mode = 'dead'; this.deadBulb = { L, wc: E.wc, prev }; }
    });
    this.leave(4);
  }
  fx_cryfor(E) {                                                       // crying through the door... and it goes with her, down the carriage, until it stops
    const { sfx, creature } = this.g;
    this.at(0.6, () => sfx.sobRec('long', this.panDoor(), 1, 0, true));
    this.at(3.0, () => this.release());
    [4.0, 6.2, 8.6].forEach((t, i) => this.at(t, () => {
      const d = creature.root.position.distanceTo(this.g.camera.position);
      sfx.sobRec('short', this.g.pan(creature.root.position), Math.max(0.12, (1 - i * 0.28)) / (1 + d / 5), 0, true);
    }));
    E.endAt = 10;
  }
  fx_before(E) {                                                       // the piano plays it by itself, slowly, right... and stops two notes short. then the keys are smashed
    const { sfx, c3, state } = this.g, P = c3.pianoPos;
    this.at(0.4, () => this.release());
    const panP = () => this.g.pan(P);
    MEL.slice(0, 8).forEach((k, j) => this.at(2.0 + j * 1.25, () => { sfx.piano(k, 0.17, panP()); (state.keyAnim ||= {})[k] = 0.3; }));
    this.at(2.0 + 8 * 1.25 + 2.6, () => {
      for (const k of [0, 1, 3, 4, 6, 8, 9, 11, 12]) { sfx.piano(k, 0.22, panP(), (Math.random() - 0.5) * 40); (state.keyAnim ||= {})[k] = 0.5; }
      sfx.burst({ freq: 120, gain: 0.35, dur: 0.6, pan: panP() });
    });
    E.endAt = 2.0 + 8 * 1.25 + 4;
  }
  /** The light in the washroom you're hiding in. */
  wcLamp() { const cam = this.g.camera.position; return this.g.train.lamps.filter(L => L.wc).sort((a, b) => a.pos.distanceTo(cam) - b.pos.distanceTo(cam))[0]; }

  /** She sprints to the piano, sits on the stool and plays (the keys really go down). If you come out and she sees you,
   *  she stops mid-note: her head cracks round, much too far... and she comes for you. */
  playPiano(E, keys, { gap = 0.9, gain = 0.16, cents = [], times = null, after = null } = {}) {
    const when = j => 0.8 + (times ? times[j] : j * gap), endT = (times ? times[keys.length - 1] + gap : keys.length * gap);
    const { creature, c3, sfx, state, camera } = this.g;
    E.keepOnLeave = true;                                                // she's at the piano, not your door: coming out doesn't stop her
    const seat = c3.seatPos, look = c3.keysPos;
    if (!seat) return this.leave(0.5);
    this.at(0.3, () => creature.sendTo(seat, true, look, true));
    let i = 0, t0 = null, turned = null;
    E.tick = (dt, t) => {
      const panP = this.g.pan(seat);
      if (turned != null) {                                              // ...and now she's coming
        if (t - turned > 1.0) {
          creature.forceAnim = null; creature.state = 'wander'; creature.notice(0.15);
          state.att = 100; state.lastKnown = camera.position.clone(); state.perceiveT = 0;
          E.tick = null; E.endAt = t + 0.1;
        }
        return;
      }
      if (t0 == null) {
        if (creature.state === 'atSpot' && creature.spot && creature.spot.distanceTo(seat) < 0.35) {
          t0 = t; creature.root.position.copy(seat); creature.forceAnim = 'Sit';
          creature.yaw = Math.atan2(look.x - seat.x, look.z - seat.z); creature.root.rotation.y = creature.yaw;
        } else if (t > 15) { creature.forceAnim = null; this.release(); E.tick = null; E.endAt = t + 0.1; }
        return;
      }
      const d = Math.hypot(camera.position.x - seat.x, camera.position.z - seat.z);
      if (!state.hiding && !state.under && !state.tableAnim && d < 5.5) {   // you came too close: she stops mid-note
        turned = t; creature.forceAnim = 'SitTurn';
        sfx.boneCrack(d, panP, 12, false); sfx.dropCrack?.(d, panP);
        return;
      }
      while (i < keys.length && t - t0 > when(i)) {
        const k = keys[i], c = cents[i] || 0; i++;
        sfx.piano(k, gain, panP, c);
        state.keyAnim = state.keyAnim || {}; state.keyAnim[k] = 0.3;
      }
      if (i >= keys.length && t - t0 > 0.8 + endT + 1.4) {               // done: she gets up and goes
        after?.(panP);
        creature.forceAnim = null; this.release(); E.tick = null; E.endAt = t + 0.1;
      }
    };
    E.cleanup = () => { if (creature.forceAnim) { creature.forceAnim = null; } };
  }
  fx_worry(E) {
    const s = this.g.sfx, wc = E.wc, p = this.panDoor();
    const fx = this.g.creature.fx;
    this.at(0.6, () => { s.handle(false, p); fx?.turnHandle(wc, 1.3); });            // the handle turns, slowly, all the way down
    this.at(2.3, () => { s.handle(false, p); fx?.turnHandle(wc, 1.6); });            // and again
    E.tick = (dt, t) => { if (t > 0.6 && t < 3.9) wc.door.rotation.y = wc.baseRot - 0.01 * Math.max(0, Math.sin((t - 0.6) * 7)); };   // the door strains on the latch
    this.at(4.0, () => { s.handleRelease(p); wc.door.rotation.y = wc.baseRot; });
    this.leave(5);
  }
  fx_cords(E) {
    const s = this.g.sfx;
    this.at(0.4, () => s.duck(3));
    for (let i = 0; i < 4; i++) this.at(0.75 + i * 0.7, () => s.soloBeat?.(0.9));   // in the silence: only your heart
    this.at(3.8, () => s.creatureStep(1.2, this.panDoor(), 1.4));
    this.at(4.2, () => this.release());
    E.endAt = 4.5;
  }
  fx_mirror(E) {
    const { scene, camera, creature, sfx } = this.g, wc = E.wc;
    this.mirrorSeen = true;
    const M = this.mirrorFor(wc);
    if (!M) { this.slideLater(E, GOOD, 6); return; }
    const refl = new Reflector(new THREE.ShapeGeometry(new THREE.Shape().absellipse(0, 0, Math.min(0.24, M.rx), Math.min(0.31, M.ry), 0, Math.PI * 2), 32),
      { textureWidth: 512, textureHeight: 640, color: 0x8a8a90, clipBias: 0.003 });
    refl.position.copy(M.pos).addScaledVector(M.n, 0.006);
    refl.lookAt(M.pos.clone().add(M.n));
    scene.add(refl);
    const bulbs = M.bulbs, b0 = bulbs.map(b => b.material.emissiveIntensity);
    E.cleanup = () => { refl.removeFromParent(); refl.dispose?.(); bulbs.forEach((b, i) => { b.material.emissiveIntensity = b0[i]; }); };
    const p = this.g.pan(M.pos);
    this.at(3, () => sfx.glassTap(p)); this.at(3.35, () => sfx.glassTap(p)); this.at(6, () => sfx.breathe(p)); this.at(10, () => sfx.glassTap(p, 0));
    let looked = false;
    E.tick = (dt, t) => {
      if (t > 4 && t < 12) bulbs.forEach((b, i) => { b.material.emissiveIntensity = b0[i] * (Math.sin(t * 23 + i * 2) > 0.6 - (t - 4) * 0.1 ? 0.15 : 1); });
      if (looked || t < 1.2) return;
      const to = M.pos.clone().sub(camera.position), dir = camera.getWorldDirection(new THREE.Vector3());
      if (dir.dot(to.normalize()) > 0.86 && camera.position.distanceTo(M.pos) < 2.4) {
        looked = true;
        // what the glass does is never the same twice in a row (remembered across games): she jumps out of it,
        // or she just stares and the bulbs die, or the glass is empty... and she's behind you when you turn round
        let last = ''; try { last = localStorage.getItem('lt_mirrorLast') || ''; } catch {}
        const kinds = ['jump', 'stare', 'behind'].filter(k => k !== last), kind = kinds[Math.floor(Math.random() * kinds.length)];
        try { localStorage.setItem('lt_mirrorLast', kind); } catch {}
        const away = camera.position.clone().sub(M.pos).setY(0).normalize(), t0 = t, cv = this.g.renderer?.domElement;
        const back = () => { creature.scareFace(false); creature.state = 'atSpot'; creature.root.position.copy(wc.standPos); if (cv) cv.style.filter = ''; this.g.state.noteDark = 0; };
        const prevClean = E.cleanup;
        E.cleanup = () => { prevClean?.(); creature.scareFace(false); if (cv) cv.style.filter = ''; this.g.state.noteDark = 0; };
        const inGlass = () => {                                           // her face just over your shoulder, looking at the glass with you
          creature.scarePose('Loom'); creature.root.visible = true;
          creature.placeFace(camera.position.clone().addScaledVector(away, -0.4), away, 0.72, 0.1); creature.scareFace(true);
        };
        if (kind === 'jump') {                                             // a second of her in the glass... then IN YOUR FACE
          inGlass(); sfx.burst({ freq: 180, gain: 0.5, dur: 0.6 }); sfx.breathe(this.g.pan(camera.position));
          let jumped = false;
          E.tick = (dt2, tt) => {
            if (!jumped && tt - t0 > 1.0) {
              jumped = true; const f = camera.getWorldDirection(new THREE.Vector3());
              creature.scarePose('Scare'); creature.scareFace(true); creature.placeFace(camera.position, f, 0.4);
              sfx.jumpscare(); this.g.flash(); E.shake = 1.0; if (cv) cv.style.filter = 'saturate(0.2) contrast(1.3)';
            }
            if (jumped && tt - t0 > 1.75 && creature.state === 'lunge') { back(); this.slideLater(E, TOLD, 1.2); }
          };
        } else if (kind === 'stare') {                                     // she just looks at you. the bulbs go, one by one. dark.
          inGlass(); sfx.breathe(this.g.pan(camera.position));
          const bulbs = M.bulbs, b0 = bulbs.map(b => b.material.emissiveIntensity);
          E.tick = (dt2, tt) => {
            const k = tt - t0;
            bulbs.forEach((b, i) => { b.material.emissiveIntensity = k > 0.8 + i * 0.5 ? 0 : b0[i]; });
            if (k > 0.8 && k < 0.85) sfx.burst({ freq: 3000, q: 8, type: 'bandpass', gain: 0.2, dur: 0.05 });
            this.g.state.noteDark = Math.min(1, Math.max(0, (k - 1.2) / 1.2));
            if (k > 3.4 && creature.state === 'lunge') { back(); bulbs.forEach((b, i) => { b.material.emissiveIntensity = b0[i]; }); sfx.burst({ freq: 70, gain: 0.5, dur: 0.6 }); this.slideLater(E, TOLD, 1.0); E.tick = null; }
          };
        } else {                                                            // the glass is empty. nothing. ...turn round.
          sfx.glassTap(this.g.pan(M.pos));
          const yaw0 = this.g.state.yaw; let fired = false;
          E.tick = (dt2, tt) => {
            if (!fired && Math.abs(Math.atan2(Math.sin(this.g.state.yaw - yaw0), Math.cos(this.g.state.yaw - yaw0))) > 2.2) {
              fired = true; E.firedT = tt; const f = camera.getWorldDirection(new THREE.Vector3());
              creature.scarePose('Scare'); creature.scareFace(true); creature.placeFace(camera.position, f, 0.42);
              sfx.jumpscare(); this.g.flash(); E.shake = 1.0; if (cv) cv.style.filter = 'saturate(0.2) contrast(1.3)';
            }
            if (fired && tt - E.firedT > 0.8 && creature.state === 'lunge') { back(); this.slideLater(E, TOLD, 1.2); E.tick = null; }
            if (!fired && tt - t0 > 9) { fired = true; this.slideLater(E, TOLD, 0.3); E.tick = null; }   // you never turned: the page comes anyway
          };
        }
      } else if (t > 10) { looked = true; this.slideLater(E, GOOD, 0.2); }
    };
  }
  slideLater(E, text, secs) { this.at(E.t + secs, () => { E.phase = 'slid'; this.slide(text); }); }
  /** The oval mirror in this washroom (the carriage's static meshes are merged by material, so find its vertices). */
  mirrorFor(wc) {
    const { scene } = this.g, box = new THREE.Box3(), v = new THREE.Vector3();
    const bulbs = [], pts = [];
    scene.traverse(o => {
      if (!o.isMesh) return;
      const mn = o.material?.name || '';
      if (/mirror/i.test(mn) || /^wcl_mirror/.test(o.name)) {
        const P = o.geometry.attributes.position; o.updateMatrixWorld();
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
          const R = wc.room;
          const cx = (R.minX + R.maxX) / 2;      // the gilt oval hangs centred on the end wall (other mirrored things are elsewhere)
          if (v.y > 1.18 && v.y < 1.82 && Math.abs(v.x - cx) < 0.27 && v.z > R.minZ - 0.4 && v.z < R.maxZ + 0.4) pts.push(v.clone());
        }
      } else if (/bulb/i.test(mn) || /^wcl_bulb/.test(o.name)) bulbs.push(o);
    });
    if (!pts.length) return null;
    // two clusters (one at each end of the room): the oval is the one with the most area
    const zs = pts.map(p => p.z), mid = (Math.min(...zs) + Math.max(...zs)) / 2;
    const A = new THREE.Box3(), B = new THREE.Box3();
    for (const p of pts) (p.z < mid ? A : B).expandByPoint(p);
    const area = b => b.isEmpty() ? 0 : (b.max.x - b.min.x) * (b.max.y - b.min.y);
    box.copy(area(A) >= area(B) ? A : B);
    const pos = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), toIn = wc.inside.clone().sub(pos);
    const n = sz.x < sz.z ? new THREE.Vector3(Math.sign(toIn.x) || 1, 0, 0) : new THREE.Vector3(0, 0, Math.sign(toIn.z) || 1);
    pos.addScaledVector(n, Math.min(sz.x, sz.z) / 2);                 // the glass's front face
    const mine = bulbs.filter(b => b.getWorldPosition(v).distanceTo(pos) < 0.8 || /^Carriage/.test(b.name));
    const mats = [...new Set(mine.map(b => b.material))].map(m => ({ material: m }));
    return { pos, n, bulbs: mats, rx: Math.max(sz.x, sz.z) / 2, ry: sz.y / 2 };
  }
  fx_hush(E) {
    const s = this.g.sfx, wc = E.wc, p = this.panDoor();
    const lull = [9, 5, 2, 4, 5, 2, 9, 5, 2, 1, 2];
    this.at(0.6, () => s.humTune(lull, { pan: p, gap: 1.0, gain: 0.04, octave: -1 }));
    const near = this.lamps(L => !L.wc && L.pos.distanceTo(wc.doorPos.clone().setY(L.pos.y)) < 3);
    this.at(3, () => { const back = this.dimLamps(near); E.cleanup = back; });   // she sits against the door: the light under it goes
    this.at(12, () => { E.cleanup?.(); E.cleanup = null; });
    this.leave(12.5);
  }
  fx_please(E) {
    const s = this.g.sfx, wc = E.wc, p = this.panDoor();
    [[0.8, 0.45], [2.3, 0.8], [3.8, 1.3]].forEach(([t, v], i) => this.at(t, () => {
      s.knock(v, p); E.push = { t: E.t, v }; this.g.creature.fx?.knock(wc, v);
      if (i === 2) { s.burst({ freq: 2200, q: 3, type: 'bandpass', gain: 0.5, dur: 0.18, pan: p }); s.burst({ freq: 900, q: 2, type: 'bandpass', gain: 0.4, dur: 0.25, delay: 0.04, pan: p }); E.shake = 0.25; }
    }));
    this.leave(5.5);
  }
  fx_time(E) {
    const s = this.g.sfx;
    E.timerUp = 14; s.ding?.();
    this.at(1.5, () => this.release());
    E.endAt = 14.2;
  }
  /** You shut the door on her hand: she pulls it back, and goes. */
  closeAjar() {
    const E = this.ev; if (!E?.ajar) return;
    E.ajar = false; E.wc.door.rotation.y = E.wc.baseRot; this.g.sfx.doorClose(); this.g.sfx.knock(0.6, this.panDoor());
    if (E.hand) E.retract = E.t;
    this.at(E.t + 0.5, () => this.release());
    E.endAt = E.t + 0.8;
  }
  fx_forty(E) {
    const s = this.g.sfx, p = this.panDoor(), tally = this.g.creature.fx?.startTally(E.wc);   // cut into a clear patch of the door
    for (let i = 0; i < 40; i++) this.at(0.8 + i * 0.24, () => { s.scratch(0.11, p); tally?.add(); });
    this.at(0.8 + 40 * 0.24 + 2.2, () => { s.scratch(0.11, p); tally?.add(); });          // ...and one more
    this.leave(0.8 + 40 * 0.24 + 3.5);
  }
  fx_neck(E) {
    const s = this.g.sfx, p = this.panDoor();
    this.at(0.6, () => s.boneCrack(0.6, p, 7, false)); this.at(1.9, () => s.boneCrack(0.6, p, 10, false)); this.at(3.1, () => s.boneCrack(0.5, p, 5, false));
    this.at(4, () => { this.release(); this.g.creature.bridgeT = 4; });
    for (let i = 0; i < 10; i++) this.at(4.1 + i * 0.16, () => s.creatureStep(1.5 + i * 0.5, p * (1 - i / 10), 0.7));
    E.endAt = 6;
  }
  fx_monster(E) {
    const { creature, sfx } = this.g, wc = E.wc;
    const away = new THREE.Vector3(0, 0, wc.standPos.z + (wc.standPos.z > -15 ? -6 : 6));   // off down the aisle...
    let phase = 'away';
    this.at(0.4, () => creature.sendTo(away, false, null));
    E.tick = (dt, t) => {
      if (phase === 'away' && creature.state === 'atSpot' && creature.spot?.distanceTo(away) < 0.3) {
        phase = 'pause'; E.turnT = t;
      } else if (phase === 'pause' && t - E.turnT > 0.5) {               // ...then she turns and sprints straight back
        phase = 'back'; creature.sendTo(wc.standPos, true, wc.doorPos, true);
      } else if (phase === 'back' && creature.state === 'atSpot' && creature.spot?.distanceTo(wc.standPos) < 0.3) {
        phase = 'bang'; E.bangT = t;
        sfx.knock(1.5, this.panDoor()); creature.fx?.knock(wc, 1.5);     // BANG
      } else if (phase === 'bang' && t - E.bangT > 1.2) {
        phase = 'done'; this.release(); E.endAt = t + 0.1;               // and walks off
      }
      if (t > 20 && phase !== 'done') { phase = 'done'; this.release(); E.endAt = t + 0.1; }
    };
  }
  fx_hungry(E) {
    const s = this.g.sfx, { creature } = this.g, H = this.g.getHalePos();
    const spot = new THREE.Vector3(H.x + 0.45, 0, H.z - 0.2);
    this.at(0.3, () => creature.sendTo(spot, false, H));           // she goes back to him
    let eating = false;
    E.tick = (dt, t) => {
      if (!eating && creature.state === 'atSpot' && creature.spot?.distanceTo(spot) < 0.3) { eating = true; E.eatT = t; s.chew(7, this.g.pan(H)); this.g.maimHale?.(); }   // when you come out, part of him is gone
      if (eating && t - E.eatT > 7.5) { E.tick = null; this.release(); E.endAt = t + 0.1; }
      if (!eating && t > 25) { E.tick = null; this.release(); E.endAt = t + 0.1; }
    };
  }
  fx_c2(E) {
    const { sfx, camera } = this.g;
    this.at(0.5, () => { sfx.clank(); sfx.bang(1.2); sfx.railScreech?.(); E.shake = 0.9; });
    const far = this.lamps(L => !L.wc && L.pos.distanceTo(camera.position) > 16);
    this.at(1.2, () => { const back = this.dimLamps(far); E.cleanup = back; });
    this.at(2.5, () => this.release());
    this.at(25, () => { E.cleanup?.(); E.cleanup = null; });
    E.endAt = 25.2;
  }
  fx_blink(E) {
    const fade = document.getElementById('fade'), { camera, sfx } = this.g, wc = E.wc;
    const blink = (on) => { fade.style.transition = 'none'; fade.style.opacity = on ? 1 : 0; };
    E.cleanup = () => { blink(false); fade.style.transition = ''; };
    this.at(1.0, () => blink(true)); this.at(1.14, () => blink(false));
    this.at(2.0, () => blink(true));
    this.at(2.16, () => {
      blink(false);
      const gap = wc.doorFace.clone().addScaledVector(wc.normal, 0.06).setY(0.12), d = gap.clone().sub(camera.position);
      this.flashFace(camera.position, d.clone().normalize(), d.length(), 0.09, 'Loom', 0);
      sfx.burst({ freq: 2600, q: 3, type: 'bandpass', gain: 0.25, dur: 0.12 });
    });
    this.at(2.5, () => { fade.style.transition = ''; });
    this.leave(3.5);
  }
  fx_behind(E) {
    const { state, creature, camera, sfx } = this.g;
    const yaw0 = state.yaw; let turned = false;
    E.tick = (dt, t) => {
      if (E.done20) return;
      const d = Math.abs(angDiff(state.yaw, yaw0));
      if (!turned && d > 2.3) turned = true;                  // you looked behind you: nothing
      if (turned && d < 0.6) {                                // ...and turned back
        E.done20 = true;
        const f = camera.getWorldDirection(new THREE.Vector3());
        creature.scarePose('Scare'); creature.placeFace(camera.position, f, 0.42); creature.scareFace(true);
        sfx.jumpscare(); this.g.flash(); E.shake = 1.1;
        const cv = this.g.renderer?.domElement; if (cv) cv.style.filter = 'saturate(0.16) contrast(1.35)';   // the world drains of colour...
        E.cleanup = () => { creature.scareFace(false); if (cv) cv.style.filter = ''; };
        const t0 = t;
        E.tick = (dt2, tt) => {
          if (tt - t0 > 0.9 && creature.state === 'lunge') { creature.state = 'atSpot'; creature.scareFace(false); creature.root.position.copy(E.wc.standPos); this.release(); }
          if (tt - t0 > 1.4) { E.cleanup?.(); E.cleanup = null; E.endAt = tt + 0.1; }
        };
      }
      if (t > 12) { E.done20 = true; this.leave(0); }
    };
  }
}
