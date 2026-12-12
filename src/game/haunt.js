// Carriage 3: the lounge rearranges itself every time you turn away. Small things, and only ever out of view:
// a dining chair turned to face the washroom you hid in, a chair pulled out, an armchair turned to the wall,
// the piano stool pushed back, a key held down, a painting hanging crooked, the candle out, Hale's head turned
// towards you. Things also go back the way they were (also only out of view).
// And, rarely (at most once a life, late in the carriage): you come out of hiding and Hale is sat at the piano.
import * as THREE from 'three';

const _frustum = new THREE.Frustum(), _m = new THREE.Matrix4(), _sph = new THREE.Sphere(), _v = new THREE.Vector3();
const R = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

export class Haunt {
  constructor(g) { this.g = g; this.changes = []; this.orig = new Map(); this.reset(); }

  /** New life: everything back where it was. */
  reset() {
    for (const c of this.changes || []) c.undo();                  // (paintings straightened, the candle lit again ...)
    for (const [o, t] of this.orig) { o.position.copy(t.p); o.rotation.copy(t.r); }
    this.orig.clear();
    const c3 = this.g.c3;
    if (c3) { c3.candleOut = false; if (this.heldKey != null) c3.pianoKeys?.[this.heldKey]?.rotation.set(0, 0, 0); }
    this.heldKey = null; this.changes = []; this.t = 0; this.ref = null; this.lastT = -9;
    this.haleLook = null; this.g.haleBody?.()?.atPiano?.(null); if (this.g.haleBody?.()) this.g.haleBody().lookAt = null;
    this.pianoHale = null; this.pianoDone = false;
  }

  /** Can the player see this point (with a margin of radius r)? Also counts as seen if it's within 2.5 m. */
  seen(p, r = 0.7) {
    const cam = this.g.camera;
    if (cam.position.distanceTo(p) < 2.5) return true;
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _frustum.setFromProjectionMatrix(_m);
    return _frustum.intersectsSphere(_sph.set(p, r));
  }

  /** Turn an object about its own middle (in its parent's space), remembering how it was. */
  turn(o, ang, slide = null) {
    if (!this.orig.has(o)) this.orig.set(o, { p: o.position.clone(), r: o.rotation.clone() });
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    o.parent.worldToLocal(c);
    const d = o.position.clone().sub(c).applyAxisAngle(new THREE.Vector3(0, 1, 0), ang);
    o.position.copy(c.add(d)); o.rotation.y += ang;
    if (slide) o.position.add(slide);
  }
  restore(o) { const t = this.orig.get(o); if (t) { o.position.copy(t.p); o.rotation.copy(t.r); } }
  centre(o) { return new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()); }

  /** Every change the lounge could make right now (only things you can't see). */
  candidates() {
    const g = this.g, c3 = g.c3, p = g.camera.position, out = [];
    const near = q => q.distanceTo(p) < 20;                     // things you're likely to come across again soon
    const busy = new Set(this.changes.map(c => c.key));
    const free = (key, q) => !busy.has(key) && near(q) && !this.seen(q);
    // a dining chair turned to face the washroom you last hid in (or you)
    const wc = g.lastWc();
    for (const [i, ch] of (c3.diningChairs || []).entries()) {
      const q = this.centre(ch);
      if (!free('chair' + i, q)) continue;
      const to = wc ? wc.doorPos : p;
      const want = Math.atan2(to.x - q.x, to.z - q.z);           // a chair faces along its own +X (towards the table)
      const have = Math.atan2(Math.cos(ch.rotation.y), -Math.sin(ch.rotation.y));
      const full = Math.atan2(Math.sin(want - have), Math.cos(want - have));
      const ang = Math.sign(full) * Math.min(Math.abs(full), R(0.35, 0.6));   // a little way round towards it, not all the way
      out.push({ key: 'chair' + i, w: 3, apply: () => this.turn(ch, ang), undo: () => this.restore(ch), at: q });
      out.push({ key: 'chair' + i, w: 1.5, apply: () => this.turn(ch, R(0.15, 0.3) * (Math.random() < 0.5 ? -1 : 1), new THREE.Vector3(Math.sign(ch.position.x) * R(0.07, 0.12), 0, 0)), undo: () => this.restore(ch), at: q });   // pulled out, as if someone sat down
    }
    for (const [i, a] of (c3.armchairs || []).entries()) {
      if (!a) continue;
      const q = this.centre(a);
      if (free('arm' + i, q)) out.push({ key: 'arm' + i, w: 1, apply: () => this.turn(a, R(0.3, 0.55) * (Math.random() < 0.5 ? -1 : 1)), undo: () => this.restore(a), at: q });   // turned to the wall
    }
    if (c3.pianoStool) {
      const q = this.centre(c3.pianoStool);
      if (free('stool', q) && !g.pianoBusy()) out.push({ key: 'stool', w: 1, apply: () => this.turn(c3.pianoStool, R(0.3, 0.5) * (Math.random() < 0.5 ? -1 : 1)), undo: () => this.restore(c3.pianoStool), at: q });
      if (free('key', q) && !g.pianoBusy() && c3.pianoKeys?.length) {
        const k = Math.floor(Math.random() * c3.pianoKeys.length);
        out.push({ key: 'key', w: 1, apply: () => { this.heldKey = k; }, undo: () => { c3.pianoKeys[k]?.rotation.set(0, 0, 0); this.heldKey = null; }, at: q });
      }
    }
    for (const [i, P] of (c3.paintings || []).entries()) {
      if (P.kind === 'lounge') continue;                            // that one has its own ways
      if (!free('paint' + i, P.pos)) continue;
      const a = R(0.05, 0.1) * (Math.random() < 0.5 ? -1 : 1);
      out.push({ key: 'paint' + i, w: 0.4, apply: () => { P.frame.rotation.z = a; P.face.rotation.z = a; }, undo: () => { P.frame.rotation.z = 0; P.face.rotation.z = 0; }, at: P.pos });
    }
    if (c3.flamePivot) {
      const q = c3.candleLight.getWorldPosition(new THREE.Vector3());
      if (free('candle', q) && !this.seen(q, 3)) out.push({ key: 'candle', w: 1.2, apply: () => { c3.candleOut = true; }, undo: () => { c3.candleOut = false; }, at: q });
    }
    const hb = g.haleBody();
    if (hb && c3.flipped && !g.holding() && !hb.piano) {
      const q = hb.head.getWorldPosition(new THREE.Vector3());
      if (free('hale', q)) out.push({ key: 'hale', w: 2, apply: () => { this.haleLook = true; hb.lookAt = p.clone(); }, undo: () => { this.haleLook = false; hb.lookAt = null; }, at: q });
    }
    return out;
  }

  /** Change one unseen thing right now (Hale's case: time stopped for you, not for her). */
  changeNow() {
    let all = this.candidates().filter(c => c.key !== 'hale' || (!this.pianoHale && Math.random() < 0.03));
    if (!all.length) return false;
    const c = all[Math.floor(Math.random() * all.length)];
    c.apply(); this.changes.push(c); return true;
  }

  update(dt) {
    const g = this.g, c3 = g.c3;
    if (!c3 || g.paused()) return;
    this.t += dt;
    if (this.heldKey != null && !g.keyMoving(this.heldKey)) c3.pianoKeys[this.heldKey]?.rotation.set(0, 0, -0.07);
    // Hale's turned head follows where you are... but only ever moves while he's out of view
    const hb = g.haleBody();
    if (this.haleLook && hb?.lookAt && !hb.piano && !this.seen(hb.head.getWorldPosition(_v), 0.5)) hb.lookAt.copy(g.camera.position);
    this.updatePianoHale(dt);
    // every time you turn away (more than ~100° from where you were looking), one small thing changes behind you
    const f = g.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    if (!this.ref) { this.ref = f.clone(); this.refPos = g.camera.position.clone(); return; }
    if (f.dot(this.ref) > -0.17 || this.t - this.lastT < 1.5) return;
    this.lastT = this.t; this.step(); this.ref.copy(f); this.refPos.copy(g.camera.position);
  }

  /** Was this point in front of you, where you were looking before you turned away? (Those changes get noticed.) */
  wasWatched(q) { const d = _v.copy(q).sub(this.refPos).setY(0); return d.lengthSq() > 0.01 && d.normalize().dot(this.ref) > 0.7; }
  step() {
    const n = this.changes.length;
    if (n >= 8 || (n >= 3 && Math.random() < 0.2)) {                // sometimes it puts something back instead
      const ok = this.changes.map((c, i) => i).filter(i => !this.seen(this.changes[i].at));
      const pref = ok.filter(i => this.wasWatched(this.changes[i].at)), pool = pref.length ? pref : ok;
      if (pool.length) { const i = pick(pool); this.changes[i].undo(); this.changes.splice(i, 1); return; }
    }
    let all = this.candidates().filter(c => c.key !== 'hale' || !this.pianoHale);
    const hale = all.filter(c => c.key === 'hale'); all = all.filter(c => c.key !== 'hale');
    if (hale.length && Math.random() < 0.03) all = hale;              // Hale's head: very rarely
    const front = all.filter(c => this.wasWatched(c.at)); if (front.length) all = front;
    if (!all.length) return;
    let r = Math.random() * all.reduce((s, c) => s + c.w, 0), c = all[0];
    for (const x of all) if ((r -= x.w) <= 0) { c = x; break; }
    c.apply(); this.changes.push(c);
  }

  // ---------------------------------------------------------------- Hale at the piano (rare)
  /** Coming out of hiding (a washroom, from under the table): maybe Hale is sat at the piano. */
  cameOut(force = false) {
    const g = this.g, c3 = g.c3, hb = g.haleBody();
    if (this.pianoDone || this.pianoHale || !hb || !c3.flipped || !c3.noteTaken || g.holding() || g.pianoBusy()) return;
    if (!force && (!g.late() || this.g.herBusy())) return;                      // only late in the carriage
    // rare: 4% each time you come out of hiding, and rarer still each time you've ever seen it (once a life at most)
    let seenN = 0; try { seenN = +localStorage.getItem('lt_halePiano') || 0; } catch { /* fine */ }
    if (!force && Math.random() > 0.04 / (1 + 2 * seenN)) return;
    const q = this.centre(c3.pianoStool || c3.piano);
    const seat = c3.seatPos.clone(), keys = c3.keysPos;
    const out = new THREE.Vector3(seat.x - keys.x, 0, seat.z - keys.z).normalize();   // away from the piano
    const hips = seat.clone().addScaledVector(out, 0.06); hips.y = 0.64;
    if (!force && this.seen(hips, 0.9) && g.camera.position.distanceTo(hips) < 4) return;   // never pops in in front of you
    this.pianoDone = true;
    if (!force) try { localStorage.setItem('lt_halePiano', String(seenN + 1)); } catch { /* fine */ }
    if (this.orig.has(c3.pianoStool)) this.restore(c3.pianoStool);   // he sits on it where it belongs
    this.changes = this.changes.filter(c => c.key !== 'stool' && c.key !== 'key' && c.key !== 'hale');
    if (this.heldKey != null) { c3.pianoKeys[this.heldKey]?.rotation.set(0, 0, 0); this.heldKey = null; }
    hb.lookAt = null; this.haleLook = false;
    hb.atPiano(hips, Math.atan2(keys.x - seat.x, keys.z - seat.z));
    g.haleMoved(true);
    this.pianoHale = { t: 0, seenT: 0, unseenT: 0, slipped: false, q };
  }

  updatePianoHale(dt) {
    const H = this.pianoHale, g = this.g; if (!H) return;
    const hb = g.haleBody(), at = hb.head.getWorldPosition(_v.set(0, 0, 0));
    H.t += dt;
    const vis = this.seen(at, 0.6), d = g.camera.position.distanceTo(at);
    if (vis) { H.seenT += dt; H.unseenT = 0; } else H.unseenT += dt;
    // walk right up to him: his hand slips on the keys (one low, soft note). Nothing else happens.
    if (!H.slipped && d < 2.0 && H.seenT > 0.5) { H.slipped = true; g.slip(); }
    // once you've seen him, look away (and keep away from him)... and hope. Each time, about one in two he's back where
    // he was; otherwise he's still sat there, and his head has turned towards where you were standing.
    if (vis) H.rolled = false;
    if (H.seenT > 1.2 && H.unseenT > 1.5 && d > 2.6 && !H.rolled) {
      H.rolled = true;
      if (Math.random() < 0.5 && H.t < 240) { hb.lookAt = g.camera.position.clone(); return; }
      hb.lookAt = null; hb.atPiano(null); g.haleMoved(false); this.pianoHale = null;
    } else if (H.t > 300 && !vis) { hb.lookAt = null; hb.atPiano(null); g.haleMoved(false); this.pianoHale = null; }
  }
}
