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
    this.clearMarks();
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

  /** Her nails leave marks on the outside of the door: one set per visit, the next above or below the last.
   *  They stay for the carriage (clearMarks() on a new carriage or a retry). */
  scratchMarks(wc) {
    const it = this.item(wc); if (!it) return;
    const n = wc.normal, c = wc.doorFace, k = (it.marks || (it.marks = [])).length;
    if (k >= 6) return;
    const H = this.freeHeight(it, 0.36);                                  // first at hand height, then below / above (never on top of older marks)
    if (H == null) return;
    const saved = wc.door.rotation.y; wc.door.rotation.y = wc.baseRot; wc.door.updateMatrixWorld(true);
    // find the door's outside surface by casting at it from the aisle
    const ray = new THREE.Raycaster(c.clone().addScaledVector(n, 0.4).setY(H), n.clone().negate(), 0, 0.8);
    const hit = ray.intersectObject(wc.door, true).find(h => h.object.isMesh);
    const at = hit ? hit.point.clone().addScaledVector(n, 0.002) : c.clone().addScaledVector(n, 0.01).setY(H);
    at.z += (Math.random() - 0.5) * 0.12;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.42), this.scratchMat()); m.userData.y = H; m.userData.h = 0.42;
    m.position.copy(at); m.lookAt(at.clone().add(n)); m.rotateZ((Math.random() - 0.5) * 0.25);
    m.renderOrder = 1;
    this.scene.add(m); m.updateMatrixWorld(); wc.door.attach(m);       // they move with the door
    wc.door.rotation.y = saved;
    it.marks.push(m);
  }
  /** A clear height on the door for new marks (spaced from every set already there), or null if it's full. */
  freeHeight(it, half) {
    for (const y of [1.28, 0.9, 1.62, 0.55, 1.05, 1.45, 0.75, 1.75]) {
      if ((it.marks || []).every(m => Math.abs(m.userData.y - y) > half + (m.userData.h || 0.42) / 2 - 0.04)) return y;
    }
    return null;
  }
  /** Tally marks gouged into the door one at a time (groups of five, the fifth across). Returns { add() } to cut the next one. */
  startTally(wc) {
    const it = this.item(wc); if (!it) return null;
    (it.marks || (it.marks = []));
    const n = wc.normal, c = wc.doorFace, W = 0.36, Hh = 0.31;
    const H = this.freeHeight(it, Hh / 2) ?? 1.1;
    const saved = wc.door.rotation.y; wc.door.rotation.y = wc.baseRot; wc.door.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(c.clone().addScaledVector(n, 0.4).setY(H), n.clone().negate(), 0, 0.8);
    const hit = ray.intersectObject(wc.door, true).find(h => h.object.isMesh);
    const at = hit ? hit.point.clone().addScaledVector(n, 0.002) : c.clone().addScaledVector(n, 0.01).setY(H);
    const cv = document.createElement('canvas'); cv.width = 300; cv.height = 260;
    const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, Hh), mat); m.userData.y = H; m.userData.h = Hh;
    m.position.copy(at); m.lookAt(at.clone().add(n)); m.rotateZ((Math.random() - 0.5) * 0.06); m.renderOrder = 1;
    this.scene.add(m); m.updateMatrixWorld(); wc.door.attach(m); wc.door.rotation.y = saved;
    it.marks.push(m);
    let count = 0;
    const gouge = (x0, y0, x1, y1) => {
      const R = Math.random, j = () => (R() - 0.5) * 2.5;
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(18,8,4,0.55)'; g.lineWidth = 5; g.beginPath(); g.moveTo(x0 + j(), y0); g.lineTo(x1 + j(), y1); g.stroke();
      g.strokeStyle = `rgba(${205 + R() * 25},${165 + R() * 20},${125 + R() * 15},0.92)`; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    };
    return {
      add: () => {
        const i = count++; if (i >= 45) return;
        const grp = Math.floor(i / 5), k = i % 5, row = Math.floor(grp / 4), col = grp % 4;
        const gx = 14 + col * 72, gy = 12 + row * 82;
        if (k < 4) gouge(gx + k * 12 + (Math.random() - 0.5) * 2, gy + Math.random() * 4, gx + k * 12 + (Math.random() - 0.5) * 3, gy + 64 + Math.random() * 6);
        else gouge(gx - 6, gy + 54, gx + 46, gy + 10);                     // the fifth, across the four
        tex.needsUpdate = true;
      },
    };
  }
  clearMarks() { for (const it of this.items) { for (const m of it.marks || []) { m.removeFromParent(); m.material.map?.dispose(); m.material.dispose(); } it.marks = []; } }
  /** Four gouges dragged down the wood: pale torn fibres with a dark edge, splinters, each set a little different. */
  scratchMat() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 320;
    const g = c.getContext('2d'), R = Math.random;
    const lines = [];
    for (let f = 0; f < 4; f++) {
      const pts = [], x0 = 22 + f * 26 + (R() - 0.5) * 6, top = 8 + R() * 30 + (f === 0 || f === 3 ? 20 : 0), bot = 260 + R() * 50 - (f === 3 ? 40 : 0);
      for (let y = top; y <= bot; y += 6) pts.push([x0 + Math.sin(y * 0.03 + f) * 4 + (y - top) * 0.05 + (R() - 0.5) * 2.2, y]);
      lines.push(pts);
    }
    const stroke = (pts, w, col) => { g.strokeStyle = col; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.lineWidth = w; g.stroke(); };
    for (const pts of lines) {
      stroke(pts, 7, 'rgba(18,8,4,0.55)');                              // the dark, torn edges
      for (let i = 1; i < pts.length; i++) {                             // the pale gouge: thicker where the nail bit in
        const w = 2 + 2.5 * Math.sin(i / pts.length * Math.PI) * (0.6 + R() * 0.6);
        g.strokeStyle = `rgba(${200 + R() * 30},${160 + R() * 25},${120 + R() * 20},0.9)`; g.lineWidth = w;
        g.beginPath(); g.moveTo(...pts[i - 1]); g.lineTo(...pts[i]); g.stroke();
      }
      for (let i = 2; i < pts.length; i += 3 + Math.floor(R() * 4)) {   // splinters lifted at the sides
        const [x, y] = pts[i], s = R() < 0.5 ? -1 : 1;
        g.strokeStyle = 'rgba(190,150,110,0.8)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * (3 + R() * 4), y + 4 + R() * 5); g.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthWrite: false, roughness: 0.85,
      polygonOffset: true, polygonOffsetFactor: -2, side: THREE.FrontSide });
  }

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
      // (only once she's standing there: while she's still walking up, you hear her steps but see no still feet)
      const at = (creature.wc === wc && ['rattle', 'force', 'linger'].includes(creature.state)) ||
                 (creature.state === 'atSpot' && creature.spot && Math.hypot(creature.spot.x - sp.x, creature.spot.z - sp.z) < 0.25);   // at your door with a note
      const want = at ? THREE.MathUtils.clamp(1.4 - d, 0, 1) : 0;
      it.feet += (want - it.feet) * Math.min(1, dt * (want > it.feet ? 5 : 3));
      if ((it.shuffle -= dt) <= 0) { it.shuffle = 1.5 + Math.random() * 3.5; it.sh = (Math.random() - 0.5) * 0.12; it.sp = 0.24 + Math.random() * 0.06; }
      const mid = 0.5 + THREE.MathUtils.clamp((creature.pos.z - wc.doorFace.z) / 0.62, -0.4, 0.4) + (it.sh || 0);
      const half = (it.sp || 0.26) / 2;
      it.f1 += (mid - half - it.f1) * Math.min(1, dt * 4); it.f2 += (mid + half - it.f2) * Math.min(1, dt * 4);
      const U = it.strip.material.uniforms;
      U.uOn.value = 0.85 + 0.15 * Math.sin(time * 1.3); U.uFeet.value = it.feet; U.uF1.value = it.f1; U.uF2.value = it.f2;
    }
  }
}
