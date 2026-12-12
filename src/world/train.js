// The train: N copies of the Blender carriage, with collision, lamps, doors and
// panel spots all read from the markers baked into carriage.glb.
import * as THREE from 'three';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();

export class Train {
  constructor(scene, { count = 5, spacing = 15, lightPool = 7 } = {}) {
    this.scene = scene;
    this.count = count;
    this.spacing = spacing;
    this.group = new THREE.Group();
    this.group.name = 'Train';
    scene.add(this.group);
    this.colliders = [];   // {minX,maxX,minZ,maxZ}
    this.lamps = [];       // {pos, carriage, glass, base, level, mode, seed}
    this.panelSpots = [];  // {name, carriage, pos, quat}
    this.doors = [];
    this.meta = {};
    this.pool = [];
    for (let i = 0; i < lightPool; i++) {
      const l = new THREE.PointLight(0xffa860, 0, 8, 2);
      this.scene.add(l);
      this.pool.push(l);
    }
  }

  /** (Re)build from a loaded glTF. Safe to call again on hot reload. */
  build(gltf) {
    for (const c of [...this.group.children]) this.group.remove(c);
    this.colliders = []; this.lamps = []; this.panelSpots = []; this.doors = []; this.washrooms = [];
    const rng = mulberry32(1717);

    for (let i = 0; i < this.count; i++) {
      const car = gltf.scene.clone(true);
      car.name = `Carriage_${i}`;
      car.position.z = -i * this.spacing;
      this.group.add(car);
      car.updateMatrixWorld(true);
      const glassByIndex = {};
      const wcs = {};
      const wcGlass = {};
      car.traverse(o => {
        if (o.isMesh) {
          const transparent = o.material.transparent;
          o.castShadow = !transparent && !o.name.startsWith('LampGlass');
          o.receiveShadow = !transparent;
          if (transparent) o.material.depthWrite = false;
          if (o.name.startsWith('WcLampGlass_')) { o.material = o.material.clone(); wcGlass[o.name.slice(-1)] = o; }
          if (o.name.startsWith('LampGlass_')) {
            o.material = o.material.clone();      // each lamp flickers on its own
            glassByIndex[o.name.split('_')[1]] = o;
          }
        }
      });
      car.traverse(o => {
        const n = o.name;
        if (n.startsWith('COL_')) {
          o.getWorldPosition(_v); o.getWorldScale(_s);
          this.colliders.push({ minX: _v.x - Math.abs(_s.x), maxX: _v.x + Math.abs(_s.x),
                                minZ: _v.z - Math.abs(_s.z), maxZ: _v.z + Math.abs(_s.z), maxY: _v.y + Math.abs(_s.y), name: n, carriage: i });
        } else if (n.startsWith('LAMP_')) {
          const idx = n.split('_')[1];
          const glass = glassByIndex[idx];
          // Carriage 2 is the "dead" one: every other lamp has failed. Others: a few faulty lamps.
          const mode = (i === 2 && idx % 2 === 0) ? 'dead' : rng() < 0.22 ? 'faulty' : 'on';
          this.lamps.push({ pos: o.getWorldPosition(new THREE.Vector3()), carriage: i, idx: +idx, glass, mode,
                            base: glass ? glass.material.emissiveIntensity : 4, level: 1, seed: rng() * 100, burst: 0 });
        } else if (n.startsWith('WLAMP_')) {
          this.lamps.push({ pos: o.getWorldPosition(new THREE.Vector3()), carriage: i, glass: null, mode: 'on', wall: true,
                            base: 0, level: 1, seed: rng() * 100, burst: 0 });
        } else if (/^WC_[AB]_LAMP$/.test(n)) {
          const g = wcGlass[n[3]];
          this.lamps.push({ pos: o.getWorldPosition(new THREE.Vector3()), carriage: i, glass: g, mode: 'on', wc: true,
                            base: g ? g.material.emissiveIntensity : 6, level: 1, seed: rng() * 100, burst: 0 });
        } else if (/^WC_[AB]_SIGN$/.test(n)) {
          addPlate(car, o, 0.28, 0.07, 'LAVATORY');
        } else if (n.startsWith('SPAWN_PANEL')) {
          this.panelSpots.push({ name: n, carriage: i, wcId: n.includes('_WC_') ? `${i}${n.slice(-1)}` : null,
                                 kind: n.includes('_WC_') ? 'washroom' : n.includes('_VEST') ? 'between' : 'seats',
                                 pos: o.getWorldPosition(new THREE.Vector3()),
                                 quat: o.getWorldQuaternion(new THREE.Quaternion()) });
        } else if (/^WC_[AB]_(DOOR|INSIDE)$/.test(n) || /^WashroomDoor_[AB]$/.test(n)) {
          const key = n.startsWith('WC_') ? n[3] : n.slice(-1);
          const wc = wcs[key] || (wcs[key] = { id: `${i}${key}`, carriage: i });
          if (n.endsWith('_DOOR')) wc.doorPos = o.getWorldPosition(new THREE.Vector3()).setY(0);
          else if (n.endsWith('_INSIDE')) wc.inside = o.getWorldPosition(new THREE.Vector3()).setY(0);
          else if (!wc.door) { wc.door = o; wc.baseRot = o.rotation.y; }
        } else if (n === 'SIGN_FRONT' || n === 'SIGN_REAR') {
          addPlate(car, o, 0.34, 0.075, "NORTHLINE");
        } else if (n === 'DOOR_FRONT' || n === 'DOOR_REAR') {
          this.doors.push({ name: n, carriage: i, pos: o.getWorldPosition(new THREE.Vector3()) });
        }
      });
      if (i === 0) { this.rearLeaf = car.getObjectByName('DoorLeaf_Rear'); this.rearLeafX = this.rearLeaf?.position.x ?? 0; }
      for (const wc of Object.values(wcs)) {
        if (!(wc.door && wc.doorPos && wc.inside)) continue;
        // the door's face is ~0.30 m from the aisle marker; the creature stands 0.84 m back from it
        const n = new THREE.Vector3(Math.sign(wc.doorPos.x - wc.inside.x), 0, 0);
        wc.normal = n;
        wc.doorFace = wc.doorPos.clone().addScaledVector(n, -0.30);
        wc.threshold = wc.doorFace.clone().addScaledVector(n, -0.25);
        wc.standPos = wc.doorFace.clone().addScaledVector(n, 0.84);
        // the room you can walk around in while hiding (from the Blender layout), minus the WC and basin
        const sx = n.x, r = 0.2, I = wc.inside;
        wc.room = {
          minX: Math.min(wc.doorFace.x - sx * 1.02, wc.doorFace.x - sx * 0.06) + r,
          maxX: Math.max(wc.doorFace.x - sx * 1.02, wc.doorFace.x - sx * 0.06) - r,
          minZ: I.z - (sx > 0 ? 1.18 : 0.72) + r,
          maxZ: I.z + (sx > 0 ? 0.72 : 1.18) - r,
          obstacles: [{ x: I.x - 0.05 * sx, z: I.z - 0.87 * sx, r: 0.27 }, { x: I.x - 0.25 * sx, z: I.z + 0.49 * sx, r: 0.22 }],
        };
        this.washrooms.push(wc);
      }
    }
  }

  /** New lamp pattern for each carriage of the run: more failures the further you get. */
  reseedLamps(level) {
    const rng = mulberry32(1717 + level * 31);
    for (const L of this.lamps) {
      L.dim = level === 2 ? (L.wall ? 0.3 : 0.4) : 1;           // carriage 2 runs on weak power
      if (L.wc) continue;
      const r = rng();
      if (level === 2) { L.mode = L.wall ? (r < 0.35 ? 'dead' : 'on') : r < 0.5 ? 'dead' : r < 0.75 ? 'faulty' : 'on'; continue; }
      if (L.wall) continue;
      L.mode = (L.carriage === 2 && L.idx % 2 === 0) || r < 0.04 * (level - 1) ? 'dead'
             : r < 0.22 + 0.03 * level ? 'faulty' : 'on';
    }
  }

  /** The sliding door at the very back of the train: shut while it's trying to break in. */
  setRearDoor(closed) {
    if (!this.rearLeaf) return;
    this.rearLeaf.position.x = this.rearLeafX + (closed ? 0.82 : 0);
    this.rearLeaf.rotation.set(0, 0, 0);
  }

  /** Front doorway of the last carriage (toward daylight, -Z). */
  frontDoor() {
    return this.doors.filter(d => d.name === 'DOOR_FRONT').sort((a, b) => a.pos.z - b.pos.z)[0];
  }

  /** True if a circle at (x,z) with radius r overlaps any collider. */
  blocked(x, z, r = 0.2) {
    for (const c of this.colliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return true;
    }
    return false;
  }

  /** Flicker lamps and move the pooled real lights to the lamps nearest the camera.
   *  `threat` (optional Vector3): lamps near it stutter — a learnable warning sign. */
  /** Brief surge: every lamp blazes for a moment (the override). */
  flare(secs = 0.8) { this.flareT = secs; this.flareMax = secs; }

  /** chase = true while she's hunting you: all the lights snap fully off and on, fast (set by the game every frame). */
  update(t, dt, camPos, threat) {
    if (this.chase) {                                 // one shared fast on/off strobe for the whole train
      if ((this.chaseT = (this.chaseT ?? 0) - dt) <= 0) { this.chaseOn = !this.chaseOn; this.chaseT = this.chaseOn ? 0.05 + Math.random() * 0.09 : 0.04 + Math.random() * 0.07; }
      // every second or two: a full blackout for a split second. You can't see her. She's still coming.
      this.blackT = (this.blackT ?? 1) - dt;
      if (this.blackT <= 0) { this.blackout = 0.22 + Math.random() * 0.25; this.blackT = 1.1 + Math.random() * 1.6 + this.blackout; }
      if (this.blackout > 0) { this.blackout -= dt; this.chaseOn = false; this.chaseT = Math.max(this.chaseT, 0.02); }
    } else { this.chaseOn = true; this.chaseT = 0; this.blackout = 0; this.blackT = 0.6; }
    const fl = this.flareT > 0 ? (this.flareT -= dt, Math.max(0, this.flareT) / this.flareMax) : 0;
    for (const L of this.lamps) {
      let lvl = L.mode === 'dead' ? 0 : 1;
      if (L.mode === 'faulty') {
        if (L.burst > 0) { L.burst -= dt; lvl = Math.random() < 0.5 ? 0.05 : 1; }
        else if (Math.random() < dt * 0.25) L.burst = 0.2 + Math.random() * 0.8;
        lvl *= 0.85 + 0.15 * Math.sin(t * 13 + L.seed);
      }
      if (this.chase && lvl > 0) lvl = this.chaseOn ? 1 : 0;   // she's chasing you: every working light snaps fully off and on, together
      if (threat && lvl > 0 && !this.chase) {
        const d = L.pos.distanceTo(threat);
        if (d < 7) {
          const k = 1 - d / 7;
          if (Math.random() < 0.25 + 0.6 * k) lvl *= Math.random() * (1 - 0.9 * k);
        }
      }
      L.level = this.chase ? lvl : L.level + (lvl - L.level) * Math.min(1, dt * 30);   // no fade while strobing: hard cuts
      if (L.glass) L.glass.material.emissiveIntensity = L.base * (L.level + 3 * fl) * (L.dim ?? 1);
    }
    const near = [...this.lamps].sort((a, b) => a.pos.distanceToSquared(camPos) - b.pos.distanceToSquared(camPos));
    this.pool.forEach((light, i) => {
      const L = near[i];
      if (!L) { light.intensity = 0; return; }
      light.position.copy(L.pos);
      light.intensity = 1.9 * (L.level + 4 * fl) * (L.dim ?? 1);
    });
  }
}

function addPlate(car, marker, w, h, text) {
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMaterial(text));
  marker.getWorldPosition(plate.position);
  plate.quaternion.copy(marker.getWorldQuaternion(new THREE.Quaternion()));
  plate.translateZ(0.004);
  car.attach(plate);
}

const signCache = {};
function signMaterial(text) {
  if (signCache[text]) return signCache[text];
  const c = document.createElement('canvas'); c.width = 512; c.height = 112;
  const g = c.getContext('2d');
  g.fillStyle = '#8a6a3c'; g.fillRect(0, 0, 512, 112);
  g.strokeStyle = '#2a1c0c'; g.lineWidth = 6; g.strokeRect(8, 8, 496, 96);
  g.fillStyle = '#1c1208'; g.font = 'bold 58px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 60);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (signCache[text] = new THREE.MeshStandardMaterial({ map: t, metalness: 0.6, roughness: 0.45 }));
}

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
