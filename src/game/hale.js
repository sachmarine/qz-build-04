// Charles Hale's body (carriage 3): the rigged man from hale.glb, laid down where he fell. The game turns him
// over and sits him up by blending three poses (Prone / Supine / Sit) while it rolls and raises the whole rig.
// Also your own arms, which only appear while you're handling him.
import * as THREE from 'three';

const name = n => n.replace(/[[\].:/]/g, '');          // three.js strips these characters from node names
const ease = k => k * k * (3 - 2 * k);

export class HaleBody {
  constructor(scene, gltf, hands) {
    this.scene = scene;
    this.root = gltf.scene;
    this.holder = new THREE.Group(); this.holder.name = 'HaleHolder';
    this.holder.matrixAutoUpdate = false;
    this.holder.add(this.root);
    scene.add(this.holder);
    this.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    this.mixer = new THREE.AnimationMixer(this.root);
    this.act = {};
    for (const c of gltf.animations) { const a = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); this.act[c.name] = a; }
    this.bone = n => this.root.getObjectByName(name(n));
    this.head = this.bone('DEF-head'); this.neck = this.bone('DEF-neck'); this.chest = this.bone('DEF-chest');
    // which way his face points, in the head bone's own space (worked out once, in the rest pose: he faces +Z)
    this.root.updateMatrixWorld(true);
    this.faceLocal = new THREE.Vector3(0, 0, 1).applyQuaternion(this.head.getWorldQuaternion(new THREE.Quaternion()).invert());
    this.yaw = 0; this.piano = 0; this.lookAt = null;
    this.hh = 0.91;                                       // hips height when standing (the rig's lying / sitting pivot)
    this.roll = 1; this.sit = 0; this.loll = 0; this.lollT = 0;
    this.makeNote();
    const hm = side => hands?.scene.getObjectByName(side > 0 ? 'FPHand_R' : 'FPHand_L');
    this.arms = [makeArm(1, hm(1)), makeArm(-1, hm(-1))];
    this.handSrc = hm(1);                                        // (the game borrows this shape for her hand too)
    for (const a of this.arms) { a.visible = false; scene.add(a); }
  }

  /** The folded note in his shirt pocket, on his chest bone (it moves with him). */
  makeNote() {
    this.setPose(0, 0); this.holder.matrix.identity(); this.holder.updateMatrixWorld(true);
    const paper = new THREE.MeshStandardMaterial({ color: 0xd8ccae, roughness: 0.9 });
    const g = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.003), paper); a.position.y = 0.02; a.rotation.z = 0.12; g.add(a);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.002), new THREE.MeshStandardMaterial({ color: 0x3a3040, roughness: 0.8 }));
    b.position.set(0.002, 0.035, 0.0021); b.rotation.z = 0.12; g.add(b);                         // a line of his writing showing
    const want = new THREE.Vector3(0.095, 1.43, 0.125);                                          // left breast pocket, rest pose
    this.chest.add(g);
    g.position.copy(this.chest.worldToLocal(want.clone()));
    g.quaternion.copy(this.chest.getWorldQuaternion(new THREE.Quaternion()).invert());
    this.note = g;
  }

  /** Lying / sitting pivot: the point on the floor under his hips. */
  place(hips) { this.hips = hips.clone(); this.apply(); }

  /** roll: 1 face-down … 0 on his back · sit: 0 lying … 1 sat up. */
  setPose(roll, sit) {
    this.roll = roll; this.sit = sit;
    const k = 1 - this.piano, wp = roll * k, ws = (1 - roll) * (1 - sit) * k, wt = (1 - roll) * sit * k;
    this.act.Prone?.setEffectiveWeight(wp); this.act.Supine?.setEffectiveWeight(ws); this.act.Sit?.setEffectiveWeight(wt);
    this.act.Piano?.setEffectiveWeight(this.piano);
  }

  /** Sat on the piano stool (hips: the point between his hips, yaw: the way he faces) or, with null, back how he was. */
  atPiano(hips, yaw) {
    if (hips) {
      if (!this.piano) this.saved = { hips: this.hips?.clone(), roll: this.roll, sit: this.sit, yaw: this.yaw };
      this.piano = 1; this.yaw = yaw; this.setPose(0, 1); this.hips = hips.clone();
    } else if (this.piano) {
      const S = this.saved; this.piano = 0; this.yaw = S.yaw; this.hips = S.hips; this.setPose(S.roll, S.sit);
    }
    this.loll = 0; this.update(0);
  }

  apply() {
    if (!this.hips) return;
    const a = -Math.PI / 2 * (1 - ease(this.sit));
    const lift = 0.04 * Math.sin(Math.PI * this.roll);                      // heaved up a little as he goes over
    const m = new THREE.Matrix4().makeTranslation(this.hips.x, this.hips.y + lift + 0.03 * (1 - this.sit), this.hips.z)
      .multiply(new THREE.Matrix4().makeRotationY(this.yaw || 0))
      .multiply(new THREE.Matrix4().makeRotationZ(Math.PI * this.roll))
      .multiply(new THREE.Matrix4().makeRotationX(a))
      .multiply(new THREE.Matrix4().makeTranslation(0, -this.hh, 0));
    this.holder.matrix.copy(m); this.holder.matrixWorldNeedsUpdate = true;
  }

  /** loll: how much his head swings (it settles by itself). */
  update(dt) {
    this.apply();
    // the mixer only rewrites a bone when its pose value changes, so take last frame's loll back off first
    if (this.headBase) { this.head.quaternion.copy(this.headBase); this.neck?.quaternion.copy(this.neckBase); }
    this.mixer.update(dt);
    this.headBase = this.head.quaternion.clone(); this.neckBase = this.neck?.quaternion.clone();
    if (this.gone) this.gone.scale.setScalar(0.001);                      // what she ate stays gone
    this.lollT += dt; this.loll = Math.max(0, this.loll - dt * 0.6);
    if (this.loll > 0.001 && this.head) {
      const k = this.loll;
      this.head.rotateX(0.35 * k * Math.sin(this.lollT * 5.2));
      this.head.rotateZ(0.3 * k * Math.sin(this.lollT * 3.7 + 1));
      this.neck?.rotateX(0.2 * k * Math.sin(this.lollT * 4.4 + 2));
    }
    this.holder.updateMatrixWorld(true);
    // his head turned towards something (a point in the world), at most ~65 degrees from where it lies
    if (this.lookAt && this.head) {
      const hq = this.head.getWorldQuaternion(new THREE.Quaternion()), hp = this.head.getWorldPosition(new THREE.Vector3());
      const fwd = this.faceLocal.clone().applyQuaternion(hq), want = this.lookAt.clone().sub(hp).normalize();
      const d = new THREE.Quaternion().setFromUnitVectors(fwd, want), ang = 2 * Math.acos(Math.min(1, Math.abs(d.w)));
      if (ang > 1.13) d.slerp(new THREE.Quaternion(), 1 - 1.13 / ang);
      const pq = this.head.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.head.quaternion.copy(pq.multiply(d.multiply(hq)));
      this.holder.updateMatrixWorld(true);
    }
  }

  /** She ate part of him. part: 'leg' | 'arm' | 'hand' | 'face'. The limb collapses to nothing at the joint and a wet,
   *  torn stump is left on the bone above it; for the face, a raw wound over half of it. Returns where it is (world). */
  maim(part) {
    this.unmaim();
    const P = { leg: ['DEF-shin.01.L', 'DEF-thigh.02.L'], arm: ['DEF-forearm.01.R', 'DEF-upper_arm.02.R'], hand: ['DEF-hand.L', 'DEF-forearm.02.L'], face: [null, 'DEF-head'] }[part];
    if (!P) return null;
    const roll = this.roll, sit = this.sit;
    this.setPose(0, 0); this.mixer.update(0); this.holder.matrix.identity(); this.holder.updateMatrixWorld(true);   // rest pose: standing, facing +Z
    const parent = this.bone(P[1]), gone = P[0] && this.bone(P[0]);
    const g = new THREE.Group(), blood = HaleBody.goreMats();
    let at;
    if (gone) {
      at = gone.getWorldPosition(new THREE.Vector3());
      const from = parent.getWorldPosition(new THREE.Vector3()), dir = at.clone().sub(from).normalize();
      const r = part === 'leg' ? 0.062 : part === 'arm' ? 0.045 : 0.034;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), blood.wet); cap.scale.set(1, 0.45, 1); g.add(cap);
      const raw = new THREE.Mesh(new THREE.SphereGeometry(r * 0.85, 14, 8), blood.raw); raw.scale.set(1, 0.3, 1); raw.position.y = r * 0.12; g.add(raw);
      const bone = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.28, r * 0.9, 10), blood.bone); bone.position.y = r * 0.35; g.add(bone);   // the end of the bone
      for (let i = 0; i < 6; i++) {                                         // torn skin and cloth hanging off the edge
        const f = new THREE.Mesh(new THREE.ConeGeometry(r * 0.25, r * (0.6 + Math.random() * 0.6), 5), i % 2 ? blood.wet : blood.raw);
        const a = i / 6 * Math.PI * 2; f.position.set(Math.cos(a) * r * 0.9, -r * 0.1, Math.sin(a) * r * 0.9); f.rotation.set(Math.PI + (Math.random() - 0.5), 0, (Math.random() - 0.5)); g.add(f);
      }
      g.position.copy(at); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      this.gone = gone;
    } else {                                                                // the face: half of it gone
      const h = parent.getWorldPosition(new THREE.Vector3());
      at = h.clone().add(new THREE.Vector3(0.025, 0.075, 0.075));
      // torn, not round: a flattened mass of raw lumps over the cheek and jaw, wet blood over it, the teeth showing
      const lumpy = (r, mat, x, y, z, sx, sy, sz) => {
        const geo = new THREE.IcosahedronGeometry(r, 2), P = geo.attributes.position;
        for (let i = 0; i < P.count; i++) { const k = 0.75 + Math.random() * 0.4; P.setXYZ(i, P.getX(i) * k, P.getY(i) * k, P.getZ(i) * k); }
        geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(Math.random() * 3, Math.random() * 3, 0); g.add(m);
      };
      lumpy(0.05, blood.raw, 0, 0, 0, 1, 1.1, 0.32);
      for (let i = 0; i < 6; i++) lumpy(0.014 + Math.random() * 0.012, i % 2 ? blood.wet : blood.raw, (Math.random() - 0.5) * 0.07, (Math.random() - 0.5) * 0.08, 0.012, 1, 1, 0.5);
      lumpy(0.045, blood.wet, 0.004, -0.01, 0.004, 1.05, 1.2, 0.18);
      for (let i = 0; i < 7; i++) {                                         // teeth, bared where the cheek was
        const t = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.011, 0.006), blood.bone);
        t.position.set(-0.025 + i * 0.008, -0.028 + Math.abs(i - 3) * 0.002, 0.018); g.add(t);
      }
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), blood.dark); socket.position.set(0.006, 0.022, 0.014); g.add(socket);
      g.position.copy(at);
    }
    g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
    this.scene.add(g); g.updateMatrixWorld(true); parent.attach(g);
    this.goreObj = g;
    this.setPose(roll, sit); this.update(0);
    return g.getWorldPosition(new THREE.Vector3());
  }
  unmaim() { if (this.gone) this.gone.scale.setScalar(1); this.gone = null; this.goreObj?.removeFromParent(); this.goreObj = null; }
  static goreMats() {
    return HaleBody._gm || (HaleBody._gm = {
      wet: new THREE.MeshPhysicalMaterial({ color: 0x3a0306, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 }),
      raw: new THREE.MeshPhysicalMaterial({ color: 0x4a0c0a, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
      bone: new THREE.MeshStandardMaterial({ color: 0xd8ccb4, roughness: 0.5 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x0a0202, roughness: 0.6 }),
    });
  }

  boneWorld(n, out = new THREE.Vector3()) { const b = this.bone(n); return b ? b.getWorldPosition(out) : out.copy(this.hips); }

  /** His body as a few rough capsules (bone to bone, with a radius): your hands rest ON these, never inside him. */
  capsules() {
    const W = n => this.boneWorld(n);
    const near = this.nearSide;
    return [
      [W('DEF-hips'), W('DEF-neck'), 0.16],                                   // torso (coat)
      [W('DEF-head').add(new THREE.Vector3(0, 0, 0)), W('DEF-head'), 0.12],   // head
      [W(`DEF-upper_arm.01.${near}`), W(`DEF-forearm.01.${near}`), 0.07],    // his near arm
      [W(`DEF-upper_arm.01.${near === 'L' ? 'R' : 'L'}`), W(`DEF-forearm.01.${near === 'L' ? 'R' : 'L'}`), 0.07],
      [W(`DEF-thigh.01.${near}`), W(`DEF-shin.01.${near}`), 0.09],
      [W(`DEF-thigh.01.${near === 'L' ? 'R' : 'L'}`), W(`DEF-shin.01.${near === 'L' ? 'R' : 'L'}`), 0.09],
    ];
  }

  /** Where your two hands go, on the side of him nearest you: [{p, n}] (point on his clothes, outward normal).
   *  phase 'roll': his near shoulder and near hip (you roll him over towards his back) · 'sit': his near shoulder blade
   *  and his near upper arm (you hold him up). */
  handTargets(camera, phase) {
    const L = this.boneWorld('DEF-upper_arm.01.L'), R = this.boneWorld('DEF-upper_arm.01.R');
    this.nearSide = L.distanceTo(camera.position) < R.distanceTo(camera.position) ? 'L' : 'R';
    const n = this.nearSide, W = k => this.boneWorld(k);
    const seg = (a, b, t) => a.clone().lerp(b, t);
    const eye = camera.position;
    const on = (p, r, toward) => {                       // from a point inside him, out to his surface, facing you
      const d = toward.clone().sub(p); d.y = Math.max(d.y, 0.15 * d.length()); d.normalize();
      return { p: p.clone().addScaledVector(d, r + 0.012), n: d };
    };
    let t;
    if (phase === 'roll') t = [on(W(`DEF-upper_arm.01.${n}`), 0.075, eye), on(seg(W('DEF-hips'), W(`DEF-thigh.01.${n}`), 0.5), 0.14, eye)];
    else t = [on(seg(W('DEF-chest'), W(`DEF-upper_arm.01.${n}`), 0.7), 0.13, eye), on(seg(W(`DEF-upper_arm.01.${n}`), W(`DEF-forearm.01.${n}`), 0.45), 0.075, eye)];
    for (const h of t) this.pushOut(h);
    // your right hand takes the target on your right
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    if (t[0].p.clone().sub(eye).dot(right) < t[1].p.clone().sub(eye).dot(right)) t.reverse();
    return t;
  }

  /** Nudge a hand point out of every capsule it has sunk into. */
  pushOut(h) {
    for (let it = 0; it < 3; it++) for (const [a, b, r] of this.capsules()) {
      const ab = b.clone().sub(a), L2 = ab.lengthSq() || 1;
      const k = THREE.MathUtils.clamp(h.p.clone().sub(a).dot(ab) / L2, 0, 1);
      const c = a.clone().addScaledVector(ab, k), d = h.p.clone().sub(c), len = d.length();
      if (len < r + 0.01) h.p.copy(c).addScaledVector(len > 1e-4 ? d.divideScalar(len) : h.n, r + 0.012);
    }
  }
  /** Your arms: from just below your view to the given hand targets (world points). k: 0 hidden … 1 there. */
  setArms(camera, targets, k, t) {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const down = new THREE.Vector3(0, -1, 0).applyQuaternion(camera.quaternion);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const caps = targets ? this.capsules() : [];
    this.arms.forEach((arm, i) => {
      const s = i === 0 ? 1 : -1, T = targets?.[i];
      arm.visible = k > 0.01 && !!T;
      if (!arm.visible) return;
      const elbow = camera.position.clone().addScaledVector(right, 0.19 * s).addScaledVector(down, 0.26).addScaledVector(fwd, 0.12);
      const rest = elbow.clone().addScaledVector(fwd, 0.25).addScaledVector(down, 0.1);
      const palmAt = T.p.clone().addScaledVector(T.n, 0.028);                                      // the palm rests on him
      const reach = rest.lerp(palmAt, ease(k));
      const hand = reach.clone().addScaledVector(reach.clone().sub(elbow).normalize(), -0.075);     // the wrist, just short of it
      hand.y += 0.003 * Math.sin(t * 9 + i * 2);                                                      // a tremor
      // keep the forearm clear of him: if it passes through a capsule, lift the elbow until it doesn't
      for (let it = 0; it < 6; it++) {
        let hit = false;
        for (let q = 0.15; q < 0.86; q += 0.14) {
          const m = elbow.clone().lerp(hand, q);
          for (const [a, b, r] of caps) {
            const ab = b.clone().sub(a), kk = THREE.MathUtils.clamp(m.clone().sub(a).dot(ab) / (ab.lengthSq() || 1), 0, 1);
            if (a.clone().addScaledVector(ab, kk).distanceTo(m) < r + 0.05) { hit = true; break; }
          }
          if (hit) break;
        }
        if (!hit) break;
        elbow.y += 0.05; elbow.addScaledVector(T.n, 0.03);
      }
      arm.position.copy(elbow); arm.lookAt(hand);
      // roll the arm so the palm faces him (its local -y onto -n)
      const axis = hand.clone().sub(elbow).normalize();
      const want = T.n.clone().negate(); want.sub(axis.clone().multiplyScalar(want.dot(axis))).normalize();
      const cur = new THREE.Vector3(0, -1, 0).applyQuaternion(arm.quaternion); cur.sub(axis.clone().multiplyScalar(cur.dot(axis))).normalize();
      const ang = Math.atan2(new THREE.Vector3().crossVectors(cur, want).dot(axis), cur.dot(want));
      if (Number.isFinite(ang)) arm.rotateZ(ang);
      const len = Math.max(0.12, elbow.distanceTo(hand));
      arm.userData.sleeve.scale.y = len / 0.3; arm.userData.sleeve.position.z = len / 2;   // the forearm (the cylinder's length is its y)
      arm.userData.hand.position.z = len;
    });
  }
}

/** A first-person arm: a bare forearm and the hand model (fp_hands.glb: real fingers curled to grip), in the same
 *  skin tone. The hand's origin is its wrist; +z runs to the fingertips, its palm faces -y. */
function makeArm(side, model) {
  const g = new THREE.Group();
  const skin = model?.material ? model.material.clone() : new THREE.MeshStandardMaterial({ color: 0xc49a84, roughness: 0.55 });
  const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.042, 0.3, 18), skin); fore.rotation.x = Math.PI / 2; g.add(fore);
  const hand = new THREE.Group(); g.add(hand);
  if (model) {
    const h = model.clone(); h.material = skin; h.position.set(0, 0, 0); h.rotation.set(0, 0, 0); h.scale.setScalar(1); hand.add(h);
  } else {                                                    // (no hand model: a simple mitten)
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.026, 0.12), skin); palm.position.z = 0.06; hand.add(palm);
  }
  skin.color?.set(0xb08470); skin.roughness = 0.7; skin.metalness = 0;          // the same warm tone for hand and forearm
  if (skin.emissive) { skin.emissive.set(0x3a2820); skin.emissiveIntensity = 1; }   // a little of their own light: visible outside the flashlight's cone too
  g.traverse(m => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; } });   // no self-shadowing from the flashlight
  g.userData = { sleeve: fore, hand };
  return g;
}
