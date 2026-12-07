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
    this.squash = 1;
  }

  setModel(gltf) {
    if (this.model) this.root.remove(this.model);
    this.model = gltf.scene;
    this.model.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.frustumCulled = false;
      for (const m of [].concat(o.material)) if (m.name === 'MournerThread') swayStrands(m);   // loose threads drift on their own
    });
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const clip of gltf.animations) this.actions[clip.name] = this.mixer.clipAction(clip);
    const cur = this.current; this.current = null;
    this.play(cur || 'Idle');
  }

  get pos() { return this.root.position; }
  get forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  reset(z) {
    this.root.position.set(0, 0, z);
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

  busy() { return ['outside', 'notice', 'stunned', 'toDoor', 'rattle', 'force', 'linger', 'leave', 'away', 'lunge'].includes(this.state); }

  /** Called by the game when the attention stage changes (ignored while busy at a door). */
  setMode(mode, noiseZ) {
    if (this.busy()) return;
    if (mode === 'investigate') this.noiseZ = noiseZ;
    if (mode !== this.state) { this.state = mode; this.target = null; this.pause = 0; }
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
    this.lastVisit = kind;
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
        const d = R(0.8, 1.7); ev.push([t, 'scratch', d]);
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
    else if (type === 'scratch') this.sfx.scratch?.(arg, pan);
    else if (type === 'needle') this.fx?.pushNeedle(wc);
    else if (type === 'handle') { this.sfx.handle?.(false, pan); this.fx?.turnHandle(wc, arg); }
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

  lunge(camera) {
    this.state = 'lunge';
    const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
    this.root.position.set(camera.position.x + f.x * 1.05, 0, camera.position.z + f.z * 1.05);
    this.yaw = Math.atan2(-f.x, -f.z);
    this.root.rotation.y = this.yaw;
    this.play('Run', 1.6);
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
    if (this.state === 'lunge' || this.state === 'outside' || !g.player) return;
    const p = this.root.position;
    const P = g.player;
    const dist = Math.hypot(P.x - p.x, P.z - p.z);
    let speed = 0, face = null;

    if (this.state !== 'wander') this.jogT = 0;          // a jog only happens while she's wandering
    switch (this.state) {
      case 'notice':
        face = P;
        if ((this.timer -= dt) <= 0) { this.state = 'hunt'; this.target = null; }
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
        if (!this.target || Math.hypot(this.target.x - p.x, this.target.z - p.z) < 0.3) {
          if (this.target) {
            this.target = null; this.pause = 1 + Math.random() * 3;
            if (Math.random() < 0.35) this.startLook();
          }
          if ((this.pause -= dt) <= 0) this.target = this.pickWanderTarget(g);
        } else if ((this.glance -= dt) <= 0) {
          this.glance = 2.5 + Math.random() * 3.5;           // it checks behind itself often
          if (Math.random() < 0.6) this.startLook();
          else if (Math.random() < 0.25) this.target = this.pickWanderTarget(g);   // changes its mind
        }
        speed = this.target ? SPEED.wander * this.pace * g.esc : 0;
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
        speed = (g.huntSpeed || SPEED.hunt * Math.sqrt(g.esc)) * (this.dropT > 0 ? 0.25 : 1);
        if (dist < 0.85) return g.onCatch();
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
    let nearDoor = false;
    if (this.state !== 'hunt') for (const d of g.doors) if (Math.abs(d.pos.z - p.z) < 0.9 && Math.abs(p.x) < 0.6) { nearDoor = true; break; }
    this.squash += ((nearDoor ? 0.8 : 1) - this.squash) * Math.min(1, dt * 6);
    this.root.scale.set(1, this.squash, 1);
    if (nearDoor) speed *= 0.7;

    // movement
    if (speed > 0 && this.target) {
      const dx = this.target.x - p.x, dz = this.target.z - p.z;
      const len = Math.hypot(dx, dz);
      const step = Math.min(speed * dt, len);
      if (len > 1e-4) {
        p.x += (dx / len) * step;
        p.z += (dz / len) * step;
        this.turnTo(Math.atan2(dx, dz), dt, 6);
      }
      this.stepAcc += step;
      const stride = this.state === 'hunt' ? 0.55 : speed > 2.5 ? 1.1 : 0.7;
      const jogging = this.state === 'wander' && this.jogT > 0;
      if (this.stepAcc > stride) {
        this.stepAcc = 0;
        const L = g.listener || P;          // volume = distance to YOU (the camera), not to where it thinks you are
        this.sfx.creatureStep(Math.hypot(L.x - p.x, L.z - p.z), g.pan(p), jogging ? 1.35 : 1);
      }
      if (this.state === 'hunt') {
        if (this.current !== 'Crawl') {               // dropping onto all fours: bones crack, a short contorted pause
          const L = g.listener || P;
          const dd = Math.hypot(L.x - p.x, L.z - p.z);
          this.sfx.growl(dd, g.pan(p));                // every chase starts with a growl
          this.sfx.dropCrack(dd, g.pan(p));            // the recorded crack: only here
          this.dropT = 0.45;
        }
        this.play('Crawl', speed / 3.6);
      }
      else if (speed > 2.5) this.play('Run', speed / 3.3);
      else this.play('Walk', speed / 1.1);
    } else {
      if (face) this.turnTo(Math.atan2(face.x - p.x, face.z - p.z), dt, 4);
      if (this.state === 'stunned') this.play('Rattle', 2.6);          // convulsing, arms up against the light
      else if (this.state === 'notice' && this.actions.Notice) {                                     // it spots you: head jerks, body shudders
        this.play('Notice');
      }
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
      let car; do car = Math.floor(Math.random() * cars); while (car === you);
      z = -car * 15 + (Math.random() - 0.5) * 11;
    } else for (let i = 0; i < 10; i++) {
      z = p.z + (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 9);
      if (z > g.zMin + 1 && z < g.zMax - 1) break;
    }
    z = THREE.MathUtils.clamp(z, g.zMin + 1, g.zMax - 1);
    let x = 0;
    if (Math.random() < 0.2) {                  // lean into a seat bay, as if searching it
      const c = Math.round(z / 15) * 15;        // carriage centre
      const k = THREE.MathUtils.clamp(Math.round((z - c) / 1.9), -2, 2);   // middle bays only (ends have washrooms)
      z = c + k * 1.9;
      x = (Math.random() < 0.5 ? -1 : 1) * 0.5;
    }
    return new THREE.Vector3(x, 0, z);
  }

  turnTo(yaw, dt, rate) {
    let d = yaw - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * rate);
    this.root.rotation.y = this.yaw;
  }
}
