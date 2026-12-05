// THE LAST TRAIN — game entry point.
// World geometry and the creature come from Blender (assets/models/*.glb) via the
// asset pipeline; this file owns rendering, the player, attention/stamina,
// washroom hiding, the objective loop and the game-over sequence.
import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/addons/environments/RoomEnvironment.js';
import { AssetLibrary } from './engine/assets.js';
import { startDevClient } from './engine/devclient.js';
import { Train } from './world/train.js';
import { Tunnel } from './world/tunnel.js';
import { Creature } from './game/creature.js';
import { Sfx } from './game/sfx.js';

const params = new URLSearchParams(location.search);
const LOW = params.get('q') === 'low';            // ?q=low : no shadows, lower resolution

// ---------------------------------------------------------------- tuning
const TUNE = {
  eye: 1.6, radius: 0.2,
  speed: { sneak: 1.45, walk: 2.6, sprint: 4.4, exhausted: 1.6 },     // creature hunts at 3.35
  stamina: { drain: 17, regenMove: 14, regenStill: 22, delay: 1.0, recoverAt: 35, brace: 30 },
  noise: { sneak: 3, walk: 11, sprint: 34, exhausted: 7 },             // attention per second (x proximity)
  decay: { normal: 6, hiding: 22 },
  stages: { uneasy: 40, stalked: 75, hunted: 100 },
  lever: 45,
  hideLimit: 45,
  panelOdds: { seats: 0.45, washroom: 0.25, between: 0.30 },          // where the override panel appears                                                       // seconds you can stay in a washroom
  // after the override: it's desperate. Sees you from far away, outruns your sprint (x1.1),
  // and turns on you the moment you leave a hiding place.
  desperate: { stun: 3, speedMult: 1.1, sightRange: 40, sightCos: -0.3, forceBonus: 0.04, passChance: 0.6 },
  // if it SEES you (120-degree cone) it charges almost at once. It also hears/feels anyone close behind it.
  sight: { rangeLight: 18, rangeDark: 12, cos: 0.5, notice: 0.45, feelSneak: 2.5, feelWalk: 5, feelSprint: 8 },                                                           // attention spike when pulling the lever
  washroom: { baseForce: 0.04, sawForce: 0.07, hotForce: 0.03, perUse: 0.02, escalated: 0.02, maxForce: 0.18, linger: 0.22,
              passChance: 0.3, rattleIfHot: 0.4, braceFail: 0.9 },
};

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ antialias: !LOW, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, LOW ? 1 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = !LOW;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020305);
scene.fog = new THREE.FogExp2(0x040507, 0.045);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.12;
scene.add(new THREE.HemisphereLight(0x2a3a4a, 0x0a0505, 0.25));

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 160);
scene.add(camera);
const flashlight = new THREE.SpotLight(0xdfeeff, 10, 20, 0.38, 0.6, 1.6);
flashlight.position.set(0.12, -0.12, 0);
flashlight.target.position.set(0, -0.1, -4);
flashlight.castShadow = !LOW;
flashlight.shadow.mapSize.set(1024, 1024);
flashlight.shadow.bias = -0.0004;
flashlight.shadow.camera.near = 0.1;
camera.add(flashlight, flashlight.target);

// ------------------------------------------------------------------- world
const sfx = new Sfx();
const assets = await new AssetLibrary().init();
const train = new Train(scene, { count: 5 });
const tunnel = new Tunnel(scene);
const creature = new Creature(scene, sfx);
let panelModel = null;
let panelSpot = null;
const panelGlow = new THREE.PointLight(0xff2010, 0.9, 2.6, 2);
scene.add(panelGlow);

const redGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.1), new THREE.MeshBasicMaterial({ color: 0xb01212, fog: false }));
const redLight = new THREE.PointLight(0xff1a10, 6, 9, 1.6);
scene.add(redGlow, redLight);

function setExitDoor(open) {
  redGlow.material.color.set(open ? 0x12b040 : 0xb01212);
  redLight.color.set(open ? 0x20ff60 : 0xff1a10);
}

function placeRedDoor() {
  const d = train.frontDoor();
  if (!d) return;
  redGlow.position.set(0, 1.05, d.pos.z - 0.95);
  redLight.position.set(0, 1.4, d.pos.z - 0.4);
}

try {
  train.build(await assets.load('carriage'));
} catch (e) {
  fatal('Could not load assets/models/carriage.glb.<br>Run <b>build-assets.bat</b> to generate it, then refresh.', e);
  throw e;
}
try { panelModel = (await assets.load('override_panel')).scene; } catch { panelModel = fallbackBox(); }
scene.add(panelModel);
try { creature.setModel(await assets.load('creature')); } catch (e) { console.warn('creature.glb missing', e); }
placeRedDoor();

assets.onChange('carriage', gltf => { train.build(gltf); placeRedDoor(); placePanel(panelSpot?.name, panelSpot?.carriage); });
assets.onChange('override_panel', gltf => {
  scene.remove(panelModel); panelModel = gltf.scene; scene.add(panelModel);
  placePanel(panelSpot?.name, panelSpot?.carriage);
});
assets.onChange('creature', gltf => creature.setModel(gltf));
startDevClient({ assets });

// ------------------------------------------------------------- the panel
function placePanel(name, carriage) {
  // Three kinds of hiding place, spread over the middle carriages (never the starting or exit carriage):
  //   between the seats (leg height) · inside a washroom · between carriages beside a doorway
  const all = train.panelSpots.filter(s => s.carriage >= 1 && s.carriage <= train.count - 2);
  const byKind = k => all.filter(s => s.kind === k && !(k === 'seats' && train.washrooms.some(w => s.pos.distanceTo(w.doorFace) < 1.3)));
  const r = Math.random();
  const kind = r < TUNE.panelOdds.seats ? 'seats' : r < TUNE.panelOdds.seats + TUNE.panelOdds.washroom ? 'washroom' : 'between';
  const pool = byKind(kind).length ? byKind(kind) : byKind('seats');
  panelSpot = all.find(s => s.name === name && s.carriage === carriage) || pool[Math.floor(Math.random() * pool.length)];
  panelModel.position.copy(panelSpot.pos);
  panelModel.quaternion.copy(panelSpot.quat);
  panelModel.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  panelGlow.position.copy(panelSpot.pos).add(new THREE.Vector3(0, 0, 0.35).applyQuaternion(panelSpot.quat));
  setPanelState(state.obj);
}
function setPanelState(active) {
  const lever = panelModel.getObjectByName('Lever');
  if (lever) lever.rotation.x = active ? -1.1 : 0;
  const red = panelModel.getObjectByName('Indicator_0'), green = panelModel.getObjectByName('Indicator_1');
  if (red?.material) red.material.emissiveIntensity = active ? 0 : 3;
  if (green?.material) green.material.emissiveIntensity = active ? 4 : 0;
  panelGlow.color.set(active ? 0x30ff60 : 0xff2010);
}
function fallbackBox() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.58, 0.13), new THREE.MeshStandardMaterial({ color: 0x333333 }));
  m.position.z = 0.065; g.add(m); return g;
}

// --------------------------------------------------------------- game state
const $ = s => document.querySelector(s);
const say = t => ($('#hint').textContent = t);
const keys = {};
const SCHEMES = {
  wasd:   { fwd: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', label: 'WASD' },
  arrows: { fwd: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', label: 'ARROWS' },
};
let CTRL = SCHEMES.wasd;
const controlsHint = () => `${CTRL.label} move · SHIFT sprint · hold C sneak · E interact · F flashlight`;
const state = {};
const Z_MAX = 6.9;
const Z_MIN = () => (train.frontDoor()?.pos.z ?? -66) - 0.3;
const X_LIM = 1.45 - 0.22;

function resetGame() {
  Object.assign(state, {
    playing: state.playing || false, over: false, dying: false, obj: 0, att: 0, stamina: 100, exhausted: false,
    regenDelay: 0, flash: true, yaw: 0, pitch: 0, roll: 0, near: '', nearWc: null, hiding: null, wcUses: 0,
    entryAtt: 0, saw: false, unbraced: 0, lostTimer: 0, lastNoiseZ: 0, stage: 'calm', esc: 1, passChecked: false,
    deathT: 0, prevCreatureState: '', trans: null, seen: false, desperate: false, wcTimer: 0, wcBeep: 4,
  });
  camera.position.set(0, TUNE.eye, 5.6);
  for (const wc of train.washrooms) wc.door.rotation.y = wc.baseRot;
  creature.reset(-34 - Math.random() * 10);           // far ahead, wandering
  sfx.setChase(false);
  setExitDoor(false);
  $('#objective').innerHTML = 'FIND THE DRIVER\'S OVERRIDE<div class="small">Search the carriages · seats, washrooms, between the doors</div>';
  say(controlsHint());
  $('#redfilter').style.opacity = 0;
  $('#gameover').classList.add('hidden');
  $('#end').classList.add('hidden');
}

addEventListener('keydown', e => {
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === 'KeyF') state.flash = !state.flash;
  if (e.code === 'KeyE') interact();
});
addEventListener('keyup', e => (keys[e.code] = false));
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
renderer.domElement.addEventListener('click', () => { if (state.playing && !state.over) renderer.domElement.requestPointerLock(); });
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement || state.dying) return;
  state.yaw -= e.movementX * 0.0024;
  state.pitch = THREE.MathUtils.clamp(state.pitch - e.movementY * 0.002, -1.25, 1.25);
});

const creatureDist = () => Math.hypot(camera.position.x - creature.pos.x, camera.position.z - creature.pos.z);

function interact() {
  if (!state.playing || state.over || state.dying) return;
  if (state.trans) return;
  if (state.hiding && state.near !== 'panel') {
    if (creature.state === 'force' && creature.wc === state.hiding) return;   // E is bracing, not leaving
    return leaveWashroom();
  }
  if (state.near === 'panel' && !state.obj) {
    state.obj = 1;
    state.esc = 1.3;
    state.desperate = true;
    if (state.hiding) state.saw = true;              // pulled it inside a washroom: it knows which door
    state.att = 100;                                  // it knows exactly where you are
    state.lastNoiseZ = camera.position.z;
    setPanelState(true);
    setExitDoor(true);
    train.flare(0.9);
    creature.stun(TUNE.desperate.stun);
    sfx.lever(); sfx.surge();
    $('#objective').innerHTML = 'THE DOOR IS GREEN — GET OUT<div class="small">The surge stunned it. It is desperate now.</div>';
  } else if (state.near === 'exit' && state.obj) win();
  else if (state.near === 'washroom') enterWashroom(state.nearWc);
}

function enterWashroom(wc) {
  const d = creatureDist();
  state.hiding = wc;
  state.entryAtt = state.att;
  state.wcUses++;
  state.saw = (creature.state === 'hunt' && d < 14) || d < 6;
  state.unbraced = 0;
  state.wcTimer = TUNE.hideLimit;
  state.wcBeep = 4;
  startTransition('enter', wc);
  if (state.saw) creature.goToDoor(wc, true);
  else {
    if (state.att >= TUNE.stages.hunted) state.att = state.desperate ? 92 : 80;     // it lost you (but keeps searching when desperate)
    if (state.entryAtt >= 60 && Math.random() < TUNE.washroom.rattleIfHot) creature.goToDoor(wc, false);
  }
}

function leaveWashroom() {
  const wc = state.hiding;
  const near = Math.hypot(creature.pos.x - wc.doorPos.x, creature.pos.z - wc.doorPos.z) < 3.2;
  startTransition('exit', wc);
  if (near && ['linger', 'rattle', 'toDoor', 'force'].includes(creature.state)) {
    state.trans.doom = true;                                   // it was waiting: it gets you as the door opens
  }
}

// ---- animated walk in / out through the washroom door
const yawToward = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const seg = (t, a, b) => THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
const smooth = k => k * k * (3 - 2 * k);

function startTransition(type, wc) {
  const inside = new THREE.Vector3(wc.inside.x, TUNE.eye - 0.12, wc.inside.z);
  const thr = new THREE.Vector3(wc.threshold.x, TUNE.eye - 0.05, wc.threshold.z);
  const out = new THREE.Vector3(wc.doorPos.x, TUNE.eye, wc.doorPos.z);
  const start = camera.position.clone();
  state.trans = { type, wc, t: 0, start, thr, end: type === 'enter' ? inside : out, yaw0: state.yaw, pitch0: state.pitch,
                  yawIn: yawToward(thr, inside), yawDoor: yawToward(inside, out), yawOut: yawToward(inside, out), closed: false };
  sfx.doorOpen();
}

function updateTransition(dt) {
  const T = state.trans, wc = T.wc;
  T.t += dt;
  const t = T.t;
  const open = smooth(seg(t, 0, 0.35)) * (1 - smooth(seg(t, T.type === 'enter' ? 1.1 : 1.05, T.type === 'enter' ? 1.4 : 1.35)));
  wc.door.rotation.y = wc.baseRot - 1.35 * open;
  if (T.doom && t > 0.3) { T.doom = false; state.trans = null; return catchPlayer('It was waiting outside the door.'); }
  const a = smooth(seg(t, 0.2, 0.72)), b = smooth(seg(t, 0.72, 1.1));
  camera.position.copy(T.start).lerp(T.thr, a).lerp(T.end, b);
  if (T.type === 'enter') {
    state.yaw = lerpAngle(lerpAngle(T.yaw0, T.yawIn, smooth(seg(t, 0, 0.45))), T.yawDoor, smooth(seg(t, 0.95, 1.4)));
  } else {
    state.yaw = lerpAngle(T.yaw0, T.yawOut, smooth(seg(t, 0, 0.35)));
  }
  state.pitch = T.pitch0 * (1 - smooth(seg(t, 0, 0.4)));
  if (!T.closed && open < 0.05 && t > 1.0) { T.closed = true; sfx.doorClose(); }
  if (t >= 1.42) {
    wc.door.rotation.y = wc.baseRot;
    if (T.type === 'exit') {
      state.hiding = null;
      if (state.desperate && !['lunge', 'stunned'].includes(creature.state)) {   // it whips round — wherever it is
        creature.turnTo(Math.atan2(camera.position.x - creature.pos.x, camera.position.z - creature.pos.z), 1, 1);
        creature.wc = null; creature.state = 'hunt'; creature.target = null;
        if (state.att < 100) sfx.sting();
        state.att = 100;
      }
    }
    state.trans = null;
  }
}
function forceChance() {
  const W = TUNE.washroom;
  return Math.min(W.maxForce, W.baseForce + (state.saw ? W.sawForce : 0) + (state.entryAtt > 75 ? W.hotForce : 0) +
    W.perUse * Math.max(0, state.wcUses - 1) + (state.obj ? W.escalated : 0) + (state.desperate ? TUNE.desperate.forceBonus : 0));
}

function catchPlayer(reason = 'The Mourner caught you.') {
  if (state.dying || state.over) return;
  state.dying = true;
  state.deathT = 0;
  state.deathReason = reason;
  if (state.hiding) state.hiding.door.rotation.y = state.hiding.baseRot - 1.3;   // the door bursts open
  creature.lunge(camera);
  sfx.setChase(false);
  sfx.death();
}

function showGameOver() {
  state.over = true;
  document.exitPointerLock();
  const carriage = train.count - Math.min(train.count - 1, Math.max(0, Math.round(-camera.position.z / 15)));
  $('#goreason').textContent = `${state.deathReason} Carriage ${carriage}.`;
  $('#gameover').classList.remove('hidden');
}

function win() {
  state.over = true;
  document.exitPointerLock();
  sfx.win();
  $('#endtitle').innerHTML = 'DAYLIGHT<br/><span>FOUND YOU</span>';
  $('#endtext').textContent = 'You stepped through the front door as the tunnel finally gave way to light.';
  $('#end').classList.remove('hidden');
}

function fatal(html, err) {
  console.error(err);
  $('#start').textContent = 'ASSETS MISSING';
  $('#start').disabled = true;
  $('#intro .panel').insertAdjacentHTML('beforeend', `<p style="color:#ff8a8a">${html}</p>`);
}

$('#start').onclick = () => {
  sfx.start();
  $('#intro').classList.add('hidden');
  $('#howto').classList.remove('hidden');
};
$('#howtoNext').onclick = () => {
  $('#howto').classList.add('hidden');
  $('#controls').classList.remove('hidden');
};
for (const [id, scheme] of [['#useWasd', 'wasd'], ['#useArrows', 'arrows']]) {
  $(id).onclick = () => {
    CTRL = SCHEMES[scheme];
    say(controlsHint());
    state.playing = true;
    $('#controls').classList.add('hidden');
    $('#hud').classList.remove('hidden');
    renderer.domElement.requestPointerLock();
  };
}
for (const id of ['#restart', '#retry']) $(id).onclick = () => { resetGame(); placePanel(); renderer.domElement.requestPointerLock(); };

// ------------------------------------------------------------------ update
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3(), tmp = new THREE.Vector3();

function tick(dt, t) {
  if (state.dying) return deathSequence(dt);
  if (state.trans) updateTransition(dt);
  if (state.dying) return;
  camera.rotation.set(state.pitch, state.yaw, state.roll, 'YXZ');
  flashlight.visible = state.flash;
  const p = camera.position;
  const S = TUNE.stamina;

  // ---- movement + stamina
  let moving = false, sprinting = false, sneaking = false;
  if (!state.hiding) {
    moving = keys[CTRL.fwd] || keys[CTRL.back] || keys[CTRL.left] || keys[CTRL.right];
    sneaking = keys.KeyC;
    sprinting = moving && (keys.ShiftLeft || keys.ShiftRight) && !state.exhausted && !sneaking;
    if (moving) {
      fwd.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
      right.set(fwd.z, 0, -fwd.x);
      move.set(0, 0, 0);
      if (keys[CTRL.fwd]) move.sub(fwd);
      if (keys[CTRL.back]) move.add(fwd);
      if (keys[CTRL.left]) move.sub(right);
      if (keys[CTRL.right]) move.add(right);
      const v = state.exhausted ? TUNE.speed.exhausted : sneaking ? TUNE.speed.sneak : sprinting ? TUNE.speed.sprint : TUNE.speed.walk;
      move.normalize().multiplyScalar(v * dt);
      const nx = THREE.MathUtils.clamp(p.x + move.x, -X_LIM, X_LIM);
      const nz = THREE.MathUtils.clamp(p.z + move.z, Z_MIN(), Z_MAX);
      if (!train.blocked(nx, p.z, TUNE.radius)) p.x = nx;
      if (!train.blocked(p.x, nz, TUNE.radius)) p.z = nz;
    }
    const bob = moving ? Math.sin(t * (sprinting ? 12 : sneaking ? 6 : 9)) * (sprinting ? 0.04 : sneaking ? 0.01 : 0.025) : 0;
    p.y = TUNE.eye + bob + Math.sin(t * 1.7) * 0.006 - (sneaking ? 0.35 : 0);
  } else if (!state.trans) {
    // a few careful steps inside the washroom (quiet; stays within the little room)
    const R = state.hiding.room;
    const inMove = keys[CTRL.fwd] || keys[CTRL.back] || keys[CTRL.left] || keys[CTRL.right];
    if (R && inMove) {
      fwd.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
      right.set(fwd.z, 0, -fwd.x);
      move.set(0, 0, 0);
      if (keys[CTRL.fwd]) move.sub(fwd);
      if (keys[CTRL.back]) move.add(fwd);
      if (keys[CTRL.left]) move.sub(right);
      if (keys[CTRL.right]) move.add(right);
      move.normalize().multiplyScalar(1.1 * dt);
      const free = (x, z) => R.obstacles.every(o => Math.hypot(x - o.x, z - o.z) > o.r + 0.18);
      const nx = THREE.MathUtils.clamp(p.x + move.x, R.minX, R.maxX);
      const nz = THREE.MathUtils.clamp(p.z + move.z, R.minZ, R.maxZ);
      if (free(nx, p.z)) p.x = nx;
      if (free(p.x, nz)) p.z = nz;
    }
    p.y = TUNE.eye - 0.12 + (inMove ? Math.sin(t * 6) * 0.01 : 0) - (keys.KeyC ? 0.35 : 0);
  }
  const bracing = state.hiding && creature.state === 'force' && creature.wc === state.hiding && keys.KeyE && state.stamina > 0;
  if (sprinting || bracing) {
    state.stamina = Math.max(0, state.stamina - (bracing ? S.brace : S.drain) * dt);
    state.regenDelay = S.delay;
    if (state.stamina === 0) state.exhausted = true;
  } else if ((state.regenDelay -= dt) <= 0) {
    state.stamina = Math.min(100, state.stamina + (moving ? S.regenMove : S.regenStill) * dt);
  }
  if (state.exhausted && state.stamina >= S.recoverAt) state.exhausted = false;
  state.roll = Math.sin(t * 0.9) * 0.004;

  // ---- attention: noise you make, scaled by how close it is
  const d = creatureDist();
  let noise = 0;
  if (!state.hiding && moving) noise = sneaking ? TUNE.noise.sneak : sprinting ? TUNE.noise.sprint : TUNE.noise.walk;
  if (state.exhausted && !state.hiding) noise += TUNE.noise.exhausted;
  const prox = THREE.MathUtils.clamp(1.7 - d / 22, 0.35, 1.7);
  // sight: a 120-degree cone in front of it. Flashlight makes you visible from further away;
  // sneaking low between the seats makes you much harder to spot. Bulkheads block the view
  // unless you're in line with the doorway.
  state.seen = false;
  let sightGain = 0;
  if (!state.hiding && creature.state !== 'lunge') {
    const vx = (p.x - creature.pos.x) / Math.max(d, 1e-3), vz = (p.z - creature.pos.z) / Math.max(d, 1e-3);
    const f = creature.forward;
    let range = state.flash ? TUNE.sight.rangeLight : TUNE.sight.rangeDark;
    if (sneaking) range *= Math.abs(p.x) > 0.55 ? 0.35 : 0.65;
    if (state.desperate) range = TUNE.desperate.sightRange;
    const cone = state.desperate ? TUNE.desperate.sightCos : TUNE.sight.cos;
    const walled = Math.abs(p.x) > 0.45 && train.doors.some(dr => (dr.pos.z - p.z) * (dr.pos.z - creature.pos.z) < 0);
    if (!walled && d < range && f.x * vx + f.z * vz > cone) state.seen = true;
    const feel = sneaking ? TUNE.sight.feelSneak : sprinting ? TUNE.sight.feelSprint : moving ? TUNE.sight.feelWalk : TUNE.sight.feelSneak;
    if (!walled && d < feel) state.seen = true;                          // it hears you right behind it
    if (state.desperate && sprinting) state.seen = true;                 // desperate: it hears you sprint anywhere on the train
    if (state.seen && !['stunned', 'notice', 'lunge'].includes(creature.state) && creature.state !== 'hunt' && !creature.busy()) {
      creature.notice(TUNE.sight.notice);
    }
    if (state.seen && creature.state !== 'stunned') { if (state.att < 100) sfx.sting(); state.att = 100; sightGain = 1; }
    if (sightGain) state.lastNoiseZ = p.z;
  }
  if (noise * prox > 12) state.lastNoiseZ = p.z;
  if (state.att < TUNE.stages.hunted || state.hiding) {
    const wasBelow = state.att < TUNE.stages.hunted;
    state.att += (noise * prox + sightGain) * state.esc * dt - (state.hiding ? (state.desperate ? 10 : TUNE.decay.hiding) : TUNE.decay.normal) * dt;
    state.att = THREE.MathUtils.clamp(state.att, 0, 100);
    if (wasBelow && state.att >= TUNE.stages.hunted) { sfx.sting(); state.lostTimer = 0; }
  } else if (!state.hiding) {
    // hunted: shake it off by getting far enough away for long enough
    state.lostTimer = d > 24 && !state.desperate ? state.lostTimer + dt : 0;   // when desperate, distance never loses you
    if (state.lostTimer > 4) state.att = 72;
  }
  const A = state.att, ST = TUNE.stages;
  state.stage = A >= ST.hunted ? 'hunted' : A >= ST.stalked ? 'stalked' : A >= ST.uneasy ? 'uneasy' : 'calm';
  creature.setMode({ hunted: 'hunt', stalked: 'stalk', uneasy: 'investigate', calm: 'wander' }[state.stage], state.lastNoiseZ);

  // ---- washroom events while hiding
  if (state.hiding) {
    const wc = state.hiding;
    const dd = Math.hypot(creature.pos.x - wc.doorPos.x, creature.pos.z - wc.doorPos.z);
    if (creature.state === 'wander' && dd < 2 && !state.passChecked) {
      state.passChecked = true;
      if (Math.random() < (state.desperate ? TUNE.desperate.passChance : TUNE.washroom.passChance)) creature.goToDoor(wc, false);
    }
    if (dd > 4) state.passChecked = false;
    if (state.desperate && state.saw && !creature.busy()) { state.saw = false; creature.goToDoor(wc, true); }
    // time limit: 3-2-1 beeps, then you're pushed out (not while it's forcing the door — that fight finishes first)
    if (!state.trans) {
      state.wcTimer = Math.max(0, state.wcTimer - dt);
      const sec = Math.ceil(state.wcTimer);
      if (sec <= 3 && sec >= 1 && sec < state.wcBeep) { state.wcBeep = sec; sfx.countdown(sec); }
      if (state.wcTimer <= 0 && !(creature.state === 'force' && creature.wc === wc)) { sfx.countdown(0); leaveWashroom(); }
    }
    if (creature.state === 'force' && creature.wc === wc) {
      if (creature.prevState !== 'force') state.unbraced = 0;
      if (!bracing) state.unbraced += dt;
      if (state.unbraced > TUNE.washroom.braceFail) catchPlayer('The door gave way.');
    }
  }
  creature.prevState = creature.state;

  // ---- interactions
  state.near = ''; state.nearWc = null;
  if (state.hiding && !state.trans && !state.obj && panelSpot.wcId === state.hiding.id) state.near = 'panel';
  if (!state.hiding) {
    const pd = Math.hypot(p.x - panelModel.position.x, p.z - panelModel.position.z);
    const door = train.frontDoor();
    if (pd < 1.6 && !state.obj) state.near = 'panel';
    else if (state.obj && door && Math.abs(p.z - door.pos.z) < 1.4 && Math.abs(p.x) < 0.6) state.near = 'exit';
    else for (const wc of train.washrooms) {
      if (Math.hypot(p.x - wc.doorPos.x, p.z - wc.doorPos.z) < 0.9) { state.near = 'washroom'; state.nearWc = wc; break; }
    }
  }
  if (state.trans) say('');
  else if (state.hiding && creature.state === 'force' && creature.wc === state.hiding) say('HOLD  E  —  BRACE THE DOOR!');
  else if (state.hiding && state.near === 'panel') say('E — pull the emergency route override  (E again to leave)');
  else if (state.hiding) say('Hiding in the washroom · E to leave');
  else if (state.near === 'panel') say('E — pull the emergency route override');
  else if (state.near === 'exit') say('E — go through the green door');
  else if (state.near === 'washroom') say('E — hide in the washroom');
  else if (creature.state === 'stunned') say('IT IS STUNNED — GO!');
  else if (state.stage === 'hunted') say(state.desperate ? 'IT IS FASTER THAN YOU — HIDE!' : 'IT IS HUNTING YOU — sprint, or break its line and hide');
  else if (state.obj) say('Reach the green door.');
  else say(controlsHint());

  // ---- creature
  const hideP = state.hiding ? state.hiding.inside : p;
  creature.update(dt, {
    player: hideP, zMin: Z_MIN() + 0.3, zMax: Z_MAX, doors: train.doors, esc: state.esc,
    huntSpeed: state.desperate ? TUNE.speed.sprint * TUNE.desperate.speedMult : 0,
    forceChance, lingerChance: TUNE.washroom.linger, onCatch: () => catchPlayer(),
    pan: pos => { tmp.set(pos.x - p.x, 0, pos.z - p.z).normalize(); return tmp.x * Math.cos(state.yaw) - tmp.z * Math.sin(state.yaw); },
  });

  sfx.setChase(state.stage === 'hunted');
  sfx.update(dt, { attention: state.att, exhausted: state.exhausted,
                   panelDist: state.obj ? 99 : Math.hypot(p.x - panelModel.position.x, p.z - panelModel.position.z) });
}

function deathSequence(dt) {
  state.deathT += dt;
  const k = Math.min(1, state.deathT / 0.9);
  const ease = k * k * (3 - 2 * k);
  camera.position.y = TUNE.eye - 1.1 * ease;
  camera.rotation.set(state.pitch + 0.35 * ease, state.yaw, 0.55 * ease, 'YXZ');
  $('#redfilter').style.opacity = Math.min(0.85, state.deathT * 1.5);
  creature.update(dt, {});
  if (state.deathT > 1.4 && !state.over) showGameOver();
}

// -------------------------------------------------------------------- HUD
const STAGE_COL = { calm: '#46dd83', uneasy: '#f3cb4d', stalked: '#ff8a3a', hunted: '#ff3b3b' };
function hud(t) {
  const col = STAGE_COL[state.stage];
  $('#noise i').style.width = state.att + '%';
  $('#noise i').style.background = col;
  $('#noiseLabel').style.color = col;
  $('#noiseLabel').textContent = 'ATTENTION — ' + state.stage.toUpperCase() + (state.seen && state.stage !== 'hunted' ? ' · IT SEES YOU' : '');
  const showTimer = state.hiding && !(state.trans && state.trans.type === 'exit');
  $('#wctimer').classList.toggle('hidden', !showTimer);
  if (showTimer) {
    const sec = Math.ceil(state.wcTimer);
    $('#wctimer').textContent = sec;
    $('#wctimer').style.color = sec <= 3 ? '#ff4e4e' : sec <= 10 ? '#f3cb4d' : '#e8eff4';
    $('#wctimer').style.transform = `translateX(-50%) scale(${sec <= 3 ? 1 + 0.25 * (state.wcTimer % 1) : 1})`;
  }
  $('#stam i').style.width = state.stamina + '%';
  $('#stam i').style.background = state.exhausted ? '#8a3a3a' : '#cfd8dc';
  $('#stamLabel').textContent = state.exhausted ? 'STAMINA — EXHAUSTED' : 'STAMINA';
  const pulse = state.stage === 'hunted' ? 0.35 + 0.25 * Math.sin(t * 8) : state.stage === 'stalked' ? 0.15 : 0;
  $('#vignette').style.background = `radial-gradient(ellipse at center,transparent 35%,rgba(${Math.round(120 * pulse / 0.6)},0,0,${0.7 + pulse * 0.4}) 100%)`;
}

// -------------------------------------------------------------------- loop
const clock = new THREE.Clock();
resetGame();
placePanel();

function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  if (state.playing && !state.over) { tick(dt, t); hud(t); }
  else if (state.over && state.dying) creature.update(dt, {});
  train.update(t, dt, camera.position, creature.root.visible ? creature.pos : null);
  tunnel.update(dt);
  redLight.intensity = 5 + Math.sin(t * 2.1) * 0.6;
  panelGlow.intensity = state.obj ? 0.5 : 0.7 + 0.3 * Math.sin(t * 3);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// testing hook: run the simulation forward without rendering
const advance = (secs, dt = 1 / 30) => { let t = clock.elapsedTime; for (let i = 0; i < secs / dt; i++) { t += dt; if (!state.over) { tick(dt, t); } else if (state.dying) creature.update(dt, {}); train.update(t, dt, camera.position, creature.pos); } hud(t); };

window.__game = { interact, advance, startTransition, placePanel, panelSpot: () => panelSpot, scene, camera, train, state, assets, renderer, creature, TUNE, catchPlayer, enterWashroom, panel: () => panelModel };
