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
import { Carriage2 } from './world/carriage2.js';
import { Pad, BUTTON_KEYS, padText } from './game/pad.js';
import { Music } from './game/music.js';
import { DoorFx } from './game/doorfx.js';
import { SwitchCutscene, SWITCH_CUTSCENE_LENGTH } from './game/cutscene.js';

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
  // playable: how many carriages are actually playable for now. Past that, the run stops on the
  // 'CARRIAGE n/7' screen. Raise it to switch the later carriages on (they're already built).
  run: { carriages: 7, playable: 2, breach: 15, escPerLevel: 0.12 },
  c1: { time: 900 },                                                  // carriage 1: 15 minutes, then it knows where you are
  c2: { time: 900, searchNoise: 16, quietNoise: 2, easeTime: 1.4, wrongNoise: 45, lock: 20, aggroStep: 0.03, aggroMax: 0.3,
        // carriage 2: the Mourner sees MOVEMENT. How far away it can spot you (m):
        sight: { still: 10, crouchStill: 4, crouchWalk: 8, walk: 12, sprint: 22, flash: 5, booth: 0.5, boothLit: 3, path: 8, pathStand: 14, pathCos: 0.9 } },               // carriages per run, seconds before it breaks in
  panelOdds: { seats: 0.45, washroom: 0.25, between: 0.30 },          // where the override panel appears                                                       // seconds you can stay in a washroom
  // after the override: it's desperate. Sees you from far away, outruns your sprint (x1.1),
  // and turns on you the moment you leave a hiding place.
  desperate: { stun: 3, speedMult: 1.3, sightRange: 40, sightCos: -0.3, forceBonus: 0.04, passChance: 0.6 },
  // if it SEES you (120-degree cone) it charges almost at once. It also hears/feels anyone close behind it.
  sight: { rangeLight: 25, rangeDark: 10, cos: 0.5, notice: 0.45, feelSneak: 2.5, feelWalk: 5, feelSprint: 8,
           sneakMul: 0.45, seatsRange: 2.5, desperateSneak: 12, instant: 6, glimpse: 0.5 },                                                           // attention spike when pulling the lever
  washroom: { baseForce: 0.04, sawForce: 0.07, hotForce: 0.03, perUse: 0.02, escalated: 0.02, maxForce: 0.18, linger: 0.22,
              passChance: 0.3, rattleIfHot: 0.4, braceFail: 2.0 },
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

// ---------------------------------------------------- loading screen + quality
// Quality tier, picked by measuring this device at startup (and lowered during play if it struggles):
// 2 high (sharper image, soft flashlight shadows) · 1 medium · 0 low (lower resolution, no shadows).
let quality = LOW ? 0 : 2;
const QUALITY = [{ pr: 0.75, shadow: 0 }, { pr: 1, shadow: 512 }, { pr: 1.5, shadow: 1024 }];
function applyQuality(q) {
  quality = Math.max(0, Math.min(2, q));
  const Q = QUALITY[quality];
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.pr));
  renderer.setSize(innerWidth, innerHeight);
  if (typeof flashlight !== 'undefined') {
    flashlight.castShadow = Q.shadow > 0 && renderer.shadowMap.enabled;
    if (Q.shadow && flashlight.shadow.mapSize.x !== Q.shadow) {
      flashlight.shadow.mapSize.set(Q.shadow, Q.shadow); flashlight.shadow.map?.dispose(); flashlight.shadow.map = null;
    }
  }
  try { localStorage.setItem('ltQuality', String(quality)); } catch { /* private mode */ }
}
const loadEl = id => document.getElementById(id);
function setLoad(frac, msg) {
  loadEl('loadBar').firstElementChild.style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
  if (msg) loadEl('loadMsg').textContent = msg;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const nextFrame = () => new Promise(r => requestAnimationFrame(r));
/** How long this device's GPU really takes to draw the scene once (ms), ignoring the screen's refresh rate:
 *  one untimed draw (builds the shaders), then the middle of three timed draws, each waited out to the end. */
const _px = new Uint8Array(4);
function renderCost() {
  const gl = renderer.getContext();
  const draw = () => { renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, _px); };
  const c0 = performance.now(); draw();
  if (performance.now() - c0 > 1500) return 999;      // even building the shaders crawls: clearly a weak device
  const t = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now(); draw(); const ms = performance.now() - t0;
    if (ms > 60) return ms;                             // one slow draw says enough
    t.push(ms);
  }
  return t.sort((x, y) => x - y)[1];
}
/** Build every shader the scene needs now, so the first seconds of play don't stutter (never longer than maxMs). */
async function warmUp(maxMs) {
  try { await Promise.race([renderer.compileAsync ? renderer.compileAsync(scene, camera) : (renderer.compile(scene, camera), null), wait(maxMs)]); }
  catch { /* not fatal */ }
  await nextFrame();
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020305);
scene.fog = new THREE.FogExp2(0x040507, 0.045);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.12;
const ambient = new THREE.HemisphereLight(0x2a3a4a, 0x0a0505, 0.25);
scene.add(ambient);
const emergency = new THREE.HemisphereLight(0xff1a10, 0x200000, 0);   // carriage 2 critical state
scene.add(emergency);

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
let c1Gltf = null, c2Assets = null, worldLevel = 1;
const c2 = new Carriage2({ scene, train, sfx });
let c2Promise = null, c2Prog = 0;
function loadC2() {                       // one shared download (fetched in the background during carriage 1)
  if (c2Assets) return Promise.resolve(c2Assets);
  if (!c2Promise) c2Promise = (async () => {
    const shell = await assets.load('carriage2', undefined, f => { c2Prog = 0.75 * f; });
    const kit = (await assets.load('c2_furniture', undefined, f => { c2Prog = 0.75 + 0.2 * f; })).scene;
    await loadKit(f => { c2Prog = 0.95 + 0.05 * f; });                     // the track-switch cutscene's models
    c2Prog = 1; c2Assets = { shell, kit }; return c2Assets;
  })().catch(e => { c2Promise = null; throw e; });
  return c2Promise;
}
/** Swap the train for the given carriage of the run (1: five burgundy cars, 2: three emerald cars). */
async function buildWorld(n) {
  if (n === worldLevel) return;
  if (n === 1) { train.count = 5; train.build(c1Gltf); c2.group.visible = false; tunnel.setRoute(1); }
  else {
    const a = await loadC2(); train.count = 3; train.build(a.shell); c2.group.visible = true; c2.build(a.kit);
    train.group?.traverse?.(o => { if (o.material?.name === 'WallLanternGlass') o.material.emissiveIntensity = 0.4; });   // weak power
  }
  worldLevel = n;
  placeRedDoor();
}
const tunnel = new Tunnel(scene);
const creature = new Creature(scene, sfx);
const doorFx = new DoorFx(scene);
const cutscene = new SwitchCutscene(sfx);          // the track switch, seen from outside (carriage 2)
const loopScene = new SwitchCutscene(sfx, 'loop');  // carriage 1: the train breaks off the loop
let activeCs = cutscene, kitPromise = null;
/** The cutscene models: fetched once in the background during carriage 1, shared by both cutscenes. */
function loadKit(onProgress) {
  if (!kitPromise) kitPromise = assets.load('switch_kit', undefined, onProgress)
    .then(g => {
      cutscene.setKit(g.scene); loopScene.setKit(g.scene);
      if (level === 1) setTimeout(() => {                 // get the loop cutscene ready while you search, so it starts without a hitch
        loopScene.build();
        try { renderer.compileAsync?.(loopScene.scene, loopScene.camera)?.catch(() => {}); } catch { /* not fatal */ }
      }, 2500);
      return g;
    })
    .catch(e => { console.warn('switch_kit.glb missing: the cutscenes will be skipped', e); kitPromise = null; });
  return kitPromise;
}
creature.fx = doorFx;
doorFx.onSlam = power => {                        // she slams the washroom door: the screen shakes, the pad kicks
  state.slam = Math.max(state.slam || 0, 0.6 * power);
  if (padMode) pad.rumble(260, 1, 0.8);
};
let panelModel = null;
let panelSpot = null;
const panelGlow = new THREE.PointLight(0xff2010, 0.35, 1.4, 2);   // faint: you have to look for it
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const panOf = pos => { _v.set(pos.x - camera.position.x, 0, pos.z - camera.position.z).normalize(); return _v.x * Math.cos(state.yaw) - _v.z * Math.sin(state.yaw); };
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
  setLoad(0.02, 'Loading the train…');
  c1Gltf = await assets.load('carriage', undefined, f => setLoad(0.02 + 0.5 * f));
  train.build(c1Gltf);
} catch (e) {
  fatal('Could not load assets/models/carriage.glb.<br>Run <b>build-assets.bat</b> to generate it, then refresh.', e);
  throw e;
}
setLoad(0.53, 'Loading the train…');
try { panelModel = (await assets.load('override_panel')).scene; } catch { panelModel = fallbackBox(); }
setLoad(0.56, 'Something is aboard…');
scene.add(panelModel);
try { creature.setModel(await assets.load('creature', undefined, f => setLoad(0.56 + 0.12 * f))); } catch (e) { console.warn('creature.glb missing', e); }
setLoad(0.7);
placeRedDoor();

assets.onChange('carriage', gltf => { c1Gltf = gltf; if (worldLevel !== 1) return; train.build(gltf); placeRedDoor(); placePanel(panelSpot?.name, panelSpot?.carriage); });
assets.onChange('override_panel', gltf => {
  scene.remove(panelModel); panelModel = gltf.scene; scene.add(panelModel);
  placePanel(panelSpot?.name, panelSpot?.carriage);
});
assets.onChange('creature', gltf => creature.setModel(gltf));
startDevClient({ assets });

// ------------------------------------------------------------- the panel
const panelProps = new THREE.Group(); scene.add(panelProps);              // suitcase / loose panel / hatch flap
const propWood = new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.7 });
const propLeather = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.55 });
const propIron = new THREE.MeshStandardMaterial({ color: 0x1c1b1a, roughness: 0.6, metalness: 0.4 });
const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
const yawQ = y => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), y);

/** Every place the override can be, in the middle cars. Built from the carriage's seat markers. */
function panelSpots() {
  const mid = train.panelSpots.filter(s => s.carriage >= 1 && s.carriage <= train.count - 2);
  const out = mid.map(s => ({ ...s, scale: 1 }));                        // between the seats · washroom · doorway archway
  const seat = mid.filter(s => s.kind === 'seats');
  const ceilY = x => 0.816 + Math.sqrt(1.904 ** 2 - x * x);               // the arched ceiling
  for (const S of seat) {
    const sx = Math.sign(S.pos.x), z = S.pos.z, id = `${S.carriage}${S.name}`;
    const at = (x, y, zz) => new THREE.Vector3(x, y, zz);
    out.push({ kind: 'rack', name: 'rack' + id, carriage: S.carriage, pos: at(sx * 1.28, 2.03, z + 0.3), quat: S.quat.clone(), scale: 0.45 });
    for (const o of [-0.64, 0.64])
      out.push({ kind: 'under', name: `under${o}` + id, carriage: S.carriage, pos: at(sx * 0.42, 0.14, z + o), quat: S.quat.clone(), scale: 0.42 });
    out.push({ kind: 'ceiling', name: 'ceil' + id, carriage: S.carriage, pos: at(sx * 0.62, ceilY(0.62) - 0.03, z),
               quat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), scale: 0.45 });
    // between this bay and the next one on the same side: the top of the back-to-back seats, and the wall pier between windows
    const next = seat.find(o => o.carriage === S.carriage && Math.sign(o.pos.x) === sx && Math.abs(o.pos.z - z - 1.9) < 0.2);
    if (next) {
      const zb = (z + next.pos.z) / 2;
      out.push({ kind: 'seatback', name: 'back' + id, carriage: S.carriage, pos: at(sx * 0.62, 1.36, zb), quat: yawQ(Math.PI), scale: 0.4 });
      out.push({ kind: 'wall', name: 'wall' + id, carriage: S.carriage, pos: at(S.pos.x, 1.42, zb), quat: S.quat.clone(), scale: 0.7 });   // above the seat backs
    }
  }
  const door = train.frontDoor();                                         // never right by the red door
  return out.filter(s => !door || Math.abs(s.pos.z - door.pos.z) > 7);
}

function dressSpot(sp) {                                                  // the bits of scenery each hiding place needs
  panelProps.clear();
  const sx = Math.sign(sp.pos.x), side = new THREE.Vector3(0, 0, 1).applyQuaternion(sp.quat);
  if (sp.kind === 'rack') {                                               // a suitcase on the rack, the panel half behind it
    const c = box(0.36, 0.2, 0.5, propLeather); c.position.set(sx * 1.2, 2.0, sp.pos.z - 0.2); panelProps.add(c);
    const h = box(0.04, 0.03, 0.16, propIron); h.position.set(sx * 1.02, 2.11, sp.pos.z - 0.2); panelProps.add(h);
  } else if (sp.kind === 'wall') {                                        // a loose wall panel hanging open
    const flap = box(0.04, 0.62, 0.48, propWood);
    const hinge = new THREE.Group(); hinge.position.set(sp.pos.x - sx * 0.02, sp.pos.y, sp.pos.z + 0.25);
    flap.position.set(0, 0, -0.24); hinge.add(flap); hinge.rotation.y = sx * 0.55; panelProps.add(hinge);
  } else if (sp.kind === 'ceiling') {                                     // a hatch hanging open next to it
    const hinge = new THREE.Group(); hinge.position.set(sp.pos.x, sp.pos.y - 0.01, sp.pos.z - 0.16);
    const flap = box(0.3, 0.02, 0.3, propWood); flap.position.set(0, 0, -0.15); hinge.add(flap); hinge.rotation.x = -1.0; panelProps.add(hinge);
    const rim = box(0.34, 0.03, 0.34, propIron); rim.position.set(sp.pos.x, sp.pos.y + 0.03, sp.pos.z); panelProps.add(rim);
  }
  panelProps.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
}

function placePanel(name, carriage) {
  panelModel.visible = level === 1;
  panelProps.visible = level === 1;
  if (level !== 1) return;
  const all = panelSpots();
  // where it is: weighted between every kind of hiding place
  const W = { seats: 0.18, washroom: 0.12, between: 0.1, rack: 0.14, under: 0.13, seatback: 0.12, wall: 0.12, ceiling: 0.09 };
  let r = Math.random() * Object.values(W).reduce((a, b) => a + b, 0), kind = 'seats';
  for (const [k, w] of Object.entries(W)) { if ((r -= w) < 0) { kind = k; break; } }
  const pool = all.filter(s => s.kind === kind).length ? all.filter(s => s.kind === kind) : all.filter(s => s.kind === 'seats');
  panelSpot = all.find(s => s.name === name && s.carriage === carriage) || pool[Math.floor(Math.random() * pool.length)];
  panelModel.position.copy(panelSpot.pos);
  panelModel.quaternion.copy(panelSpot.quat);
  panelModel.scale.setScalar(panelSpot.scale || 1);
  panelModel.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  panelGlow.position.copy(panelSpot.pos).add(new THREE.Vector3(0, 0, 0.35 * (panelSpot.scale || 1)).applyQuaternion(panelSpot.quat));
  dressSpot(panelSpot);
  setPanelState(state.obj);
}
function setPanelState(active) {
  const lever = panelModel.getObjectByName('Lever');
  if (lever) lever.rotation.x = active ? -1.1 : 0;
  const red = panelModel.getObjectByName('Indicator_0'), green = panelModel.getObjectByName('Indicator_1');
  if (red?.material) red.material.emissiveIntensity = active ? 0 : 0.4;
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
const pad = new Pad();
let padMode = false;                                             // playing with a controller: hints show buttons
const say = t => ($('#hint').textContent = padMode ? padText(t) : t);
const note = t => { state.msg = t; state.msgT = 2.5; say(t); };   // a message that stays up for a moment
const keys = {};
const SCHEMES = {
  wasd:   { fwd: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', label: 'WASD' },
  arrows: { fwd: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', label: 'ARROWS' },
};
let CTRL = SCHEMES.wasd;
const controlsHint = () => padMode ? 'Ⓛ move · Ⓡ look · L3 sprint · hold Ⓑ crouch · Ⓐ interact · Ⓧ lever · Ⓨ flashlight · ☰ help · D-pad ↓ buttons' : `${CTRL.label} move · SHIFT sprint · hold C sneak · E doors / hide · Q pull lever · F flashlight · I help · M keys`;
const state = {};
let level = 1;                                     // which carriage of the run you're in (1..TUNE.run.carriages)
const Z_MAX = 6.9;
const Z_MIN = () => (train.frontDoor()?.pos.z ?? -66) - 0.3;
const X_LIM = 1.45 - 0.22;

function resetGame() {
  train.chase = false;
  Object.assign(state, {
    playing: state.playing || false, over: false, dying: false, obj: 0, att: 0, stamina: 100, exhausted: false,
    regenDelay: 0, flash: true, yaw: 0, pitch: 0, roll: 0, near: '', nearWc: null, hiding: null, wcUses: 0,
    entryAtt: 0, saw: false, unbraced: 0, lostTimer: 0, lastNoiseZ: 0, lastKnown: null, perceiveT: 99, stage: 'calm', esc: 1, passChecked: false,
    deathT: 0, prevCreatureState: '', trans: null, seen: false, desperate: false, wcTimer: 0, wcBeep: 4,
  });
  camera.position.set(0, TUNE.eye, 5.6);
  for (const wc of train.washrooms) wc.door.rotation.y = wc.baseRot;
  creature.reset(-34 - Math.random() * 10);           // far ahead, wandering
  sfx.setChase(false);
  setExitDoor(false);
  $('#objective').innerHTML = 'FIND THE DRIVER\'S OVERRIDE<div class="small">Search the middle cars · it glows faintly red · look up, look back, crouch</div>';
  say(controlsHint());
  $('#redfilter').style.opacity = 0;
  $('#gameover').classList.add('hidden');
  $('#end').classList.add('hidden');
  state.esc = 1 + TUNE.run.escPerLevel * (level - 1);
  state.breach = 0;
  train.reseedLamps(level);
  train.setRearDoor(false);
  $('#levelLabel').textContent = `CARRIAGE ${level}/${TUNE.run.carriages}`;
  state.panelMode = false; state.docOpen = false; state.c2time = 0; state.c2flags = {}; state.critical = false; state.shake2 = 0;
  for (const id of ['#doc', '#notebook', '#relayUI', '#c2timer']) $(id).classList.add('hidden');
  emergency.intensity = 0;
  ambient.intensity = level === 2 ? 0.05 : 0.25;          // carriage 2 is darker: the flashlight matters
  state.graceT = 0; state.ease = null; state.relayCheck = false; state.c1time = TUNE.c1.time; state.scareT = nextScare();
  if (level === 2) { c2.reset(); state.c2time = TUNE.c2.time; tunnel.setRoute(1); }
  if (level > 1) startBreach();
}

// ---- carriages 2+: you arrive with the door shut behind you and it trying to break through
function startBreach() {
  camera.position.set(0, TUNE.eye, 5.9);
  state.yaw = 0;
  state.breach = TUNE.run.breach;
  state.bangT = 0.4;
  creature.hold(9.2);
  train.setRearDoor(true);
  $('#objective').innerHTML = level === 2
    ? 'SWITCH THE TRAIN TOWARD DAYLIGHT<div class="small">Find 4 clues · set the signal relay · TAB notebook</div>'
    : 'IT\'S BREAKING THROUGH<div class="small">Find the override · or hide before the door gives way</div>';
}

function updateBreach(dt) {
  state.breach = Math.max(0, state.breach - dt);
  const leaf = train.rearLeaf;
  if ((state.bangT -= dt) <= 0) {
    const urgency = 1 - state.breach / TUNE.run.breach;
    sfx.bang(0.6 + 0.4 * urgency);
    state.bangT = 0.3 + Math.random() * (1.1 - 0.7 * urgency);
    state.shake = 0.25;
  }
  state.shake = Math.max(0, (state.shake || 0) - dt);
  if (leaf) { leaf.rotation.z = (Math.random() - 0.5) * 0.05 * state.shake * 4; leaf.rotation.y = (Math.random() - 0.5) * 0.03 * state.shake * 4; }
  if (state.breach <= 0) {
    train.setRearDoor(false);
    sfx.crash();
    creature.breakIn(6.6, camera.position.z);
    state.att = Math.max(state.att, 55);                 // it comes in searching
    $('#objective').innerHTML = level === 2
      ? 'SWITCH THE TRAIN TOWARD DAYLIGHT<div class="small">It\'s inside · 4 clues: the log and Hale\'s note (a drawer, a seat or a table) · the diagram and notice (on the walls) · relay by the door you came in</div>'
      : 'FIND THE DRIVER\'S OVERRIDE<div class="small">It\'s inside · it glows faintly red · look up, look back, crouch</div>';
  }
}

// For now: fade to black, show the next carriage number, and stop there.
function endOfDemo() {
  state.over = true;
  document.exitPointerLock();
  sfx.setChase(false);
  sfx.ding();
  $('#fade').style.opacity = 1;
  const b = $('#levelBanner');
  setTimeout(() => { b.textContent = `CARRIAGE ${level + 1}/${TUNE.run.carriages}`; b.style.opacity = 1; }, 800);
  setTimeout(() => $('#demoEnd').classList.remove('hidden'), 2600);
}
$('#c2go').onclick = () => {
  $('#c2intro').classList.add('hidden');
  state.paused = false;
  renderer.domElement.requestPointerLock();
};
$('#playAgain').onclick = async () => {
  $('#demoEnd').classList.add('hidden');
  $('#levelBanner').style.opacity = 0;
  $('#fade').style.opacity = 0;
  level = 1;
  await buildWorld(1);
  resetGame();
  placePanel();
  renderer.domElement.requestPointerLock();
};

// carriage 2's 15-minute timer: things get worse, never an instant death
function updateC2(dt) {
  if (c2.lockT > 0) c2.lockT = Math.max(0, c2.lockT - dt);
  if (state.shake2 > 0) state.shake2 -= dt;
  if (c2.solved || state.breach > 0) return;
  state.c2time = Math.max(0, state.c2time - dt);
  const t = state.c2time, F = state.c2flags;
  if (t <= 360 && !F.a) { F.a = 1; for (const L of train.lamps) if (!L.wc && !L.wall && Math.random() < 0.35) L.mode = 'dead'; }
  if (t <= 180 && !F.b) { F.b = 1; state.esc += 0.15; }
  if (t <= 60 && !F.c) { F.c = 1; for (const L of train.lamps) if (!L.wc && L.mode === 'on') L.mode = 'faulty'; }
  if (t <= 0 && !F.d) {
    F.d = 1; state.critical = true; emergency.intensity = 1.1;
    for (const L of train.lamps) if (!L.wc) L.mode = 'dead';
    state.desperate = true; state.att = 100; state.lastNoiseZ = camera.position.z;     // out of time: it knows where you are
    sfx.sting(); sfx.growl(0);
    $('#objective').innerHTML = 'OUT OF TIME — IT KNOWS WHERE YOU ARE<div class="small">You can still set the relay. Hide, or be fast.</div>';
  }
}

// ---- false alarms: at random moments, a scare when it's far away. Sometimes it's real.
// unpredictable gap: usually a minute or so, sometimes back-to-back, sometimes minutes of silence
const nextScare = () => Math.min(300, 12 + -Math.log(1 - Math.random()) * 70);
const SCARES = [
  { t: 'IT HEARD SOMETHING', s: 'Stay still.', att: 42, real: true },
  { t: 'IT CAUGHT A GLIMPSE OF YOU', s: "It's coming to look.", att: 48, real: true },
  { t: 'SOMETHING MOVED IN THE NEXT CARRIAGE', s: '', att: 0, real: false },
  { t: "IT'S LISTENING", s: "Don't make a sound.", att: 0, real: false },
  { t: 'YOU HEAR IT BREATHING', s: 'Somewhere close. Or is it?', att: 0, real: false },
];
function updateScares(dt) {
  if (state.scareT === undefined) state.scareT = nextScare();
  const far = creature.state !== 'outside' && creatureDist() > 15;
  if (!far || state.desperate || state.att >= TUNE.stages.stalked || state.breach > 0 || state.hiding || state.trans) return;
  if ((state.scareT -= dt) > 0) return;
  state.scareT = nextScare();
  const S = SCARES[Math.floor(Math.random() * SCARES.length)];
  sfx.sting(); sfx.growl(creatureDist(), panOf(creature.pos));
  const a = $('#alert');
  a.innerHTML = S.t + (S.s ? `<div class="small">${S.s}</div>` : '');
  a.classList.remove('show'); void a.offsetWidth; a.classList.add('show');
  if (S.real) {                                   // it really does come: to where you WERE (jogging for a glimpse, walking for a sound)
    const spot = camera.position.clone(); spot.z += (Math.random() - 0.5) * 5;
    if (creature.searchAt(spot, S.t.includes('GLIMPSE'))) state.att = Math.max(state.att, 30);   // the bar stays low: it isn't hunting you
    else { state.att = Math.max(state.att, S.att); state.lastNoiseZ = spot.z; }
  }
}

function nextCarriage() {
  state.over = true;                                   // pause play during the fade
  sfx.setChase(false); sfx.ding();                     // carriage cleared
  musicUntil = Infinity;                               // the theme plays through the fade and banner
  $('#keys').classList.add('hidden'); guideKind = null;
  document.exitPointerLock();
  $('#fade').style.opacity = 1;
  setTimeout(async () => {
    const shown = performance.now();                    // a short loading screen while the next carriage gets ready
    loadEl('loadSub').textContent = '';
    loadEl('loadLogo').innerHTML = `CARRIAGE<br/><span>${level + 1} / ${TUNE.run.carriages}</span>`;
    loadEl('loadHint').classList.add('hidden');
    setLoad(0.05, 'Coupling the next carriage…');
    $('#loading').classList.remove('hidden');
    const prog = setInterval(() => setLoad(0.05 + 0.65 * (level + 1 === 2 ? c2Prog : 1)), 120);
    try { await buildWorld(level + 1); } finally { clearInterval(prog); }
    level++;
    resetGame();
    placePanel();
    setLoad(0.75, 'Getting ready…');
    await warmUp(1500);                                  // never more than 1.5 s
    if (level === 2) {                                   // the track-switch cutscene, ready before it's needed
      cutscene.build();
      try { await Promise.race([renderer.compileAsync ? renderer.compileAsync(cutscene.scene, cutscene.camera) : null, wait(1200)]); } catch { /* not fatal */ }
    }
    setLoad(1);
    await wait(Math.max(0, 900 - (performance.now() - shown)));   // long enough to read, no longer
    $('#loading').classList.add('hidden');
    if (level === 2) {                                   // briefing: paused until the player is ready
      state.paused = true; state.over = false;
      $('#c2intro').classList.remove('hidden');
      musicUntil = 0;                                    // the briefing screen keeps it playing
      setTimeout(() => { $('#fade').style.opacity = 0; }, 300);
      return;
    }
    const b = $('#levelBanner');
    b.textContent = `CARRIAGE ${level}/${TUNE.run.carriages}`;
    b.style.opacity = 1;
    setTimeout(() => { $('#fade').style.opacity = 0; renderer.domElement.requestPointerLock(); }, 900);
    musicUntil = performance.now() + 2600;
    setTimeout(() => { b.style.opacity = 0; }, 2600);
  }, 800);
}

addEventListener('keydown', e => {
  if (!$('#loading').classList.contains('hidden')) { if (bootReady && !e.repeat) finishBoot(); return; }   // still loading
  if (state.cutscene) { if (e.code === 'Space' || e.code === 'KeyE') keys[e.code] = true; e.preventDefault(); return; }   // only "hold to skip"
  if (e.isTrusted && padMode && state.playing) { padMode = false; say(controlsHint()); }   // keyboard used: hints switch back
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (!$('#story').classList.contains('hidden')) {                  // reading the story: the game waits
    if (!e.repeat && ['Enter', 'Escape', 'Space', 'KeyE'].includes(e.code) || (storyMode === 'brief' && e.code === 'KeyS')) closeStory();
    return;
  }
  if (!$('#phones').classList.contains('hidden')) { if (!e.repeat) beginPlay(); return; }   // any key starts
  if (e.code === 'KeyS' && !e.repeat && !$('#c2intro').classList.contains('hidden') && $('#keys').classList.contains('hidden')) return openStory('brief');
  if ((e.code === 'KeyM' || e.code === 'KeyI') && !e.repeat && state.playing && !state.dying) return toggleGuide(e.code === 'KeyM' ? 'keys' : 'help');
  if (e.code === 'Enter' && !$('#c2intro').classList.contains('hidden') && $('#keys').classList.contains('hidden')) return $('#c2go').click();
  if (state.paused) return;
  if (e.code === 'Tab') { e.preventDefault(); if (state.playing && level === 2) toggleNotebook(); return; }
  if (e.repeat) return;
  keys[e.code] = true;
  if (state.panelMode && relayKey(e.code)) return;
  if (e.code === 'KeyF') state.flash = !state.flash;
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyQ') pullLever();
});
addEventListener('keyup', e => (keys[e.code] = false));
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
renderer.domElement.addEventListener('click', () => { if (state.playing && !state.over) renderer.domElement.requestPointerLock(); });
// Chrome (mostly on Windows) sometimes reports one bogus, enormous mouse jump while the pointer is locked,
// usually right after the lock is (re)gained: it would spin the view in a single frame. Those are ignored.
let mouseSettle = 0;
document.addEventListener('pointerlockchange', () => { mouseSettle = 2; });
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement || state.dying || state.cutscene) return;
  if (mouseSettle > 0) { mouseSettle--; return; }                               // first events after locking
  if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;       // no real hand moves that far in one event
  look(-e.movementX * 0.0024, -e.movementY * 0.002);
});
/** Turn the view. During a washroom door animation the input is kept and added on top of the scripted walk. */
function look(dYaw, dPitch) {
  const T = state.trans;
  if (T) { T.dYaw += dYaw; T.dPitch += dPitch; return; }
  state.yaw += dYaw;
  state.pitch = THREE.MathUtils.clamp(state.pitch + dPitch, -1.25, 1.25);
}

const creatureDist = () => Math.hypot(camera.position.x - creature.pos.x, camera.position.z - creature.pos.z);

/** She is at your washroom door and breaking in (or about to): E braces instead of opening the door. */
const breakingIn = () => state.hiding && creature.wc === state.hiding &&
  (creature.state === 'force' || (creature.state === 'rattle' && creature.lastVisit === 'violent'));
function interact() {
  if (!state.playing || state.over || state.dying) return;
  if (state.trans) return;
  if (state.docOpen) { closeDoc(); if (state.near !== 'washroom') return; }   // at a washroom door: put it away and hide in one press
  if (state.panelMode) return closeRelay();
  if (state.hiding) {
    if (breakingIn()) return;   // E is bracing (or getting ready to), not leaving
    return leaveWashroom();
  }
  if (state.near === 'exit' && state.obj) {
    if (level >= TUNE.run.carriages) win();
    else if (level < TUNE.run.playable) nextCarriage();
    else endOfDemo();
  } else if (state.near === 'c2') c2Interact(state.c2near);
  else if (state.near === 'washroom') enterWashroom(state.nearWc);
}

// ------------------------------------------------------------ carriage 2: clues, documents, relay
function c2Noise(amount, quiet = false) {
  const prox = THREE.MathUtils.clamp(1.7 - creatureDist() / 22, 0.35, 1.7);
  if (creature.state !== 'outside') state.att = Math.min(99, state.att + amount * prox * state.esc);
  if (quiet) return;
  if (prox > 0.9) { state.lastNoiseZ = camera.position.z; state.lastKnown = camera.position.clone(); state.perceiveT = 0; }
  const base = 1 + TUNE.run.escPerLevel * (level - 1);
  state.esc = Math.min(base + TUNE.c2.aggroMax, state.esc + TUNE.c2.aggroStep);   // noise makes it more aggressive
}
function c2Interact(n) {
  if (!n) return;
  const dark = !state.flash && n.kind !== 'relay';
  if (n.kind === 'search') {
    const s = n.s;
    if (!s.opened && (s.kind === 'table' || s.kind === 'seat')) return openSearch(s, true);   // paper: just pick it up, silently
    if (!s.opened) { state.ease = { s, t: 0 }; return; }       // hold E = ease it open quietly, tap = yank it
    if (dark) return note('Too dark to read — press F for your flashlight');
    readFound(s);
  } else if (dark) note('Too dark to read — press F for your flashlight');
  else if (n.kind === 'diagram') { c2.found.diagram = true; showDoc('Railway diagram', c2.diagramText()); }
  else if (n.kind === 'notice') { c2.found.notice = true; showDoc('Notice', c2.noticeText()); }
  else if (n.kind === 'relay') {
    const f = c2.found;
    if (!c2.allFound()) return note(`The relay won't move without the right settings. Missing: ${c2.missing().join(', ')}.`);
    if (c2.lockT > 0) return note(`The relay is jammed — ${Math.ceil(c2.lockT)} s`);
    state.panelMode = true; drawRelay(); $('#relayUI').classList.remove('hidden');
  }
}
function openSearch(s, quiet) {
  s.opened = true;
  if (quiet) { sfx.click(); c2Noise(TUNE.c2.quietNoise, true); }
  else { sfx.drawer(); c2Noise(TUNE.c2.searchNoise); }
  if (!state.flash) return note('Too dark to read — press F for your flashlight, then E again');
  readFound(s);
}
function readFound(s) {                                  // what was in it: a clue, or just junk
  if (s.content === 'log') { c2.found.log = true; showDoc('Maintenance log', c2.logText()); }
  else if (s.content === 'note') { c2.found.note = true; showDoc("Hale's note", c2.noteText()); }
  else showDoc(s.content[0], s.content[1]);
}
function updateEase(dt) {
  const e = state.ease;
  if (state.near !== 'c2' || !state.c2near || state.c2near.s !== e.s) { state.ease = null; return; }
  if (!keys.KeyE) { state.ease = null; return openSearch(e.s, false); }   // let go early: yanked open
  e.t += dt;
  if (e.t >= TUNE.c2.easeTime) { state.ease = null; openSearch(e.s, true); }
}
function showDoc(title, text) {
  state.docOpen = true;
  $('#doc').innerHTML = `<h3>${title}</h3><pre></pre><div class="small">E — put it away · TAB — notebook</div>`;
  $('#doc pre').textContent = text;
  $('#doc').classList.remove('hidden');
}
function closeDoc() { state.docOpen = false; $('#doc').classList.add('hidden'); }
function toggleNotebook() {
  const nb = $('#notebook');
  if (!nb.classList.contains('hidden')) return nb.classList.add('hidden');
  const f = c2.found, parts = [];
  if (f.log) parts.push(c2.logText());
  if (f.note) parts.push(c2.noteText());
  if (f.diagram) parts.push(c2.diagramText());
  if (f.notice) parts.push(c2.noticeText());
  const n = c2.foundCount();
  nb.innerHTML = `<h3>NOTEBOOK — ${n}/4 clues</h3>` + (parts.length ? '<div class="cards">' + parts.map(t => `<pre>${t.replace(/</g, '&lt;')}</pre>`).join('') + '</div>' : '<p>Nothing yet. Search drawers, booth seats and booth tables, and read the walls.</p>') + '<div class="small">TAB — close</div>';
  nb.classList.remove('hidden');
}
function missingList() { return c2.missing(); }
function missingClues() {
  const m = c2.missing();
  return m.length ? `<div class="small" style="color:#e0a070;margin-bottom:6px">You haven't found ${m.join(', ')} yet.</div>` : '';
}
function drawRelay() {
  $('#relayUI').innerHTML = '<h3>SIGNAL RELAY</h3><div class="levers">' + ['SIGNAL', 'POINTS', 'BRAKE'].map((n, i) =>
    `<div class="lv${i === c2.sel ? ' sel' : ''}"><b>${n}</b>${[3, 2, 1].map(v => `<span class="${c2.levelPos[i] === v ? 'on' : ''}">${v}</span>`).join('')}</div>`).join('') +
    `</div>${missingClues()}<div class="small">${padMode ? '<b>D-pad ← ↑ →</b> click that lever to its next notch · <b>Ⓧ</b> pull the relay · <b>Ⓑ</b> step away' : '<b>1 · 2 · 3</b> click that lever to its next notch · <b>Q</b> pull the relay · <b>E</b> step away'}</div>`;
}
function padGuide() {
  const row = (k, d) => `<tr><td>${k}</td><td>${d}</td></tr>`;
  let h = `<div class="logo" style="font-size:28px;letter-spacing:6px">CONTROLLER<br/><span>GUIDE</span></div><p class="lead">Carriage ${level}/${TUNE.run.carriages} · the game is <b>NOT</b> paused · read this somewhere safe</p>`;
  h += '<h3>EVERYWHERE</h3><table>' + row('Left stick', 'move (push lightly to walk slowly)') + row('Right stick', 'look around') + row('L3 (click left stick)', 'sprint') +
       row('Ⓑ hold', 'crouch / sneak') + row('Ⓨ', 'flashlight on / off') + row('Ⓐ', 'open doors · hide in a washroom · leave it') +
       row('Ⓐ hold', 'brace the washroom door when it tries to force it') + row('☰ Menu', 'how this carriage works') + row('D-pad ↓', 'this guide') + '</table>';
  if (level === 1) h += '<h3>CARRIAGE 1</h3><table>' + row('Ⓧ', 'pull the override lever (when you can see it)') + '</table>';
  else h += '<h3>CARRIAGE 2</h3><table>' + row('Ⓐ hold', 'search a drawer quietly') + row('Ⓐ tap', 'yank it open (fast, loud)') + row('Ⓐ', 'read a clue · step up to the relay') +
       row('⧉ View', 'notebook of clues you found') + row('D-pad ← ↑ →', 'at the relay: click lever 1 / 2 / 3') + row('Ⓧ', 'at the relay: pull it') + row('Ⓑ', 'at the relay: step away') + '</table>';
  return h + '<p class="ctl">Press <b>D-pad ↓</b> again to close</p>';
}
function keyGuide() {
  if (padMode) return padGuide();
  const mv = CTRL.label === 'WASD' ? '<span class="key">W</span><span class="key">A</span><span class="key">S</span><span class="key">D</span>'
                                   : '<span class="key">↑</span><span class="key">←</span><span class="key">↓</span><span class="key">→</span>';
  const row = (k, d) => `<tr><td>${k}</td><td>${d}</td></tr>`;
  const K = k => `<span class="key">${k}</span>`;
  let h = `<div class="logo" style="font-size:28px;letter-spacing:6px">KEYBIND<br/><span>GUIDE</span></div><p class="lead">Carriage ${level}/${TUNE.run.carriages} · the game is <b>NOT</b> paused · read this somewhere safe</p>`;
  h += '<h3>EVERYWHERE</h3><table>' + row(mv, 'move') + row(K('MOUSE'), 'look around') + row(K('SHIFT'), 'sprint (loud, uses stamina)') +
       row(K('C') + ' hold', 'sneak / crouch') + row(K('F'), 'flashlight on / off') + row(K('E'), 'open doors · hide in a washroom · leave it') +
       row(K('E') + ' hold', 'brace the washroom door when it tries to force it') + row(K('M'), 'this guide') + row(K('I'), 'how this carriage works') + '</table>';
  if (level === 1) h += '<h3>CARRIAGE 1</h3><table>' + row(K('Q'), 'pull the override lever (when you can see it)') + '</table>';
  else h += '<h3>CARRIAGE 2</h3><table>' + row(K('E') + ' hold', 'search a drawer quietly') + row(K('E') + ' tap', 'yank it open (fast, loud)') +
       row(K('E'), 'read a clue · step up to the relay · put a letter away') + row(K('TAB'), 'notebook of clues you found') +
       row(K('1') + K('2') + K('3'), 'at the relay: click that lever to its next notch') + row(K('Q'), 'at the relay: pull it') + row(K('E'), 'at the relay: step away') + '</table>';
  return h + '<p class="ctl">Press <span class="key">M</span> again to close</p>';
}
function helpGuide() {
  const sec = (h, t) => `<div class="sec"><h3>${h}</h3><p>${t}</p></div>`;
  let h = `<div class="logo" style="font-size:28px;letter-spacing:6px">HOW THIS<br/><span>CARRIAGE WORKS</span></div><p class="lead">Carriage ${level}/${TUNE.run.carriages} · the game is <b>NOT</b> paused · read this somewhere safe</p>`;
  if (level === 1) {
    h += sec('🔴 FIND THE OVERRIDE', 'A panel with a faint red glow is hidden somewhere in the middle cars: between or under the seats, on top of the seat backs, up on the luggage racks, behind a loose wall panel, in a ceiling hatch, in a washroom, or in a doorway between cars (never right by the red door). It makes no sound: look for its faint red glow. Look at it and press <b>Q</b> to pull its lever.');
    h += sec('🟢 REACH THE GREEN DOOR', 'Pulling the lever turns the door at the very front green. Go through it to reach the next carriage.');
    h += sec('👁 STAY UNNOTICED', 'Noise fills the <b>ATTENTION</b> bar: sprinting fast, walking slowly, sneaking barely. When it is full, it hunts you. Your flashlight lets it see you from much further away. Crouching (<b>C</b>) makes you harder to see.');
    h += sec('🚪 HIDE', 'Washrooms hide you for 45 seconds. If it forces the door, <b>hold E</b> to brace it.');
    h += sec('⏱ 15:00', 'When the clock runs out, she knows where you are and comes for you. The override still works if you can reach it.');
    h += sec('⚠ AFTER THE OVERRIDE', 'You see the train break off the loop (after the first time, hold <b>SPACE</b> / <b>Ⓐ</b> to skip). The surge stuns it for 3 seconds. Then it always knows where you are and is faster than you. Hide in a washroom to break the chase, or run for the green door.');
  } else {
    h += sec('🎯 GOAL', 'Find 4 clues → set the relay → pull it → run to the green door at the far end.');
    h += sec('🧩 CLUES', '<b>Two on the walls</b>: the <b>diagram</b> and the <b>notice</b>, each on an end wall or a partition between the seats. The diagram turns symbols into numbers; the notice says how one smudged lever changed.<br/><b>Two hidden</b>: the <b>maintenance log</b> and <b>Hale\'s note</b>, each in a drawer, on a booth seat, or on a booth table. The log gives the lever settings as symbols (one smudged, one torn out); the note says where the torn-out lever sits.<br/>The four are never all in one car. <b>TAB</b> notebook keeps every clue you have found.');
    h += sec('🎚 RELAY', 'Always in the <b>back car, by the door you came in</b>. Locked until you have found all 4 clues. <b>E</b> step up · <b>1 2 3</b> click a lever · <b>Q</b> pull. Wrong pulls are loud; two jam it for 20 s.');
    h += sec('👁 IT IS PARTLY BLIND', 'It hunts by <b>sound and movement</b> more than sight. Stay low and still. Your flashlight gives you away, but you need it to read.');
    h += sec('🚪 HIDE', 'Washrooms, or crouch in a booth with your light off. <b>It sometimes checks booths.</b>');
    h += sec('⏱ 15:00', 'At <b>0:00</b> it knows where you are. When you pull the relay it hears it and comes to check: <b>get moving</b>, quietly, to the green door at the far end.');
  }
  h += '<p class="ctl"><span class="key">M</span> keybinds · press <span class="key">I</span> again to close</p>';
  if (padMode) h = h.replace(/<b>hold E<\/b>/g, '<b>hold Ⓐ</b>').replace(/<b>E<\/b>/g, '<b>Ⓐ</b>').replace(/<b>Q<\/b>/g, '<b>Ⓧ</b>').replace(/<b>C<\/b>/g, '<b>hold Ⓑ</b>')
    .replace(/<b>TAB<\/b>/g, '<b>View</b>').replace(/<b>1 2 3<\/b>/g, '<b>D-pad ← ↑ →</b>').replace(/<b>Tap E<\/b>/g, '<b>Tap Ⓐ</b>').replace(/<b>Hold E<\/b>/g, '<b>Hold Ⓐ</b>')
    .replace('<span class="key">M</span> keybinds · press <span class="key">I</span> again to close', '<b>D-pad ↓</b> buttons · press <b>☰</b> again to close');
  return h;
}
let guideKind = null;
function toggleGuide(kind) {
  if (!$('#keys').classList.contains('hidden') && (guideKind === kind || !kind)) {
    $('#keys').classList.add('hidden'); guideKind = null;
    return;
  }
  guideKind = kind;
  $('#keysPanel').innerHTML = kind === 'keys' ? keyGuide() : helpGuide();
  $('#keysPanel').scrollTop = 0;
  $('#keys').classList.remove('hidden');          // the game keeps running: read it somewhere safe
}
function relayKey(code) {
  const i = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[code];
  if (i === undefined) return false;
  c2.sel = i; c2.levelPos[i] = c2.levelPos[i] % 3 + 1;      // each press clicks that lever to its next notch
  sfx.click(); c2.setLevers(); drawRelay();
  return true;
}
function closeRelay() { state.panelMode = false; $('#relayUI').classList.add('hidden'); }
function pullRelay() {
  if (c2.solved) return;
  if (c2.correct()) {
    c2.solved = true; c2.setLamp(true); closeRelay();
    // she does NOT know where you are: she heard the relay and comes to check that spot
    state.obj = 1; state.desperate = false; state.att = Math.min(Math.max(state.att, 55), 70);
    state.lastNoiseZ = c2.relay.position.z; state.lastKnown = c2.relay.position.clone(); state.perceiveT = 99; state.relayCheck = true;
    setExitDoor(true); tunnel.setRoute(2); train.reseedLamps(level);
    emergency.intensity = 0; state.critical = false;
    $('#objective').innerHTML = 'TRACK SWITCHED — THE DOOR IS GREEN<div class="small">It heard that. Get to the front without being seen.</div>';
    sfx.lever();
    playSwitchCutscene(() => {                       // back aboard: the jolt of the new track, and she heard it
      train.flare(0.9); creature.stun(TUNE.desperate.stun);
      sfx.surge(); sfx.railScreech(); state.shake2 = 1.6;
      sfx.growl(Math.min(creatureDist(), 18), 0);
    });
  } else {
    c2.wrong++; sfx.clank(); c2Noise(TUNE.c2.wrongNoise);
    state.lastKnown = c2.relay.position.clone(); state.perceiveT = 0;
    if (c2.wrong >= 2) { c2.wrong = 0; c2.lockT = TUNE.c2.lock; closeRelay(); note('The relay jams.'); }
  }
}

// ---- the track-switch cutscene: the game freezes (her, the timer, everything) and you watch the
// train take the new track from outside. The first time it plays through; after that, hold to skip.
let cineSkipT = 0, cineFadeT = 0;
function playSwitchCutscene(after, cs = cutscene, caption = `NOW ON ROUTE ${level} — HEADING FOR DAYLIGHT`, seenKey = 'ltSeenSwitch') {
  let seen = false;
  try { seen = localStorage.getItem(seenKey) === '1'; } catch { /* private mode */ }
  activeCs = cs;
  state.cutscene = true; sfx.setChase(false);
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock?.();
  document.body.classList.add('cinema');
  cineSkipT = 0; $('#cineSkipBar').style.width = '0%';
  $('#cineSkipText').textContent = padMode ? 'HOLD  Ⓐ  TO SKIP' : 'HOLD  SPACE  TO SKIP';
  $('#cineSkip').classList.toggle('hidden', !seen);
  $('#cineCaption').textContent = ''; state.cineCaption = caption;
  const ok = cs.play(() => {
    try { localStorage.setItem(seenKey, '1'); } catch { /* ignore */ }
    document.body.classList.remove('cinema');
    state.cutscene = false; cineFadeT = 0.45;
    for (const k in keys) keys[k] = false;
    if (state.playing && !state.over && !state.paused) renderer.domElement.requestPointerLock?.();
    after();
  });
  if (!ok) {                                         // models missing: no cutscene, just carry on
    document.body.classList.remove('cinema'); state.cutscene = false; after();
  }
}
function updateCutscene(dt, raw) {
  const cutscene = activeCs;
  if (cutscene.active) {
    if (!$('#cineSkip').classList.contains('hidden')) {           // hold to skip (only once you've seen it)
      cineSkipT = keys.Space || keys.KeyE ? cineSkipT + raw : Math.max(0, cineSkipT - raw * 2);
      $('#cineSkipBar').style.width = `${Math.min(100, cineSkipT * 100)}%`;
      if (cineSkipT >= 1) { cutscene.finish(); return; }
    }
    cutscene.update(dt);
    const t = cutscene.t;
    // the caption types itself out as the signal turns green, and fades before the end
    const cap = $('#cineCaption'), n = Math.max(0, Math.floor((t - 3.7) * 30));
    cap.textContent = state.cineCaption.slice(0, n);
    cap.style.opacity = Math.max(0, Math.min(1, (SWITCH_CUTSCENE_LENGTH - 0.7 - t) / 0.6)).toFixed(2);
    // fade in from black, fade out at the end
    $('#cineFade').style.opacity = Math.max(0, Math.min(1, Math.max(1 - t / 0.35, (t - (SWITCH_CUTSCENE_LENGTH - 0.45)) / 0.45))).toFixed(3);
  } else if (cineFadeT > 0) {
    cineFadeT = Math.max(0, cineFadeT - raw);
    $('#cineFade').style.opacity = (cineFadeT / 0.45).toFixed(3);
  }
}

// The override has its own key (Q) so it can never be pulled by accident with E.
function pullLever() {
  if (!state.playing || state.over || state.dying || state.trans) return;
  if (level === 2) { if (state.panelMode) pullRelay(); return; }
  if (state.near === 'panel' && !state.obj) {
    state.obj = 1;
    state.esc = 1.3;
    state.desperate = true;
    if (state.hiding) state.saw = true;              // pulled it inside a washroom: it knows which door
    state.att = 100;                                  // it knows exactly where you are
    state.lastNoiseZ = camera.position.z;
    setPanelState(true);
    setExitDoor(true);
    sfx.lever();
    $('#objective').innerHTML = 'THE DOOR IS GREEN — GET OUT<div class="small">The surge stunned it. It is desperate now.</div>';
    // outside: the train breaks off the loop. Back aboard: the surge, and she is stunned, then desperate
    playSwitchCutscene(() => {
      train.flare(0.9); creature.stun(TUNE.desperate.stun);
      sfx.surge(); sfx.railScreech(); state.shake2 = 1.2;
    }, loopScene, 'OFF THE LOOP — NOW ON ROUTE 1', 'ltSeenLoop');
  }
}

function enterWashroom(wc) {
  const d = creatureDist();
  state.hiding = wc;
  state.entryAtt = state.att;
  state.wcUses++;
  state.saw = (creature.state === 'hunt' && d < 14) || d < 6;
  state.unbraced = 0;
  creature.canReturn = true;                     // she may fake leaving once during this hide
  state.wcTimer = TUNE.hideLimit;
  state.wcBeep = 4;
  startTransition('enter', wc);
  // she was right on your heels: you don't get the door shut in time
  if (creature.state === 'hunt' && d < (state.desperate ? 3.0 : 2.4)) state.trans.grab = true;
  if (state.saw) creature.goToDoor(wc, true);
  else {
    if (state.att >= TUNE.stages.hunted) state.att = state.desperate ? 92 : 80;     // it lost you (but keeps searching when desperate)
    if (state.entryAtt >= 60 && Math.random() < TUNE.washroom.rattleIfHot) creature.goToDoor(wc, false);
  }
}

function leaveWashroom() {
  const wc = state.hiding;
  state.graceT = 3.2;                                          // a moment to slip away before it registers you
  const d = Math.hypot(creature.pos.x - wc.doorPos.x, creature.pos.z - wc.doorPos.z);
  startTransition('exit', wc);
  // she's at your door (any part of a visit, including walking off or her fake leave), or simply standing right outside it
  // she's at your door (any part of a visit, including walking off or her fake leave), or simply standing right outside it
  if ((d < 3.2 && ['linger', 'rattle', 'toDoor', 'force', 'leave', 'away'].includes(creature.state)) || (d < 2.2 && creature.state !== 'outside')) {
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
                  yawIn: yawToward(thr, inside), yawDoor: yawToward(inside, out), yawOut: yawToward(inside, out), closed: false, dYaw: 0, dPitch: 0 };
  sfx.doorOpen();
}

function updateTransition(dt) {
  const T = state.trans, wc = T.wc;
  T.t += dt;
  const t = T.t;
  const open = smooth(seg(t, 0, 0.35)) * (1 - smooth(seg(t, T.type === 'enter' ? 1.1 : 1.05, T.type === 'enter' ? 1.4 : 1.35)));
  wc.door.rotation.y = wc.baseRot - 1.35 * open;
  if (T.doom && t > 0.3) { T.doom = false; state.trans = null; return catchPlayer('It was waiting outside the door.'); }
  if (T.grab && t > 0.45) { T.grab = false; state.trans = null; state.hiding = null; return catchPlayer('It caught you in the doorway.'); }
  const a = smooth(seg(t, 0.2, 0.72)), b = smooth(seg(t, 0.72, 1.1));
  camera.position.copy(T.start).lerp(T.thr, a).lerp(T.end, b);
  if (T.type === 'enter') {
    state.yaw = lerpAngle(lerpAngle(T.yaw0, T.yawIn, smooth(seg(t, 0, 0.45))), T.yawDoor, smooth(seg(t, 0.95, 1.4))) + T.dYaw;
  } else {
    state.yaw = lerpAngle(T.yaw0, T.yawOut, smooth(seg(t, 0, 0.35))) + T.dYaw;
  }
  state.pitch = THREE.MathUtils.clamp(T.pitch0 + T.dPitch, -1.25, 1.25);          // your view stays where you put it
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
  $('#keys').classList.add('hidden'); guideKind = null;
  if (state.dying || state.over) return;
  state.dying = true;
  state.deathT = 0; state.scareCut = false;
  state.deathReason = reason;
  if (state.hiding) state.hiding.door.rotation.y = state.hiding.baseRot - 1.3;   // the door bursts open
  // four kinds of kill, never the same one twice in a row
  const kinds = ['lunge', 'behind', 'loom', 'twist'].filter(k => k !== state.lastScare);
  const fromCeiling = creature.ceilK > 0.5;
  // from the ceiling on the dash for the green door: she passes over your head and kills you from IN FRONT, where you're looking
  const kind = state.scare = state.lastScare = fromCeiling ? (level === 1 && state.obj ? (Math.random() < 0.5 ? 'neck' : 'dropfront') : 'drop')
                                                         : kinds[Math.floor(Math.random() * kinds.length)];
  state.scareHit = false; state.yaw0 = state.yaw; state.eye0 = camera.position.clone(); state.neckSet = false; state.neckMax = 0; state.neckS = 0; state.landed = false;
  const fwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  camera.rotation.set(0, state.yaw, 0, 'YXZ');
  sfx.setChase(false);
  if (kind === 'lunge') { creature.lunge(camera); scareHit(); }
  else if (kind === 'behind') {                         // a breath on your neck... you turn, and she is there
    creature.scarePose('Scare'); creature.placeFace(camera.position, fwd.clone().negate(), 0.5);
    sfx.growl(0.6, 0);
  } else if (kind === 'loom') {                         // knocked to the floor; she bends over you
    const eye = new THREE.Vector3(camera.position.x, 0.4, camera.position.z);
    const dir = fwd.clone().multiplyScalar(Math.cos(1.0)).add(new THREE.Vector3(0, Math.sin(1.0), 0));
    creature.scarePose('Loom'); creature.placeFace(eye, dir, 0.6, 0.06);
    sfx.burst({ freq: 90, gain: 1.6, dur: 0.35 });
  } else if (kind === 'neck' || kind === 'dropfront') {   // scuttling over your head, past you... (she appears in front at 0.35 s)
    creature.scarePose(kind === 'neck' ? 'Twist' : 'Scare'); creature.root.visible = false;
    for (let i = 0; i < 9; i++) {
      const k = i / 8;
      sfx.burst({ freq: 170 + Math.random() * 60, gain: 0.9 * (1 - Math.abs(k - 0.5)), dur: 0.05, delay: i * 0.038 });   // claws on the roof, right over you
      sfx.burst({ freq: 2400, q: 2, type: 'bandpass', gain: 0.25, dur: 0.02, delay: i * 0.038 + 0.01 });
    }
  } else if (kind === 'drop') {                         // caught from the ceiling: you look up, she's hanging right above you... then she drops
    state.dropDir = fwd.clone().multiplyScalar(Math.cos(1.05)).add(new THREE.Vector3(0, Math.sin(1.05), 0));
    creature.scarePose('Scare'); creature.root.rotation.z = Math.PI;
    creature.placeFace(camera.position, state.dropDir, 0.95, 0.1);
    sfx.growl(0.9, 0);
  } else {                                              // she stands there; her head cracks over sideways... then she's on you
    creature.scarePose('Twist'); creature.placeFace(camera.position, fwd, 1.0);
    sfx.growl(1.0, 0);
  }
  if (['loom', 'twist', 'drop', 'neck', 'dropfront'].includes(kind)) flashlight.visible = true;   // so you see her face, not a silhouette
  $('#hud').style.visibility = 'hidden';
  if (padMode) pad.rumble(900, 1, 1);
}
function scareHit() {                                    // the moment of the scare: shriek, flash, rumble
  if (state.scareHit) return;
  state.scareHit = state.deathT || 0.0001;
  sfx.jumpscare();
  $('#scareFlash').style.opacity = 1;
  if (padMode) pad.rumble(700, 1, 1);
}

function showGameOver() {
  state.over = true;
  $('#hud').style.visibility = '';
  train.chase = false;
  document.exitPointerLock();
  $('#goreason').textContent = `${state.deathReason} Carriage ${level}/${TUNE.run.carriages}. TRY AGAIN restarts this carriage.`;
  $('#gameover').classList.remove('hidden');
}

function win() {
  state.over = true;
  document.exitPointerLock();
  sfx.win();
  $('#endtitle').innerHTML = 'DAYLIGHT<br/><span>FOUND YOU</span>';
  $('#endtext').textContent = `You survived all ${TUNE.run.carriages} carriages. The tunnel gave way to light, and it burned.`;
  $('#end').classList.remove('hidden');
}

function fatal(html, err) {                 // (can run before the rest of the page code is set up)
  console.error(err);
  const q = s => document.querySelector(s);
  loadEl('loadMsg').innerHTML = `<span style="color:#ff8a8a">${html}</span>`;
  q('#start').textContent = 'ASSETS MISSING';
  q('#start').disabled = true;
  q('#intro .panel').insertAdjacentHTML('beforeend', `<p style="color:#ff8a8a">${html}</p>`);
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
function startPlaying(scheme, usePad) {
  padMode = usePad; state.waitPad = false;
  CTRL = SCHEMES[scheme];
  say(controlsHint());
  state.playing = true;
  $('#controls').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  state.paused = true; openStory('start');                         // the story first, then headphones, then play
}
let storyMode = null;
function openStory(mode) { storyMode = mode; $('#story').classList.remove('hidden'); }
function closeStory() {
  if ($('#story').classList.contains('hidden')) return;
  $('#story').classList.add('hidden');
  if (storyMode === 'start') $('#phones').classList.remove('hidden');   // still paused
  storyMode = null;
}
$('#storyGo').onclick = closeStory;
function beginPlay() {
  if ($('#phones').classList.contains('hidden')) return;
  $('#phones').classList.add('hidden'); state.paused = false;
  if (!padMode) renderer.domElement.requestPointerLock();
}
$('#phonesGo').onclick = beginPlay;
const ctlView = v => { for (const id of ['#ctlMain', '#ctlKb', '#ctlPad']) $(id).classList.toggle('hidden', id !== v); };
$('#useKeyboard').onclick = () => ctlView('#ctlKb');
$('#useController').onclick = () => {
  if (pad.connected && pad.seenInput) return startPlaying('wasd', true);
  state.waitPad = true; ctlView('#ctlPad');                       // wait for the controller to wake up
};
for (const id of ['#ctlBack', '#ctlBack2']) $(id).onclick = () => { state.waitPad = false; ctlView('#ctlMain'); };
$('#useWasd').onclick = () => startPlaying('wasd', false);
$('#useArrows').onclick = () => startPlaying('arrows', false);

// ------------------------------------------------------------ music
const music = new Music('./assets/music/theme.mp3', 0.22);            // the piano: quietly underneath
const MUSIC_SCREENS = ['#loading', '#intro', '#howto', '#controls', '#story', '#phones', '#c2intro', '#gameover', '#end', '#demoEnd'];
let musicUntil = 0;
let musicT = performance.now();
setInterval(() => {
  const now = performance.now(), dt = Math.min(0.5, (now - musicT) / 1000); musicT = now;
  music.update(dt, now < musicUntil || MUSIC_SCREENS.some(id => !$(id).classList.contains('hidden')));
}, 50);
window.__music = music;

// ------------------------------------------------------------ controller
const MENUS = [['#padLost', null], ['#story', '#storyGo'], ['#phones', '#phonesGo'], ['#c2intro', '#c2go'], ['#gameover', '#retry'], ['#demoEnd', '#playAgain'], ['#end', '#restart'], ['#howto', '#howtoNext'], ['#intro', '#start']];
function padDown(i) {
  if (!$('#loading').classList.contains('hidden')) { if (bootReady) finishBoot(); return; }
  if (state.cutscene) { if (i === 0) keys.KeyE = true; return; }   // only Ⓐ (hold to skip)
  if (!$('#controls').classList.contains('hidden')) {              // choosing how to play
    if (!$('#ctlMain').classList.contains('hidden')) { if (i === 0) $('#useController').click(); else if (i === 2) $('#useKeyboard').click(); }
    else if (!$('#ctlKb').classList.contains('hidden')) { if (i === 0) $('#useWasd').click(); else if (i === 2) $('#useArrows').click(); else if (i === 1) $('#ctlBack').click(); }
    else if (i === 1) $('#ctlBack2').click();
    return;
  }
  if (!$('#story').classList.contains('hidden')) { if (i === 0 || i === 1) closeStory(); return; }   // Ⓐ / Ⓑ closes the story
  if (!$('#phones').classList.contains('hidden')) return beginPlay();   // any button starts
  for (const [screen, btn] of MENUS) {
    if ($(screen).classList.contains('hidden')) continue;
    if (screen === '#c2intro' && (i === 9 || i === 13)) break;      // guides still open over the briefing
    if (i === 0 && btn) $(btn).click();
    return;
  }
  if (state.panelMode && i === 1) return closeRelay();             // Ⓑ steps away from the relay
  const code = BUTTON_KEYS[i];
  if (code) dispatchEvent(new KeyboardEvent('keydown', { code }));
}
function padUp(i) {
  const code = BUTTON_KEYS[i];
  if (code) dispatchEvent(new KeyboardEvent('keyup', { code }));
}
function pollPad(dt) {
  const touched = pad.poll(padDown, padUp);
  if (touched && state.playing && !padMode) { padMode = true; say(controlsHint()); }
  if (state.waitPad && pad.connected && pad.seenInput) startPlaying('wasd', true);
  // controller dropped mid-game: pause until it's back
  if (padMode && state.playing && !state.dying && !pad.connected && !state.padLost) {
    state.padLost = true; state.paused = true; $('#padLost').classList.remove('hidden');
    for (const k in keys) keys[k] = false;
  }
  if (state.padLost && pad.connected && pad.seenInput) {
    state.padLost = false; $('#padLost').classList.add('hidden');
    state.paused = !$('#c2intro').classList.contains('hidden') || !$('#phones').classList.contains('hidden');
  }
  // on a carriage briefing, hold Ⓨ to read the story
  if (!$('#c2intro').classList.contains('hidden') && $('#story').classList.contains('hidden') && pad.held(3)) {
    const now = performance.now();                                 // real time, so it works at any frame rate
    if (!state.yHold) state.yHold = now; else if (now - state.yHold > 600) { state.yHold = 0; openStory('brief'); }
  } else state.yHold = 0;
  if (padMode && state.playing && !state.paused && !state.dying && !state.cutscene) {   // right stick looks around
    look(-pad.rx * Math.abs(pad.rx) * 6.0 * dt, -pad.ry * Math.abs(pad.ry) * 4.2 * dt);
  }
}
// red pulse at the screen edges, in time with the heartbeat (stronger the closer she is)
sfx.onBeat = k => {
  const el = $('#pulse');
  if (!state.playing || state.paused || state.dying) return;
  el.style.transition = 'none'; el.style.opacity = (0.15 + 0.6 * k).toFixed(2);
  void el.offsetWidth;
  el.style.transition = 'opacity .5s ease-out'; el.style.opacity = 0;
};
// rumble on the scary moments
for (const [name, ms, strong, weak] of [['growl', 900, 1, 0.8], ['boneCrack', 260, 0.9, 0.3], ['dropCrack', 700, 1, 0.6], ['bang', 300, 0.8, 0.7], ['crash', 500, 1, 1],
  ['surge', 500, 0.6, 0.6], ['railScreech', 1800, 0.4, 0.9], ['death', 1200, 1, 1], ['sting', 250, 0.35, 0.3], ['rattle', 220, 0.3, 0.5]]) {
  const orig = sfx[name]?.bind(sfx);
  if (orig) sfx[name] = (...a) => { if (padMode) pad.rumble(ms, strong, weak); return orig(...a); };
}

$('#retry').onclick = () => { resetGame(); placePanel(); renderer.domElement.requestPointerLock(); };          // same carriage
$('#restart').onclick = async () => { level = 1; await buildWorld(1); resetGame(); placePanel(); renderer.domElement.requestPointerLock(); }; // new run

// ------------------------------------------------------------------ update
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3(), tmp = new THREE.Vector3();

function tick(dt, t) {
  if (state.dying) return deathSequence(dt);
  if (state.trans) updateTransition(dt);
  if (state.dying) return;
  const sl = state.slam > 0 ? (state.slam -= dt * 2.2, Math.max(0, state.slam)) : 0;      // door slams shake the view
  camera.rotation.set(state.pitch + (Math.random() - 0.5) * 0.05 * sl, state.yaw + (Math.random() - 0.5) * 0.04 * sl,
                      state.roll + (state.shake2 > 0 ? (Math.random() - 0.5) * 0.03 * state.shake2 : 0) + (Math.random() - 0.5) * 0.03 * sl, 'YXZ');
  flashlight.visible = state.flash;
  const p = camera.position;
  const S = TUNE.stamina;

  // ---- movement + stamina
  let moving = false, sprinting = false, sneaking = false;
  if (state.panelMode || state.docOpen) {
    // standing still at the relay / reading: no walking (mouse look still works)
  } else if (!state.hiding) {
    moving = keys[CTRL.fwd] || keys[CTRL.back] || keys[CTRL.left] || keys[CTRL.right];
    const padMove = padMode && pad.mag > 0;
    moving = moving || padMove;
    sneaking = keys.KeyC;                                                       // crouch is only C / hold Ⓑ
    sprinting = moving && (keys.ShiftLeft || keys.ShiftRight) && !state.exhausted && !sneaking;
    if (moving) {
      fwd.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
      right.set(fwd.z, 0, -fwd.x);
      move.set(0, 0, 0);
      if (keys[CTRL.fwd]) move.sub(fwd);
      if (keys[CTRL.back]) move.add(fwd);
      if (keys[CTRL.left]) move.sub(right);
      if (keys[CTRL.right]) move.add(right);
      if (padMode && pad.mag > 0) move.addScaledVector(fwd, pad.ly).addScaledVector(right, pad.lx);
      const v = state.exhausted ? TUNE.speed.exhausted : sneaking ? TUNE.speed.sneak * (level === 2 ? 0.75 : 1) : sprinting ? TUNE.speed.sprint : TUNE.speed.walk;
      move.normalize().multiplyScalar(v * dt * (padMove && !keys[CTRL.fwd] && !keys[CTRL.back] && !keys[CTRL.left] && !keys[CTRL.right] ? Math.max(0.4, pad.mag) : 1));   // stick: light push = slower
      const nx = THREE.MathUtils.clamp(p.x + move.x, -X_LIM, X_LIM);
      const nz = THREE.MathUtils.clamp(p.z + move.z, Z_MIN(), Z_MAX);
      if (!train.blocked(nx, p.z, TUNE.radius)) p.x = nx;
      if (!train.blocked(p.x, nz, TUNE.radius)) p.z = nz;
    }
    if (moving) {
      state.stepAcc = (state.stepAcc || 0) + move.length();
      const stride = sprinting ? 1.1 : sneaking ? 0.55 : 0.8;
      if (state.stepAcc > stride) { state.stepAcc = 0; sfx.playerStep(sprinting ? 'sprint' : sneaking ? 'sneak' : 'walk'); }
    }
    state.sneaking = sneaking;
    const bob = moving ? Math.sin(t * (sprinting ? 12 : sneaking ? 6 : 9)) * (sprinting ? 0.04 : sneaking ? 0.01 : 0.025) : 0;
    // crouch lowers you smoothly; in carriage 2 you get right down, almost lying flat
    state.crouch = THREE.MathUtils.lerp(state.crouch || 0, sneaking ? (level === 2 ? 1.1 : 0.35) : 0, Math.min(1, dt * 7));
    p.y = TUNE.eye + bob * (1 - state.crouch * 0.6) + Math.sin(t * 1.7) * 0.006 - state.crouch;
  } else if (!state.trans) {
    // a few careful steps inside the washroom (quiet; stays within the little room)
    const R = state.hiding.room;
    const inMove = keys[CTRL.fwd] || keys[CTRL.back] || keys[CTRL.left] || keys[CTRL.right] || (padMode && pad.mag > 0);
    if (R && inMove) {
      fwd.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
      right.set(fwd.z, 0, -fwd.x);
      move.set(0, 0, 0);
      if (keys[CTRL.fwd]) move.sub(fwd);
      if (keys[CTRL.back]) move.add(fwd);
      if (keys[CTRL.left]) move.sub(right);
      if (keys[CTRL.right]) move.add(right);
      if (padMode && pad.mag > 0) move.addScaledVector(fwd, pad.ly).addScaledVector(right, pad.lx);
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

  if (state.breach > 0) updateBreach(dt);
  if (level === 2) updateC2(dt);
  if (level === 1 && !state.obj && !state.desperate && state.c1time > 0) {
    state.c1time = Math.max(0, state.c1time - dt);
    if (state.c1time <= 0) {                                       // out of time: as if the lever was pulled, but the door stays red
      state.desperate = true; state.att = 100; state.lastNoiseZ = camera.position.z; state.perceiveT = 0;
      sfx.sting(); sfx.growl(0);
      $('#objective').innerHTML = 'OUT OF TIME — IT KNOWS WHERE YOU ARE<div class="small">The override still works. Find it.</div>';
    }
  }
  if (state.graceT > 0) state.graceT -= dt;
  updateScares(dt);
  if (state.ease) updateEase(dt);
  // ---- attention: noise you make, scaled by how close it is
  const d = creature.state === 'outside' ? 99 : creatureDist();
  let noise = 0;
  if (!state.hiding && moving) noise = sneaking ? TUNE.noise.sneak : sprinting ? TUNE.noise.sprint : TUNE.noise.walk;
  if (state.exhausted && !state.hiding) noise += TUNE.noise.exhausted;
  if (state.critical) noise *= 2;                       // carriage 2 critical state: it hears everything
  const prox = THREE.MathUtils.clamp(1.7 - d / 22, 0.35, 1.7);
  // sight: a 120-degree cone in front of it. Flashlight makes you visible from further away;
  // sneaking low between the seats makes you much harder to spot. Bulkheads block the view
  // unless you're in line with the doorway.
  state.seen = false;
  let sightGain = 0;
  if (!state.hiding && creature.state !== 'lunge' && creature.state !== 'outside') {
    const vx = (p.x - creature.pos.x) / Math.max(d, 1e-3), vz = (p.z - creature.pos.z) / Math.max(d, 1e-3);
    const f = creature.forward;
    const SG = TUNE.sight;
    const inSeats = Math.abs(p.x) > (level === 2 ? 0.5 : 0.55);   // tucked into a seat bay
    let range = state.flash ? SG.rangeLight : SG.rangeDark;
    if (state.desperate) range = sneaking ? SG.desperateSneak : TUNE.desperate.sightRange;
    else if (sneaking) range *= SG.sneakMul;
    if (sneaking && inSeats) range = Math.min(range, SG.seatsRange);
    if (level === 2 && !state.desperate) {
      const V = TUNE.c2.sight;
      range = sprinting ? V.sprint : moving ? (sneaking ? V.crouchWalk : V.walk) : (sneaking ? V.crouchStill : V.still);
      if (state.flash) range += V.flash;                                       // it sees your beam
      if (sneaking && inSeats) range = Math.min(range, state.flash ? V.boothLit : V.booth);   // ducked behind a booth
      if (state.graceT > 0) range *= 0.6;                                      // just out of a washroom
      // in its path: crouching in the aisle right in front of it doesn't hide you
      const ahead = (p.x - creature.pos.x) * creature.forward.x / Math.max(d, 1e-3) + (p.z - creature.pos.z) * creature.forward.z / Math.max(d, 1e-3);
      if (!inSeats && ahead > V.pathCos) range = Math.max(range, sneaking ? V.path : V.pathStand);   // standing in its path: it sees you
    }
    const cone = state.desperate ? TUNE.desperate.sightCos : SG.cos;
    const walled = Math.abs(p.x) > 0.45 && train.doors.some(dr => (dr.pos.z - p.z) * (dr.pos.z - creature.pos.z) < 0);
    const inView = !walled && d < range && f.x * vx + f.z * vz > cone;
    // close up it reacts instantly; further away it needs a moment of looking (time for you to duck)
    state.viewT = inView ? (state.viewT || 0) + dt : Math.max(0, (state.viewT || 0) - dt * 2);
    const glimpse = level === 2 && state.graceT > 0 ? SG.glimpse * 3 : SG.glimpse;
    const instant = level === 2 && !state.desperate ? Math.min(SG.instant, range * 0.5) : SG.instant;
    if (inView && (d < instant || state.viewT > glimpse)) state.seen = true;
    state.vis = inView ? Math.min(1, 0.35 + state.viewT / glimpse) : !walled && f.x * vx + f.z * vz > cone && d < range + 5 ? 0.25 * (1 - (d - range) / 5) : 0;
    const feel = sneaking ? TUNE.sight.feelSneak : sprinting ? TUNE.sight.feelSprint : moving ? TUNE.sight.feelWalk : TUNE.sight.feelSneak;
    const boothed = level === 2 && !state.desperate && sneaking && inSeats;      // crouched in a booth: it can't hear you breathe from the aisle
    if (!walled && d < (boothed ? TUNE.c2.sight.booth : feel)) state.seen = true;
    if (boothed && creature.state === 'wander' && d < 5 && Math.random() < dt * (c2.coverAt(p) === 'booth' ? 0.02 : 0.01)) {   // she checks your hiding spot: 2% a second in a booth, 1% in other cover
      creature.target = new THREE.Vector3(Math.sign(p.x) * 0.95, 0, p.z); creature.pace = 0.9;    // it checks a booth: yours
    }                          // it hears you right behind it
    if (state.desperate && sprinting) state.seen = true;                 // desperate: it hears you sprint anywhere on the train
    if (state.seen && !['stunned', 'notice', 'lunge'].includes(creature.state) && creature.state !== 'hunt' && !creature.busy()) {
      creature.notice(TUNE.sight.notice);
    }
    if (state.seen && creature.state !== 'stunned') { if (state.att < 100) sfx.sting(); state.att = 100; sightGain = 1; }
    if (sightGain) { state.lastNoiseZ = p.z; state.lastKnown = p.clone(); state.perceiveT = 0; }
  }
  if (noise * prox > 12) { state.lastNoiseZ = p.z; state.lastKnown = p.clone(); state.perceiveT = 0; }
  state.perceiveT += dt;
  if (creature.state === 'outside') state.att = 0;
  else if (state.att < TUNE.stages.hunted || state.hiding) {
    const wasBelow = state.att < TUNE.stages.hunted;
    state.att += (noise * prox + sightGain) * state.esc * dt - (state.hiding ? (state.desperate ? 10 : TUNE.decay.hiding) : TUNE.decay.normal) * dt;
    state.att = THREE.MathUtils.clamp(state.att, 0, 100);
    if (wasBelow && state.att >= TUNE.stages.hunted) { sfx.sting(); state.lostTimer = 0; }
  } else if (!state.hiding) {
    // hunted: shake it off by getting far enough away for long enough
    state.lostTimer = d > 24 && !state.desperate ? state.lostTimer + dt : 0;   // when desperate, distance never loses you
    // before the override it only chases what it can perceive: no sight or sound of you for 4 s -> it has lost you
    if (state.lostTimer > 4 || (!state.desperate && state.perceiveT > 4)) { state.att = 72; state.lostTimer = 0; }
  }
  // after the relay: she goes to check where the noise came from (unless she finds you on the way)
  if (state.relayCheck && creature.state !== 'stunned') {
    if (state.att >= TUNE.stages.hunted || Math.abs(creature.pos.z - c2.relay.position.z) < 2.5) state.relayCheck = false;
    else { state.att = Math.max(state.att, 50); state.lastNoiseZ = c2.relay.position.z; }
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
      if (state.wcTimer <= 0 && !breakingIn()) { sfx.countdown(0); leaveWashroom(); }
    }
    if (creature.state === 'force' && creature.wc === wc) {
      if (creature.prevState !== 'force') state.unbraced = 0;
      if (!bracing) state.unbraced += dt;
      if (state.unbraced > TUNE.washroom.braceFail) catchPlayer('The door gave way.');
    }
  }
  creature.prevState = creature.state;

  // ---- interactions
  state.near = ''; state.nearWc = null; state.c2near = null;
  // the override only shows its prompt when you can actually see it: inside that washroom AND looking at it
  const lookingAtPanel = () => {
    const to = panelModel.position.clone().sub(camera.position).normalize();
    return camera.getWorldDirection(_v).dot(to) > 0.55;
  };
  if (level === 1 && state.hiding && !state.trans && !state.obj && panelSpot.wcId === state.hiding.id && lookingAtPanel()) state.near = 'panel';
  if (!state.hiding) {
    const pd = Math.hypot(p.x - panelModel.position.x, p.z - panelModel.position.z);
    const door = train.frontDoor();
    const plain = ['seats', 'between'].includes(panelSpot.kind);
    const front = panelSpot.kind !== 'seatback' || new THREE.Vector3(0, 0, 1).applyQuaternion(panelSpot.quat).dot(_v2.copy(camera.position).sub(panelModel.position)) > 0;
    if (level === 1 && pd < (plain ? 1.6 : 2.1) && !state.obj && panelSpot.wcId == null && (plain || (lookingAtPanel() && front))) state.near = 'panel';   // the hidden ones: only once you've spotted them
    else if (state.obj && door && Math.abs(p.z - door.pos.z) < 1.4 && Math.abs(p.x) < 0.6) state.near = 'exit';
    else {
      // a washroom door always wins over clues when you're at it (you must be able to hide when it's chasing you)
      // a washroom door and a clue / the relay can both be in reach: E acts on the one you're looking at
      // only when you're (roughly) facing its door. Being chased, it's yours if you're at it at all: hiding must never fail on aim
      const lookH = camera.getWorldDirection(_v2); const lh = Math.hypot(lookH.x, lookH.z) || 1;
      for (const wc of train.washrooms) {
        if (Math.hypot(p.x - wc.doorPos.x, p.z - wc.doorPos.z) >= 0.9) continue;
        _v3.set(wc.doorFace.x - p.x, 0, wc.doorFace.z - p.z).normalize();
        const faceDoor = (lookH.x * _v3.x + lookH.z * _v3.z) / lh;
        if (faceDoor > 0.35 || creature.state === 'hunt') { state.near = 'washroom'; state.nearWc = wc; break; }
      }
      const n = level === 2 ? c2.near(p, camera.getWorldDirection(_v3)) : null;
      if (n) {
        const look = camera.getWorldDirection(_v2), facing = q => { _v3.set(q.x - p.x, 0, q.z - p.z).normalize(); return look.x * _v3.x + look.z * _v3.z; };
        if (!state.nearWc || (creature.state !== 'hunt' && facing(n.pos) > facing(state.nearWc.doorFace))) { state.near = 'c2'; state.c2near = n; state.nearWc = null; }   // being chased, the door wins
      }
    }
  }
  const n2 = state.c2near;
  if (state.msgT > 0) state.msgT -= dt;
  if (state.msgT > 0 && !state.trans) say(state.msg);
  else if (state.trans) say('');
  else if (state.panelMode) say('');
  else if (state.ease) say(`Easing it open quietly… ${'▮'.repeat(Math.round(state.ease.t / TUNE.c2.easeTime * 8)).padEnd(8, '▯')}  (let go = yank it open)`);
  else if (state.near === 'c2' && n2.kind === 'search') say(n2.s.opened ? 'E — read it again' : ['table', 'seat'].includes(n2.s.kind) ? `${n2.s.label} — E: pick it up and read` : `${n2.s.label} — hold E: ease open quietly · tap E: yank`);
  else if (state.near === 'c2' && n2.kind === 'diagram') say(state.flash ? 'E — study the railway diagram' : 'Railway diagram — too dark to read · F flashlight');
  else if (state.near === 'c2' && n2.kind === 'notice') say(state.flash ? 'E — read the notice' : 'Notice — too dark to read · F flashlight');
  else if (state.near === 'c2' && n2.kind === 'relay') say(!c2.allFound() ? `Signal relay — find all 4 clues first (${c2.foundCount()}/4)` : c2.lockT > 0 ? `The relay is jammed — ${Math.ceil(c2.lockT)} s` : 'E — use the signal relay');
  else if (state.hiding && creature.state === 'force' && creature.wc === state.hiding) say(padMode ? 'HOLD  Ⓐ  —  BRACE THE DOOR!' : 'HOLD  E  —  BRACE THE DOOR!');
  else if (breakingIn()) say(padMode ? 'SHE\'S BREAKING IN — GET READY TO HOLD  Ⓐ' : 'SHE\'S BREAKING IN — GET READY TO HOLD  E');
  else if (state.hiding && state.near === 'panel') say('Q — pull the emergency route override  ·  E to leave');
  else if (state.hiding) say('Hiding in the washroom · E to leave');
  else if (state.near === 'panel') say('Q — pull the emergency route override');
  else if (state.near === 'exit') say(level < TUNE.run.carriages ? 'E — go through the green door to the next carriage' : 'E — go through the green door into the daylight');
  else if (state.near === 'washroom') say('E — hide in the washroom');
  else if (state.breach > 0) say(`IT BREAKS THROUGH IN ${Math.ceil(state.breach)}`);
  else if (creature.state === 'stunned') say('IT IS STUNNED — GO!');
  else if (state.stage === 'hunted') say(state.desperate ? 'IT IS FASTER THAN YOU — HIDE!' : 'IT IS HUNTING YOU — sprint, or break its line and hide');
  else if (state.obj) say('Reach the green door.');
  else if (level === 2) say("Find the log, Hale's note, the diagram and the notice · TAB notebook");
  else say(controlsHint());

  // ---- creature
  // what the creature believes: your live position only while it can see/hear you (or, after the override,
  // whenever you're out in the open). Otherwise it goes by where it last noticed you.
  const knows = !state.hiding && (state.perceiveT < 1.5 || state.desperate);
  const hideP = knows ? p : (state.lastKnown || creature.pos);
  creature.update(dt, {
    player: hideP, listener: p, zMin: Z_MIN() + 0.3, zMax: Z_MAX, doors: train.doors, esc: state.esc,
    huntSpeed: state.desperate ? TUNE.speed.sprint * TUNE.desperate.speedMult : 0,
    forceChance, lingerChance: TUNE.washroom.linger, onCatch: () => catchPlayer(), hiding: state.hiding,
    allFours: !!state.obj,                              // the door is green: she drops onto all fours
    ceilingChance: level === 1 && state.obj ? 0.5 : 0.2,   // she takes to the ceiling: 1 in 5 chases, 1 in 2 on the run for the green door
    bayStand: level === 1,                              // carriage 1: sometimes she stands between the seats
    // carriage 2 only: now and then she breaks into a light jog, seen you or not (more often as time runs out)
    jogRate: level === 2 && !state.desperate ? (1 + (1 - Math.max(0, state.c2time) / TUNE.c2.time)) / 90 : 0,
    pan: pos => { tmp.set(pos.x - p.x, 0, pos.z - p.z).normalize(); return tmp.x * Math.cos(state.yaw) - tmp.z * Math.sin(state.yaw); },
  });
  // behind a closed washroom door you only hear her (and see her feet, the handle, the door): her body stays out of sight
  const atMyDoor = state.hiding && !state.trans && creature.wc === state.hiding && ['rattle', 'force', 'linger'].includes(creature.state);
  if (creature.model) creature.model.visible = !atMyDoor;
  doorFx.update(dt, train.washrooms, state.hiding, !state.trans, creature, t);

  sfx.setChase(state.stage === 'hunted');
  train.chase = state.stage === 'hunted' && creature.state === 'hunt';   // the lights strobe while she chases you
  const ambBase = level === 2 ? 0.05 : 0.25;                               // and in the dark moments, the whole carriage goes dark
  ambient.intensity = !train.chase ? ambBase : train.blackout > 0 ? ambBase * 0.06 : train.chaseOn ? ambBase : ambBase * 0.35;
  sfx.update(dt, { attention: state.att, exhausted: state.exhausted, near: creature.state === 'outside' ? 99 : creatureDist(),
                   door: atMyDoor ? (creature.state === 'force' ? 2 : 1) : 0,
                   panelDist: state.obj || level !== 1 ? 99 : Math.hypot(p.x - panelModel.position.x, p.z - panelModel.position.z) });
}

/** The jump scares. Each: a short build (or none), the hit (shriek, flash, shaking view), a hard cut to black. */
function deathSequence(dt) {
  state.deathT += dt;
  const t = state.deathT, kind = state.scare;
  const fwd = new THREE.Vector3(-Math.sin(state.yaw0), 0, -Math.cos(state.yaw0));
  let yaw = state.yaw0, pitch = 0, roll = 0;
  if (kind === 'behind') {
    yaw = state.yaw0 + Math.PI * smooth(seg(t, 0.12, 0.3));
    creature.root.visible = t >= 0.2;                     // only there once you've turned
    if (t >= 0.28) scareHit();
  } else if (kind === 'loom') {
    const k = smooth(seg(t, 0, 0.2));
    camera.position.y = state.eye0.y + (0.4 - state.eye0.y) * k;
    pitch = 1.0 * k; roll = 0.35 * k;
    if (t >= 0.16) scareHit();
  } else if (kind === 'neck') {                          // she hangs from the ceiling ahead of you; her neck stretches down until her face is in yours
    if (t >= 0.35) {
      const c = creature, eye = camera.position;
      if (!state.neckSet) {
        state.neckSet = true; c.root.visible = true; c.root.rotation.z = Math.PI; c.yaw = Math.atan2(-fwd.x, -fwd.z); c.root.rotation.y = c.yaw;
        sfx.growl(0.9, 0);
      }
      const k = smooth(seg(t, 0.4, 1.05));
      state.neckS = 1 + 5.5 * k; c.setNeck(state.neckS);                 // the neck pays out, longer and longer...
      // ...her head comes down from the ceiling to your face; her body stays up there (it rises as the neck grows)
      const want = eye.clone().addScaledVector(fwd, 0.8 - 0.35 * k);
      want.y = 2.5 + (eye.y + 0.16 - 2.5) * k;                           // the head bone is above her (upside-down) face
      const head = c.root.getObjectByName('head');
      for (let i = 0; head && i < 3; i++) {
        c.root.updateMatrixWorld(true);
        c.root.position.add(want.clone().sub(head.getWorldPosition(new THREE.Vector3())));
      }
      pitch = 0.5 * (1 - k);                             // your eyes follow her down from the ceiling
    }
    if (t >= 1.15) scareHit();
  } else if (kind === 'dropfront') {                     // she drops off the ceiling in front of you, between you and the door
    const c = creature, eye = camera.position;
    if (t >= 0.35 && !state.neckSet) {
      state.neckSet = true; c.root.visible = true; c.yaw = Math.atan2(-fwd.x, -fwd.z); c.root.rotation.y = c.yaw;
    }
    if (t >= 0.35 && t < 0.62) {
      const k = smooth(seg(t, 0.35, 0.52));
      c.root.position.set(eye.x + fwd.x * 1.25, 2.62 * (1 - k), eye.z + fwd.z * 1.25);
      c.root.rotation.z = Math.PI * (1 - k);
      if (k >= 1 && !state.landed) { state.landed = true; sfx.burst({ freq: 80, gain: 2, dur: 0.3 }); }
      pitch = 0.45 * (1 - k);
    }
    if (t >= 0.62 && !state.scareHit) { c.placeFace(eye, fwd, 0.45); scareHit(); }
  } else if (kind === 'drop') {
    const k = smooth(seg(t, 0.32, 0.44));                // she lets go and falls headfirst into your face
    const dir = state.dropDir.clone().lerp(fwd, k).normalize();
    if (t >= 0.32 && t < 0.5) { creature.placeFace(camera.position, dir, 0.95 - 0.5 * k, 0.1); creature.root.rotation.z = Math.PI; }
    pitch = Math.asin(dir.y) * (t < 0.16 ? smooth(seg(t, 0, 0.16)) : 1);
    if (t >= 0.42) scareHit();
  } else if (kind === 'twist') {
    if (t >= 0.5 && !state.scareHit) {                   // the head snaps back and she rushes you
      creature.scarePose('Scare'); creature.placeFace(camera.position, fwd, 0.45);
      scareHit();
    }
  }
  const h = state.scareHit ? t - state.scareHit : -1;    // time since the hit
  const shake = h >= 0 && h < 0.7 ? 0.045 * (1 - h / 0.9) : 0;
  camera.rotation.set(pitch + (Math.random() - 0.5) * shake, yaw + (Math.random() - 0.5) * shake, roll + (Math.random() - 0.5) * shake * 1.5, 'YXZ');
  $('#scareFlash').style.opacity = h >= 0 ? Math.max(0, 1 - h / 0.12) : 0;
  $('#redfilter').style.opacity = h >= 0 && h < 0.7 ? Math.min(0.55, Math.max(0, h - 0.3) * 1.4) : 0;
  creature.update(dt, {});
  if (kind === 'neck' && state.neckS) creature.setNeck(state.neckS);    // the animation must not undo the stretch
  if (h >= 0.7 && !state.scareCut) {                     // hard cut to black
    state.scareCut = true;
    const f = $('#fade'); f.style.transition = 'none'; f.style.opacity = 1;
    creature.root.visible = false;
  }
  if (h >= 1.35 && !state.over) {
    showGameOver();
    const f = $('#fade'); f.style.opacity = 0; setTimeout(() => { f.style.transition = ''; }, 50);
  }
}

// -------------------------------------------------------------------- HUD
const STAGE_COL = { calm: '#46dd83', uneasy: '#f3cb4d', stalked: '#ff8a3a', hunted: '#ff3b3b' };
function hud(t) {
  // carriage 2, crouched off the aisle: the objective line becomes a plain warning about the risk
  const obj = $('#objective'), covered = level === 2 && !state.hiding && !state.desperate && state.sneaking && Math.abs(camera.position.x) > 0.5;
  if (covered) {
    const booth = c2.coverAt(camera.position) === 'booth';
    const note = booth ? 'HIDING IN A BOOTH<div class="small">She sometimes checks booths, but she could get you. A washroom is safer.</div>'
                       : 'IN COVER<div class="small">She sometimes checks hiding spots like this, but she could get you. A washroom is safer.</div>';
    if (obj.innerHTML !== note) { if (!state.coverNote) state.objBackup = obj.innerHTML; else if (obj.innerHTML !== state.coverNote) state.objBackup = obj.innerHTML; obj.innerHTML = note; }
    state.coverNote = note;
  } else if (state.coverNote) {
    if (obj.innerHTML === state.coverNote) obj.innerHTML = state.objBackup;   // put the objective back
    state.coverNote = null;
  }
  const tag = padMode ? 'D-PAD ↓  BUTTONS  ·  ☰  INSTRUCTIONS' : 'M  KEYBINDS  ·  I  INSTRUCTIONS';   // always on screen, bottom right
  const tagEl = $('#helpTag'); if (tagEl.textContent !== tag) tagEl.textContent = tag;
  const col = STAGE_COL[state.stage];
  $('#noise i').style.width = state.att + '%';
  $('#noise i').style.background = col;
  $('#noiseLabel').style.color = col;
  $('#noiseLabel').textContent = 'ATTENTION — ' + state.stage.toUpperCase() + (state.seen && state.stage !== 'hunted' ? ' · IT SEES YOU' : '');
  $('#breach').classList.toggle('hidden', !(state.breach > 0));
  if (state.breach > 0) {
    $('#breach').innerHTML = `<span>IT BREAKS THROUGH IN</span>${Math.ceil(state.breach)}`;
    $('#breach').style.color = state.breach <= 5 ? '#ff4e4e' : '#f3cb4d';
  }
  const showTimer = state.hiding && !(state.trans && state.trans.type === 'exit');
  $('#wctimer').classList.toggle('hidden', !showTimer);
  if (showTimer) {
    const sec = Math.ceil(state.wcTimer);
    $('#wctimer').textContent = sec;
    $('#wctimer').style.color = sec <= 3 ? '#ff4e4e' : sec <= 10 ? '#f3cb4d' : '#e8eff4';
    $('#wctimer').style.transform = `translateX(-50%) scale(${sec <= 3 ? 1 + 0.25 * (state.wcTimer % 1) : 1})`;
  }
  const showC2 = (level === 2 && !c2.solved && state.breach <= 0) || (level === 1 && !state.obj);
  $('#c2timer').classList.toggle('hidden', !showC2);
  if (showC2) {
    const T = Math.ceil(level === 1 ? state.c1time : state.c2time), m = Math.floor(T / 60), sec = String(T % 60).padStart(2, '0');
    const out = level === 1 ? T <= 0 : state.critical;
    $('#c2timer').innerHTML = out ? `<span>CARRIAGE ${level}</span>${level === 1 ? 'OUT OF TIME' : 'CRITICAL'}` : `<span>CARRIAGE ${level} — REMAINING</span>${m}:${sec}`;
    $('#c2timer').style.color = out || T <= 60 ? '#ff4e4e' : T <= 180 ? '#f3cb4d' : '#e8eff4';
  }
  $('#stance').classList.toggle('hidden', !(state.sneaking && !state.hiding));
  const eye = $('#eye'), vis = level === 2 && !state.hiding && !state.desperate ? (state.vis || 0) : 0;
  eye.classList.toggle('hidden', level !== 2 || !!state.hiding || state.desperate || state.breach > 0);
  eye.style.opacity = 0.25 + 0.75 * vis; eye.style.color = vis > 0.9 ? '#ff4e4e' : vis > 0.3 ? '#f3cb4d' : '#7f8a8f';
  eye.querySelector('i').style.width = Math.round(vis * 100) + '%';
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

// during play: if this device keeps struggling (under ~25 fps for 5 s), quietly lower the quality one step
const perfMon = { sum: 0, n: 0 };
const loadingEl = document.getElementById('loading');
function watchPerformance(raw) {
  if (quality === 0 || !state.playing || state.paused || state.over || state.trans) { perfMon.sum = perfMon.n = 0; return; }
  perfMon.sum += raw; perfMon.n++;
  if (perfMon.sum < 5) return;
  if (perfMon.sum / perfMon.n > 0.04) { applyQuality(quality - 1); console.info('[quality] lowered to', quality); }
  perfMon.sum = perfMon.n = 0;
}

function loop() {
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
  watchPerformance(raw);
  const t = clock.elapsedTime;
  pollPad(dt);
  if (state.playing && !state.over && !state.paused && !state.cutscene) { tick(dt, t); hud(t); }
  else if (state.over && state.dying) creature.update(dt, {});
  updateCutscene(dt, raw);
  train.update(t, dt, camera.position, creature.root.visible ? creature.pos : null);
  if (state.breach > 0 && train.rearLeaf) train.rearLeaf.updateMatrixWorld();
  tunnel.update(dt);
  redLight.intensity = 5 + Math.sin(t * 2.1) * 0.6;
  panelGlow.intensity = level !== 1 ? 0 : state.obj ? 0.5 : 0.09 + 0.03 * Math.sin(t * 3);   // only a faint red glow
  // nothing is drawn behind a loading screen (weak devices load faster); the device check draws on its own
  if (loadingEl.classList.contains('hidden')) renderer.render(activeCs.active ? activeCs.scene : scene, activeCs.active ? activeCs.camera : camera);
  requestAnimationFrame(loop);
}
loop();

// nothing ever scrolls (a controller can't scroll): any screen or pop-up taller or wider than the window
// is shrunk until it fits
function fitPanels() {
  const els = [document.getElementById('doc'), document.getElementById('notebook'), ...document.querySelectorAll('.screen > .panel')];
  for (const el of els) {
    if (!el || !el.getClientRects().length) { if (el) el._fit = null; continue; }      // not showing
    const key = `${el.innerHTML.length}|${innerWidth}x${innerHeight}`;
    if (el._fit === key) continue;
    el._fit = key;
    const centred = el.id === 'doc' || el.id === 'notebook', base = centred ? 'translate(-50%,-50%)' : '';
    el.style.transform = base;
    const r = el.getBoundingClientRect();
    const k = Math.min(1, (innerHeight * 0.95) / r.height, (innerWidth * 0.97) / r.width);
    el.style.transform = k < 1 ? `${base} scale(${k.toFixed(3)})` : base;
  }
}
let fitQueued = false;                   // re-fit as soon as anything is shown or its text changes
new MutationObserver(() => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fitPanels(); }); } })
  .observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
setInterval(fitPanels, 500);
addEventListener('resize', fitPanels);

// startup: device check (at most 5 s), then "press any key" (browsers need that before they allow music)
let bootReady = false;
async function bootChecks() {
  const t0 = performance.now(), budget = 4600, left = () => budget - (performance.now() - t0);   // checks: never past 5 s
  setLoad(0.72, 'Checking your device…');
  const musicReady = new Promise(r => { music.a.addEventListener('canplaythrough', r, { once: true }); setTimeout(r, 3000); });
  if (!LOW) {
    let saved = null;
    try { const v = localStorage.getItem('ltQuality'); saved = v === null ? null : +v; } catch { /* ignore */ }
    // no real graphics card (software rendering) or a phone-class device: don't even try the top setting
    let gpu = '';
    try { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''; } catch { /* ignore */ }
    const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu);
    const weak = (navigator.deviceMemory && navigator.deviceMemory <= 4) || /Mobi|Android|iPad|iPhone/i.test(navigator.userAgent);
    if (software) applyQuality(0);
    else {
      let pick;
      if (saved !== null) pick = saved;                               // what worked last time
      else {                                                          // time the cheap setting, estimate the rest
        applyQuality(0); await nextFrame();
        const low = renderCost();
        pick = low <= 2.4 ? 2 : low <= 6.4 ? 1 : 0;                   // high costs ~5x low, medium ~2.2x
        setLoad(0.8);
      }
      if (weak) pick = Math.min(pick, 1);
      applyQuality(pick); await nextFrame();
      if (quality > 0 && left() > 800 && renderCost() > 16) applyQuality(quality - 1);   // check it really keeps up
    }
  } else applyQuality(0);
  setLoad(0.9, 'Getting ready…');
  if (left() > 300) await warmUp(Math.min(900, left()));
  await Promise.race([musicReady, wait(Math.max(0, left()))]);
  setLoad(1, ['Ready · performance mode', 'Ready · balanced graphics', 'Ready'][quality]);
  bootReady = true;
  loadEl('loadHint').classList.remove('hidden');
  setTimeout(() => loadKit(), 600);                                   // the cutscene models, long before the lever
  setTimeout(() => c2Promise || loadC2().catch(() => {}), 1500);    // fetch carriage 2 quietly in the background
}
function finishBoot() {
  if (!bootReady) return;
  bootReady = false;
  $('#loading').classList.add('hidden');
}
bootChecks();

addEventListener('resize', () => {
  for (const cs of [cutscene, loopScene]) if (cs.camera) { cs.camera.aspect = innerWidth / innerHeight; cs.camera.updateProjectionMatrix(); }
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// testing hook: run the simulation forward without rendering
const advance = (secs, dt = 1 / 30) => { let t = clock.elapsedTime; for (let i = 0; i < secs / dt; i++) { t += dt; if (!state.over) { tick(dt, t); } else if (state.dying) creature.update(dt, {}); train.update(t, dt, camera.position, creature.pos); } hud(t); };

window.__game = { cutscene, loopScene, loadKit, pullLever, openSearch, keys, c2, buildWorld, pullRelay, nextCarriage, getLevel: () => level, setLevel: n => { level = n; }, resetGame, interact, advance, startTransition, placePanel, panelSpot: () => panelSpot, scene, camera, train, state, assets, renderer, creature, TUNE, catchPlayer, enterWashroom, panel: () => panelModel };
