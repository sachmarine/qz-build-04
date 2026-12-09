// The track-switch cutscene (carriage 2, after the relay is set): the game freezes, and you see the
// train from outside, deep in the subway tunnel.
//   shot 1  above and behind the train, wall lights streaming past
//   shot 2  at rail level beside the points: the switch rails throw, the signal turns red → green,
//           then the train's headlights come up the tunnel
//   shot 3  low beside the junction: the train thunders past onto the new track; the old track
//           runs straight on into the dark
// The models (train, track, points, signal, lamps, surfaces) come from switch_kit.glb (Blender).
// Everything lives in its own scene; the game world is untouched while it plays.
import * as THREE from 'three';

const R = 120;                       // radius of the turnout curve (to the left)
const ARC = 74.8;                    // length of the curve inside the junction chamber
const TH = ARC / R;                  // its angle
const SPEED = 22;                    // train speed (m/s)
const CAR = 14.2, PITCH = 15, CARS = 4;
const RAIL_Y = 0.215;                // rail foot height (on the sleeper's fastenings)
const CAR_Y = 0.387;                 // wheels sit on the rail heads
export const SWITCH_CUTSCENE_LENGTH = 9.6;

/** Point and heading on the new route, u metres past the points (negative = still approaching). */
function onBranch(u, out = new THREE.Vector3(), dir = new THREE.Vector3()) {
  if (u <= 0) { out.set(0, 0, -u); dir.set(0, 0, -1); return out; }
  if (u <= ARC) {
    const a = u / R;
    out.set(-R + R * Math.cos(a), 0, -R * Math.sin(a)); dir.set(-Math.sin(a), 0, -Math.cos(a)); return out;
  }
  const end = new THREE.Vector3(-R + R * Math.cos(TH), 0, -R * Math.sin(TH));
  dir.set(-Math.sin(TH), 0, -Math.cos(TH));
  return out.copy(end).addScaledVector(dir, u - ARC);
}
const straight = (u, out = new THREE.Vector3(), dir = new THREE.Vector3()) => { dir.set(0, 0, -1); return out.set(0, 0, -u); };
/** Carriage 1: the loop. A circle of radius R curving to the right, through the same points. The train has been going round it. */
function loopCircle(u, out = new THREE.Vector3(), dir = new THREE.Vector3()) {
  const a = u / R;
  dir.set(Math.sin(a), 0, -Math.cos(a));
  return out.set(R - R * Math.cos(a), 0, -R * Math.sin(a));
}
/** ...until the override: at the points it leaves the circle and runs straight on, off the loop. */
const offLoop = (u, out = new THREE.Vector3(), dir = new THREE.Vector3()) => (u <= 0 ? loopCircle(u, out, dir) : straight(u, out, dir));

function canvasTex(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class SwitchCutscene {
  /** mode 'branch' (carriage 2: straight on, then onto the new curve) or 'loop' (carriage 1: round the loop, then straight off it) */
  constructor(sfx, mode = 'branch') {
    this.sfx = sfx; this.built = false; this.active = false; this.kit = null; this.mode = mode;
    this.path = mode === 'loop' ? offLoop : onBranch;            // where the train goes
    this.side = mode === 'loop' ? loopCircle : onBranch;         // the curved track through the points
  }
  /** The switch_kit.glb scene (loaded with carriage 2). Without it the cutscene is skipped. */
  setKit(kit) { this.kit = kit; }

  part(name) { return this.kit.getObjectByName(name); }
  /** A material from the kit, cloned, with its textures tiled rx × ry times. */
  surface(name, rx, ry) {
    let src = null; this.part(name).traverse(o => { if (o.isMesh && !src) src = o.material; });
    const m = src.clone();
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
      if (!m[k]) continue;
      m[k] = m[k].clone(); m[k].wrapS = m[k].wrapT = THREE.RepeatWrapping; m[k].repeat.set(rx, ry); m[k].needsUpdate = true;
    }
    m.side = THREE.DoubleSide;
    return m;
  }
  /** Many copies of a kit part, drawn as instances. mats: Matrix4[] for each copy. */
  instances(name, mats, recolor) {
    const root = this.part(name); root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    root.traverse(o => {
      if (!o.isMesh) return;
      const rel = inv.clone().multiply(o.matrixWorld);
      const mat = recolor ? recolor(o.material.clone()) : o.material;
      const im = new THREE.InstancedMesh(o.geometry, mat, mats.length);
      mats.forEach((m, i) => im.setMatrixAt(i, m.clone().multiply(rel)));
      im.computeBoundingSphere(); this.scene.add(im);
    });
  }

  build() {
    if (this.built || !this.kit) return;
    this.built = true;
    const S = this.scene = new THREE.Scene();
    S.background = new THREE.Color(0x020203);
    S.fog = new THREE.Fog(0x020203, 40, 230);
    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 400);
    S.add(new THREE.HemisphereLight(0x58606e, 0x14110d, 0.9));
    const M4 = (p, ry = 0, rz = 0) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
    const lamps = { amber: [], pale: [] }, cables = [], ribs = [];
    this.lampSpots = [];
    const addLamp = (p, n, pale) => {                         // n: the way the lamp faces (into the tunnel)
      (pale ? lamps.pale : lamps.amber).push(M4(p, Math.atan2(-n.z, n.x)));
      this.lampSpots.push({ p: p.clone().addScaledVector(n, 0.25), color: pale ? 0xdfe8ff : 0xffa850 });
    };

    // ---------- the tunnel: one arched bore up to the junction chamber, then two bores out of it
    const bore = (x0, z0, dirx, dirz, len, lit, pale) => {
      const g = new THREE.Group();
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, len, 40, 1, true, -Math.PI / 2, Math.PI), this.surface('ConcreteTile', 5.5, len / 2.5));
      arch.rotation.x = -Math.PI / 2; arch.position.y = 1.7; g.add(arch); this.roofs.push(arch);
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.7), this.surface('ConcreteTile', len / 2.5, 0.7));
        w.rotation.y = Math.PI / 2; w.position.set(s * 3.5, 0.85, 0); g.add(w);
        const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, len), this.surface('ConcreteTile', 0.3, len / 2.5));
        ledge.position.set(s * 3.25, 0.175, 0); g.add(ledge);                      // cable trough / walkway edge
      }
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(7, len), this.surface('BallastTile', 4.5, len / 1.5)); fl.rotation.x = -Math.PI / 2; g.add(fl);
      g.position.set(x0 + dirx * len / 2, 0, z0 + dirz * len / 2);
      g.rotation.y = Math.atan2(dirx, dirz);
      S.add(g);
      const ang = Math.atan2(dirx, dirz);
      for (let d = 3; d < len; d += 6) ribs.push(M4(new THREE.Vector3(x0 + dirx * d, 1.7, z0 + dirz * d), ang));
      for (let d = 3; d < len - 3; d += 6) for (const s of [-1, 1]) {
        const n = new THREE.Vector3(-dirz * s, 0, dirx * s);          // pointing in from the wall
        cables.push(M4(new THREE.Vector3(x0 + dirx * d, 1.25, z0 + dirz * d).addScaledVector(n, -3.5), Math.atan2(-n.z, n.x)));
      }
      if (lit) for (let d = 4; d < len; d += 7) for (const s of [-1, 1]) {
        const n = new THREE.Vector3(-dirz * s, 0, dirx * s);
        addLamp(new THREE.Vector3(x0 + dirx * d, 2.75, z0 + dirz * d).addScaledVector(n, -3.08), n, pale);
      }
    };
    const loop = this.mode === 'loop';
    this.roofs = [];
    if (loop) S.fog = new THREE.Fog(0x020203, 260, 1100);                     // the aerial shots see the whole loop
    const boreAlong = (fn, u0, u1, lit, pale) => {                          // a curved bore, as short straight pieces
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      for (let u = u0; u < u1; u += 8) {
        fn(u, a); fn(Math.min(u + 8, u1), b);
        const len = a.distanceTo(b), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
        bore(a.x - dx * 0.3, a.z - dz * 0.3, dx, dz, len + 0.6, lit, pale);
      }
    };
    let bx;
    if (!loop) {
      bore(0, 420, 0, -1, 415, true, false);                                  // the way in
      bore(0, -70, 0, -1, 160, false);                                        // the old route: straight on, dark
      bx = -R + R * Math.cos(TH); const bz = -R * Math.sin(TH);
      bore(bx, bz, -Math.sin(TH), -Math.cos(TH), 160, true, true);            // the new route: paler lights
    } else {
      bx = R - R * Math.cos(TH);
      boreAlong(loopCircle, ARC, 2 * Math.PI * R - 5, true, false);           // the whole loop, round and round, lit amber like the rest of it
      this.paleFrom = this.lampSpots.length;
      bore(0, -70, 0, -1, 520, true, true);                                   // off the loop: a long straight bore, its lamps dark until now
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: 0x0c0b0a, roughness: 1 }));
      ground.rotation.x = -Math.PI / 2; ground.position.set(R, -0.03, -200); S.add(ground);   // the rock the tunnels are cut through
      this.paleTo = this.lampSpots.length;
    }
    // the junction chamber (z +5 … -70; to the left of the straight track for carriage 2, to the right for the loop)
    const cw = 34, cl = 75, chh = 6.4, cx = loop ? 11 : -11, cz = -32.5;
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(cw, cl), this.surface('BallastTile', cw / 1.5, cl / 1.5)); fl.rotation.x = -Math.PI / 2; fl.position.set(cx, 0, cz); S.add(fl);
    const ce = new THREE.Mesh(new THREE.PlaneGeometry(cw, cl), this.surface('ConcreteTile', cw / 2.5, cl / 2.5)); ce.rotation.x = Math.PI / 2; ce.position.set(cx, chh, cz); S.add(ce); this.roofs.push(ce);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(cl, chh), this.surface('ConcreteTile', cl / 2.5, chh / 2.5)); w.rotation.y = Math.PI / 2; w.position.set(cx + s * cw / 2, chh / 2, cz); S.add(w);
    }
    const endWall = (z, holes) => {
      const sh = new THREE.Shape(); sh.moveTo(-cw / 2, 0); sh.lineTo(cw / 2, 0); sh.lineTo(cw / 2, chh); sh.lineTo(-cw / 2, chh); sh.lineTo(-cw / 2, 0);
      for (const hx of holes) {
        const p = new THREE.Path(); p.moveTo(hx - cx - 3.5, 0); p.lineTo(hx - cx - 3.5, 1.7);
        p.absarc(hx - cx, 1.7, 3.5, Math.PI, 0, true); p.lineTo(hx - cx + 3.5, 0); p.lineTo(hx - cx - 3.5, 0); sh.holes.push(p);
      }
      const geo = new THREE.ShapeGeometry(sh, 24), uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.5, uv.getY(i) / 2.5);
      const m = new THREE.Mesh(geo, this.surface('ConcreteTile', 1, 1)); m.position.set(cx, 0, z); S.add(m);
    };
    endWall(5, [0]); endWall(-70, [0, bx]);
    const pillarMat = this.surface('ConcreteTile', 0.4, 2.5);
    for (let z = 0; z > -70; z -= 9) for (const s of [-1, 1]) {           // concrete pilasters along the chamber walls
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.6, chh, 0.7), pillarMat);
      rib.position.set(cx + s * (cw / 2 - 0.3), chh / 2, z); S.add(rib);
      addLamp(new THREE.Vector3(cx + s * (cw / 2 - 0.62), 3.4, z - 4.5), new THREE.Vector3(-s, 0, 0), false);
    }
    for (let z = -6; z > -70; z -= 12) {                            // a beam across the roof every 12 m
      const beam = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.5, 0.45), pillarMat); beam.position.set(cx, chh - 0.25, z); S.add(beam);
    }
    for (let u = 4; u < 74; u += 9) {                                // lamps hanging over both tracks
      const b = this.side(u);
      for (const p of [new THREE.Vector3(b.x + (loop ? 1.9 : 1.9), 5.3, b.z), new THREE.Vector3(loop ? -2.2 : 2.2, 5.3, -u - 4)]) {
        lamps.amber.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)), new THREE.Vector3(1, 1, 1)));
        this.lampSpots.push({ p: p.clone().add(new THREE.Vector3(0, -0.3, 0)), color: 0xffa850 });
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.9, 4), new THREE.MeshBasicMaterial({ color: 0x0a0a0a }));
        wire.position.copy(p).add(new THREE.Vector3(0, 0.55, 0)); S.add(wire);
      }
    }
    // a work lamp over the points
    const work = new THREE.PointLight(0xffc27a, 14, 11, 1.5); work.position.set(1.5, 2.9, -0.6); S.add(work);
    lamps.amber.push(new THREE.Matrix4().compose(new THREE.Vector3(1.5, 3.2, -0.6), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)), new THREE.Vector3(1.3, 1.3, 1.3)));
    const workWire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 3.0, 4), new THREE.MeshBasicMaterial({ color: 0x0a0a0a }));
    workWire.position.set(1.5, 4.85, -0.6); S.add(workWire);                    // hangs from the chamber roof

    // lamps, their glass (amber on the old line, pale on the new), cables, ribs: all instanced
    this.instances('WallLamp', [...lamps.amber, ...lamps.pale]);
    this.instances('LampGlass', lamps.amber);
    this.instances('LampGlass', lamps.pale, m => { m.color.set(0xe8f0ff); m.emissive.set(0xcfe0ff); this.paleGlass = m; return m; });
    this.instances('CableRun', cables);
    const ribMat = this.surface('ConcreteTile', 4, 0.3);
    const ribGeo = new THREE.TorusGeometry(3.42, 0.14, 6, 40, Math.PI);
    const ribs3 = new THREE.InstancedMesh(ribGeo, ribMat, ribs.length);
    ribs.forEach((m, i) => ribs3.setMatrixAt(i, m)); ribs3.computeBoundingSphere(); S.add(ribs3); this.roofs.push(ribs3);
    S.traverse(o => { if (o.isMesh && o.geometry?.type === 'BoxGeometry' && o.position.y > 5.5) this.roofs.push(o); });   // the roof beams
    if (loop) {                                                     // from the air every lamp is a point of light
      const glow = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
      const pts = (list, color, size) => {
        const geo = new THREE.BufferGeometry().setFromPoints(list);
        const m = new THREE.Points(geo, new THREE.PointsMaterial({ map: glow, color, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        m.frustumCulled = false; S.add(m); return m;
      };
      const amber = this.lampSpots.filter((L, i) => i < this.paleFrom || i >= this.paleTo).map(L => L.p);
      const pale = this.lampSpots.slice(this.paleFrom, this.paleTo).map(L => L.p).sort((a, b) => a.length() - b.length());
      this.amberDots = pts(amber, 0xffa850, 5);
      this.paleDots = pts(pale, 0xdfe8ff, 5.5); this.paleDots.geometry.setDrawRange(0, 0);
      this.paleCount = pale.length;
      // pools of lamplight on the ballast under every lamp: from the air the loop is a ring of warm light
      const pool = (list, color) => {
        const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(11, 11), new THREE.MeshBasicMaterial({ map: glow, color, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), list.length);
        const o = new THREE.Object3D();
        list.forEach((p, i) => { o.position.set(p.x, 0.08, p.z); o.rotation.set(-Math.PI / 2, 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
        m.frustumCulled = false; S.add(m); return m;
      };
      this.amberPools = pool(amber, 0xb86a24);
      this.palePools = pool(pale, 0x8ea6c8); this.palePools.count = 0;
      this.trainGlow = new THREE.PointLight(0xffc88a, 0, 60, 1.1); S.add(this.trainGlow);   // the train's own lit windows, seen from above
      this.airFill = new THREE.DirectionalLight(0xffd2a0, 0); this.airFill.position.set(80, 200, 120); S.add(this.airFill);
      const day = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff4dc, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      day.position.set(0, 6, -585); day.scale.set(70, 40, 1); S.add(day); this.daylight = day;   // the end of the tunnel: daylight
    }
    this.pool = [];
    for (let i = 0; i < 10; i++) { const l = new THREE.PointLight(0xff9a3c, 0, 13, 1.4); S.add(l); this.pool.push(l); }

    // ---------- track: rails + sleepers along both routes (instanced); the points
    const railM = [], sleeperM = [];
    const lay = (pointAt, from, to, skipFrom = 99, skipTo = -99) => {
      const p = new THREE.Vector3(), d = new THREE.Vector3(), o = new THREE.Object3D();
      for (let u = from; u < to; u += 1) {
        if (u >= skipFrom && u < skipTo) continue;
        pointAt(u + 0.5, p, d);
        const side = new THREE.Vector3(-d.z, 0, d.x);
        for (const s of [-0.7175, 0.7175]) {
          o.position.copy(p).addScaledVector(side, s).setY(RAIL_Y); o.lookAt(o.position.clone().add(d)); o.updateMatrix(); railM.push(o.matrix.clone());
        }
      }
      for (let u = from; u < to; u += 0.65) { pointAt(u, p, d); o.position.copy(p); o.lookAt(p.clone().add(d)); o.updateMatrix(); sleeperM.push(o.matrix.clone()); }
    };
    if (loop) { lay(loopCircle, 0, 2 * Math.PI * R, 0, 6); lay(straight, 0, 590); }   // the full circle, and the long way out
    else { lay(this.side, -420, 220, 0, 6); lay(straight, 0, 230); }       // (the switch rails replace the curve's first 6 m)
    this.instances('Rail', railM); this.instances('Sleeper', sleeperM);
    this.blades = [];
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(s * 0.64, RAIL_Y, -6);
      pivot.add(this.part('SwitchBlade').clone(true)); S.add(pivot); this.blades.push(pivot);
    }
    let steel = null; this.part('Rail').traverse(o => { if (o.isMesh && !steel) steel = o.material; });
    this.tieRod = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 0.06), steel);
    this.tieRod.position.set(-0.45, 0.24, -0.3); S.add(this.tieRod);
    const pm = this.part('PointMachine').clone(true); pm.position.set(-1.75, 0, -0.3); S.add(pm);
    // sparks when the points throw
    const N = 40; this.spark = { pos: new Float32Array(N * 3), vel: new Float32Array(N * 3), t: 9 };
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(this.spark.pos, 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffc46a, size: 0.035, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sparks.frustumCulled = false; this.sparks.visible = false; S.add(this.sparks);
    // the ground signal beside the points: red for the old route, green for the new
    const SX = -2.7, SZ = -1.2;
    const sig = this.part('GroundSignal').clone(true); sig.position.set(SX, 0, SZ); S.add(sig);
    const lens = name => { const o = this.part(name).clone(true); o.position.set(SX, 0, SZ); o.traverse(m => { if (m.isMesh) m.material = m.material.clone(); }); S.add(o); let mat; o.traverse(m => { if (m.isMesh) mat = m.material; }); return mat; };
    this.lensRed = lens('SigLensRed'); this.lensGreen = lens('SigLensGreen');
    this.sigLight = new THREE.PointLight(0xff2a1a, 2.5, 6, 2); this.sigLight.position.set(SX + 0.4, 1.0, SZ + 0.6); S.add(this.sigLight);

    // ---------- the train
    const glowTex = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,245,220,1)'); r.addColorStop(0.25, 'rgba(255,230,180,.55)'); r.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
    this.cars = [];
    for (let i = 0; i < CARS; i++) {
      const car = new THREE.Group();
      car.add(this.part('TrainCar').clone(true));
      if (i === 0) {
        car.add(this.part('CabEnd').clone(true));
        for (const s of [-0.82, 0.82]) {
          const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
          gl.position.set(s, 1.0, CAR / 2 + 0.5); gl.scale.setScalar(1.7); car.add(gl);
        }
        const hl = new THREE.SpotLight(0xfff0d0, 120, 90, 0.5, 0.5, 1.3); hl.position.set(0, 1.1, CAR / 2 + 0.6);
        const tgt = new THREE.Object3D(); tgt.position.set(0, 0.3, CAR / 2 + 30); car.add(tgt); hl.target = tgt; car.add(hl);
      }
      if (i === CARS - 1) car.add(this.part('TailEnd').clone(true));
      S.add(car); this.cars.push(car);
    }
    this.gangways = [];
    for (let i = 0; i < CARS - 1; i++) { const g = this.part('Gangway').clone(true); S.add(g); this.gangways.push(g); }
  }

  /** Start it. onDone runs when it ends (or is skipped). Returns false if it can't play (no models). */
  play(onDone) {
    this.build();
    if (!this.built) return false;
    this.active = true; this.t = 0; this.onDone = onDone; this.thrown = false; this.green = false; this.passed = new Set(); this.roared = false;
    this.blades.forEach(b => (b.rotation.y = this.mode === 'loop' ? 0.026 : 0)); this.tieRod.position.x = this.mode === 'loop' ? -0.31 : -0.45;
    this.lampsOn = this.mode !== 'loop';
    if (this.paleDots) { this.paleDots.geometry.setDrawRange(0, 0); this.palePools.count = 0; this.daylight.material.opacity = 0; }
    if (this.paleGlass && this.mode === 'loop') { this.paleBase = this.paleBase ?? this.paleGlass.emissiveIntensity; this.paleGlass.emissiveIntensity = 0; }
    this.lensRed.emissiveIntensity = 6; this.lensGreen.emissiveIntensity = 0; this.lensGreen.color.set(0x0b2a12); this.lensRed.color.set(0xff2a1a);
    this.sigLight.color.set(0xff2a1a);
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.sfx.cineRumble?.(SWITCH_CUTSCENE_LENGTH);
    return true;
  }
  finish() { if (!this.active) return; this.active = false; this.onDone?.(); }

  head(t) { return -118 + SPEED * t; }                 // where the front of the train is (m past the points)

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    const t = this.t, uHead = this.head(t), p = new THREE.Vector3(), d = new THREE.Vector3();
    // the train (each car set by its two bogie points, so it bends into the curve)
    this.cars.forEach((car, i) => {
      const u = uHead - CAR / 2 - i * PITCH;
      const front = this.path(u + 5), back = this.path(u - 5);
      car.position.copy(front).add(back).multiplyScalar(0.5);
      car.lookAt(front.x, 0, front.z);
      car.position.y = CAR_Y + 0.012 * Math.sin(t * 31 + i);      // a little rattle
    });
    this.gangways.forEach((g, i) => {                          // the bellows between car i and i + 1
      const u = uHead - CAR - i * PITCH - (PITCH - CAR) / 2;
      const a = this.path(u + 0.3), b = this.path(u - 0.3);
      g.position.copy(a).add(b).multiplyScalar(0.5).setY(CAR_Y); g.lookAt(a.x, CAR_Y, a.z);
    });
    // the points throw at 3.2 s, the signal clears at 3.7 s
    if (t > 3.2 && !this.thrown) { this.thrown = true; this.sfx.pointsThrow?.(); this.spark.t = 0; this.sparks.visible = true; for (let i = 0; i < 40; i++) { this.spark.pos.set([-0.64 + (Math.random() - 0.5) * 0.3, 0.4, -0.2 + Math.random() * 0.6], i * 3); this.spark.vel.set([(Math.random() - 0.5) * 2.4, 0.6 + Math.random() * 1.8, (Math.random() - 0.5) * 2.4], i * 3); } }
    const throwK = THREE.MathUtils.clamp((t - 3.2) / 0.35, 0, 1);
    const k = throwK * throwK * (3 - 2 * throwK);
    if (this.mode === 'loop') { this.blades.forEach(b => (b.rotation.y = 0.026 * (1 - k))); this.tieRod.position.x = -0.31 - 0.14 * k; }   // loop -> straight
    else { this.blades.forEach(b => (b.rotation.y = -0.026 * k)); this.tieRod.position.x = -0.45 - 0.14 * k; }
    if (this.spark.t < 0.7) {
      this.spark.t += dt;
      for (let i = 0; i < 40; i++) { this.spark.vel[i * 3 + 1] -= 9 * dt; for (let a = 0; a < 3; a++) this.spark.pos[i * 3 + a] += this.spark.vel[i * 3 + a] * dt; }
      this.sparks.geometry.attributes.position.needsUpdate = true; this.sparks.material.opacity = 1 - this.spark.t / 0.7;
    } else this.sparks.visible = false;
    if (t > 3.7 && !this.green) {
      this.green = true; this.sfx.click();
      this.lensRed.emissiveIntensity = 0.15; this.lensRed.color.set(0x2a0806);
      this.lensGreen.emissiveIntensity = 7; this.lensGreen.color.set(0x37ff6a); this.sigLight.color.set(0x37ff6a);
    }
    if (this.mode === 'loop' && this.paleGlass) {                 // the lamps of the straight bore flicker on, the pale light of the way out
      const on = THREE.MathUtils.clamp((t - 3.9) / 0.9, 0, 1), flick = on < 1 && Math.random() < 0.35 ? 0.2 : 1;
      this.paleGlass.emissiveIntensity = (this.paleBase ?? 1) * on * flick;
      this.lampsOn = on > 0.3;
      const wave = THREE.MathUtils.clamp((t - 3.9) / 2.2, 0, 1);              // lamp after lamp, off into the distance
      this.paleDots.geometry.setDrawRange(0, Math.floor(wave * this.paleCount)); this.palePools.count = Math.floor(wave * this.paleCount);
      this.daylight.material.opacity = 0.55 * THREE.MathUtils.clamp((t - 5.6) / 1.4, 0, 1);
    }
    // wheels hammering over the junction (each bogie, as it crosses the points)
    for (let i = 0; i < CARS; i++) for (const bz of [-5, 5]) {
      const key = i * 2 + (bz > 0 ? 1 : 0), u = uHead - CAR / 2 - i * PITCH + bz;
      if (u > 0 && !this.passed.has(key)) { this.passed.add(key); if (t > 5) this.sfx.wheelClack?.(); }
    }
    if (t > 5.0 && !this.roared) { this.roared = true; this.sfx.trainPass?.(); }
    // the camera
    const C = this.camera;
    let shake = 0;
    if (this.mode === 'loop') {                                   // all from the air: the loop, the junction, the way out
      const ease = THREE.MathUtils.smootherstep;
      if (t < 3.0) {                                              // wide: the whole loop, huge, the train going round it
        const a = t / 3.0;
        C.position.set(R + 30 * Math.sin(a * 0.8), 165 - 20 * a, 235 - 35 * a);
        C.lookAt(R, 0, -25 + 10 * a);
      } else if (t < 5.3) {                                       // down over the junction: the points throw, the way out lights up
        const k = ease(t, 3.0, 4.5);
        C.position.set(THREE.MathUtils.lerp(R + 30 * Math.sin(0.8), 34, k), THREE.MathUtils.lerp(145, 30, k), THREE.MathUtils.lerp(200, 42, k));
        C.lookAt(THREE.MathUtils.lerp(R, 0, k), 0, THREE.MathUtils.lerp(-15, -22, k));
      } else {                                                    // up and back: the train leaves the circle and heads off down the straight
        const k = ease(t, 5.3, SWITCH_CUTSCENE_LENGTH);
        const mid = this.cars[1].position;                         // keep the train in frame as it runs off down the straight
        C.position.set(THREE.MathUtils.lerp(34, 85, k), THREE.MathUtils.lerp(30, 120, k), mid.z + THREE.MathUtils.lerp(70, 150, k));
        C.lookAt(THREE.MathUtils.lerp(mid.x, 30, k), 0, mid.z - THREE.MathUtils.lerp(10, 70, k));
      }
      const mid = this.cars[1].position;                           // the glow of the train's windows travels with it
      this.trainGlow.position.set(mid.x, 6, mid.z); this.trainGlow.intensity = C.position.y > 8 ? 260 : 0;
      this.airFill.intensity = C.position.y > 8 ? 0.9 : 0;
      const air = C.position.y > 8;
      for (const r of this.roofs) r.visible = !air;              // a cutaway: the tunnel roofs are lifted off for the aerial view
    } else if (t < 2.8) {                                         // shot 1: high, behind, riding along
      const u = uHead - CARS * PITCH - 8;
      this.path(u, p, d); C.position.set(p.x + 0.35, 4.75, p.z);
      this.path(uHead + 25, p); C.lookAt(p.x, 1.4, p.z);
      shake = 0.008;
    } else if (t < 5.4) {                                         // shot 2: rail level beside the points
      const k2 = THREE.MathUtils.smoothstep(t, 3.9, 4.9);         // watch the switch rails, then look up the track
      C.position.set(1.9, 0.5, -1.4);
      C.lookAt(THREE.MathUtils.lerp(-0.6, -0.4, k2), THREE.MathUtils.lerp(0.3, 0.7, k2), THREE.MathUtils.lerp(-0.6, 14, k2));
      shake = uHead > -14 ? 0.02 * (1 + (uHead + 14) / 6) : 0;
    } else {                                                      // shot 3: low, the train goes past onto the curve
      const k3 = (t - 5.4) / (SWITCH_CUTSCENE_LENGTH - 5.4);
      C.position.set(2.6, 0.7, -11.5);
      const tail = this.cars[CARS - 1].position, f = THREE.MathUtils.smoothstep(k3, 0.15, 0.75);
      C.lookAt(THREE.MathUtils.lerp(-1.2, tail.x, f), THREE.MathUtils.lerp(1.6, 1.4, f), THREE.MathUtils.lerp(2, tail.z, f));
      shake = k3 < 0.75 ? 0.035 * (1 - k3) : 0;
    }
    if (shake) { C.rotation.x += (Math.random() - 0.5) * shake; C.rotation.y += (Math.random() - 0.5) * shake; }
    // the real lights go to the lamps nearest the camera (so the ones that stream past glow on the train)
    const near = this.lampSpots.filter((L, i) => this.lampsOn || this.paleFrom == null || i < this.paleFrom || i >= this.paleTo).map(L => [L, L.p.distanceToSquared(C.position)]).sort((a, b) => a[1] - b[1]).slice(0, this.pool.length);
    this.pool.forEach((l, i) => { const L = near[i]?.[0]; if (!L) { l.intensity = 0; return; } l.position.copy(L.p); l.color.set(L.color); l.intensity = 9; });
    if (t >= SWITCH_CUTSCENE_LENGTH) this.finish();
  }
}
