// What you see from inside a washroom when she is at the door: the strip of light under it (and her
// feet blocking it), the handle turning, the door jolting on a knock (and shaking hard while she forces it), now and then
// the tip of her needle pushed through the wood. Nothing of her body comes through.
import * as THREE from 'three';

const STRIP_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const STRIP_FS = `
uniform float uOn, uFeet, uF1, uF2; varying vec2 vUv;
float foot(float f){ float w = 0.055 + vUv.y * 0.10; return smoothstep(w, w * 0.45, abs(vUv.x - f)) * (1.0 - smoothstep(0.35, 1.0, vUv.y)); }
void main(){
  float glow = exp(-vUv.y * 5.5) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
  float shade = 1.0 - uFeet * 0.96 * max(foot(uF1), foot(uF2));
  gl_FragColor = vec4(vec3(1.0, 0.72, 0.42) * glow * shade * uOn * 0.8, 1.0);
}`;

export class DoorFx {
  constructor(scene) {
    this.scene = scene; this.list = null; this.items = [];
    this.brass = new THREE.MeshStandardMaterial({ color: 0xb08a3e, metalness: 1, roughness: 0.35 });
    this.steel = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, metalness: 1, roughness: 0.2 });
    this.onSlam = null;                                         // (power) => shake the screen, rumble the pad
  }

  setup(washrooms) {
    for (const it of this.items) { this.scene.remove(it.strip); it.pivot.parent?.remove(it.pivot); it.needleG.parent?.remove(it.needleG); }
    this.items = []; this.list = washrooms;
    for (const wc of washrooms) {
      const n = wc.normal, inward = n.clone().negate(), c = wc.doorFace;
      const saved = wc.door.rotation.y; wc.door.rotation.y = wc.baseRot; wc.door.updateWorldMatrix(true, false);
      const hinge = wc.door.getWorldPosition(new THREE.Vector3());
      const latch = Math.sign(c.z - hinge.z) || 1;
      // the handle: a brass lever on the inside knob that turns when she tries the door
      const pivot = new THREE.Group();
      pivot.position.set(c.x, 1.0, c.z).addScaledVector(inward, 0.07).add(new THREE.Vector3(0, 0, latch * 0.24));
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.1), this.brass);
      lever.position.set(0, 0, -latch * 0.06);
      pivot.add(lever);
      this.scene.add(pivot); pivot.updateMatrixWorld(); wc.door.attach(pivot);
      // the needle: hidden in the door until it pushes through
      const needleG = new THREE.Group();
      needleG.position.set(c.x, 0, c.z).addScaledVector(inward, 0.04);
      const needle = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.22, 8), this.steel);
      needle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), inward);
      needle.visible = false; needleG.add(needle);
      this.scene.add(needleG); needleG.updateMatrixWorld(); wc.door.attach(needleG);
      wc.door.rotation.y = saved;
      // the strip of light under the door, on the washroom floor
      const W = 0.62, D = 0.42, z = new THREE.Vector3(0, 0, 1);
      const v = (u, d) => c.clone().addScaledVector(z, (u - 0.5) * W).addScaledVector(inward, 0.02 + d * D).setY(0.006);
      const geo = new THREE.BufferGeometry();
      const P = [v(0, 0), v(1, 0), v(1, 1), v(0, 1)];
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap(p => [p.x, p.y, p.z]), 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
      const strip = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { uOn: { value: 0 }, uFeet: { value: 0 }, uF1: { value: 0.4 }, uF2: { value: 0.6 } },
        vertexShader: STRIP_VS, fragmentShader: STRIP_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      strip.renderOrder = 2; strip.visible = false; this.scene.add(strip);
      this.items.push({ wc, pivot, q0: pivot.quaternion.clone(), needle, needleG, needleT: -1, needleY: 1.4, needleZ: 0, strip, latch, n,
                        jolt: 0, joltT: 9, handleA: 0, handle: null, shuffle: 0, f1: 0.4, f2: 0.6, feet: 0, joltOn: false });
    }
  }
  item(wc) { return this.items.find(i => i.wc === wc); }

  /** A knock: the door jolts inward. A slam bends it in hard on its hinges, and shakes the screen. */
  knock(wc, power) {
    const it = this.item(wc); if (!it) return;
    it.jolt = power > 0.9 ? 0.075 * power : 0.006; it.joltT = 0;
    if (power > 0.9) this.onSlam?.(power);
  }
  /** While she's forcing it the door never settles: it strains and trembles between the slams. */
  tremble(wc, on) { const it = this.item(wc); if (it) it.tremble = on; }
  /** She turns the handle slowly, holds it, then lets it spring back. */
  turnHandle(wc, dur = 1.4) { const it = this.item(wc); if (it) it.handle = { t: 0, dur, hard: false }; }
  /** Wrenching it back and forth while breaking in. */
  wrenchHandle(wc, dur = 3) { const it = this.item(wc); if (it) it.handle = { t: 0, dur, hard: true }; }
  /** The needle tip pushes slowly through the door near your face, then pulls back out. */
  pushNeedle(wc) {
    const it = this.item(wc); if (!it || it.needleT >= 0) return;
    it.needleT = 0; it.needleY = 1.38 + Math.random() * 0.14; it.needleZ = (Math.random() - 0.5) * 0.34;
  }

  /** hiding: the washroom you're in (or null). doorClosed: false while the door is swinging. */
  update(dt, washrooms, hiding, doorClosed, creature, time) {
    if (this.list !== washrooms) this.setup(washrooms);
    for (const it of this.items) {
      const wc = it.wc, mine = hiding === wc && doorClosed;
      // the door moves only when she hits it (and keeps straining while she forces it)
      const shaking = it.tremble && mine;
      if ((it.jolt > 0 || shaking) && doorClosed) {
        it.joltT += dt;
        const k = it.jolt > 0 ? Math.exp(-it.joltT * 7) : 0;
        let off = it.jolt * k * (0.6 + 0.4 * Math.cos(it.joltT * 38));             // slammed inward, bouncing back
        if (shaking) off += 0.012 + Math.random() * 0.018;                        // straining against the latch
        wc.door.rotation.y = wc.baseRot - off;
        it.joltOn = true;
        if (k < 0.01 && it.jolt > 0) it.jolt = 0;
        if (!it.jolt && !shaking) { wc.door.rotation.y = wc.baseRot; it.joltOn = false; }
      } else if (it.joltOn) { it.jolt = 0; it.joltOn = false; }
      if (!mine) it.tremble = false;
      // the handle
      let a = 0;
      if (it.handle) {
        const h = it.handle; h.t += dt;
        if (h.hard) a = 0.55 * Math.abs(Math.sin(h.t * 17)) * (0.6 + 0.4 * Math.sin(h.t * 3.1));
        else { const up = Math.min(1, h.t / (h.dur * 0.75)); a = (h.t < h.dur ? up * up * (3 - 2 * up) : 0) * 0.85; }
        if (h.t >= h.dur) it.handle = null;
      }
      it.handleA += (a - it.handleA) * Math.min(1, dt * (it.handle && !it.handle.hard ? 6 : 30));
      it.pivot.quaternion.copy(it.q0).multiply(new THREE.Quaternion().setFromAxisAngle(it.n, -it.handleA * it.latch));
      // the needle tip: in 2.2 s, held 0.9 s, out 0.8 s
      if (it.needleT >= 0) {
        it.needleT += dt;
        const t = it.needleT, p = t < 2.2 ? Math.pow(t / 2.2, 1.6) : t < 3.1 ? 1 : Math.max(0, 1 - (t - 3.1) / 0.8);
        it.needle.visible = p > 0.02;
        it.needle.position.set(0, it.needleY, it.needleZ).addScaledVector(it.n, -(p * 0.13 - 0.11));
        if (t > 3.95) { it.needleT = -1; it.needle.visible = false; }
      }
      // the strip of light, and her feet in it
      it.strip.visible = mine;
      if (!mine) { it.feet = 0; continue; }
      const sp = wc.standPos, d = Math.hypot(creature.pos.x - sp.x, creature.pos.z - sp.z);
      const at = creature.wc === wc && ['rattle', 'force', 'linger', 'toDoor'].includes(creature.state);
      const want = at ? THREE.MathUtils.clamp(1.4 - d, 0, 1) : 0;
      it.feet += (want - it.feet) * Math.min(1, dt * 3);
      if ((it.shuffle -= dt) <= 0) { it.shuffle = 1.5 + Math.random() * 3.5; it.sh = (Math.random() - 0.5) * 0.12; it.sp = 0.24 + Math.random() * 0.06; }
      const mid = 0.5 + THREE.MathUtils.clamp((creature.pos.z - wc.doorFace.z) / 0.62, -0.4, 0.4) + (it.sh || 0);
      const half = (it.sp || 0.26) / 2;
      it.f1 += (mid - half - it.f1) * Math.min(1, dt * 4); it.f2 += (mid + half - it.f2) * Math.min(1, dt * 4);
      const U = it.strip.material.uniforms;
      U.uOn.value = 0.85 + 0.15 * Math.sin(time * 1.3); U.uFeet.value = it.feet; U.uF1.value = it.f1; U.uF2.value = it.f2;
    }
  }
}
