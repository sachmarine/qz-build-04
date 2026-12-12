// Carriage 3's cutscenes. Each one has the same shape as the track-switch cutscene (play / update / finish /
// active / t / length / scene / camera), so the game plays, skips and fades them the same way.
import * as THREE from 'three';
import { MEL } from '../world/carriage3.js';

const smooth = x => x * x * (3 - 2 * x);
const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const lerpV = (a, b, k) => a.clone().lerp(b, k);

class InWorld {
  constructor(world, length) {
    this.world = world; this.scene = world.scene; this.length = length;
    this.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.03, 400);
    this.active = false; this.t = 0;
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); });
  }
  play(onDone) {
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.active = true; this.t = 0; this.onDone = onDone; this.start?.(); return true;
  }
  finish() { if (!this.active) return; this.active = false; this.end?.(); this.onDone?.(); }
  look(pos, at) { this.camera.position.copy(pos); this.camera.lookAt(at); }
}

/** You kneel by him and turn him over. The note in his shirt pocket. */
export class FlipScene extends InWorld {
  constructor(world) { super(world, 3.9); }
  start() {
    const { c3, playerCam } = this.world;
    this.from = playerCam.position.clone();
    this.fromAt = playerCam.position.clone().add(playerCam.getWorldDirection(new THREE.Vector3()));
    const h = c3.halePos;
    this.kneel = new THREE.Vector3(h.x + 0.75, 0.85, h.z + 0.15);
    this.torso = new THREE.Vector3(h.x, 0.18, h.z - 0.1);
    this.pocket = new THREE.Vector3(h.x + 0.1, 0.25, h.z - 0.36);
    this.close = new THREE.Vector3(h.x + 0.5, 0.62, h.z - 0.2);
    this.thud = false;
  }
  update(dt) {
    if (!this.active) return;
    this.t += dt; const t = this.t;
    const { c3, sfx } = this.world;
    const k1 = smooth(seg(t, 0, 0.8)), k3 = smooth(seg(t, 2.35, 3.4));
    const pos = lerpV(lerpV(this.from, this.kneel, k1), this.close, k3);
    const at = lerpV(lerpV(this.fromAt, this.torso, k1), this.pocket, k3);
    this.look(pos, at);
    // he rolls over: heavy, slow, settling with a bump
    const r = smooth(seg(t, 0.85, 2.1));
    c3.hale.rotation.z = Math.PI * (1 - r);
    c3.hale.position.set(c3.halePos.x + 0.06 * Math.sin(Math.PI * r), c3.halePos.y + 0.07 * Math.sin(Math.PI * r), c3.halePos.z);
    if (r >= 1 && !this.thud) { this.thud = true; sfx.burst({ freq: 90, gain: 0.9, dur: 0.3 }); sfx.burst({ freq: 600, q: 2, type: 'bandpass', gain: 0.15, dur: 0.08, delay: 0.05 }); }
    if (t >= this.length) this.finish();
  }
  end() { const { c3 } = this.world; c3.hale.rotation.z = 0; c3.hale.position.copy(c3.halePos); c3.flipped = true; }
}

/** The tune is done. The piano plays on by itself. A click somewhere. She stops, and turns. The lights go red. */
export class SongScene extends InWorld {
  constructor(world) {
    super(world, 9.6);
    // her key light lives in the world from the start, switched down to nothing: adding (or removing) a light while
    // playing makes every lit material recompile, which freezes the game for a moment. Turning it up and down doesn't.
    this.key = new THREE.PointLight(0xc8d0ff, 0, 7, 1.5); this.key.name = 'SongKeyLight'; this.scene.add(this.key);
  }
  start() {
    const { c3, creature } = this.world;
    this.pz = c3.pianoPos.z;
    this.notes = [];
    let tt = 0.4;
    for (const [i, k] of MEL.entries()) { this.notes.push([tt, k]); tt += i === 3 ? 0.42 : 0.3; }
    this.notes.push([tt + 0.2, 2], [tt + 0.2, 5], [tt + 0.2, 9]);           // and a last, held chord
    this.ni = 0; this.clicked = false;
    this.her = creature.root.position.clone();
    this.herYaw0 = creature.yaw;
    const toP = new THREE.Vector3(-0.9 - this.her.x, 0, this.pz - this.her.z);
    this.herYaw1 = Math.atan2(toP.x, toP.z);
    // a camera spot looking at her from the piano's side of her, 3 m off, at eye height
    this.herCam = new THREE.Vector3(this.her.x * 0.2, 1.5, this.her.z + Math.sign(this.pz - this.her.z || 1) * 2.6);
    creature.play('Idle');
    this.wasVisible = creature.root.visible; creature.root.visible = true;
    this.key.intensity = 0; this.key.position.copy(this.herCam).add(new THREE.Vector3(0.4, 0.5, 0));
  }
  update(dt) {
    if (!this.active) return;
    this.t += dt; const t = this.t;
    const { c3, sfx, creature, piano } = this.world;
    while (this.ni < this.notes.length && this.notes[this.ni][0] <= t) {
      const k = this.notes[this.ni][1]; piano(k, 0.75); this.pressT = this.pressT || {}; this.pressT[k] = 0.22; this.ni++;
    }
    for (const [i, key] of c3.pianoKeys.entries()) {
      const p = this.pressT?.[i] || 0;
      if (p > 0) this.pressT[i] -= dt;
      key.rotation.z = (key.rotation.z || 0) + ((p > 0 ? -0.07 : 0) - key.rotation.z) * Math.min(1, dt * 30);
    }
    if (t < 4.6) {
      const pz = this.pz - 0.19;
      this.look(new THREE.Vector3(-0.3, 1.18 - 0.05 * t / 4.6, pz + 0.55 - 0.15 * t / 4.6), new THREE.Vector3(-0.92, 0.74, pz));
    } else {
      if (!this.clicked) { this.clicked = true; sfx.click(); sfx.burst({ freq: 260, gain: 0.6, dur: 0.2, delay: 0.06 }); creature.play('Notice'); }
      const k = smooth(seg(t, 5.6, 7.4));
      creature.yaw = this.herYaw0 + Math.atan2(Math.sin(this.herYaw1 - this.herYaw0), Math.cos(this.herYaw1 - this.herYaw0)) * k;
      creature.root.rotation.y = creature.yaw;
      if (t > 6.4) creature.play('Idle');
      const head = this.her.clone(); head.y = 1.9;
      this.look(this.herCam, head);
      this.key.intensity = 2.2 * (1 - 0.6 * smooth(seg(t, 7.2, 8.6)));
      c3.red = smooth(seg(t, 7.2, 8.6));
    }
    creature.mixer?.update(dt);
    if (t >= this.length) this.finish();
  }
  end() {
    const { c3, creature } = this.world;
    for (const key of c3.pianoKeys) key.rotation.z = 0;
    c3.red = 1; this.key.intensity = 0;
    creature.yaw = this.herYaw1; creature.root.rotation.y = creature.yaw;
  }
}

/** What the lever looks like (not where it is): alone in the dark, humming, a soft pink glow breathing in and out. */
export class LeverReveal {
  constructor(world) {
    this.world = world; this.length = 5.2; this.active = false; this.t = 0;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x000000);
    this.camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.05, 20);
    this.light = new THREE.PointLight(0xff5fc8, 0, 2.2, 2); this.light.position.set(0.05, 0.05, 0.35);
    this.fill = new THREE.AmbientLight(0x30202a, 0.5);
    this.scene.add(this.light, this.fill);
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); });
  }
  build() {
    if (this.model) return;
    const { c3 } = this.world;
    this.model = c3.lever.clone(true);
    this.model.position.set(0, 0, 0); this.model.rotation.set(0, 0, 0);
    this.glow = [];
    this.model.traverse(m => {
      if (!m.isMesh) return;
      m.material = m.material.clone();
      if (m.material.name === 'LavenderEnamel' || m.material.name === 'KeyIvory') { m.material.emissive = new THREE.Color(0xff4fb8); this.glow.push(m.material); }
    });
    this.scene.add(this.model);
  }
  play(onDone) {
    this.build();
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.active = true; this.t = 0; this.onDone = onDone; this.world.sfx.leverHum?.(0.6, 0); return true;
  }
  finish() { if (!this.active) return; this.active = false; this.world.sfx.leverHum?.(0, 0); this.onDone?.(); }
  update(dt) {
    if (!this.active) return;
    this.t += dt; const t = this.t;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 - 1.2);
    this.light.intensity = 0.6 + 2.6 * pulse;
    for (const m of this.glow) m.emissiveIntensity = 0.15 + 0.9 * pulse;
    const a = -0.5 + 0.35 * t / this.length;
    this.camera.position.set(Math.sin(a) * 0.95, 0.12 - 0.04 * t / this.length, Math.cos(a) * 0.95);
    this.camera.lookAt(0, 0, 0.04);
    if (t >= this.length) this.finish();
  }
}

/** Through the door window of the car ahead: she hits the glass, hand flat on it, staring. The coupling lets go and
 *  her carriage drifts back into the dark, its lights dying one by one. */
export class DecoupleScene extends InWorld {
  constructor(world) {
    super(world, 9.5);
    // made once, up front (and their shaders prepared behind the loading screen): a light or a new kind of material
    // appearing mid-game would make the game stop to build shaders, right as the cutscene starts
    this.wm = new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.7 });
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0x9fb0b8, transparent: true, opacity: 0.12, roughness: 0.05 });
    this.inner = new THREE.PointLight(0xffb070, 0, 3, 2); this.inner.name = 'DecoupleLight'; this.scene.add(this.inner);
  }
  start() {
    const { train, creature, scene, doorZ } = this.world;
    this.dz = doorZ();
    const gz = this.dz - 0.9;                                         // the glass of the car ahead, across the coupling
    this.gz = gz;
    // the end wall of the next car: a door with a window, seen from inside it
    const wall = new THREE.Group();
    const wm = this.wm;
    const box = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wm); m.position.set(x, y, z); wall.add(m); };
    box(3.2, 0.85, 0.06, 0, 0.42, gz); box(3.2, 0.9, 0.06, 0, 2.3, gz);                 // below / above the window
    box(1.34, 1.0, 0.06, -0.93, 1.35, gz); box(1.34, 1.0, 0.06, 0.93, 1.35, gz);          // either side
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 1.0), this.glassMat);
    glass.position.set(0, 1.35, gz); wall.add(glass);
    this.inner.position.set(0.4, 2.0, gz - 1.2); this.inner.intensity = 0.4;
    scene.add(wall); this.wall = wall;
    this.trainZ0 = train.group.position.z;
    // her: right against the glass, looking in at you
    this.wasVisible = creature.root.visible;
    creature.root.visible = true;
    creature.scarePose('Rattle');
    creature.yaw = Math.PI; creature.root.rotation.y = Math.PI;      // facing -z (towards us)
    const eye = new THREE.Vector3(0, 1.62, gz - 1.25);
    creature.placeFace(eye, new THREE.Vector3(0, -0.02, 1).normalize(), 1.25 + 0.14);
    this.world.hideDoor?.(true);
    this.herZ0 = creature.root.position.z; this.herX0 = creature.root.position.x;
    this.lampsOff = 0; this.hit = false;
    this.order = train.lamps.map((L, i) => i).sort(() => Math.random() - 0.5);
  }
  update(dt) {
    if (!this.active) return;
    this.t += dt; const t = this.t;
    const { train, creature, sfx, c3, others } = this.world;
    if (t > 0.35 && !this.hit) { this.hit = true; sfx.bang(1.2); sfx.growl(0.5, 0); }
    // the coupling releases at 2.2 s; then her carriage falls behind, slowly at first
    if (t > 2.2 && !this.clank) { this.clank = true; sfx.clank(); sfx.railScreech?.(); }
    const back = t > 2.2 ? 0.55 * (t - 2.2) * (t - 2.2) : 0;
    train.group.position.z = this.trainZ0 + back;
    c3.group.position.z = back;
    for (const o of others) o.position.z = o.userData.z0 + back;
    creature.root.position.z = this.herZ0 + back;
    if (t > 3.0) {
      const n = Math.floor((t - 3.0) / 4.0 * this.order.length);
      while (this.lampsOff < Math.min(n, this.order.length)) { train.lamps[this.order[this.lampsOff++]].mode = 'dead'; }
      c3.red = 1; c3.dimAll = Math.min(1, (t - 3.0) / 4.5);
    }
    const shake = t > 0.35 && t < 0.7 ? 0.01 : t > 2.2 && t < 2.6 ? 0.012 : 0;
    const eye = new THREE.Vector3((Math.random() - 0.5) * shake, 1.6 + (Math.random() - 0.5) * shake, this.gz - 1.25);
    this.look(eye, new THREE.Vector3(0, 1.45, this.gz + 4));
    creature.mixer?.update(dt * 0.15);
    if (t >= this.length) this.finish();
  }
  end() { this.world.scene.remove(this.wall); this.inner.intensity = 0; }
}

/** You kneel by him (the camera trembles), your hands come into view, you heave him over onto his back and pull
 *  him up to sitting against your arm, his head lolling. It ends with you still holding him (the game takes over). */
export class LiftScene extends InWorld {
  constructor(world) { super(world, 7.6); }
  start() {
    const { playerCam, hale } = this.world;
    const H = hale.hips;
    this.from = playerCam.position.clone();
    this.fromAt = playerCam.position.clone().add(playerCam.getWorldDirection(new THREE.Vector3()));
    this.side = 1;                                                        // you kneel on his +x side (the aisle side)
    this.kneel = new THREE.Vector3(H.x + 0.7, 0.98, H.z - 0.25);
    this.view = new THREE.Vector3(H.x + 0.3, 0.9, H.z + 0.85);                    // where you end up: holding him, his face in view
    this.sounds = {}; hale.setPose(1, 0); hale.loll = 0;
  }
  once(k, f) { if (!this.sounds[k]) { this.sounds[k] = 1; f(); } }
  update(dt) {
    if (!this.active) return;
    this.t += dt; const t = this.t;
    const { hale, sfx } = this.world;
    // his pose: over (1.6–3.4 s), then up (3.9–5.6 s)
    const roll = 1 - smooth(seg(t, 1.6, 3.4)), sit = smooth(seg(t, 3.9, 5.6));
    hale.setPose(roll, sit);
    if (t > 1.6 && t < 3.6) hale.loll = Math.max(hale.loll, 0.9);
    if (t > 3.9 && t < 6.2) hale.loll = Math.max(hale.loll, 0.7);
    hale.update(dt);
    // the camera: a nervous kneel, straining as he goes over and comes up, then settling on him
    const k1 = smooth(seg(t, 0, 1.0)), k2 = smooth(seg(t, 3.7, 6.4));
    const pos = this.from.clone().lerp(this.kneel, k1).lerp(this.view, k2);
    const face = hale.boneWorld('DEF-head').clone(); face.y -= 0.04;
    const chest = hale.boneWorld('DEF-chest');
    const at = this.fromAt.clone().lerp(chest, k1).lerp(face.lerp(chest, 0.35), k2);
    const strain = (t > 1.6 && t < 3.5 ? 1 : 0) + (t > 3.9 && t < 5.7 ? 1 : 0);
    const amp = 0.004 + 0.006 * k1 + 0.01 * strain;
    pos.x += amp * (Math.sin(t * 7.3) + 0.6 * Math.sin(t * 13.1 + 1)); pos.y += amp * (Math.sin(t * 5.9 + 2) + 0.5 * Math.sin(t * 17.3)) - 0.015 * Math.sin(t * 1.6);
    this.look(pos, at);
    this.camera.rotateZ(0.02 * Math.sin(t * 2.1) + 0.012 * strain * Math.sin(t * 11));
    this.world.playerCam.position.copy(pos); this.world.playerCam.quaternion.copy(this.camera.quaternion);   // your arms hang off this
    // your hands: on his near shoulder and hip to roll him; on his shoulder blade and arm to hold him up
    this.camera.updateMatrixWorld();
    hale.setArms(this.camera, hale.handTargets(this.camera, t < 3.6 ? 'roll' : 'sit'), smooth(seg(t, 0.9, 1.6)), t);
    // only his weight landing on the floor (no noise bursts: they sounded like a drawer being yanked)
    if (t > 1.7) this.once('c1', () => sfx.cloth(1.4));                         // his coat dragging as he goes over
    if (t > 3.35) this.once('thud', () => sfx.burst({ freq: 85, gain: 1.0, dur: 0.35 }));
    if (t > 4.0) this.once('c2', () => sfx.cloth(1.2));
    if (t >= this.length) this.finish();
  }
  end() {
    const { hale, playerCam } = this.world;
    hale.setPose(0, 1); hale.loll = 0.3; hale.update(0);
    // leave the player exactly where the camera ended, looking at him
    const face = hale.boneWorld('DEF-head').clone(); face.y -= 0.04;
    playerCam.position.copy(this.view); playerCam.lookAt(face.lerp(hale.boneWorld('DEF-chest'), 0.35));
  }
}
