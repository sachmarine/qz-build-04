// CARRIAGE 2 — THE SIGNAL CARRIAGE
// Three emerald cars: 0 Lounge (back, you arrive), 1 Records, 2 Signal room (front).
// Find the maintenance log (a drawer), read the railway diagram (Records wall) and the
// warning notice (pinned somewhere), work out SIGNAL / POINTS / BRAKE, set the relay
// and pull it (Q). The answer and the clue placement change every run.
import * as THREE from 'three';

const SYMS = ['◆', '●', '▲'];
const LEVERS = ['SIGNAL', 'POINTS', 'BRAKE'];
const BAY = k => (k - 3) * 1.9;                        // Blender bay centre (y); three z = carZ - BAY(k)
const JUNK = [
  ['Ticket stub', 'NORTHLINE — Single, 3rd class.\nPunched twice. The date has been scratched out.'],
  ['Letter', '"…they say the night service never reaches the coast any more.\nI told Martha I would be home by Sunday."'],
  ['Timetable', 'NORTHLINE NIGHT SERVICE\nDep. 23:40 · Marrow Junction 02:15 · Coast —\n(the last column is torn away)'],
  ['Luggage label', 'PROPERTY OF THE NORTHLINE RAILWAY\nPassenger name: illegible'],
  ['Empty drawer', 'Nothing but dust and a broken pencil.'],
  ['Receipt', 'Refreshment trolley — 1 tea, 1 biscuit.\nPaid.'],
  ['Note', '"Don\'t sit near the lamps when they flicker. It means it\'s close."'],
  ['Crew roster', 'Driver: E. Moss · Guard: — · Signalman: C. Hale\n"Guard did not report for duty."'],
];

export class Carriage2 {
  constructor({ scene, train, sfx }) {
    this.scene = scene; this.train = train; this.sfx = sfx;
    this.group = new THREE.Group(); this.group.name = 'Carriage2Furniture';
    scene.add(this.group);
    this.searchables = []; this.boards = {};
  }

  /** Place the furniture kit into the three cars (call after train.build with carriage2.glb). */
  build(kit) {
    this.kit = kit;
    for (const c of [...this.group.children]) this.group.remove(c);
    this.searchables = []; this.extraColliders = []; this.lights = [];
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
    const col = (car, k, side, x, hx, dz, hz) => {
      const z = -15 * car - BAY(k) + dz * (side > 0 ? -1 : 1);
      const cx = side > 0 ? -x : x;
      this.extraColliders.push({ minX: cx - hx, maxX: cx + hx, minZ: z - hz, maxZ: z + hz });
    };
    const booth = (car, k, side, table) => {
      put('BoothPair', car, k, side);
      col(car, k, side, -0.905, 0.54, -0.64, 0.30); col(car, k, side, -0.905, 0.54, 0.64, 0.30);
      if (table) {
        put('BoothTable', car, k, side); col(car, k, side, -1.05, 0.25, 0, 0.27);   // narrow: you can tuck in beside the table
        if ((car + k) % 2 === 0) { put('Lantern', car, k, side); put('LanternFlame', car, k, side); }
        this.addSearch('table', car, k, side, -0.75, 0, 0.75, 'Papers on the table');
      }
    };
    const isWc = (k, side) => (side < 0 && k === 6) || (side > 0 && k === 0);
    // --- car 0: Lounge — booths and tables everywhere
    for (const side of [-1, 1]) for (let k = 0; k < 7; k++) if (!isWc(k, side) && !(side < 0 && k === 0)) booth(0, k, side, k % 2 === 1);   // rear-left bay open for the relay
    // --- car 1: Records — desks, cabinets and shelves on the left, booths on the right
    const records = { 0: 'booth', 1: 'desk', 2: 'cabinets', 3: 'shelf', 4: 'desk', 5: 'cabinets' };
    for (let k = 0; k < 6; k++) {
      const what = records[k];
      if (what === 'booth') booth(1, k, -1, false);
      if (what === 'desk') {
        put('Desk', 1, k, -1); const dl = put('DeskLamp', 1, k, -1);
        col(1, k, -1, -1.12, 0.31, 0, 0.55);
        const light = new THREE.PointLight(0x7dff9a, 0.5, 3, 2);
        light.position.set(-1.25, 1.15, -15 - BAY(k) - 0.36); this.group.add(light);
        for (const y of [-0.33, 0, 0.33]) this.addSearch('drawer', 1, k, -1, -0.835, y, 0.6, 'Desk drawer');
      }
      if (what === 'cabinets') for (const dz of [-0.45, 0.45]) {
        put('Cabinet', 1, k, -1, -dz);
        col(1, k, -1, -1.2, 0.23, -dz, 0.23);
        this.addSearch('drawer', 1, k, -1, -0.985, -dz, 1.0, 'Cabinet — top drawers');
        this.addSearch('drawer', 1, k, -1, -0.985, -dz, 0.35, 'Cabinet — bottom drawers');
      }
      if (what === 'shelf') { put('Shelf', 1, k, -1); col(1, k, -1, -1.29, 0.16, 0, 0.47); this.addSearch('shelf', 1, k, -1, -1.15, 0, 1.0, 'Shelf of log books'); }
    }
    for (let k = 1; k < 7; k++) booth(1, k, 1, k % 2 === 0);
    // --- car 2: Signal room — booths, relay panel on the front wall
    for (const side of [-1, 1]) for (let k = 0; k < 7; k++) if (!isWc(k, side)) booth(2, k, side, k === 3);
    // suitcases on the luggage racks
    for (const [car, k, side] of [[0, 2, -1], [0, 4, 1], [0, 5, -1], [1, 3, 1], [1, 5, 1], [2, 1, -1], [2, 4, 1]]) {
      const s = put('Suitcase', car, k, side, 0.3);
      this.addSearch('suitcase', car, k, side, -1.2, 0.3, 1.98, 'Suitcase on the rack');
    }
    // wall boards: diagram (Records, front-right wall), relay (Signal room, front-right wall)
    const wall = (name, car, front, x, y) => {
      const src = kit.getObjectByName(name); if (!src) return null;
      const o = src.clone(true);
      const z = -15 * car + (front ? -6.75 + 0.035 : 6.75 - 0.035);
      const local = src.position.clone();                 // e.g. a lever's pivot offset
      if (!front) local.set(-local.x, local.y, -local.z);
      o.position.set(x, y, z).add(local); o.rotation.y = front ? 0 : Math.PI;
      this.group.add(o); return o;
    };
    // the relay never moves: back car, beside the door you came in. The diagram and notice go on random walls (reset()).
    this.relay = wall('RelayPanel', 0, false, -0.9725, 1.15);
    this.relayLamp = wall('Relay_Lamp', 0, false, -0.9725, 1.15);
    this.levers = [0, 1, 2].map(i => wall(`Relay_Lever_${i}`, 0, false, -0.9725, 1.15));
    if (this.relayLamp) this.relayLamp.traverse(m => { if (m.isMesh) m.material = m.material.clone(); });
    this.wallSpots = [[0, true, 0.9725], [1, false, -0.9725], [1, true, 0.9725], [2, false, -0.9725], [2, true, 0.9725]];
    this.paintPosters();
    this.train.colliders.push(...this.extraColliders);
  }

  /** x: Blender-side x (mirrored for the right wall); dz: Three.js z offset from the bay centre. */
  addSearch(kind, car, k, side, x, dz, h, label) {
    const z = -15 * car - BAY(k) + dz;
    this.searchables.push({ kind, label, pos: new THREE.Vector3(side > 0 ? -x : x, h, z), car, opened: false });
  }

  /** New puzzle + new clue placement. Call at the start of every attempt. */
  reset() {
    const r = n => Math.floor(Math.random() * n);
    const syms = [...SYMS].sort(() => Math.random() - 0.5);          // syms[v-1] is the symbol for value v
    const ans = [1 + r(3), 1 + r(3), 1 + r(3)];
    const f = r(3);
    const dir = ans[f] === 1 ? 'lower' : ans[f] === 3 ? 'higher' : (Math.random() < 0.5 ? 'higher' : 'lower');
    const prev = dir === 'higher' ? ans[f] - 1 : ans[f] + 1;
    this.puzzle = { syms, ans, f, dir, prev };
    this.found = { log: false, diagram: false, notice: false };
    this.levelPos = [2, 2, 2]; this.sel = 0; this.wrong = 0; this.lockT = 0; this.solved = false;
    // the log hides in a random drawer; everything else gets junk
    const drawers = this.searchables.filter(s => s.kind === 'drawer');
    const logAt = drawers[r(drawers.length)];
    for (const s of this.searchables) {
      s.opened = false;
      s.content = s === logAt ? 'log' : JUNK[r(JUNK.length)];
    }
    // the diagram and the notice each go on a random wall (never the same one)
    for (const o of [this.notice?.board, this.notice?.face, this.boards.diagram, this.boards.diagramFace]) if (o) this.group.remove(o);
    const spots = [...this.wallSpots].sort(() => Math.random() - 0.5);
    const mk = (name, [car, front, x]) => {
      const o = this.kit.getObjectByName(name).clone(true);
      o.position.set(x, 1.5, -15 * car + (front ? -6.75 + 0.035 : 6.75 - 0.035)); o.rotation.y = front ? 0 : Math.PI;
      this.group.add(o); return o;
    };
    this.notice = { board: mk('NoticeBoard', spots[0]), face: mk('NoticeFace', spots[0]) };
    this.notice.pos = this.notice.board.position.clone();
    this.boards.diagram = mk('DiagramBoard', spots[1]); this.boards.diagramFace = mk('DiagramFace', spots[1]);
    this.paint(this.notice.face, this.noticeCanvas(), 'notice');
    this.paint(this.boards.diagramFace, this.diagramCanvas(), 'diagram');
    this.setLevers(); this.setLamp(false);
  }

  // ------------------------------------------------------------ clue text
  logText() {
    const { syms, ans, f } = this.puzzle;
    return 'MAINTENANCE LOG — SIGNAL RELAY, CAR 3\nSet by C. Hale, night shift.\n\n' +
      LEVERS.map((n, i) => `${n.padEnd(7)} ${i === f ? '▒▒  (water damage, unreadable)' : syms[ans[i] - 1]}`).join('\n') +
      '\n\n"Relay must match these or the points will not throw."';
  }
  noticeText() {
    const { syms, f, dir, prev } = this.puzzle;
    return `NOTICE TO SIGNAL STAFF\n\nThe ${LEVERS[f]} lever used to be set to ${syms[prev - 1]}.\nAfter the fault at Marrow Junction it was moved\none notch ${dir.toUpperCase()}.\n\nDo NOT set it back.\n— Line Inspector`;
  }
  /** What the notebook works out once you have the diagram: symbols turned into numbers (the last step is yours). */
  decodedText() {
    const { syms, ans, f, dir, prev } = this.puzzle, fd = this.found;
    let t = 'MY NOTES (from the diagram)\n';
    if (fd.log) t += '\n' + LEVERS.map((n, i) => `${n.padEnd(7)} ${i === f ? '??  (smudged)' : `${syms[ans[i] - 1]}  =  ${ans[i]}`}`).join('\n');
    if (fd.notice) t += `\n\n${LEVERS[f]} used to be ${syms[prev - 1]}  =  ${prev}, then one notch ${dir}.`;
    return t;
  }
  diagramText() {
    const { syms } = this.puzzle;
    return `NORTHLINE — RELAY POSITIONS\n\n${syms[0]}  =  1   (low)\n${syms[1]}  =  2   (middle)\n${syms[2]}  =  3   (high)\n\nLevers: SIGNAL · POINTS · BRAKE (left to right)`;
  }

  // ------------------------------------------------------------ painting boards
  noticeCanvas() {
    const c = document.createElement('canvas'); c.width = 384; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#d8cdb0'; g.fillRect(0, 0, 384, 512);
    g.fillStyle = '#7a1010'; g.font = 'bold 40px Georgia'; g.textAlign = 'center'; g.fillText('NOTICE', 192, 64);
    g.fillStyle = '#2a2116'; g.font = '19px Georgia'; g.textAlign = 'left';
    wrap(g, this.noticeText().split('\n').slice(1).join('\n'), 26, 110, 332, 28);
    return c;
  }
  diagramCanvas() {
    const c = document.createElement('canvas'); c.width = 800; c.height = 600;
    const g = c.getContext('2d');
    g.fillStyle = '#cfc4a3'; g.fillRect(0, 0, 800, 600);
    g.strokeStyle = '#3a2f20'; g.lineWidth = 4; g.strokeRect(14, 14, 772, 572);
    g.fillStyle = '#2a2116'; g.font = 'bold 34px Georgia'; g.textAlign = 'center';
    g.fillText('NORTHLINE  ·  RELAY POSITIONS', 400, 70);
    g.lineWidth = 3;
    for (let i = 0; i < 3; i++) {                                     // a drawn lever with three notches
      const x = 170 + i * 230;
      g.strokeRect(x - 20, 150, 40, 260);
      for (let n = 0; n < 3; n++) {
        const y = 370 - n * 100;
        g.beginPath(); g.moveTo(x + 24, y); g.lineTo(x + 70, y); g.stroke();
        g.font = 'bold 44px Georgia'; g.fillText(this.puzzle.syms[n], x + 105, y + 15);
        g.font = '26px Georgia'; g.fillText(String(n + 1), x - 60, y + 10);
      }
      g.font = 'bold 24px Georgia'; g.fillText(LEVERS[i], x, 460);
    }
    g.font = 'italic 22px Georgia'; g.fillText('Positions read from the bottom notch (1) to the top notch (3).', 400, 540);
    return c;
  }
  paintPosters() {
    const c = document.createElement('canvas'); c.width = 300; c.height = 460;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 460); grd.addColorStop(0, '#2b3d34'); grd.addColorStop(1, '#0e1612');
    g.fillStyle = grd; g.fillRect(0, 0, 300, 460);
    g.fillStyle = '#c9a85a'; g.font = 'bold 40px Georgia'; g.textAlign = 'center';
    g.fillText('NORTHLINE', 150, 70); g.font = '22px Georgia'; g.fillText('RAILWAY', 150, 102);
    g.strokeStyle = '#c9a85a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(30, 330); g.lineTo(150, 190); g.lineTo(270, 330); g.stroke();       // mountains
    g.fillStyle = '#c9a85a'; g.fillRect(40, 345, 220, 10);                                       // track
    g.font = 'italic 18px Georgia'; g.fillText('To the coast, by night', 150, 410);
    for (const n of ['PosterFace_Front', 'PosterFace_Rear']) this.train.group.traverse(o => { if (o.name === n && o.isMesh) this.paint(o, c, 'poster' + o.uuid, n.endsWith('Rear')); });
  }
  /** Put a canvas on a thin box mesh's big faces with fresh planar UVs. */
  paint(obj, canvas, key, flip = false) {
    obj.traverse(m => {
      if (!m.isMesh) return;
      const geo = m.geometry.clone(); geo.computeBoundingBox();
      const b = geo.boundingBox, p = geo.attributes.position, uv = new THREE.Float32BufferAttribute(p.count * 2, 2);
      const wide = (b.max.x - b.min.x) > (b.max.z - b.min.z);
      for (let i = 0; i < p.count; i++) {
        const u = wide ? (p.getX(i) - b.min.x) / (b.max.x - b.min.x) : (p.getZ(i) - b.min.z) / (b.max.z - b.min.z);
        uv.setXY(i, flip ? 1 - u : u, (p.getY(i) - b.min.y) / (b.max.y - b.min.y));
      }
      geo.setAttribute('uv', uv); m.geometry = geo;
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
      m.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
    });
  }

  // ------------------------------------------------------------ relay
  setLevers() {
    this.levers.forEach((l, i) => { if (l) l.rotation.x = (this.levelPos[i] - 2) * -0.45; });
  }
  setLamp(ok) {
    this.relayLamp?.traverse(m => { if (m.isMesh) { m.material.emissive.set(ok ? 0x30ff60 : 0xff2010); m.material.emissiveIntensity = ok ? 4 : 3; } });
  }
  correct() { return this.levelPos.every((v, i) => v === this.puzzle.ans[i]); }

  /** What's in reach (for prompts and E). */
  near(p) {
    let best = null, bd = 1.15;
    for (const s of this.searchables) {
      if (s.opened && s.content !== 'log') continue;
      const d = Math.hypot(p.x - s.pos.x, p.z - s.pos.z);
      if (d < bd) { bd = d; best = { kind: 'search', s, d, pos: s.pos }; }
    }
    const db = this.boards.diagram && Math.hypot(p.x - this.boards.diagram.position.x, p.z - this.boards.diagram.position.z);
    if (db < 1.6) best = { kind: 'diagram', d: db, pos: this.boards.diagram.position };
    const dn = this.notice ? Math.hypot(p.x - this.notice.pos.x, p.z - this.notice.pos.z) : 99;
    if (dn < 1.6) best = { kind: 'notice', d: dn, pos: this.notice.pos };
    const dr = this.relay ? Math.hypot(p.x - this.relay.position.x, p.z - this.relay.position.z) : 99;
    if (this.relay && !this.solved && dr < 1.4) best = { kind: 'relay', d: dr, pos: this.relay.position };
    return best;
  }
}

function wrap(g, text, x, y, w, lh) {
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (g.measureText(t).width > w && line) { g.fillText(line, x, y); y += lh; line = word; } else line = t;
    }
    g.fillText(line, x, y); y += lh;
  }
}

export { LEVERS, SYMS };
