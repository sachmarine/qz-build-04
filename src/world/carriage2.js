// CARRIAGE 2 — THE SIGNAL CARRIAGE
// Three emerald cars: 0 Lounge (back, you arrive), 1 Records, 2 Signal room (front).
// Four clues. Two on the walls (an end wall or a partition between seats): the railway diagram and the warning
// notice. Two hidden off the walls (in a drawer, on a booth seat, or on a booth table): the maintenance log and Hale's note. Work out SIGNAL / POINTS / BRAKE, set the
// relay and pull it (Q). The answer and the clue placement change every run.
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
      // something left on one of the booth's seats (which seat, and where along it, changes every game: see reset())
      this.addSearch('seat', car, k, side, -0.9, 0.64, 0.5, 'Something left on the seat');
      if (table) {
        put('BoothTable', car, k, side); col(car, k, side, -1.05, 0.25, 0, 0.27);   // narrow: you can tuck in beside the table
        if ((car + k) % 2 === 0) { put('Lantern', car, k, side); put('LanternFlame', car, k, side); }
        this.addSearch('table', car, k, side, -0.75, 0, 0.75, 'Papers on the table');
      }
    };
    // Every car has booths, cabinets and drawers, each car with its own pieces (k = bay 0 rear … 6 front):
    //   car 0 Lounge  — sideboard, card catalogue      car 1 Records — desk, iron cabinets, shelf, roll-top desk
    //   car 2 Signal room — painted bureau, plan chest of track charts
    const LAYOUT = [
      { L: ['open', 'boothT', 'sideboard', 'booth', 'boothT', 'catalogue', 'wc'], R: ['wc', 'booth', 'boothT', 'booth', 'boothT', 'booth', 'boothT'] },
      { L: ['booth', 'desk', 'cabinets', 'shelf', 'rolltop', 'boothT', 'wc'], R: ['wc', 'booth', 'boothT', 'booth', 'boothT', 'booth', 'boothT'] },
      { L: ['booth', 'boothT', 'bureau', 'boothT', 'booth', 'booth', 'wc'], R: ['wc', 'booth', 'boothT', 'booth', 'chart', 'booth', 'boothT'] },
    ];
    const drawer = (car, k, side, x, dz, h, label) => this.addSearch('drawer', car, k, side, x, dz, h, label);
    const place = (what, car, k, side) => {
      if (what === 'booth' || what === 'boothT') return booth(car, k, side, what === 'boothT');
      if (what === 'desk') {
        put('Desk', car, k, side); put('DeskLamp', car, k, side);
        col(car, k, side, -1.12, 0.31, 0, 0.55);
        const light = new THREE.PointLight(0x7dff9a, 0.5, 3, 2);
        light.position.set(side > 0 ? 1.25 : -1.25, 1.15, -15 * car - BAY(k) - 0.36 * side * -1); this.group.add(light);
        for (const y of [-0.33, 0, 0.33]) drawer(car, k, side, -0.835, y, 0.6, 'Desk drawer');
      }
      if (what === 'cabinets') for (const dz of [-0.45, 0.45]) {
        put('Cabinet', car, k, side, -dz);
        col(car, k, side, -1.2, 0.23, -dz, 0.23);
        drawer(car, k, side, -0.985, -dz, 1.0, 'Iron cabinet — top drawers');
        drawer(car, k, side, -0.985, -dz, 0.35, 'Iron cabinet — bottom drawers');
      }
      if (what === 'shelf') { put('Shelf', car, k, side); col(car, k, side, -1.29, 0.16, 0, 0.47); this.addSearch('shelf', car, k, side, -1.15, 0, 1.0, 'Shelf of log books'); }
      if (what === 'sideboard') {
        put('Sideboard', car, k, side); col(car, k, side, -1.2, 0.25, 0, 0.7);
        for (const y of [-0.42, 0, 0.42]) drawer(car, k, side, -0.975, y, 0.7, 'Sideboard drawer');
      }
      if (what === 'catalogue') {
        put('CardCatalogue', car, k, side); col(car, k, side, -1.2, 0.23, 0, 0.46);
        drawer(car, k, side, -0.99, 0, 1.1, 'Card catalogue — upper drawers');
        drawer(car, k, side, -0.99, 0, 0.45, 'Card catalogue — lower drawers');
      }
      if (what === 'rolltop') {
        put('RollTopDesk', car, k, side); col(car, k, side, -1.12, 0.33, 0, 0.62);
        drawer(car, k, side, -0.835, -0.42, 0.45, 'Roll-top desk — drawers');
        drawer(car, k, side, -0.835, 0.42, 0.45, 'Roll-top desk — drawers');
      }
      if (what === 'bureau') {
        put('Bureau', car, k, side); col(car, k, side, -1.18, 0.26, 0, 0.52);
        drawer(car, k, side, -0.945, 0, 1.08, 'Bureau — top drawer');
        drawer(car, k, side, -0.945, 0, 0.7, 'Bureau — middle drawers');
        drawer(car, k, side, -0.945, 0, 0.25, 'Bureau — bottom drawer');
      }
      if (what === 'chart') {
        put('ChartCabinet', car, k, side); col(car, k, side, -1.12, 0.33, 0, 0.72);
        drawer(car, k, side, -0.815, 0, 0.64, 'Plan chest — top drawers');
        drawer(car, k, side, -0.815, 0, 0.4, 'Plan chest — middle drawers');
        drawer(car, k, side, -0.815, 0, 0.17, 'Plan chest — bottom drawers');
      }
    };
    this.layout = LAYOUT;
    LAYOUT.forEach((cfg, car) => { cfg.L.forEach((w, k) => place(w, car, k, -1)); cfg.R.forEach((w, k) => place(w, car, k, 1)); });
    // partition walls between seat bays (at the edge of a furniture bay, facing into it): clue boards can hang here
    this.boardSpots = [];
    for (const [car, k, side, dir] of [[0, 2, -1, -1], [0, 5, -1, 1], [1, 1, -1, 1], [1, 2, -1, -1], [1, 4, -1, -1], [2, 2, -1, -1], [2, 4, 1, -1]]) {
      const pz = -15 * car - BAY(k) + dir * 0.8;
      put('Partition', car, k, side, dir * 0.8);
      const x0 = side > 0 ? 0.53 : -1.3, x1 = side > 0 ? 1.3 : -0.53;
      this.extraColliders.push({ minX: x0, maxX: x1, minZ: pz - 0.05, maxZ: pz + 0.05 });
      this.boardSpots.push({ car, pos: new THREE.Vector3(side * 0.925, 1.3, pz - dir * 0.03), rot: dir > 0 ? Math.PI : 0, nz: -dir, small: true });
    }
    // (no suitcases on the racks in this carriage: too many places to look)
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
    this.relay.updateMatrixWorld(true); this.relayCentre = new THREE.Box3().setFromObject(this.relay).getCenter(new THREE.Vector3());
    this.relayLamp = wall('Relay_Lamp', 0, false, -0.9725, 1.15);
    this.levers = [0, 1, 2].map(i => wall(`Relay_Lever_${i}`, 0, false, -0.9725, 1.15));
    if (this.relayLamp) this.relayLamp.traverse(m => { if (m.isMesh) m.material = m.material.clone(); });
    for (const [car, front, x] of [[0, true, 0.9725], [1, false, -0.9725], [1, true, 0.9725], [2, false, -0.9725], [2, true, 0.9725]])   // end walls
      this.boardSpots.push({ car, pos: new THREE.Vector3(x, 1.5, -15 * car + (front ? -6.75 + 0.035 : 6.75 - 0.035)), rot: front ? 0 : Math.PI, nz: front ? 1 : -1, small: false });
    this.paintPosters();
    this.makePaperProps();
    this.train.colliders.push(...this.extraColliders);
  }

  /** x: Blender-side x (mirrored for the right wall); dz: Three.js z offset from the bay centre. */
  /** Real, visible things for the paper spots: a stack of papers on every booth table, something on every booth seat
   *  (an envelope, a notebook, a folded page). Every one looks alike, so seeing one gives nothing away. */
  makePaperProps() {
    const paper = new THREE.MeshStandardMaterial({ color: 0xd3c8ad, roughness: 0.92 });
    const paper2 = new THREE.MeshStandardMaterial({ color: 0xc2b48f, roughness: 0.95 });
    const leather = new THREE.MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.6 });
    const ink = new THREE.MeshStandardMaterial({ color: 0x3a2e24, roughness: 0.9 });
    const box = (w, h, d, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.castShadow = o.receiveShadow = true; return o; };
    for (const s of this.searchables) {
      if (s.kind === 'table') {                                     // a loose stack of yellowed pages on the table top
        const g = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const sh = box(0.21, 0.003, 0.297, i % 2 ? paper2 : paper);
          sh.position.set((Math.random() - 0.5) * 0.05, 0.0015 + i * 0.003, (Math.random() - 0.5) * 0.05);
          sh.rotation.y = (Math.random() - 0.5) * 0.5; g.add(sh);
        }
        const line = box(0.12, 0.001, 0.004, ink); line.position.set(0, 0.0105, -0.08); line.rotation.y = g.children[2].rotation.y; g.add(line);
        g.position.set(s.pos.x > 0 ? 1.02 : -1.02, 0.742, s.pos.z + (Math.random() - 0.5) * 0.12);
        this.group.add(g); s.prop = g;
      } else if (s.kind === 'seat') {                               // something left on the seat; reset() moves it each game
        const g = new THREE.Group();
        g.add(box(0.16, 0.006, 0.115, paper));                      // an envelope...
        const nb = box(0.13, 0.022, 0.19, leather); nb.visible = false; g.add(nb);   // ...or a notebook...
        const fp = box(0.15, 0.008, 0.21, paper2); fp.visible = false; g.add(fp);   // ...or a folded page
        this.group.add(g); s.prop = g;
      }
    }
  }

  /** The top of the seat cushion at (x, z) (the cushions are padded: a fixed height sinks things into them). */
  seatTop(x, z, skip) {
    const rc = this._rc || (this._rc = new THREE.Raycaster());
    rc.set(new THREE.Vector3(x, 0.8, z), new THREE.Vector3(0, -1, 0)); rc.far = 0.6;
    this.group.updateMatrixWorld(true);
    const hit = rc.intersectObject(this.group, true).find(h => { for (let q = h.object; q; q = q.parent) if (q === skip || (q.isSprite)) return false; return h.object.visible && h.object.isMesh; });
    return hit ? Math.max(0.5, hit.point.y) : 0.56;
  }
  addSearch(kind, car, k, side, x, dz, h, label) {
    const z = -15 * car - BAY(k) + dz;
    const booth = kind === 'seat' || kind === 'table';                 // a booth's seat and its table count together; a piece of furniture's drawers together
    this.searchables.push({ kind, label, pos: new THREE.Vector3(side > 0 ? -x : x, h, z), car, k, side, opened: false, read: false,
      group: `${car}:${k}:${side}:${booth ? 'booth' : 'piece'}`, groupName: booth ? 'this booth' : kind === 'shelf' ? 'this shelf' : 'these drawers' });
  }

  /** New puzzle + new clue placement. Call at the start of every attempt. */
  reset() {
    const r = n => Math.floor(Math.random() * n);
    const syms = [...SYMS].sort(() => Math.random() - 0.5);          // syms[v-1] is the symbol for value v
    const ans = [1 + r(3), 1 + r(3), 1 + r(3)];
    const order = [0, 1, 2].sort(() => Math.random() - 0.5);
    const [f, g, h] = order;                // f: smudged in the log (the notice), g: torn out of the log (Hale's note), h: readable
    const dir = ans[f] === 1 ? 'lower' : ans[f] === 3 ? 'higher' : (Math.random() < 0.5 ? 'higher' : 'lower');
    const prev = dir === 'higher' ? ans[f] - 1 : ans[f] + 1;
    this.puzzle = { syms, ans, f, g, h, dir, prev };
    this.found = { log: false, note: false, diagram: false, notice: false };
    this.levelPos = [2, 2, 2]; this.sel = 0; this.wrong = 0; this.lockT = 0; this.solved = false;
    // the log and the note: each somewhere off the walls, never in the same spot; the diagram and the notice on two
    // different walls. All four never in the same car.
    const KIND_W = { drawer: 0.4, seat: 0.35, table: 0.25 };          // in a drawer, on a seat, or on a booth table
    for (const s of this.searchables) if (s.kind === 'seat') {          // which seat of the booth, and where along it
      const along = [-0.62, -0.9, -1.18][r(3)], dz = Math.random() < 0.5 ? 0.64 : -0.64;
      s.pos.set(s.side > 0 ? -along : along, 0.5, -15 * s.car - BAY(s.k) + dz);
      if (s.prop) {                                               // the thing on the seat goes with it, and changes what it is
        const v = r(3); s.prop.children.forEach((c, i) => (c.visible = i === v));
        const px = s.pos.x, pz = s.pos.z - Math.sign(dz) * 0.03;
        s.prop.position.set(px, this.seatTop(px, pz, s.prop) + [0.003, 0.011, 0.004][v], pz);   // on the cushion, not sunk into it
        s.prop.rotation.y = (Math.random() - 0.5) * 1.2;
      }
    }
    const pickHidden = avoid => {
      let x = Math.random() * Object.values(KIND_W).reduce((a, b) => a + b, 0), kind = 'drawer';
      for (const [k, w] of Object.entries(KIND_W)) if ((x -= w) < 0) { kind = k; break; }
      const pool = this.searchables.filter(s => s.kind === kind && s !== avoid);
      const any = pool.length ? pool : this.searchables.filter(s => s.kind === 'drawer' && s !== avoid);
      return any[r(any.length)];
    };
    let logAt, noteAt, spots;
    for (let tries = 0; tries < 60; tries++) {
      logAt = pickHidden(null); noteAt = pickHidden(logAt);
      spots = [...this.boardSpots].sort(() => Math.random() - 0.5);
      if (new Set([logAt.car, noteAt.car, spots[0].car, spots[1].car]).size >= 2 && logAt.car !== noteAt.car) break;
    }
    for (const s of this.searchables) {
      s.opened = false; s.read = false;
      s.content = s === logAt ? 'log' : s === noteAt ? 'note' : JUNK[r(JUNK.length)];
    }
    for (const o of [this.notice?.board, this.notice?.face, this.boards.diagram, this.boards.diagramFace]) if (o) this.group.remove(o);
    const mk = (name, sp, big) => {
      const o = this.kit.getObjectByName(name).clone(true);
      o.position.copy(sp.pos); o.rotation.y = sp.rot;
      if (sp.small && big) o.scale.setScalar(0.8);          // the diagram is shrunk a little to fit a partition
      this.group.add(o); return o;
    };
    this.notice = { board: mk('NoticeBoard', spots[0]), face: mk('NoticeFace', spots[0]), pos: spots[0].pos.clone(), nz: spots[0].nz, car: spots[0].car };
    this.boards.diagram = mk('DiagramBoard', spots[1], true); this.boards.diagramFace = mk('DiagramFace', spots[1], true);
    this.boards.diagramNz = spots[1].nz; this.boards.diagramCar = spots[1].car;
    // where each board's face actually is (for "are you looking at it?")
    const centre = o => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    this.boards.diagramCentre = centre(this.boards.diagram); this.notice.centre = centre(this.notice.board);
    this.logCar = logAt.car; this.logAt = logAt; this.noteAt = noteAt;
    this.paint(this.notice.face, this.noticeCanvas(), 'notice');
    this.paint(this.boards.diagramFace, this.diagramCanvas(), 'diagram');
    this.setLevers(); this.setLamp(false);
  }

  // ------------------------------------------------------------ clue text
  logText() {
    const { syms, ans, f } = this.puzzle;
    return 'MAINTENANCE LOG — SIGNAL RELAY, CAR 3\nSet by C. Hale, night shift.\n\n' +
      LEVERS.map((n, i) => `${n.padEnd(7)} ${i === f ? '▒▒  (water damage, unreadable)' : i === this.puzzle.g ? '— (this line is torn away)' : syms[ans[i] - 1]}`).join('\n') +
      '\n\n"Relay must match these or the points will not throw."';
  }
  noteText() {
    const { ans, g, h } = this.puzzle, d = ans[g] - ans[h];
    const rel = d === 0 ? 'in the SAME notch as' : `${Math.abs(d) === 1 ? 'one notch' : 'two notches'} ${d > 0 ? 'HIGHER' : 'LOWER'} than`;
    return `HALE'S NOTE\n(scrawled on the back of a timetable)\n\n"Tore the ${LEVERS[g]} line out of the log by mistake.\nRemember: ${LEVERS[g]} sits ${rel} ${LEVERS[h]}.\nDon't let me forget it again."\n— C. H.`;
  }
  /** The four clues: found yet? */
  allFound() { const f = this.found; return f.log && f.note && f.diagram && f.notice; }
  foundCount() { return Object.values(this.found).filter(Boolean).length; }
  missing() {
    const f = this.found;
    return [!f.log && 'the maintenance log (a drawer, a seat or a table)', !f.note && "Hale's note (a drawer, a seat or a table)", !f.diagram && 'the railway diagram (on a wall)', !f.notice && 'the warning notice (on a wall)'].filter(Boolean);
  }
  missingShort() {
    const f = this.found;
    return [!f.log && 'the log', !f.note && "Hale's note", !f.diagram && 'the diagram', !f.notice && 'the notice'].filter(Boolean);
  }
  noticeText() {
    const { syms, f, dir, prev } = this.puzzle;
    return `NOTICE TO SIGNAL STAFF\n\nThe ${LEVERS[f]} lever used to be set to ${syms[prev - 1]}.\nAfter the fault at Marrow Junction it was moved\none notch ${dir.toUpperCase()}.\n\nDo NOT set it back.\n— Line Inspector`;
  }
  diagramText() {
    const { syms } = this.puzzle;
    return `DIAGRAM — RELAY POSITIONS\n\n${syms[0]}  =  1   (low)\n${syms[1]}  =  2   (middle)\n${syms[2]}  =  3   (high)\n\nLevers: SIGNAL · POINTS · BRAKE (left to right)`;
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
    g.fillText('DIAGRAM  ·  RELAY POSITIONS', 400, 70);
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
  /** Tucked off the aisle at p: is it a booth, or other cover (beside a cabinet, desk, sideboard…)? */
  coverAt(p) {
    const car = THREE.MathUtils.clamp(Math.round(-p.z / 15), 0, 2);
    const k = THREE.MathUtils.clamp(Math.round((-15 * car - p.z) / 1.9 + 3), 0, 6);
    const what = this.layout?.[car]?.[p.x < 0 ? 'L' : 'R']?.[k];
    return what === 'booth' || what === 'boothT' ? 'booth' : 'cover';
  }

  correct() { return this.levelPos.every((v, i) => v === this.puzzle.ans[i]); }

  /** What's in reach (for prompts and E): the thing you're looking at most directly, among those close enough.
   *  p: eye position; look: view direction (optional). Boards only count from the side they face. */
  near(p, look) {
    const cands = [];
    for (const s of this.searchables) {
      const d = Math.hypot(p.x - s.pos.x, p.z - s.pos.z);
      if (d < 1.15) cands.push({ kind: 'search', s, d, pos: s.pos });
    }
    const front = (pos, nz) => (p.z - pos.z) * nz > 0.05;
    const db = this.boards.diagram ? Math.hypot(p.x - this.boards.diagram.position.x, p.z - this.boards.diagram.position.z) : 99;
    if (db < 1.6 && front(this.boards.diagram.position, this.boards.diagramNz)) cands.push({ kind: 'diagram', d: db, pos: this.boards.diagramCentre || this.boards.diagram.position, wall: true });
    const dn = this.notice ? Math.hypot(p.x - this.notice.pos.x, p.z - this.notice.pos.z) : 99;
    if (dn < 1.6 && front(this.notice.pos, this.notice.nz)) cands.push({ kind: 'notice', d: dn, pos: this.notice.centre || this.notice.pos, wall: true });
    const dr = this.relay ? Math.hypot(p.x - this.relay.position.x, p.z - this.relay.position.z) : 99;
    if (this.relay && !this.solved && dr < 1.4) cands.push({ kind: 'relay', d: dr, pos: this.relayCentre || this.relay.position, wall: true });
    let best = null, bs = Infinity;
    for (const c of cands) {
      let facing = 1;
      if (look) {
        const dx = c.pos.x - p.x, dy = c.pos.y - p.y, dz = c.pos.z - p.z, L = Math.hypot(dx, dy, dz) || 1;
        facing = (dx * look.x + dy * look.y + dz * look.z) / L;
        if (c.wall && facing < 0.9) continue;                // things on the wall: only when you're looking right at them
      }
      const score = (c.d + 0.4) * (1.08 - facing);           // what you're looking at wins; distance breaks ties
      if (score < bs) { bs = score; best = c; }
    }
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
