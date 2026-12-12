// CARRIAGE 3 — THE LOUNGE
// Three lavender cars: 0 Hale's car (back, you arrive), 1 the Lounge (piano, bar, dining table, chandelier, Hale),
// 2 the Library (the red door). The tune: the first ten notes of the theme. Hale's pocket note gives the first six,
// the music box behind the bar the next two, the songbook in the library the last two. Played two at a time; each
// pair brings her. When it's done the uncoupling lever (hidden, it only hums) can be pulled.
import * as THREE from 'three';

const BAY = k => (k - 3) * 1.9;                        // Blender bay centre (y); three z = carZ - BAY(k)
export const KEYS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B', 'C'];
export const BLACK = [1, 3, 6, 8, 10];
export const MEL = [2, 5, 9, 8, 9, 4, 5, 4, 2, 1];    // D F A G♯ A E F E D C♯ (the theme)
export const noteName = i => KEYS[i];

// what the cars hold (k = bay 0 rear … 6 front, L / R wall)
const LAYOUT = [
  { L: ['boothT', 'booth', 'hale', 'booth', 'boothT', 'booth', 'wc'], R: ['wc', 'boothT', 'booth', 'boothT', 'booth', 'boothT', 'booth'] },
  { L: ['sofa', 'armchair', 'bar', 'open', 'piano', 'armchair', 'wc'], R: ['wc', 'armchair', 'open', 'open', 'open', 'sofa', 'armchair'] },   // the right side stays open beside the table: the way round it
  { L: ['shelf', 'desk', 'armchair', 'shelf', 'boothT', 'desk', 'wc'], R: ['wc', 'shelf', 'armchair', 'desk', 'shelf', 'booth', 'boothT'] },
];
const JUNK = [
  ['Letter', '"Dearest — the lounge car is everything they promised. A piano! I shall write again from the coast."'],
  ['Dinner menu', 'NORTHLINE NIGHT SERVICE — LOUNGE CAR\nConsommé · Sole Véronique · Lemon posset\n(someone has drawn a small circle around the date)'],
  ['Empty drawer', 'Nothing but dust, a dried-up fountain pen and a button.'],
  ['Telegram', 'ARRIVING SUNDAY STOP DO NOT WAIT UP STOP'],
  ['Pocket book', 'A list of stations, each one ticked. The last three are not ticked.'],
  ['Bill of fare', 'Lounge car — 2 brandy, 1 tea.\nNot paid.'],
];

export class Carriage3 {
  constructor({ scene, train }) {
    this.scene = scene; this.train = train;
    this.group = new THREE.Group(); this.group.name = 'Carriage3Furniture';
    scene.add(this.group);
    this.items = [];
  }

  build(kit) {
    this.kit = kit;
    for (const c of [...this.group.children]) this.group.remove(c);
    this.items = []; this.extraColliders = []; this.lights = []; this.drawers = []; this.paintings = [];
    const put = (name, car, k, side, dz = 0) => {
      const src = kit.getObjectByName(name);
      if (!src) return null;
      const o = src.clone(true);
      const z = -15 * car - BAY(k) + dz;
      const local = src.position.clone();
      if (side > 0) { o.rotation.y = Math.PI; local.set(-local.x, local.y, -local.z); }
      o.position.set(0, 0, z).add(local);
      o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (m.material.transparent) m.material.depthWrite = false; } });
      this.group.add(o);
      return o;
    };
    this.put = put;
    const col = (car, k, side, x, hx, dz, hz) => {           // x: Blender x on the left wall; dz: three z offset
      const z = -15 * car - BAY(k) + dz * (side > 0 ? -1 : 1);
      const cx = side > 0 ? -x : x;
      this.extraColliders.push({ minX: cx - hx, maxX: cx + hx, minZ: z - hz, maxZ: z + hz });
    };
    const at = (car, k, side, x, h, dz = 0) => new THREE.Vector3(side > 0 ? -x : x, h, -15 * car - BAY(k) + dz * (side > 0 ? -1 : 1));
    const booth = (car, k, side, table) => {
      put('BoothPair', car, k, side);
      col(car, k, side, -0.905, 0.54, -0.64, 0.30); col(car, k, side, -0.905, 0.54, 0.64, 0.30);
      if (table) { put('BoothTable', car, k, side); col(car, k, side, -1.05, 0.25, 0, 0.27); }
    };
    // where Hale's suitcase can be (it moves every game): on a booth seat, on a booth table, or up on a luggage rack, any car
    this.caseSpots = [];
    const caseSpot = (kind, car, k, side, x, h, dz, turn) => this.caseSpots.push({ kind, car, pos: at(car, k, side, x, h, dz), rotY: (side > 0 ? Math.PI : 0) + turn });
    const place = (what, car, k, side) => {
      if (what !== 'wc') caseSpot('rack', car, k, side, -1.2, 1.9, (k % 2 ? 0.3 : -0.3), 0);
      if (what === 'booth' || what === 'boothT' || what === 'hale') {
        caseSpot('seat', car, k, side, -0.86, 0.535, (k + car) % 2 ? 0.66 : -0.66, Math.PI / 2);
        if (what === 'boothT') caseSpot('table', car, k, side, -1.08, 0.748, 0, 0);
      }
      if (what === 'booth' || what === 'boothT') return booth(car, k, side, what === 'boothT');
      if (what === 'hale') {                       // Hale's seat: his tea gone cold
        booth(car, k, side, true);
        const cup = put('TeaCup', car, k, side); if (cup) cup.position.add(new THREE.Vector3(side > 0 ? 1.1 : -1.1, 0.745, 0.08));
        return;
      }
      if (what === 'sofa') { put('Sofa', car, k, side); col(car, k, side, -1.12, 0.32, 0, 0.76); }
      if (what === 'armchair') { (this.armchairs = this.armchairs || []).push(put('Armchair', car, k, side)); col(car, k, side, -1.12, 0.32, 0, 0.4); }
      if (what === 'shelf') { put('Bookshelf', car, k, side); col(car, k, side, -1.27, 0.19, 0, 0.76); }
      if (what === 'desk') {
        put('WritingDesk', car, k, side); col(car, k, side, -1.13, 0.31, 0, 0.61);
        const light = new THREE.PointLight(0xd8c0ff, 0.35, 2.6, 2);
        light.position.copy(at(car, k, side, -1.2, 1.0, -0.4)); this.group.add(light);
        const desk = (this.deskN = (this.deskN || 0) + 1);
        for (const [i, h] of [0.62, 0.39, 0.15].entries())
          this.drawers.push({ kind: 'drawer', desk, label: ['Writing desk — top drawer', 'Writing desk — middle drawer', 'Writing desk — bottom drawer'][i],
                              pos: at(car, k, side, -0.85, h, 0.38), opened: false, content: null });
      }
      if (what === 'piano') {
        this.piano = put('UprightPiano', car, k, side); col(car, k, side, -1.1, 0.36, 0, 0.79);
        this.pianoStool = put('PianoStool', car, k, side); col(car, k, side, -0.62, 0.17, 0, 0.26);
        this.seatPos = at(car, k, side, -0.58, 0, -0.19); this.keysPos = at(car, k, side, -0.95, 0, -0.19);   // where she sits to play, and what she faces
        this.pianoKeys = [];
        for (let i = 0; i < 13; i++) this.pianoKeys.push(put(`PianoKey_${i}`, car, k, side));
        this.pianoPos = at(car, k, side, -0.65, 1.0, -0.19);    // standing at the playable octave
        this.pianoCar = car; this.pianoK = k;
      }
      if (what === 'bar') {
        put('BarCounter', car, k, side); col(car, k, side, -0.6, 0.19, 0, 0.6);       // room to crouch behind it
        put('BarBack', car, k, side); col(car, k, side, -1.36, 0.09, 0, 0.66);
        this.musicBox = put('MusicBox', car, k, side); this.musicLid = put('MusicBoxLid', car, k, side);
        this.musicPos = at(car, k, side, -1.33, 0.95, 0.48);
        this.musicHome = { pos: this.musicPos.clone().setY(this.musicPos.y - 0.06), rotY: side > 0 ? Math.PI : 0 };
        this.musicGroup = new THREE.Group(); this.musicGroup.position.copy(this.musicHome.pos); this.group.add(this.musicGroup);
        if (this.musicBox) this.musicGroup.attach(this.musicBox); if (this.musicLid) this.musicGroup.attach(this.musicLid);
        this.barZone = { car, k, side, z: -15 * car - BAY(k) };
        for (const dz of [-0.02, 0.4]) {                                             // (towards the far end of the bar: the end of the dining table must stay free)
          const s = put('BarStool', car, k, side);                                   // tucked against the counter (a touch slimmer), clear of it and of the aisle
          if (s) { s.scale.set(0.9, 1, 0.9); s.position.add(new THREE.Vector3(side > 0 ? 0.3 : -0.3, 0, dz)); }
          col(car, k, side, -0.3, 0.075, dz, 0.1);                                     // tucked in: the aisle stays clear
        }
      }
    };
    this.layout = LAYOUT;
    LAYOUT.forEach((cfg, car) => { cfg.L.forEach((w, k) => place(w, car, k, -1)); cfg.R.forEach((w, k) => place(w, car, k, 1)); });

    // ---- the lounge's centre: the long dining table under the chandelier
    const zc = -15;
    this.table = { x: 0, z: zc, hx: 0.45, hz: 1.0 };
    const tab = kit.getObjectByName('DiningTable').clone(true); tab.position.set(0, 0, zc); this.group.add(tab);
    tab.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.material.side = THREE.DoubleSide; } });
    this.extraColliders.push({ minX: -0.45, maxX: 0.45, minZ: zc - 1.0, maxZ: zc + 1.0, table: true });
    for (const sx of [-1, 1]) for (const dz of [-0.6, 0, 0.6]) {          // chairs on the long sides only: the ends are open
      const c = kit.getObjectByName('DiningChair').clone(true);
      c.position.set(sx * 0.66, 0, zc + dz); c.rotation.y = sx < 0 ? 0 : Math.PI; this.group.add(c);
      (this.diningChairs = this.diningChairs || []).push(c);
      this.extraColliders.push({ minX: sx * 0.66 - 0.2, maxX: sx * 0.66 + 0.2, minZ: zc + dz - 0.2, maxZ: zc + dz + 0.2 });
    }
    const cand = kit.getObjectByName('Candelabra').clone(true); cand.position.set(0, 0, zc); this.group.add(cand);
    this.flames = kit.getObjectByName('CandleFlames').clone(true); this.flames.position.set(0, 0, zc); this.group.add(this.flames);
    // the flame moves on a pivot at its base: a random wander (sway, stretch, flutter), never a loop
    this.group.updateMatrixWorld(true);
    // re-centre the flame on its own base (so it sways and stretches from the wick), in the group's space
    let fm = null; this.flames.traverse(o => { if (o.isMesh && !fm) fm = o; });
    const fb = new THREE.Box3().setFromObject(fm);
    const baseW = new THREE.Vector3((fb.min.x + fb.max.x) / 2, fb.min.y, (fb.min.z + fb.max.z) / 2);
    fm.geometry = fm.geometry.clone(); fm.geometry.applyMatrix4(fm.matrixWorld);
    fm.geometry.translate(-baseW.x, -baseW.y, -baseW.z);
    this.flames.removeFromParent();
    this.flamePivot = new THREE.Group(); this.flamePivot.position.copy(this.group.worldToLocal(baseW.clone())); this.group.add(this.flamePivot);
    fm.removeFromParent(); fm.position.set(0, 0, 0); fm.rotation.set(0, 0, 0); fm.scale.set(1, 1, 1); this.flamePivot.add(fm); this.flames = fm;
    this.flames.traverse(o => { if (o.isMesh) { o.material = new THREE.MeshBasicMaterial({ color: 0xffb35c, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }); o.castShadow = false; } });   // a warm orange flame, not a white blob
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d'), rg = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,200,120,0.55)'); rg.addColorStop(0.35, 'rgba(255,150,60,0.18)'); rg.addColorStop(1, 'rgba(255,120,40,0)'); gx.fillStyle = rg; gx.fillRect(0, 0, 64, 64);
    this.flameGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flameGlow.raycast = () => {};   // (a sprite can't be raycast without a camera: never let it break a ray)
    this.flameGlow.scale.setScalar(0.14); this.flameGlow.position.set(0, (fb.max.y - fb.min.y) * 0.5, 0); this.flamePivot.add(this.flameGlow);
    this.flameState = { sx: 0, sz: 0, h: 1, tx: 0, tz: 0, th: 1, next: 0 };
    this.candleLight = new THREE.PointLight(0xffb060, 0.6, 3.5, 2); this.candleLight.position.set(this.flamePivot.position.x, fb.max.y + 0.02, zc); this.group.add(this.candleLight);
    // the chandelier: dozens of little bulbs, each flickering on its own (one real light does the lighting)
    const chand = kit.getObjectByName('Chandelier').clone(true); chand.position.set(0, 0, zc); this.group.add(chand);
    const pts = [];
    for (const [tier, r, z, n] of [[0, 0.42, 2.2, 12], [1, 0.24, 2.34, 8]])
      for (let i = 0; i < n; i++) { const a = 2 * Math.PI * (i + 0.5 * tier) / n; pts.push(new THREE.Vector3(r * Math.cos(a), z + 0.045, -r * Math.sin(a) + zc)); }
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 10, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), pts.length);
    const m4 = new THREE.Matrix4();
    pts.forEach((p, i) => { m4.makeScale(1, 1.4, 1).setPosition(p); this.bulbs.setMatrixAt(i, m4); this.bulbs.setColorAt(i, new THREE.Color(1, 0.8, 0.5)); });
    this.bulbSeed = pts.map(() => Math.random() * 100); this.bulbOut = pts.map(() => 0);
    this.group.add(this.bulbs);
    this.chandLight = new THREE.PointLight(0xffc890, 2.2, 9, 1.6); this.chandLight.position.set(0, 1.95, zc); this.group.add(this.chandLight);
    this.chandPos = new THREE.Vector3(0, 2.2, zc);
    // (after the lever, in the chase, it comes down: the frame and its bulbs hang from one pivot at the hub)
    this.chand = chand; this.cand = cand;
    this.chandRig = new THREE.Group(); this.chandRig.position.set(0, 2.1, zc); this.group.add(this.chandRig);
    chand.position.set(0, -2.1, 0); this.chandRig.add(chand);
    this.bulbs.removeFromParent(); this.bulbs.position.set(0, -2.1, -zc); this.chandRig.add(this.bulbs);
    this.shards = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.022), new THREE.MeshBasicMaterial({ color: 0xe6def2 }), 60);
    this.shards.frustumCulled = false; this.shardS = [];
    for (let i = 0; i < 60; i++) this.shards.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    this.group.add(this.shards); this.drop = null;

    // ---- Hale, the rug he dragged, the knocked-over chair, the trail
    const hz = this.pianoPos.z - 2.4;
    this.halePos = new THREE.Vector3(-0.06, 0.12, hz);   // in the middle of the aisle: his hands stay on the runner
    this.hale = kit.getObjectByName('Hale').clone(true); this.group.add(this.hale);
    this.haleNote = kit.getObjectByName('HaleNote').clone(true); this.hale.add(this.haleNote);
    this.haleNote.position.set(0, 0, 0);
    this.hale.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    this.extraColliders.push({ minX: -0.36, maxX: 0.24, minZ: hz - 1.0, maxZ: hz + 0.95, hale: true });
    const rug = kit.getObjectByName('RugPulled').clone(true); rug.position.set(-0.12, 0, this.pianoPos.z - 1.0); rug.rotation.y = 0.12; this.group.add(rug);
    rug.traverse(m => { if (m.isMesh) m.receiveShadow = true; });
    const knocked = kit.getObjectByName('DiningChair').clone(true);
    knocked.position.set(-0.47, 0.2, this.pianoPos.z - 0.72); knocked.rotation.set(0, 2.2, Math.PI / 2); this.group.add(knocked);
    this.extraColliders.push({ minX: -0.7, maxX: -0.26, minZ: knocked.position.z - 0.26, maxZ: knocked.position.z + 0.26 });
    this.makeStains();
    // quill and inkwell, knocked over on top of the piano, ink across the sheet music
    const qi = kit.getObjectByName('QuillInk').clone(true);
    qi.position.set(-1.16, 1.33, this.pianoPos.z + 0.45); qi.rotation.set(Math.PI / 2 - 0.05, 0, 0.6); this.group.add(qi);
    const inkM = new THREE.MeshStandardMaterial({ color: 0x05050a, roughness: 0.08, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 });
    const spill = new THREE.Mesh(new THREE.CircleGeometry(0.11, 18), inkM); spill.scale.set(1, 1.7, 1);
    spill.rotation.x = -Math.PI / 2; spill.position.set(-1.12, 1.322, this.pianoPos.z + 0.3); this.group.add(spill);
    const drip = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.12), inkM); drip.rotation.y = Math.PI / 2;
    drip.position.set(-1.005, 1.08, this.pianoPos.z + 0.22); this.group.add(drip);

    // ---- Hale's suitcase: one movable group, its origin at the middle of the case's underside (reset() places it)
    this.caseGroup = new THREE.Group(); this.group.add(this.caseGroup);
    for (const n of ['HaleCase', 'HaleCaseLid']) {
      const o = kit.getObjectByName(n)?.clone(true); if (!o) continue;
      o.position.add(new THREE.Vector3(1.2, -1.9, 0)); this.caseGroup.add(o);
      o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      if (n === 'HaleCaseLid') this.caseLid = o;
    }

    // ---- paintings on the end walls (over the mirrors). The lounge's back wall: the one that's never the same twice
    const wallZ = (car, front) => -15 * car + (front ? -6.75 + 0.035 : 6.75 - 0.035);
    // (only on the end-wall panels outside the washrooms: front wall right of the door, back wall left of it)
    const PAINT = [['lounge', 1, false, -0.9725], ['founder', 1, true, 0.9725], ['fruit', 0, false, -0.9725], ['sea', 0, true, 0.9725],
                   ['farm', 2, true, 0.9725], ['portrait2', 2, false, -0.9725]];
    for (const [kind, car, front, x] of PAINT) {
      const f = kit.getObjectByName('PaintingFrame').clone(true), face = kit.getObjectByName('PaintingFace').clone(true);
      for (const o of [f, face]) { o.position.set(x, 1.38, wallZ(car, front)); o.rotation.y = front ? 0 : Math.PI; this.group.add(o); }
      const P = { kind, face, frame: f, pos: new THREE.Vector3(x, 1.38, wallZ(car, front)), nz: front ? 1 : -1, car, variant: -1, lookT: 0 };
      this.paintings.push(P);
      this.paintFace(P, 0);
    }

    // ---- the lever (placed in reset(): it moves every game)
    this.lever = kit.getObjectByName('C3Lever').clone(true);
    this.leverHandle = kit.getObjectByName('C3Lever_Handle').clone(true);
    this.lever.add(this.leverHandle); this.leverHandle.position.set(0, -0.12, 0.08);
    this.group.add(this.lever);
    this.leverSpots = this.makeLeverSpots();
    this.makeKeyLabels();
    this.train.colliders.push(...this.extraColliders);
  }

  /** Blood: wet, glossy and raised (it catches the light), with clots and bits in it, a drag smear from the piano to
   *  where he fell, spatter on the keys, a dried dark rim round the edges. */
  makeStains() {
    const rnd = (a, b) => a + Math.random() * (b - a);
    // a bumpy normal map: the surface of something thick that has started to set
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), h = new Float32Array(N * N);
    for (let k = 0; k < 90; k++) {
      const cx = Math.random() * N, cy = Math.random() * N, r = rnd(2, 14), a = rnd(-1, 1);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let dx = Math.abs(x - cx), dy = Math.abs(y - cy); dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy);
        const d = (dx * dx + dy * dy) / (r * r); if (d < 1) h[y * N + x] += a * (1 - d) ** 2;
      }
    }
    const img = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const H = (i, j) => h[((j + N) % N) * N + ((i + N) % N)];
      const nx = (H(x - 1, y) - H(x + 1, y)) * 1.2, ny = (H(x, y - 1) - H(x, y + 1)) * 1.2, l = Math.hypot(nx, ny, 1), o = (y * N + x) * 4;
      img.data[o] = (nx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const nmap = new THREE.CanvasTexture(c); nmap.wrapS = nmap.wrapT = THREE.RepeatWrapping; nmap.repeat.set(1.5, 1.5);
    const wet = new THREE.MeshPhysicalMaterial({ color: 0x2c0104, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04,
      normalMap: nmap, normalScale: new THREE.Vector2(0.14, 0.14), specularIntensity: 1, sheen: 0.3, sheenColor: new THREE.Color(0x601010),
      polygonOffset: true, polygonOffsetFactor: -2 });
    const dried = new THREE.MeshStandardMaterial({ color: 0x1e0906, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1 });
    const clot = new THREE.MeshPhysicalMaterial({ color: 0x230103, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15 });
    const pale = new THREE.MeshPhysicalMaterial({ color: 0x6a3a30, roughness: 0.45, clearcoat: 0.5 });     // bits of something that isn't blood
    // a raised puddle: an irregular outline, a low dome with a meniscus at the edge
    const blob = (rx, rz, height, seed = Math.random() * 9) => {
      const S = 40, R = 6, pos = [], idx = [];
      const rad = t => 1 + 0.18 * Math.sin(3 * t + seed) + 0.1 * Math.sin(7 * t + seed * 2) + 0.06 * Math.sin(13 * t + seed * 3);
      pos.push(0, height, 0);
      for (let r = 1; r <= R; r++) for (let s2 = 0; s2 < S; s2++) {
        const t = s2 / S * Math.PI * 2, u = r / R, k = rad(t) * u;
        const y = height * (u < 0.8 ? 1 - 0.15 * u * u : Math.max(0, (1 - u) / 0.2) ** 0.6 * 0.9);
        pos.push(Math.cos(t) * rx * k, y, Math.sin(t) * rz * k);
      }
      for (let s2 = 0; s2 < S; s2++) idx.push(0, 1 + (s2 + 1) % S, 1 + s2);
      for (let r = 1; r < R; r++) for (let s2 = 0; s2 < S; s2++) {
        const a0 = 1 + (r - 1) * S + s2, a1 = 1 + (r - 1) * S + (s2 + 1) % S, b0 = a0 + S, b1 = a1 + S;
        idx.push(a0, a1, b1, a0, b1, b0);
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] * 2, pos[i + 2] * 2);
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals(); return geo;
    };
    const pool = (x, y, z, rx, rz, height, rot = Math.random() * 6, rim = true) => {
      const m = new THREE.Mesh(blob(rx, rz, height), wet); m.position.set(x, y, z); m.rotation.y = rot; this.group.add(m);
      if (rim) { const d = new THREE.Mesh(blob(rx * 1.08, rz * 1.08, 0.0008), dried); d.position.set(x, y - 0.0005, z); d.rotation.y = rot; this.group.add(d); }
      return m;
    };
    const lump = (x, y, z, r, mat = clot) => {
      const geo = new THREE.IcosahedronGeometry(r, 1), P = geo.attributes.position;
      for (let i = 0; i < P.count; i++) { const k = 0.7 + Math.random() * 0.5; P.setXYZ(i, P.getX(i) * k, P.getY(i) * k * 0.45, P.getZ(i) * k); }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = Math.random() * 6; this.group.add(m);
    };
    // (kept for later: when she eats part of him, fresh blood goes where it happened)
    this.goreKit = { pool, lump, clot, pale, rnd };
    // from the piano to where he fell: drops (with satellites), then a long smear where he was dragged / crawled
    const a = new THREE.Vector3(-0.5, 0, this.pianoPos.z - 0.2), b = new THREE.Vector3(this.halePos.x + 0.05, 0, this.halePos.z + 0.6);
    for (let i = 0; i < 7; i++) {
      const t = i / 10, p = a.clone().lerp(b, t), x = p.x + rnd(-0.1, 0.1), z = p.z + rnd(-0.08, 0.08), r = rnd(0.014, 0.03);
      pool(x, 0.006, z, r, r * rnd(1, 1.4), 0.0022);
      for (let k = 0; k < 4; k++) { const an = Math.random() * 6, d = r * rnd(1.4, 2.6); pool(x + Math.cos(an) * d, 0.006, z + Math.sin(an) * d, 0.003, 0.003, 0.001, 0, false); }
    }
    const dir = b.clone().sub(a), len = dir.length(), rotS = Math.atan2(dir.x, dir.z);
    for (let i = 0; i < 5; i++) {                                         // the smear: long, thinning streaks
      const t = 0.62 + i * 0.07, p = a.clone().lerp(b, t);
      pool(p.x + rnd(-0.04, 0.04), 0.0055, p.z, rnd(0.03, 0.05), len * 0.06, 0.0012, rotS, true);
    }
    // under him: the big pool, thick, with clots and bits settled in it
    const H = this.halePos;
    pool(H.x + 0.02, 0.004, H.z - 0.35, 0.3, 0.4, 0.0045);
    pool(H.x + 0.2, 0.0042, H.z - 0.05, 0.12, 0.16, 0.0035);
    for (let k = 0; k < 9; k++) lump(H.x + rnd(-0.2, 0.22), 0.007, H.z - 0.35 + rnd(-0.28, 0.28), rnd(0.008, 0.02));
    for (let k = 0; k < 3; k++) lump(H.x + rnd(-0.15, 0.15), 0.006, H.z - 0.35 + rnd(-0.2, 0.2), rnd(0.005, 0.01), pale);
    for (let k = 0; k < 5; k++) lump(H.x + rnd(-0.2, 0.2), 0.0065, H.z - 0.35 + rnd(-0.3, 0.3), rnd(0.003, 0.006));
  }

  /** Fresh blood where she ate: a wide glossy pool, clots and bits in it (cleared on a new game). */
  addGore(at) {
    const K = this.goreKit; if (!K) return;
    const before = this.group.children.length;
    K.pool(at.x, 0.0048, at.z, 0.22 + Math.random() * 0.08, 0.3 + Math.random() * 0.1, 0.005);
    K.pool(at.x + K.rnd(-0.25, 0.25), 0.005, at.z + K.rnd(-0.25, 0.25), 0.1, 0.14, 0.004);
    for (let i = 0; i < 8; i++) K.lump(at.x + K.rnd(-0.2, 0.2), 0.008, at.z + K.rnd(-0.25, 0.25), K.rnd(0.008, 0.022));
    for (let i = 0; i < 4; i++) K.lump(at.x + K.rnd(-0.15, 0.15), 0.007, at.z + K.rnd(-0.2, 0.2), K.rnd(0.006, 0.012), K.pale);
    (this.goreAdded || (this.goreAdded = [])).push(...this.group.children.slice(before));
  }
  clearGore() { for (const m of this.goreAdded || []) m.removeFromParent(); this.goreAdded = []; }

  /** Letters over the one octave that still plays (C to C), on a strip of card along the back of the keys. */
  makeKeyLabels() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#d9cdb0'; g.fillRect(0, 0, 1024, 64);
    g.fillStyle = '#2a1c10'; g.font = 'bold 36px Georgia'; g.textAlign = 'center';
    const zs = this.pianoKeys.map(k => k.getWorldPosition(new THREE.Vector3()).z);
    const z0 = zs[0] + 0.014, z1 = zs[12] - 0.014;
    zs.forEach((z, i) => {
      const u = (z - z0) / (z1 - z0);
      g.font = BLACK.includes(i) ? 'bold 26px Georgia' : 'bold 36px Georgia';
      g.fillText(KEYS[i], u * 1024, BLACK.includes(i) ? 26 : 54);
    });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(z1 - z0), 0.04), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    m.rotation.y = Math.PI / 2;
    m.position.set(-0.984, 0.8, (z0 + z1) / 2);
    this.group.add(m); this.keyLabel = m;
  }

  /** Where the lever can be: tucked-away places all over the carriage, never right by the red door. */
  makeLeverSpots() {
    const S = [];
    const add = (kind, label, car, k, side, x, h, dz, rot) => S.push({ kind, label, car, pos: new THREE.Vector3(side > 0 ? -x : x, h, -15 * car - BAY(k) + dz * (side > 0 ? -1 : 1)), rotY: rot + (side > 0 ? Math.PI : 0) });
    this.layout.forEach((cfg, car) => {
      for (const [sideKey, side] of [['L', -1], ['R', 1]]) cfg[sideKey].forEach((w, k) => {
        if (w === 'booth' || w === 'boothT' || w === 'hale') add('booth', 'low on the wall between the seats', car, k, side, -1.43, 0.3, 0, Math.PI / 2);
        if (w === 'bar') add('bar', 'behind the bar', car, k, side, -1.23, 0.45, -0.3, Math.PI / 2);
        if (w === 'desk') add('desk', 'under a writing desk', car, k, side, -1.38, 0.3, -0.3, Math.PI / 2);
        if (w === 'sofa' || w === 'armchair') add('sofa', 'beside a sofa or armchair', car, k, side, -1.43, 0.95, 0.95, Math.PI / 2);
      });
    });
    return S;
  }

  /** New game: lever spot, drawer junk, Hale face-down, the case shut, the music box shut, the piano silent. */
  reset(frontZ) {
    this.chandReset();
    const r = n => Math.floor(Math.random() * n);
    const pool = this.leverSpots.filter(s => Math.abs(s.pos.z - frontZ) > 7);
    const kinds = [...new Set(pool.map(s => s.kind))], kind = kinds[r(kinds.length)];   // a kind of place first, then one of them
    const of = pool.filter(s => s.kind === kind), spot = of[r(of.length)];
    this.leverSpot = spot;
    this.lever.position.copy(spot.pos); this.lever.rotation.set(0, spot.rotY, 0);
    this.leverHandle.rotation.x = 0;
    for (const d of this.drawers) { d.opened = false; d.read = false; d.content = JUNK[r(JUNK.length)]; }
    this.found = { note: false, case: false, box: false, book: false };
    this.flipped = false; this.noteTaken = false;
    this.hale.position.copy(this.halePos); this.hale.rotation.set(0, 0.06, Math.PI);   // face down, reaching for the front door
    this.haleNote.visible = true;
    this.hale.visible = !this.body;                     // the rigged Hale (hale.glb) replaces the simple one when it's there
    if (this.body) {
      this.body.unmaim?.(); this.clearGore();
      this.body.place(new THREE.Vector3(this.halePos.x, 0.11, this.halePos.z));
      this.body.setPose(1, 0); this.body.loll = 0; this.body.update(0); this.body.note.visible = true;
      for (const a of this.body.arms) a.visible = false;
    }
    if (this.caseLid) this.caseLid.rotation.set(0, 0, 0);
    // the suitcase: a kind of place first (a seat, a table, a rack), then one of them, in any car
    const ck = ['seat', 'table', 'rack'][r(3)], ofKind = this.caseSpots.filter(q => q.kind === ck);
    const carsWith = [...new Set(ofKind.map(q => q.car))], inCar = carsWith[r(carsWith.length)];   // then a car (so each car is as likely)
    const cs = ofKind.filter(q => q.car === inCar), cq = cs[r(cs.length)];
    this.caseSpot = cq;
    this.caseGroup.position.copy(cq.pos); this.caseGroup.rotation.set(0, cq.rotY + (Math.random() - 0.5) * 0.25, 0);
    this.casePos = cq.pos.clone().setY(cq.pos.y + 0.09);
    // the songbook: in one of the writing desks' drawers in the library
    const bd = this.drawers[r(this.drawers.length)];
    bd.content = 'songbook';
    if (this.musicLid) this.musicLid.rotation.set(0, 0, 0);
    // the music box: behind the bar (its home) or put down somewhere else (a booth table or seat, a writing desk), any car
    if (this.musicGroup) {
      const away = p => p.distanceTo(this.casePos) > 0.6 && (!this.leverSpot?.pos || p.distanceTo(this.leverSpot.pos) > 0.6);
      const spots = [{ pos: this.musicHome.pos, rotY: 0, kind: 'bar' }];
      for (const q of this.caseSpots) if ((q.kind === 'table' || q.kind === 'seat') && away(q.pos)) spots.push({ pos: q.pos.clone(), rotY: q.rotY - (this.musicHome.rotY), kind: q.kind });
      for (const d of this.drawers.filter((d, i) => i % 3 === 0)) {    // one per desk: on top of it
        const top = d.pos.clone(); top.x += Math.sign(top.x) * 0.2; top.y = 0.785;
        if (away(top)) spots.push({ pos: top, rotY: (top.x > 0 ? Math.PI : 0) - this.musicHome.rotY + (Math.random() - 0.5) * 0.4, kind: 'desk' });
      }
      // a kind of place first (so each is as likely), then a car, then one of them
      const kinds = ['table', 'seat', 'desk'].filter(k => spots.some(q => q.kind === k));
      let pick = spots[0];
      if (Math.random() > 0.25 && kinds.length) {
        const kind = kinds[r(kinds.length)], of = spots.filter(q => q.kind === kind), carOf = q => Math.round(-q.pos.z / 15);
        const cs = [...new Set(of.map(carOf))], car = cs[r(cs.length)], inCar = of.filter(q => carOf(q) === car);
        pick = inCar[r(inCar.length)];
      }
      this.musicGroup.position.copy(pick.pos); this.musicGroup.rotation.set(0, pick.rotY, 0);
      this.musicGroup.updateMatrixWorld(true);
      this.musicSpot = pick.kind;
      this.musicPos = pick.pos.clone().setY(pick.pos.y + 0.06);
    }
    this.progress = 0; this.solved = false; this.pulled = false; this.lock = 0;
    for (const k of this.pianoKeys) k.rotation.set(0, 0, 0);
    this.red = 0; this.dimAll = 0; this.group.position.z = 0;
    for (const P of this.paintings) { P.variant = -1; this.paintFace(P, 0); }
  }

  // ------------------------------------------------------------ the writing (all in Hale's hand)
  pocketNote() {
    return `My name is <b>Charles Hale</b>. I was the signalman on this train. If you are reading this, you got further than the others.

Every time a switch is thrown I hear it. A piano. The same tune, only a few notes, then gone. I think the train is playing it.

There is a piano in this car. I've been trying to find the tune on it. Six I'm sure of:

<span class="notes">D — F — A — G♯ — A — E</span>

After that I can't hear it clearly. Two more, maybe. Then two.

She doesn't like it when I play. She comes every time. <u>Play a little, then hide.</u>

My pages are in my case. I had it with me, I put it down somewhere in these cars and I can't think where. A seat. A rack. A table.

I nearly have it. If I'm`;
  }
  casePages() {
    return [
      ['Journal — first night', `Same tunnel. Same lamp with the cracked glass. I've passed it eleven times. <s>We are</s> We're going in a circle.`],
      ['Journal — the green car', `Left a note by the relay for whoever comes next. Don't know why. Felt like someone would.`],
      ['Journal — the lounge', `She didn't climb before. Today she was on the ceiling. She's changing. Like she's running out of time too.

She cries over them afterwards. I watched her sit with the conductor for an hour.`],
      ['Loose page', `Note 7: <s>G?</s> no — too bright. <s>E?</s> no.
Note 8: lower than 7. <s>D?</s>
I can't hear the end of it any more.`],
      ['Journal — last entry', `${!this.musicSpot || this.musicSpot === 'bar'
        ? "Found a <b>music box</b>. It's on the bar. It plays the next part of the tune. I think. It's so quiet."
        : `Found a <b>music box</b>. It plays the next part of the tune. I think. It's so quiet. She came while I had it, so I put it down ${this.musicWhere()} and hid. It's still there.`}
The rest is in a <b>songbook</b>. I hid it in a drawer of one of the writing desks in the library car. Someone had pencilled the ending in.
She's close.`],
      ...(this.solved ? [['Journal — a page that wasn\'t there before', `I don't think she wants us dead. I think she wants it finished. Every time someone gets close to the end, she gets closer to them.
If you're reading this, don't play the last two notes.
<span class="herline">too late. thank you for finishing it.</span>`]] : []),
      ['In the case', `A ticket stub for a station called Ashby Vale (you've never heard of it) · a photograph of an empty platform in daylight · a pocket watch, stopped.`],
    ];
  }
  /** Where the music box is this game, said the way Hale would (no car named: you still have to look). */
  musicWhere() { return { bar: 'on the bar counter', table: 'on a table in one of the booths', seat: 'on a seat in one of the booths', desk: 'on one of the writing desks' }[this.musicSpot] || 'on the bar counter'; }
  musicBoxText() {
    return `Inside the lid, scratched into the wood with a pin:

<span class="notes">7 · F &nbsp;&nbsp; 8 · E</span>

"It plays them over and over. Then the spring runs down." — C. H.`;
  }
  songbookText() {
    return `A songbook, the corner of one page folded down. The tune is pencilled across the top, and the last two notes are ringed:

<span class="notes">… ? — ? — <u>D</u> — <u>C♯</u></span>

In the margin, Hale's hand: "9 and 10. Down, then the dark key just below."`;
  }
  /** What you know of the tune so far (for the piano and the journal). */
  knownTune() {
    return MEL.map((k, i) => (i < 6 ? this.found.note : i < 8 ? this.found.box : this.found.book) ? KEYS[k] : '?');
  }
  allNotes() { return this.found.note && this.found.box && this.found.book; }

  // ------------------------------------------------------------ paintings
  paintFace(P, variant) {
    if (P.variant === variant) return;
    P.variant = variant;
    const c = document.createElement('canvas'); c.width = 512; c.height = 400;
    const g = c.getContext('2d');
    const k = P.kind;
    if (k === 'lounge') drawLounge(g, variant);
    else if (k === 'fruit') drawFruit(g);
    else if (k === 'sea' || k === 'sea2') drawSea(g, k === 'sea2');
    else if (k === 'farm') drawFarm(g);
    else drawPortrait(g, k === 'portrait2');
    // old varnish and grain
    g.fillStyle = 'rgba(80,60,20,0.18)'; g.fillRect(0, 0, 512, 400);
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; g.fillRect(Math.random() * 512, Math.random() * 400, 2, 2); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    P.face.traverse(m => {
      if (!m.isMesh) return;
      if (!m.userData.uv) {
        const geo = m.geometry.clone(); geo.computeBoundingBox();
        const b = geo.boundingBox, p = geo.attributes.position, uv = new THREE.Float32BufferAttribute(p.count * 2, 2);
        for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - b.min.x) / (b.max.x - b.min.x), (p.getY(i) - b.min.y) / (b.max.y - b.min.y));
        geo.setAttribute('uv', uv); m.geometry = geo; m.userData.uv = true;
      }
      m.material?.map?.dispose?.();
      m.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
    });
  }
  /** The lounge painting changes only while nobody is looking at it. */
  updatePaintings(dt, cam, look) {
    for (const P of this.paintings) {
      if (P.kind !== 'lounge') continue;
      const to = P.pos.clone().sub(cam.position); const d = to.length(); to.normalize();
      const seen = d < 9 && to.dot(look) > 0.75 && (cam.position.z - P.pos.z) * P.nz > 0;
      if (seen) P.lookT += dt;
      else if (P.lookT > 1.5) {                      // you looked, you looked away: next time it's different
        P.lookT = 0;
        P.seenTimes = (P.seenTimes || 0) + 1;
        const v = P.seenTimes >= 3 && !P.figureShown && Math.random() < 0.5 ? 3 : 1 + Math.floor(Math.random() * 2);
        if (v === 3) P.figureShown = true;
        this.paintFace(P, v === P.variant ? (v % 2) + 1 : v);
      }
    }
  }

  // ------------------------------------------------------------ per-frame visuals
  update(t, dt, near) {
    // chandelier: every bulb flickers on its own; when she's close the whole thing stutters
    const col = new THREE.Color();
    let sum = 0;
    const red = this.red || 0;
    this.updateDrop(dt);
    for (let i = 0; i < this.bulbSeed.length; i++) {
      const s = this.bulbSeed[i];
      if (this.bulbOut[i] > 0) this.bulbOut[i] -= dt;
      else if (Math.random() < dt * (0.03 + (near < 6 ? 0.5 : 0) + red * 0.3)) this.bulbOut[i] = 0.05 + Math.random() * (near < 6 ? 0.4 : 0.25);
      let v = this.bulbOut[i] > 0 ? 0.05 : 0.8 + 0.2 * Math.sin(t * (9 + s % 5) + s) * Math.sin(t * 2.3 + s * 3);
      if (near < 6 && Math.sin(t * 31 + s) > 0.7) v *= 0.3;
      v *= (1 - 0.35 * red) * (1 - (this.dimAll || 0));
      if (this.chandDead) v = (i % 7 === 3 && Math.random() < 0.07) ? 1.8 : 0.0;   // smashed: dark, but for a couple of sparking bulbs
      sum += v;
      col.setRGB(v * (1.6 + 0.4 * red), v * (1.15 - 1.0 * red), v * (0.7 - 0.6 * red));
      this.bulbs.setColorAt(i, col);
    }
    this.bulbs.instanceColor.needsUpdate = true;
    const avg = sum / this.bulbSeed.length;
    this.chandLight.intensity = 2.4 * avg; this.chandLight.color.setRGB(1, 0.78 - 0.6 * red, 0.56 - 0.5 * red);
    if (this.flamePivot) { this.flamePivot.visible = !this.candleOut && !this.chandDead; }
    if (this.candleOut || this.chandDead) this.candleLight.intensity = 0;          // blown out (by someone): no flame, no glow
    else if (this.flamePivot) {                                     // the flame: drifts to a new random lean / height every so often, with a fast flutter on top
      const F = this.flameState, dt = Math.min(0.1, t - (F.lt ?? t)); F.lt = t;
      if (t > F.next) { F.tx = (Math.random() - 0.5) * 0.28; F.tz = (Math.random() - 0.5) * 0.28; F.th = 0.82 + Math.random() * 0.42; F.next = t + 0.15 + Math.random() * 0.9; if (Math.random() < 0.08) F.th = 0.6; }
      const k = 1 - Math.exp(-dt * 7);
      F.sx += (F.tx - F.sx) * k; F.sz += (F.tz - F.sz) * k; F.h += (F.th - F.h) * k;
      const fl = 0.05 * Math.sin(t * 31 + Math.sin(t * 7)) + 0.03 * Math.sin(t * 53.7);
      this.flamePivot.rotation.set(F.sx + fl * 0.6, 0, F.sz - fl * 0.4);
      const B = 1.35; this.flamePivot.scale.set(B * (1 - (F.h - 1) * 0.35 + fl * 0.3), B * (F.h + fl), B * (1 - (F.h - 1) * 0.35 - fl * 0.2));
      this.flameGlow.material.opacity = 0.75 + 0.25 * F.h;
      this.candleLight.intensity = (0.42 + 0.22 * F.h + 0.08 * fl) * (1 - 0.5 * red);
    } else this.candleLight.intensity = (0.5 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.3)) * (1 - 0.5 * red);
    this.flames.scale.y = 1 + 0.12 * Math.sin(t * 17);
  }

  /** What's in reach: Hale, his case, the music box, the songbook, the piano, a drawer, the table, the lever. */
  near(p, look, opts) {
    const cands = [];
    const add = (kind, pos, d, extra = {}) => cands.push({ kind, pos, d, ...extra });
    const dist = q => Math.hypot(p.x - q.x, p.z - q.z);
    if (this.haleAway) { /* he's at the piano */ } else if (!this.noteTaken) { const hp = this.halePos.clone().setY(0.25); const d = dist(hp); if (d < 1.5) add('hale', hp, d); }
    else { const hp = this.halePos.clone().setY(0.25); const d = dist(hp); if (d < 1.3) add('hale', hp, d); }
    if (this.casePos && dist(this.casePos) < 1.3) add('case', this.casePos, dist(this.casePos));
    if (this.musicPos && dist(this.musicPos) < 1.4) add('box', this.musicPos, dist(this.musicPos));
    if (this.pianoPos && dist(this.pianoPos) < 1.2 && !this.solved && !this.haleAway) add('piano', new THREE.Vector3(-0.95, 0.75, this.pianoPos.z), dist(this.pianoPos));
    for (const s of this.drawers) if (dist(s.pos) < 1.1) add('drawer', s.pos, dist(s.pos), { s });
    for (const P of this.paintings) if (dist(P.pos) < 2 && (p.z - P.pos.z) * P.nz > 0.05) add('painting', P.pos, dist(P.pos), { P, wall: true });
    const T = this.table;
    if (T && !opts?.under) for (const end of [-1, 1]) {                       // the two open ends of the table
      const ep = new THREE.Vector3(0, 0.4, T.z + end * (T.hz + 0.05));
      if (Math.abs(p.x) < 0.5 && Math.abs(p.z - ep.z) < 0.8 && (p.z - T.z) * end > 0) add('table', ep, dist(ep), { end });
    }
    if (this.leverSpot && dist(this.leverSpot.pos) < 1.6 && (this.leverSpot.kind !== 'bar' || this.behindBar(p))) add('lever', this.leverSpot.pos, dist(this.leverSpot.pos));   // behind the bar: only from behind it
    let best = null, bs = Infinity;
    for (const c of cands) {
      const dx = c.pos.x - p.x, dy = c.pos.y - p.y, dz = c.pos.z - p.z, L = Math.hypot(dx, dy, dz) || 1;
      const facing = (dx * look.x + dy * look.y + dz * look.z) / L;
      if (c.wall && facing < 0.9) continue;
      if (c.kind === 'lever' && facing < 0.6) continue;              // you have to actually spot it
      if (c.kind === 'case' && facing < (this.caseSpot?.kind === 'rack' ? 0.85 : 0.7)) continue;   // only when you're looking right at it
      if (c.kind === 'table') { if (facing < -0.2) continue; }
      else if (facing < 0.3) continue;
      const score = (c.d + 0.4) * (1.08 - facing);
      if (score < bs) { bs = score; best = c; }
    }
    return best;
  }

  /** Under the table? Its footprint. */
  underBounds() { const T = this.table; return { minX: -0.26, maxX: 0.26, minZ: T.z - T.hz + 0.18, maxZ: T.z + T.hz - 0.18 }; }
  /** Where she can walk at z: the aisle, except round the table (a side lane) and past Hale. */
  aisleX(z, x) {
    const T = this.table;
    if (T && Math.abs(z - T.z) < T.hz + 0.9) return 1.07;     // the bar and the piano block the left side: round the right
    if (this.halePos && z < this.halePos.z + 1.5 && z > this.halePos.z - 1.9) return 0.54;
    return 0;
  }
  // ---- the chandelier coming down (once, in the chase after the lever)
  dropChandelier() { if (this.drop || !this.chandRig) return false; this.drop = { t: 0, v: 0, landed: false }; return true; }
  chandReset() {
    if (!this.chandRig) return;
    this.drop = null; this.chandDead = false; this.onImpact = null;
    this.chandRig.position.y = 2.1; this.chandRig.rotation.set(0, 0, 0); this.cand.visible = true;
    const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 60; i++) this.shards.setMatrixAt(i, z); this.shards.instanceMatrix.needsUpdate = true; this.shardS = [];
    for (const L of this.dropLamps || []) if (L.mode === 'faulty') L.mode = 'on'; this.dropLamps = [];
  }
  updateDrop(dt) {
    const D = this.drop, R = this.chandRig; if (!D) return;
    D.t += dt;
    if (!D.landed) {
      D.v += 9.8 * dt; R.position.y -= D.v * dt; R.rotation.z = Math.min(0.42, D.t * 0.9); R.rotation.x = Math.min(0.16, D.t * 0.35);
      if (R.position.y <= 0.9) {
        R.position.y = 0.9; D.landed = true; D.lt = D.t; this.chandDead = true; this.candleOut = true; this.cand.visible = false;
        const zc = this.chandPos.z;
        this.shardS = Array.from({ length: 60 }, () => {
          const a = Math.random() * 6.283, r = 0.15 + Math.random() * 0.3, sp = 1 + Math.random() * 2.4;
          return { p: new THREE.Vector3(r * Math.cos(a), 0.95, zc + r * Math.sin(a)), v: new THREE.Vector3(Math.cos(a) * sp, 1 + Math.random() * 2, Math.sin(a) * sp), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), w: (Math.random() - 0.5) * 30, s: 0.6 + Math.random() * 0.9, rest: false };
        });
        this.onImpact?.(); this.onImpact = null;
      }
    } else {                                                        // a jolt as it settles on the table
      const k = D.t - D.lt;
      R.position.y = 0.9 + Math.max(0, Math.sin(k * 14)) * 0.04 * Math.exp(-k * 6);
      R.rotation.z = 0.42 + Math.sin(k * 11) * 0.05 * Math.exp(-k * 5);
    }
    if (!this.shardS.length) return;
    const T = this.table, m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    this.shardS.forEach((S, i) => {
      if (!S.rest) {
        S.v.y -= 9.8 * dt; const py = S.p.y; S.p.addScaledVector(S.v, dt); S.r.x += S.w * dt; S.r.y += S.w * 0.7 * dt;
        const onTable = Math.abs(S.p.x - T.x) < T.hx && Math.abs(S.p.z - T.z) < T.hz, floor = onTable && py >= 0.78 ? 0.785 : 0.012;
        if (S.p.y < floor) { S.p.y = floor; S.v.y *= -0.25; S.v.x *= 0.5; S.v.z *= 0.5; S.w *= 0.5; if (Math.abs(S.v.y) < 0.3) S.rest = true; }
      }
      this.shards.setMatrixAt(i, m.compose(S.p, q.setFromEuler(S.r), sc.setScalar(S.s)));
    });
    this.shards.instanceMatrix.needsUpdate = true;
    if (this.shardS.every(S => S.rest)) this.shardS = [];   // (all settled: they stay where they fell)
  }
  /** The chandelier hangs here: she can't crawl across the ceiling through it (she drops down and climbs back up). */
  noCeiling(z) { return this.chandPos && Math.abs(z - this.chandPos.z) < 2.3; }
  /** Keep a wander / search spot out of the furniture in the middle of the lounge. */
  fixTarget(v) {
    const T = this.table;
    if (T && Math.abs(v.z - T.z) < T.hz + 0.9) { v.x = 1.07; }
    else if (this.halePos && v.z < this.halePos.z + 1.4 && v.z > this.halePos.z - 1.8 && v.x < 0.4) v.x = 0.54;
    // never a spot inside a piece of furniture (a bay with the bar, the piano stool, the fallen chair...): step back towards the aisle
    for (let pass = 0; pass < 2; pass++) {
      const c = (this.extraColliders || []).find(k => v.x > k.minX - 0.2 && v.x < k.maxX + 0.2 && v.z > k.minZ - 0.2 && v.z < k.maxZ + 0.2);
      if (!c) break;
      v.x = pass ? this.aisleX(v.z, v.x) : THREE.MathUtils.clamp(v.x < 0 ? c.maxX + 0.22 : c.minX - 0.22, -1.2, 1.2);
    }
    return v;
  }
  /** Tucked behind the bar? (cover) */
  behindBar(p) {
    const B = this.barZone; if (!B) return false;
    const sx = B.side > 0 ? 1 : -1;
    return Math.abs(p.z - B.z) < 0.62 && p.x * sx > 0.82;
  }
  coverAt(p) {
    if (this.behindBar(p)) return 'bar';
    const car = THREE.MathUtils.clamp(Math.round(-p.z / 15), 0, 2);
    const k = THREE.MathUtils.clamp(Math.round((-15 * car - p.z) / 1.9 + 3), 0, 6);
    const what = this.layout?.[car]?.[p.x < 0 ? 'L' : 'R']?.[k];
    return what === 'booth' || what === 'boothT' || what === 'hale' ? 'booth' : 'cover';
  }
}

// ---------------------------------------------------------------- the paintings (plain canvas brushwork)
function soft(g, f) { g.save(); g.filter = 'blur(1.2px)'; f(); g.restore(); }
function drawLounge(g, v) {
  // a painting of this very lounge, empty. v: 0 as it is · 1 a chair moved · 2 a lamp out · 3 a figure at the far end
  const grd = g.createLinearGradient(0, 0, 0, 400); grd.addColorStop(0, '#4a3c5e'); grd.addColorStop(1, '#2a2030');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 400);
  soft(g, () => {
    g.fillStyle = '#6b5a84'; g.beginPath(); g.moveTo(0, 60); g.lineTo(200, 150); g.lineTo(200, 290); g.lineTo(0, 400); g.fill();     // left wall
    g.beginPath(); g.moveTo(512, 60); g.lineTo(312, 150); g.lineTo(312, 290); g.lineTo(512, 400); g.fill();                         // right wall
    g.fillStyle = '#c9b48a'; g.beginPath(); g.moveTo(0, 0); g.lineTo(512, 0); g.lineTo(312, 150); g.lineTo(200, 150); g.fill();  // ceiling
    g.fillStyle = '#3a2a44'; g.beginPath(); g.moveTo(0, 400); g.lineTo(512, 400); g.lineTo(312, 290); g.lineTo(200, 290); g.fill(); // floor
    g.fillStyle = '#7a1418'; g.fillRect(232, 178, 48, 112);                                                                       // the red door
    g.fillStyle = '#e8c890'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(256 + 46 * Math.cos(i / 9 * 6.28), 70 + 10 * Math.sin(i / 9 * 6.28), 5, 0, 7); g.fill(); }  // chandelier
    g.fillStyle = '#f0e6d0'; g.fillRect(205, 255, 102, 26); g.fillStyle = '#d8ccb4'; g.fillRect(205, 281, 102, 26);               // the table
    g.fillStyle = '#120a08'; g.fillRect(28, 210, 70, 120); g.fillStyle = '#e8e0cc'; g.fillRect(36, 262, 58, 8);                    // piano
    const chair = (x, y, s) => { g.fillStyle = '#8f7aa8'; g.fillRect(x, y, 16 * s, 20 * s); g.fillStyle = '#3a2418'; g.fillRect(x, y - 16 * s, 4 * s, 16 * s); };
    chair(186, 262, 1); chair(318, 262, 1);
    if (v === 1) chair(150, 310, 1.3); else chair(186, 290, 1.2);                                                                  // a chair that's moved
    chair(318, 290, 1.2);
    for (const [x, y] of [[120, 175], [392, 175], [160, 205], [352, 205]]) {                                                       // wall lamps
      const out = v === 2 && x === 392;
      g.fillStyle = out ? '#2a2418' : '#ffd890'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill();
    }
    if (v === 3) {                                                                                                                  // someone stands at the far end
      g.fillStyle = '#0a0608'; g.beginPath(); g.ellipse(256, 222, 4, 6, 0, 0, 7); g.fill(); g.fillRect(251, 228, 10, 46);
      g.fillStyle = '#d8d0c0'; g.fillRect(254, 219, 4, 4);
    }
  });
}
function drawFruit(g) {
  g.fillStyle = '#2a1e18'; g.fillRect(0, 0, 512, 400);
  soft(g, () => {
    g.fillStyle = '#5a4030'; g.fillRect(0, 280, 512, 120);
    g.fillStyle = '#b8a888'; g.beginPath(); g.ellipse(256, 290, 150, 34, 0, 0, 7); g.fill();
    for (const [x, y, r, c] of [[200, 250, 38, '#8a2a1a'], [262, 238, 44, '#c8962a'], [320, 255, 36, '#6a7a2a'], [240, 210, 26, '#5a1a4a'], [290, 205, 22, '#5a1a4a']]) {
      g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,240,200,0.25)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.3, 0, 7); g.fill();
    }
  });
}
function drawSea(g, calm) {
  const grd = g.createLinearGradient(0, 0, 0, 400); grd.addColorStop(0, calm ? '#5a6a7a' : '#2a3038'); grd.addColorStop(1, '#101418');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 400);
  soft(g, () => {
    for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(200,210,220,${0.15 + 0.05 * i})`; g.lineWidth = 6; g.beginPath(); for (let x = 0; x <= 512; x += 16) g.lineTo(x, 220 + i * 20 + Math.sin(x / (calm ? 60 : 30) + i) * (calm ? 5 : 14)); g.stroke(); }
    g.fillStyle = '#1a1210'; g.beginPath(); g.moveTo(230, 235); g.lineTo(300, 235); g.lineTo(290, 250); g.lineTo(240, 250); g.fill();
    g.fillRect(262, 180, 4, 56); g.fillStyle = '#c8c0b0'; g.beginPath(); g.moveTo(266, 182); g.lineTo(296, 228); g.lineTo(266, 228); g.fill();
  });
}
function drawFarm(g) {
  const grd = g.createLinearGradient(0, 0, 0, 400); grd.addColorStop(0, '#9ab0c0'); grd.addColorStop(1, '#d8d0b0');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 400);
  soft(g, () => {
    g.fillStyle = '#6a7a3a'; g.beginPath(); g.moveTo(0, 250); g.quadraticCurveTo(256, 190, 512, 240); g.lineTo(512, 400); g.lineTo(0, 400); g.fill();
    g.fillStyle = '#8a3a2a'; g.fillRect(300, 200, 70, 45); g.fillStyle = '#4a2a1a'; g.beginPath(); g.moveTo(292, 202); g.lineTo(335, 170); g.lineTo(378, 202); g.fill();
    for (const [x, y] of [[120, 290], [170, 300], [210, 285]]) { g.fillStyle = '#f0ece0'; g.fillRect(x, y, 26, 14); g.fillStyle = '#1a1a1a'; g.fillRect(x + 8, y + 2, 8, 6); }
  });
}
function drawPortrait(g, woman) {
  g.fillStyle = '#1e1814'; g.fillRect(0, 0, 512, 400);
  soft(g, () => {
    g.fillStyle = woman ? '#3a2a40' : '#1a1e2a'; g.beginPath(); g.ellipse(256, 380, 150, 130, 0, 3.14, 6.28); g.fill();   // shoulders
    g.fillStyle = '#c8a88a'; g.beginPath(); g.ellipse(256, 180, 62, 80, 0, 0, 7); g.fill();                              // face
    g.fillStyle = woman ? '#2a1a14' : '#8a8a88'; g.beginPath(); g.ellipse(256, 128, 70, 46, 0, 3.0, 6.4); g.fill();      // hair
    if (!woman) { g.fillStyle = '#6a6a68'; g.fillRect(210, 225, 92, 16); g.fillStyle = '#c9a85a'; g.fillRect(180, 300, 150, 10); }  // whiskers, braid
    g.fillStyle = '#2a1a14'; g.fillRect(228, 172, 18, 5); g.fillRect(266, 172, 18, 5);                                   // eyes (stern)
  });
}
