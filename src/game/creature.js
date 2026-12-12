// strands: sway in a vertex shader, more toward their tips (lower = freer)
const SWAY = { time: { value: 0 } };
function swayStrands(m) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uSway = SWAY.time;
    sh.vertexShader = 'uniform float uSway;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float free = clamp((1.9 - position.y) / 1.6, 0.0, 1.0);     // glTF is Y-up: lower = freer
      transformed.x += sin(uSway * 1.7 + position.y * 4.0 + position.z * 9.0) * 0.035 * free;
      transformed.z += cos(uSway * 1.3 + position.y * 3.0 + position.x * 7.0) * 0.03 * free;`);
  };
  m.needsUpdate = true;
}

// THE MOURNER — behaviour. The model and its animations come from creature.glb.
//
// Learnable rules (what the player can figure out):
//   * It only HUNTS when your attention bar is full. Below that it wanders, then
//     investigates noises, then stalks at a distance — each stage has warnings
//     (lamps stutter near it, footsteps, heartbeat).
//   * It is faster than your walk, slower than your sprint.
//   * It stoops to fit through doorways — slower there.
//   * If it SEES you hide it comes to the door. Otherwise it usually doesn't know.
import * as THREE from 'three';

const SPEED = { wander: 1.0, jog: 2.6, investigate: 1.4, stalk: 1.8, hunt: 3.35, toDoorSaw: 3.0, toDoor: 1.3, leave: 1.3 };

const _lv = new THREE.Vector3();
const yawNow = c => c.root.rotation.y;
export class Creature {
  constructor(scene, sfx) {
    this.scene = scene;
    this.sfx = sfx;
    this.root = new THREE.Group();
    this.root.name = 'MournerRoot';
    scene.add(this.root);
    this.mixer = null;
    this.actions = {};
    this.current = null;
    this.state = 'wander';
    this.yaw = 0;
    this.stepAcc = 0;
    this.squash = 1; this.narrow = 1;
  }

  setModel(gltf) {
    if (this.model) this.root.remove(this.model);
    this.model = gltf.scene;
    this.model.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.frustumCulled = false;
      for (const m of [].concat(o.material)) if (m.name === 'MournerThread') swayStrands(m);   // loose threads drift on their own
    });
    this.scareMats = [];
    this.model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (/^MournerScare/.test(m.name)) this.scareMats.push(m); });
    this.scareFace(false);
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const clip of gltf.animations) this.actions[clip.name] = this.mixer.clipAction(clip);
    const cur = this.current; this.current = null;
    this.play(cur || 'Idle');
  }

  /** The face for one jump scare: blood running from her eyes, a grin torn through the stitches. Hidden otherwise. */
  scareFace(on) { for (const m of this.scareMats || []) { m.visible = on; if (m.name === 'MournerScareBlood') { m.emissive?.set(0xb00000); m.emissiveIntensity = 1.4; m.color?.set(0x8a0000); m.roughness = 0.08; } } }

  get pos() { return this.root.position; }
  get forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  reset(z) {
    this.scareFace?.(false); this.forceAnim = null;
    this.root.position.set(0, 0, z);
    this.ceiling = false; this.ceilK = 0; this.root.rotation.z = 0; this.setNeck(1);
    this.state = 'wander'; this.target = null; this.pause = 1; this.timer = 0; this.wc = null;
    this.look = 0; this.glance = 4; this.pace = 1; this.yaw = Math.PI; this.root.rotation.y = this.yaw;
    this.root.visible = true;
  }

  play(name, timeScale = 1) {
    const a = this.actions[name];
    if (!a) return;
    a.timeScale = timeScale;
    if (this.current === name) return;
    const prev = this.actions[this.current];
    a.reset().setEffectiveWeight(1).fadeIn(0.3).play();
    if (prev) prev.fadeOut(0.3);
    this.current = name;
  }

  busy() { return ['outside', 'notice', 'stunned', 'toDoor', 'rattle', 'force', 'linger', 'leave', 'away', 'lunge', 'toSpot', 'atSpot'].includes(this.state); }

  /** Walk (or jog) the open paths to a spot, then stand there (state 'atSpot'). Used when she checks under the table. */
  sendTo(spot, jog = false, look = null, sprint = false) { this.state = 'toSpot'; this.spot = spot.clone(); this.spotJog = jog; this.spotSprint = sprint; this.spotLook = look; this.target = null; }

  /** Called by the game when the attention stage changes (ignored while busy at a door). */
  setMode(mode, noiseZ) {
    if (this.busy()) return;
    if (this.state === 'search' && mode !== 'hunt') return;    // once she's searching a spot she finishes it (only a hunt cuts it short)
    if (mode === 'investigate') this.noiseZ = noiseZ;
    if (mode !== this.state) { this.state = mode; this.target = null; this.pause = 0; }
  }

  /** An alert: she caught a glimpse of you (jog) or heard something (walk). She goes to where you WERE, not where you
   *  are, searches there for 10-15 s (a few spots, a look into the nearest seat bay or booth), then gives up. */
  searchAt(spot, jog) {
    if (this.busy() || ['hunt', 'stalk', 'investigate', 'search'].includes(this.state)) return false;
    const c = Math.round(spot.z / 15) * 15, k = THREE.MathUtils.clamp(Math.round((spot.z - c) / 1.9), -2, 2);
    const pts = [new THREE.Vector3(0, 0, spot.z + (Math.random() - 0.5) * 3),
                 new THREE.Vector3((Math.random() < 0.5 ? -1 : 1) * 0.95, 0, c + k * 1.9),     // a look into the nearest bay / booth
                 new THREE.Vector3(0, 0, spot.z + (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 2))];
    if (Math.random() < 0.4) pts.pop();
    if (this.fixTarget) for (const q of pts) this.fixTarget(q);
    this.search = { spot: this.fixTarget ? this.fixTarget(new THREE.Vector3(0, 0, spot.z)) : new THREE.Vector3(0, 0, spot.z), jog, phase: 'go', pts, i: 0, wait: 0, t: 0, dur: 10 + Math.random() * 5 };
    this.state = 'search'; this.target = null; this.pause = 0; this.look = 0;
    return true;
  }

  /** Waiting behind the door at the back of the train (between carriages). */
  hold(z) { this.root.position.set(0, 0, z); this.root.visible = false; this.state = 'outside'; this.target = null; this.wc = null; }

  /** Bursts through the rear door and starts searching where it last heard you. */
  breakIn(z, noiseZ) {
    this.root.position.set(0, 0, z); this.root.visible = true;
    this.yaw = Math.PI; this.root.rotation.y = this.yaw;
    this.state = 'investigate'; this.noiseZ = noiseZ; this.target = null;
  }

  /** It has spotted you: a split-second freeze (your warning), then it charges. */
  notice(secs) { if (this.state === 'hunt' || this.busy()) return; this.state = 'notice'; this.timer = secs; this.target = null; }

  /** The override's light surge: it recoils, then comes for you. */
  stun(secs) { this.state = 'stunned'; this.timer = secs; this.target = null; this.wc = null; }

  goToDoor(wc, saw) {
    this.state = 'toDoor'; this.wc = wc; this.saw = saw; this.target = null;
  }

  /** Arrived at the washroom door. What she does there is random: polite knocks, slow scratching, or
   *  (as often as forceChance allows) a violent break-in. Only the break-in ends in forcing the door. */
  startVisit(g) {
    // back for a second look: she's suspicious now, so a break-in is much more likely
    const r = Math.random(), fc = this.suspicious ? Math.max(0.55, g.forceChance()) : g.forceChance();
    this.suspicious = false;
    let kind = r < fc ? 'violent' : Math.random() < 0.5 ? 'polite' : 'scratch';
    if (kind !== 'violent' && kind === this.lastVisit && Math.random() < 0.7) kind = kind === 'polite' ? 'scratch' : 'polite';
    this.lastVisit = kind; this.visitId = (this.visitId || 0) + 1;
    this.after = kind === 'violent' ? 'force' : r < fc + g.lingerChance ? 'linger' : 'leave';
    const R = (a, b) => a + Math.random() * (b - a), ev = [];
    let t = R(0.8, 1.6);                                  // she stands there first: only her feet under the door
    const rattle = () => { const d = R(1.0, 1.8); ev.push([t, 'rattle', d]); t += d + R(0.6, 1.2); };   // every visit: she rattles the handle
    const handle = () => { t += R(0.9, 1.6); const d = R(1.2, 1.9); ev.push([t, 'handle', d]); t += d; ev.push([t, 'release']); };
    const rattleFirst = Math.random() < 0.5;
    if (kind !== 'violent' && rattleFirst) rattle();
    if (kind === 'polite') {
      for (let k = 0, n = 2 + Math.floor(Math.random() * 3); k < n; k++) { ev.push([t, 'knock', R(0.35, 0.5)]); t += R(0.4, 0.62); }
      if (!rattleFirst) { t += R(0.5, 1.2); rattle(); }
      else if (Math.random() < 0.45) handle();
      if (Math.random() < 0.35) { t += R(1.8, 3.2); for (let k = 0; k < 3; k++) { ev.push([t, 'knock', R(0.3, 0.42)]); t += R(0.45, 0.7); } }
    } else if (kind === 'scratch') {
      const n = 2 + Math.floor(Math.random() * 3), needleAt = Math.random() < 0.3 ? 1 : -1;
      for (let k = 0; k < n; k++) {
        const d = R(1.4, 2.4); ev.push([t, 'scratch', d]);
        if (k === needleAt) ev.push([t + 0.2, 'needle']);
        t += d + R(0.3, 1.0);
      }
      if (!rattleFirst) rattle();
      else if (Math.random() < 0.4) handle();
    } else {
      t = R(0.6, 1.0); rattle();                          // she wrenches the handle ... a breath of silence ... then
      for (let k = 0, n = 3 + Math.floor(Math.random() * 3); k < n; k++) { ev.push([t, 'bang', R(1.2, 1.5)]); t += R(0.26, 0.4); }
    }
    ev.push([t + (kind === 'violent' ? 0.1 : R(0.8, 1.5)), 'end']);
    this.events = ev; this.vt = 0; this.state = 'rattle';
  }
  doorEvent([, type, arg], g) {
    const wc = this.wc, pan = g.pan ? g.pan(wc.doorPos) : 0;
    if (type === 'knock') { this.sfx.knock?.(arg, pan); this.fx?.knock(wc, arg); }
    else if (type === 'bang') { this.sfx.knock?.(arg, pan); this.fx?.knock(wc, arg); if (Math.random() < 0.5) this.sfx.handle?.(true, pan); }
    else if (type === 'scratch') {                                  // her nails down the door (and the marks they leave: one set per visit)
      (this.sfx.nails || this.sfx.scratch)?.call(this.sfx, arg, pan);
      if (this.visitMarked !== this.visitId) { this.visitMarked = this.visitId; this.fx?.scratchMarks(wc); }
    }
    else if (type === 'needle') this.fx?.pushNeedle(wc);
    else if (type === 'handle') { this.sfx.handle?.(false, pan, arg); this.fx?.turnHandle(wc, arg); }
    else if (type === 'release') this.sfx.handleRelease?.(pan);
    else if (type === 'rattle') { this.sfx.knobRattle?.(arg, pan); this.fx?.wrenchHandle(wc, arg); }
  }

  /** Back off after a door visit: always toward the REAR of the train (away from the exit),
   *  10-18 m behind where it was. */
  leave(fromZ, g) {
    this.state = 'leave';
    // once per hide, about 1 visit in 4: she only pretends to go (walks off, waits, then rushes back)
    this.returning = this.canReturn && this.wc && Math.random() < 0.25 ? this.wc : null;
    if (this.returning) this.canReturn = false;
    const z = Math.min(g.zMax - 1.5, fromZ + (this.returning ? 6 + Math.random() * 3 : 10 + Math.random() * 8));
    this.target = new THREE.Vector3(0, 0, z);
    this.wc = null;
  }

  /** The ceiling chase: she scuttles up and hangs upside down from the ceiling (ducking under the doorways), and drops back
   *  down when the chase ends. ceilK: 0 on the floor .. 1 upside down on the ceiling. */
  updateCeiling(dt, g) {
    if (this.state !== 'hunt') this.ceiling = false;
    const k0 = this.ceilK || 0, atDoor = (g.doors || []).some(d => Math.abs(d.pos.z - this.root.position.z) < 1.6);
    // (down off it where something hangs in the way; and never half-way up the wall in a doorway: she goes up or down clear of it)
    const want = this.ceiling && !g.noCeiling?.(this.root.position.z) && !atDoor ? 1 : 0;   // (and down off it for the doorways: the frame's too low)
    this.ceilHold = atDoor && k0 > 0.02 && k0 < 0.98;          // half-way up (or down) near a doorway: she finishes that before moving on
    if (!k0 && !want) return;
    const k = this.ceilK = k0 + Math.sign(want - k0) * Math.min(Math.abs(want - k0), dt * 2.6);
    const p = this.root.position;
    const nearDoor = (g.doors || []).some(d => Math.abs(d.pos.z - p.z) < 1.5);
    this.ceilH = (this.ceilH ?? 2.62) + ((nearDoor ? 1.96 : 2.62) - (this.ceilH ?? 2.62)) * Math.min(1, dt * 6);
    const e = k * k * (3 - 2 * k);
    p.y = this.ceilH * e;
    this.root.rotation.z = Math.PI * e;
  }

  /** Jump scares: freeze her in a scare pose (Scare, Loom, Twist), visible. */
  /** Stretch her neck to s times its length (the head keeps its own size). */
  setNeck(s) {
    const neck = this.root.getObjectByName('neck'), head = this.root.getObjectByName('head');
    if (!neck || !head) return;
    neck.scale.set(1, s, 1); head.scale.set(1, 1 / s, 1);
  }

  scarePose(clip) {
    this.ceiling = false; this.ceilK = 0; this.root.rotation.z = 0; this.setNeck(1);
    this.state = 'lunge';
    this.root.visible = true;
    this.root.scale.set(1, 1, 1);
    const name = this.actions[clip] ? clip : this.actions.Scare ? 'Scare' : 'Run';
    for (const a of Object.values(this.actions)) a.stop();
    this.current = name;
    this.actions[name].reset().setEffectiveWeight(1).play();
    this.mixer.update(0);
  }

  /** Put her face `dist` m from the eye along `dir` (a world direction), facing back at you. */
  placeFace(eye, dir, dist, lift = -0.07) {
    const f = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    this.yaw = Math.atan2(-f.x, -f.z);
    this.root.rotation.y = this.yaw;
    this.root.position.set(eye.x + f.x * dist, 0, eye.z + f.z * dist);
    const head = this.root.getObjectByName('head');
    if (!head) return;
    const want = eye.clone().addScaledVector(dir, dist); want.y += lift;   // the head bone is at the jaw
    for (let i = 0; i < 3; i++) {
      this.root.updateMatrixWorld(true);
      this.root.position.add(want.clone().sub(head.getWorldPosition(new THREE.Vector3())));
    }
  }

  /** The classic kill: right in your face, arms thrown wide. */
  lunge(camera) {
    this.scarePose('Scare');
    const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
    this.placeFace(camera.position, f, 0.45);
  }

  /** g: {player, zMin, zMax, doors, esc, forceChance(), lingerChance, onCatch(), pan(pos)} */
  update(dt, g) {
    // stop-motion jerks: now and then it freezes for a split second, then skips ahead
    this.stutterIn = (this.stutterIn ?? 2) - dt;
    if (this.stutterIn <= 0 && !this.stutterT) { this.stutterT = 0.06 + Math.random() * 0.12; this.held = 0; }
    if (this.stutterT > 0) {
      this.stutterT -= dt; this.held += dt;
      if (this.stutterT <= 0) { this.stutterT = 0; this.mixer?.update(this.held * 1.6); this.stutterIn = 1.5 + Math.random() * 4.5; }
    } else this.mixer?.update(dt);
    SWAY.time.value += dt;
    if (this.dropT > 0) this.dropT -= dt;
    if (this.state !== 'hunt') this.charging = false;
    if (this.state !== 'lunge') this.updateCeiling(dt, g);
    // you're hiding in a washroom she isn't heading for: walking past, she keeps clear of its wall (no arm or dress through it)
    const W = g.hidingIn;
    if (W && W.doorFace && ['wander', 'search', 'investigate', 'stalk'].includes(this.state)) {
      const P = this.root.position, nx = W.normal.x, z0 = W.room.minZ - 0.9, z1 = W.room.maxZ + 0.9;
      if (P.z > z0 && P.z < z1 && (P.x - W.doorFace.x) * nx < 0.55) P.x = W.doorFace.x + nx * 0.55;
    }
    if (this.state === 'lunge' || this.state === 'outside' || !g.player) return;
    const p = this.root.position;
    const P = g.player;
    const dist = Math.hypot(P.x - p.x, P.z - p.z);
    let speed = 0, face = null;

    if (this.state !== 'wander') this.jogT = 0;          // a jog only happens while she's wandering
    if (this.state !== 'notice') this.noticeBehind = undefined;
    if (this.state !== 'hunt') this.bridgeT = 0;
    this.fixTarget = g.fixTarget || null;
    switch (this.state) {
      case 'notice':
        if (g.bridge && this.noticeBehind === undefined) {     // you're behind her: she doesn't turn round. She bends over backwards.
          const f = this.forward, dd = Math.max(dist, 1e-3);
          this.noticeBehind = dd > 2.2 && (f.x * (P.x - p.x) + f.z * (P.z - p.z)) / dd < -0.35;
          if (this.noticeBehind && this.actions.Bridge) { this.play('Bridge', 0.2); this.sfx.dropCrack(Math.hypot((g.listener || P).x - p.x, (g.listener || P).z - p.z), g.pan(p)); this.timer = Math.max(this.timer, 0.9); }
        }
        if (!this.noticeBehind) face = P;
        if ((this.timer -= dt) <= 0) { this.state = 'hunt'; this.target = null; if (this.noticeBehind) this.bridgeT = 5; }
        break;
      case 'toSpot':
        this.target = this.spot;
        speed = this.spotSprint ? SPEED.hunt * 1.2 : this.spotJog ? SPEED.jog : SPEED.wander * 1.2;
        if (Math.hypot(this.spot.x - p.x, this.spot.z - p.z) < 0.12) { this.state = 'atSpot'; this.target = null; }
        break;
      case 'atSpot':
        if (this.spotLook) face = this.spotLook;
        break;
      case 'stunned':
        face = P;
        if ((this.timer -= dt) <= 0) { this.state = 'hunt'; this.target = null; }
        break;
      case 'wander': {
        // short, unpredictable walks: stops, glances back, steps into seat bays, changes its mind
        const L = g.listener || P;
        if (!(this.jogT > 0) && g.jogRate && Math.random() < dt * g.jogRate && Math.hypot(L.x - p.x, L.z - p.z) > 6) {
          this.jogT = 3 + Math.random() * 3;               // a light jog, for no reason you can see
          this.look = 0; this.pause = 0;
          for (let i = 0; i < 6; i++) {                     // somewhere well away, in either direction
            this.target = this.pickWanderTarget(g);
            if (Math.abs(this.target.z - p.z) > 6) break;
          }
        }
        if (this.jogT > 0) {
          this.jogT -= dt;
          if (!this.target || Math.hypot(this.target.x - p.x, this.target.z - p.z) < 0.3) this.jogT = 0;
          else { speed = Math.min(3.1, SPEED.jog * Math.sqrt(g.esc)); break; }   // a light jog: never near a chase or your sprint
        }
        if (this.look > 0) {                       // looking back over its shoulder
          this.look -= dt; speed = 0;
          face = { x: p.x - Math.sin(this.lookYaw), z: p.z - Math.cos(this.lookYaw) };
          break;
        }
        if (!this.target || Math.hypot(this.target.x - p.x, this.target.z - p.z) < (Math.abs(this.target.x) > 0.7 ? 0.08 : 0.3)) {   // into a bay: all the way in
          if (this.target) {
            const inBay = Math.abs(this.target.x) > 0.7;
            this.target = null; this.pause = (inBay ? 4 + Math.random() * 4 : 1 + Math.random() * 3) * (g.patrolAny && Math.round(-p.z / 15) !== 1 ? 1.7 : 1);   // (carriage 3: she lingers in the end cars, not just the lounge)   // between the seats: she just stands there
            if (!inBay && Math.random() < 0.35) this.startLook();
          }
          if (Math.abs(p.x) > 0.7) face = { x: 0, z: p.z };    // standing between the seats, facing the aisle
          if ((this.pause -= dt) <= 0) this.target = this.pickWanderTarget(g);
        } else if ((this.glance -= dt) <= 0) {
          this.glance = 2.5 + Math.random() * 3.5;           // it checks behind itself often
          if (Math.random() < 0.6) this.startLook();
          else if (Math.random() < 0.25) this.target = this.pickWanderTarget(g);   // changes its mind
        }
        speed = this.target ? SPEED.wander * this.pace * g.esc : 0;
        break;
      }
      case 'search': {
        const S = this.search;
        if (S.phase === 'go') {                            // on her way: jogging (a glimpse) or walking (a sound)
          this.target = S.spot;
          speed = (S.jog ? SPEED.jog : SPEED.wander * 1.25) * Math.sqrt(g.esc);
          if (Math.abs(S.spot.z - p.z) < 0.5) { S.phase = 'look'; S.wait = 1 + Math.random(); }
        } else {                                           // there: listening, looking, checking the nearest bay
          if ((S.t += dt) > S.dur) { this.state = 'wander'; this.target = null; this.pause = 1.5; this.search = null; break; }
          if (S.i >= S.pts.length) { speed = 0; this.target = null; break; }   // checked everywhere: she stands still and listens
          const pt = S.pts[S.i];
          this.target = pt;
          if (Math.hypot(pt.x - p.x, pt.z - p.z) < (Math.abs(pt.x) > 0.7 ? 0.1 : 0.3)) {
            speed = 0;
            if (Math.abs(p.x) > 0.7) face = { x: p.x * 3, z: p.z };   // peering into the bay
            if ((S.wait -= dt) <= 0) { S.i++; S.wait = 1.4 + Math.random() * 1.4; }
          } else speed = SPEED.wander * 0.9;
        }
        break;
      }
      case 'investigate':
        if (!this.target) this.target = new THREE.Vector3(0, 0, this.noiseZ ?? P.z);
        if (Math.abs(this.target.z - p.z) < 0.4) { speed = 0; face = P; }
        else speed = SPEED.investigate * g.esc;
        break;
      case 'stalk': {
        const side = Math.sign(p.z - P.z) || 1;
        this.target = new THREE.Vector3(0, 0, THREE.MathUtils.clamp(P.z + side * 7, g.zMin, g.zMax));
        if (Math.abs(this.target.z - p.z) < 0.6) { speed = 0; face = P; } else speed = SPEED.stalk * g.esc;
        break;
      }
      case 'hunt':
        this.target = new THREE.Vector3(Math.abs(P.z - p.z) < 1.6 ? P.x : 0, 0, P.z);
        speed = (g.huntSpeed || SPEED.hunt * Math.sqrt(g.esc)) * (this.dropT > 0 && !(this.bridgeT > 0) ? 0.25 : 1);
        if (this.bridgeT > 0) { this.bridgeT -= dt; speed = Math.min(speed, 2.7); if (dist < 1.6) this.bridgeT = Math.max(this.bridgeT, 0.2); }
        if (dist < 0.85) return g.onCatch();
        // right beside you, but a seat or a table edge stops her getting closer: she reaches in and takes you
        // (otherwise she'd stand pressed against it, inside your view, until you moved)
        if (dist < 1.4 && Math.abs(P.z - p.z) < 1.1) { if ((this.reachT = (this.reachT || 0) + dt) > 0.35) { this.reachT = 0; return g.onCatch(); } }
        else this.reachT = 0;
        break;
      case 'toDoor':
        this.target = this.wc.standPos.clone();
        speed = this.saw ? SPEED.toDoorSaw : SPEED.toDoor;
        if (Math.hypot(this.target.x - p.x, this.target.z - p.z) < 0.25) this.startVisit(g);
        break;
      case 'rattle': {                                   // at the door: knocking, scratching, trying the handle
        face = this.wc.doorFace;
        this.vt += dt;
        while (this.events.length && this.events[0][0] <= this.vt) this.doorEvent(this.events.shift(), g);
        if (!this.events.length) {
          if (this.after === 'force') {                  // breaking in: her shriek, the handle wrenched, slams
            this.state = 'force'; this.timer = 3.2; this.rattleTick = 0.3;
            this.sfx.doorScreech?.(); this.fx?.wrenchHandle(this.wc, 3.2); this.fx?.tremble(this.wc, true);
          } else if (this.after === 'linger') { this.state = 'linger'; this.timer = 5 + Math.random() * 4; }
          else this.leave(p.z, g);
        }
        break;
      }
      case 'force': {
        face = this.wc.doorFace;
        this.timer -= dt;
        if ((this.rattleTick -= dt) <= 0) {
          const pw = 1.1 + Math.random() * 0.3;
          const pn = g.pan ? g.pan(this.wc.doorPos) : 0;
          this.sfx.knock?.(pw, pn); this.sfx.handle?.(true, pn); this.fx?.knock(this.wc, pw);
          this.rattleTick = 0.38 + Math.random() * 0.2;
        }
        if (this.timer <= 0) { this.fx?.tremble(this.wc, false); this.leave(p.z, g); }
        break;
      }
      case 'linger':
        face = this.wc.doorFace;
        if ((this.timer -= dt) <= 0) this.leave(p.z, g);
        break;
      case 'leave':
        speed = SPEED.leave;
        if (Math.abs(this.target.z - p.z) < 0.5) {
          if (this.returning) { this.state = 'away'; this.timer = 3 + Math.random() * 3; this.target = null; }   // goes quiet ...
          else { this.state = 'wander'; this.target = null; this.pause = 2; }
        }
        break;
      case 'away': {                                       // ... then rushes back to your door, if you're still in there
        if ((this.timer -= dt) > 0) break;
        const wc = this.returning; this.returning = null;
        if (g.hiding && g.hiding === wc) { this.suspicious = true; this.goToDoor(wc, true); }
        else { this.state = 'wander'; this.pause = 1; }
        break;
      }
    }

    // doorways: it folds itself down to fit through, and slows
    let nearDoor = false, ducking = false;
    for (const d of g.doors) if (Math.abs(d.pos.z - p.z) < 0.6 && Math.abs(p.x) < 0.6) { ducking = true; if (this.state !== 'hunt' && Math.abs(d.pos.z - p.z) < 0.7) nearDoor = true; break; }
    // she's 2.09 m; the doorways are 1.99 m: she always ducks under (even mid-chase), so her head never goes through the frame
    this.squash += ((nearDoor ? 0.8 : ducking ? (this.state === 'hunt' ? 0.82 : 0.9) : 1) - this.squash) * Math.min(1, dt * 20);
    // ...and she narrows herself to the doorway (about 0.76 m clear; her dress and arms are wider than that): in the
    // frame she's drawn in sideways, so nothing of her ever shows through the door or its frame. Kept centred in it.
    let dz = 9; for (const d of g.doors || []) dz = Math.min(dz, Math.abs(d.pos.z - p.z));
    const inFrame = THREE.MathUtils.smoothstep(1 - dz, 1 - 0.75, 1 - 0.45);   // 1 within 0.45 m of the door plane, 0 beyond 0.75 m (clear of the washroom doors beside it)
    let want = 1;
    if (inFrame > 0.2 && !(this.ceilK > 0.5) && this.bridgeT <= 0) {   // through a doorway she goes straight: square on to it
      const along = Math.cos(this.yaw) >= 0 ? 0 : Math.PI;
      let d = Math.atan2(Math.sin(along - this.yaw), Math.cos(along - this.yaw));
      this.yaw += d * Math.min(1, dt * 22 * inFrame); this.root.rotation.y = this.yaw;
    }
    if (inFrame > 0) {                                  // how wide is she right now (arms swinging, dress)? squeeze to fit 0.34 m a side
      if (!this.limbs) { this.limbs = []; this.root.traverse(o => { const m = { hand: 0.3, forearm: 0.22, upperarm: 0.22, shoulder: 0.2, foot: 0.12, shin: 0.1 }[(o.name || '').replace(/[LR]$/, '')]; if (o.isBone && m) this.limbs.push([o, m]); }); }
      const cur = Math.max(0.3, Math.abs(this.root.scale.x) * Math.abs(Math.cos(yawNow(this))) + Math.abs(this.root.scale.z) * Math.abs(Math.sin(yawNow(this))));
      let wide = 0.5;                                   // her dress, at full width
      for (const [b, m] of this.limbs) { b.getWorldPosition(_lv); wide = Math.max(wide, Math.abs(_lv.x - p.x) / cur + m); }
      want = 1 - (1 - Math.min(1, 0.31 / wide)) * inFrame;
    }
    this.narrow = want;
    const yaw = this.root.rotation.y, side = this.narrow;
    this.root.scale.set(1 - (1 - side) * Math.abs(Math.cos(yaw)), this.squash, 1 - (1 - side) * Math.abs(Math.sin(yaw)));
    if (nearDoor) speed *= 0.7;
    if (g.speedMul && !g.huntSpeed) speed *= g.speedMul;   // per-carriage boost (not on top of the desperate sprint)

    if (this.ceilHold) speed = 0;
    // movement
    if (speed > 0 && this.target) {
      // she can't walk through the seats: off the aisle, she steps straight back out to it first; to reach a spot
      // off the aisle, she walks the aisle until she's level with it, then turns in
      let tx = this.target.x, tz = this.target.z;
      // the aisle: x = 0, except where something stands in the middle of the car (the lounge's dining table, a body):
      // there she takes the lane beside it
      const AX = g.aisleX || (() => 0);
      const ahead = p.z + Math.sign(tz - p.z) * Math.min(1.2, Math.abs(tz - p.z));
      const axHere = AX(p.z, p.x), axAhead = AX(ahead, p.x);
      const offNow = Math.min(Math.abs(p.x - axHere), Math.abs(p.x - axAhead)) > 0.45, offThere = Math.abs(tx - AX(tz, tx)) > 0.45;
      const laneX = axHere !== 0 ? axHere : axAhead;      // into a side lane early; out of it only once she's past what's in the way
      if (Math.abs(tz - p.z) > 0.4 && (offNow || offThere) && !(this.ceilK > 0.5)) {
        if (offNow) { tx = axHere; tz = p.z; }             // back out into the aisle
        else { tx = laneX; if (laneX !== axHere) tz = ahead; }   // along the aisle first
      } else if (Math.abs(tz - p.z) > 0.4 && laneX !== 0 && !(this.ceilK > 0.5)) {   // the side lane: get right into it first
        tx = laneX;
        if (laneX !== axHere) tz = ahead;
        else if (Math.abs(p.x - laneX) > 0.06) tz = p.z + Math.sign(tz - p.z) * 0.3;
      }
      if (this.ceilK > 0.5) tx = THREE.MathUtils.clamp(tx, -0.25, 0.25);   // on the ceiling she keeps to the middle, clear of the luggage racks
      // a doorway between her and where she's going: she lines up on its middle and goes straight through
      // (steering only: she always keeps moving, never held in place)
      for (const d of g.doors || []) {
        const goal = this.target.z, dir = Math.sign(goal - p.z), ahead = (d.pos.z - p.z) * dir;   // (where she's really going, not the lane step)
        if (dir && ahead > -0.35 && ahead < 1.8 && (goal - d.pos.z) * dir > -0.05 && (AX(p.z, p.x) === 0 || ahead < 0.6)) {   // (not while something's still beside her in the middle)
          tx = 0;
          tz = ahead > 0.5 && Math.abs(p.x) > 0.04 ? d.pos.z - dir * 0.45 : d.pos.z + dir * 0.45;   // to the middle in front of it, then through
          break;
        }
      }
      const dx = tx - p.x, dz = tz - p.z;
      const len = Math.hypot(dx, dz);
      const step = Math.min(speed * dt, len);
      if (len > 1e-4) {
        p.x += (dx / len) * step;
        p.z += (dz / len) * step;
        this.turnTo(Math.atan2(dx, dz) + (this.bridgeT > 0 ? Math.PI : 0), dt, 6);   // bent over backwards: her head leads
      }
      this.stepAcc += step;
      const stride = this.state === 'hunt' ? 0.55 : speed > 2.5 ? 1.1 : 0.7;
      const jogging = (this.state === 'wander' && this.jogT > 0) || (this.state === 'search' && this.search?.phase === 'go' && this.search.jog);
      if (this.stepAcc > stride) {
        this.stepAcc = 0;
        const L = g.listener || P;          // volume = distance to YOU (the camera), not to where it thinks you are
        const dd = Math.hypot(L.x - p.x, L.z - p.z);
        const close = this.state === 'hunt' && dd < 7 ? 1 + 2.2 * (1 - dd / 7) : 1;   // chasing and genuinely close: pounding
        this.sfx.creatureStep(dd, g.pan(p), jogging ? 1.35 : close);
      }
      if (this.state === 'hunt') {
        if (!this.charging) {                          // the chase starts: her neck cracks, a short contorted pause
          this.charging = true;
          this.ceiling = Math.random() < (g.ceilingChance ?? 0);   // sometimes: up the wall and onto the ceiling
          const L = g.listener || P;
          const dd = Math.hypot(L.x - p.x, L.z - p.z);
          this.sfx.growl(dd, g.pan(p));                // every chase starts with a growl
          this.sfx.dropCrack(dd, g.pan(p));            // the recorded crack: only here
          this.dropT = 0.45;
        }
        if (this.bridgeT > 0 && this.actions.Bridge) this.play('Bridge', speed / 1.6);
        else if ((g.allFours || this.ceiling) && this.actions.Crawl) this.play('Crawl', speed / 3.6);   // door green, or upside down on the ceiling: on all fours
        else this.play('Run', speed / 3.4);
      }
      else if (speed > 2.5) this.play('Run', speed / 3.4);
      else this.play('Walk', speed / 1.1);
    } else {
      if (face) this.turnTo(Math.atan2(face.x - p.x, face.z - p.z), dt, 4);
      if (this.state === 'stunned') this.play('Rattle', 2.6);          // convulsing, arms up against the light
      else if (this.state === 'notice' && this.noticeBehind) this.play('Bridge', 0.25);   // folding over backwards
      else if (this.state === 'notice' && this.actions.Notice) {                                     // it spots you: head jerks, body shudders
        this.play('Notice');
      }
      else if (this.state === 'atSpot' && this.forceAnim && this.actions[this.forceAnim]) this.play(this.forceAnim, this.forceRate || 1);   // sitting at the piano, playing
      else this.play(this.state === 'rattle' || this.state === 'force' ? 'Rattle' : 'Idle', this.state === 'force' ? 1.7 : 1);
    }
  }

  startLook() { this.look = 1.2 + Math.random() * 1.3; this.lookYaw = this.yaw; }

  pickWanderTarget(g) {
    const p = this.root.position;
    this.pace = 0.8 + Math.random() * 0.45;
    let z;
    const cars = Math.round((g.zMax - g.zMin) / 15);
    const you = g.listener ? Math.round(-g.listener.z / 15) : -1;
    if (cars > 1 && you >= 0 && Math.random() < 0.5) {
      // patrol: wanders off to a car you're NOT in, so you get windows to search
      let car; do car = Math.floor(Math.random() * cars); while (car === you && !g.patrolAny);   // (carriage 3: any car, yours too)
      z = -car * 15 + (Math.random() - 0.5) * 11;
    } else for (let i = 0; i < 10; i++) {
      z = p.z + (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 9);
      if (z > g.zMin + 1 && z < g.zMax - 1) break;
    }
    if (cars === 3) {                           // carriage 2: three cars, and the middle one is between the other two
      const her = THREE.MathUtils.clamp(Math.round(-p.z / 15), 0, 2);
      let car;
      if (g.patrolAny) {                                // carriage 3: she roams every car, yours included. Crossing the lounge to
        // get anywhere already keeps her in it a lot, so when she moves on she favours the far end car over the middle one
        if (Math.random() < (her === 1 ? 0.2 : 0.5)) car = her;
        else if (her === 1) car = Math.random() < 0.5 ? 0 : 2;
        else car = Math.random() < 0.7 ? 2 - her : 1;
      }
      else if (you >= 0) {
        // she mostly keeps to a car you're NOT in: stays where she is, now and then moves on (never through you for no reason)
        const others = [0, 1, 2].filter(c => c !== you);
        if (her !== you && Math.random() < (you === 1 ? 0.9 : 0.72)) car = her;   // you're in the middle car: she rarely crosses it
        else car = others[Math.random() < 0.5 ? 0 : 1];
      } else car = Math.random() < 0.6 ? her : [0, 2][Math.floor(Math.random() * 2)];   // you're hidden: she roams, the end cars as much as the middle
      z = -car * 15 + (Math.random() - 0.5) * 11;
      const toArch = ((z + 7.5) % 15 + 15) % 15;          // never stop in the archways between cars: step into the car
      if (toArch < 1.6) z -= 2.4; else if (toArch > 13.4) z += 2.4;
    }
    z = THREE.MathUtils.clamp(z, g.zMin + 1, g.zMax - 1);
    let x = 0;
    if (Math.random() < (g.bayStand ? 0.25 : 0.2)) {   // a seat bay: leans into it (or, in carriage 1, walks right in and stands there)
      const c = Math.round(z / 15) * 15;        // carriage centre
      const k = THREE.MathUtils.clamp(Math.round((z - c) / 1.9), -2, 2);   // middle bays only (ends have washrooms)
      z = c + k * 1.9;
      x = (Math.random() < 0.5 ? -1 : 1) * (g.bayStand ? 0.95 : 0.5);
    }
    const v = new THREE.Vector3(x, 0, z);
    return g.fixTarget ? g.fixTarget(v) : v;
  }

  turnTo(yaw, dt, rate) {
    let d = yaw - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * rate);
    this.root.rotation.y = this.yaw;
  }
}
