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
import { HerNotes } from './game/notes.js';
import { Carriage2 } from './world/carriage2.js';
import { Pad, BUTTON_KEYS, padText } from './game/pad.js';
import { Music } from './game/music.js';
import { DoorFx } from './game/doorfx.js';
import { SwitchCutscene, SWITCH_CUTSCENE_LENGTH } from './game/cutscene.js';
import { Carriage3, MEL, KEYS, BLACK } from './world/carriage3.js';
import { FlipScene, SongScene, LeverReveal, DecoupleScene, LiftScene } from './game/c3scenes.js';
import { HaleBody } from './game/hale.js';
import { Haunt } from './game/haunt.js';
import { Alfred } from './game/alfred.js';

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
  run: { carriages: 7, playable: 3, breach: 15, escPerLevel: 0.12 },
  c1: { time: 900 },
  // carriage 3: 20 minutes for the tune, then 7 for the lever. Each pair of notes brings her; a wrong note brings her faster.
  c3: { time: 1200, leverTime: 420, lock: 16, noteNoise: 5, pairAtt: 34, wrongAtt: 55, tableRate: 0.01 },                                                  // carriage 1: 15 minutes, then it knows where you are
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
/** Get a scene fully onto the graphics card behind the loading screen, however long that takes: every shader built,
 *  and every texture and model uploaded by drawing all of it once, hidden things and things out of view included.
 *  (Building shaders alone isn't enough: a texture or model the camera hasn't seen yet uploads the first time it's
 *  drawn, and on a cold start that's a visible stutter, e.g. the first close-up of Hale or her in a cutscene.) */
async function warmScene(sc, cam) {
  const shown = [], culled = [];
  sc.traverse(o => {
    if (o.isLight || o === sc) return;                    // (lights stay exactly as they are: the light setup is part of every shader)
    if (!o.visible) { shown.push(o); o.visible = true; }
    if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
  });
  try {
    if (renderer.compileAsync) await renderer.compileAsync(sc, cam); else renderer.compile(sc, cam);
    sc.traverse(o => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) for (const k in m) { const v = m[k]; if (v && v.isTexture) renderer.initTexture(v); }
    });
    renderer.render(sc, cam);
    const gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, _px);   // wait until the card has really done it
  } catch (e) { console.warn('warm-up', e); }
  finally { for (const o of shown) o.visible = false; for (const o of culled) o.frustumCulled = true; }
  await nextFrame();
}
/** Build every shader the game can need now, behind the loading screen, however long it takes (no stutter in play):
 *  the scene as it is, plus everything that only appears later (her scare face, the gore, her notes, the mirror). */
async function warmUp() {
  const extras = new THREE.Group(), add = m => { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), m); o.position.copy(camera.position).add(new THREE.Vector3(0, -50, 0)); extras.add(o); };
  try {
    // carriage 3's cutscene lights live in the world (at zero) only while you're in carriage 3, so its shaders are built for them now
    for (const l of [songScene.key, decoupleScene.inner]) l.visible = level === 3;
    if (level === 3) { add(decoupleScene.wm); add(decoupleScene.glassMat); }
    creature.scareFace?.(true);
    if (herNotes.paperMat) add(herNotes.paperMat); if (herNotes.scrapMat) add(herNotes.scrapMat);
    for (const m of Object.values(HaleBody.goreMats())) add(m);
    add(doorFx.scratchMat()); add(new THREE.MeshPhysicalMaterial({ color: 0x2c0104, roughness: 0.12, clearcoat: 1 }));
    try { const { Reflector } = await import('../vendor/addons/objects/Reflector.js'); const r = new Reflector(new THREE.PlaneGeometry(0.01, 0.01), { textureWidth: 16, textureHeight: 16 }); r.position.y = -50; extras.add(r); } catch { /* fine */ }
    scene.add(extras);
    const wasFlash = flashlight.intensity; flashOn(true); flashlight.shadow.needsUpdate = true;   // (its shadow too)
    await warmScene(scene, camera);
    flashlight.intensity = wasFlash; flashlight.shadow.autoUpdate = wasFlash > 0;
  } catch { /* not fatal */ }
  finally { scene.remove(extras); creature.scareFace?.(false); }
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
// on/off by brightness, never by hiding it: a light appearing or disappearing makes every material rebuild its shader
// (a stutter the first time you press F). Off, its shadow stops updating, so it costs nothing.
const FLASH_I = flashlight.intensity;
function flashOn(on) { flashlight.intensity = on ? FLASH_I : 0; flashlight.shadow.autoUpdate = on; }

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
const c3 = new Carriage3({ scene, train });
let haleBody = null;                      // the rigged Hale (hale.glb), made once
c3.group.visible = false;
let c3Assets = null, c3Promise = null, c3Prog = 0;
function loadC3() {                       // fetched in the background during carriage 2
  if (c3Assets) return Promise.resolve(c3Assets);
  if (!c3Promise) c3Promise = (async () => {
    const shell = await assets.load('carriage3', undefined, f => { c3Prog = 0.7 * f; });
    const kit = (await assets.load('c3_furniture', undefined, f => { c3Prog = 0.7 + 0.25 * f; })).scene;
    let hale = null, hands = null;
    try { hale = await assets.load('hale', undefined, f => { c3Prog = 0.95 + 0.04 * f; }); } catch (e) { console.warn('hale.glb missing: the simple Hale stands in', e); }
    try { hands = await assets.load('fp_hands'); } catch (e) { console.warn('fp_hands.glb missing', e); }
    c3Prog = 1; c3Assets = { shell, kit, hale, hands }; return c3Assets;
  })().catch(e => { c3Promise = null; throw e; });
  return c3Promise;
}
/** Swap the train for the given carriage of the run (1: five burgundy cars, 2: three emerald cars, 3: three lavender cars). */
async function buildWorld(n) {
  herMemory.clear();                       // a new carriage: she forgets where you used to hide
  if (n === worldLevel) return;
  train.group.position.z = 0;
  if (haleBody) { haleBody.holder.visible = n === 3; for (const a of haleBody.arms) a.visible = false; }
  if (n === 1) { train.count = 5; train.build(c1Gltf); c2.group.visible = false; c3.group.visible = false; tunnel.setRoute(1); }
  else if (n === 3) {
    const a = await loadC3(); train.count = 3; train.build(a.shell); c2.group.visible = false; c3.group.visible = true; c3.build(a.kit);
    if (a.hale && !haleBody) { haleBody = new HaleBody(scene, a.hale, a.hands); c3World.hale = haleBody; }
    c3.body = haleBody; if (haleBody) haleBody.holder.visible = true;
    // the wall lanterns' frosted glass: a warm, even glow (lit by its own lamp 8 cm away, it would burn out to white)
    const amber = new THREE.MeshBasicMaterial({ color: 0xc8783a });
    train.group?.traverse?.(o => { if (o.material?.name === 'LuxLanternGlass') o.material = amber; });
  } else {
    const a = await loadC2(); train.count = 3; train.build(a.shell); c2.group.visible = true; c3.group.visible = false; c2.build(a.kit);
    train.group?.traverse?.(o => { if (o.material?.name === 'WallLanternGlass') o.material.emissiveIntensity = 0.4; });   // weak power
  }
  worldLevel = n;
  alfred.reset(n);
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
// ---- carriage 3: she remembers where she found you. Kept through deaths in the carriage (a new carriage forgets).
// key -> { n, key, wc?, pos }: a washroom ('wc:<id>'), under the table ('table'), or a seat bay you crouched in ('bay:<z>:<side>')
const herMemory = new Map();
function hideKey() {
  if (state.hiding) return 'wc:' + state.hiding.id;
  if (state.under || state.tableAnim?.type === 'in') return 'table';
  const p = camera.position;
  if (level === 3 && state.sneaking && Math.abs(p.x) > 0.5) return 'bay:' + Math.round(p.z / 1.9) + ':' + Math.sign(p.x);
  return null;
}
function remember(key = hideKey()) {
  if (level !== 3 || !key) return;
  const m = herMemory.get(key) || { n: 0, key, wc: state.hiding, pos: key.startsWith('bay') ? new THREE.Vector3(Math.sign(camera.position.x) * 0.95, 0, Math.round(camera.position.z / 1.9) * 1.9) : null };
  m.n++; herMemory.set(key, m);
}
const remembers = key => (key && herMemory.get(key)?.n) || 0;

const herNotes = new HerNotes({
  camera, scene, sfx, get state() { return state; }, get renderer() { return renderer; },
  get creature() { return creature; }, get train() { return train; }, get c3() { return c3; },
  pan: pos => { const v = new THREE.Vector3(pos.x - camera.position.x, 0, pos.z - camera.position.z).normalize(); return v.x * Math.cos(state.yaw) - v.z * Math.sin(state.yaw); },
  showHer: (text, style) => showHer(text, style),
  exitDoor: open => setExitDoor(open),
  flash: () => { const f = $('#scareFlash'); f.style.opacity = 1; setTimeout(() => { f.style.opacity = 0; }, 140); },
  getHalePos: () => c3.halePos,
  get handSrc() { return haleBody?.handSrc; },
  kill: reason => catchPlayer(reason),
  hunt: () => { state.att = 100; state.lastKnown = camera.position.clone(); state.lastNoiseZ = camera.position.z; creature.notice(0.6); sfx.sting(); },
  /** She ate part of Hale (random): the part is gone, fresh blood under it. */
  maimHale: (part) => {
    if (!haleBody) return null;
    part = part || ['leg', 'arm', 'hand', 'face'][Math.floor(Math.random() * 4)];
    const at = haleBody.maim(part); if (at) c3.addGore(at);
    return part;
  },
});
const panOf = pos => { _v.set(pos.x - camera.position.x, 0, pos.z - camera.position.z).normalize(); return _v.x * Math.cos(state.yaw) - _v.z * Math.sin(state.yaw); };
scene.add(panelGlow);

const redGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.1), new THREE.MeshBasicMaterial({ color: 0xb01212, fog: false }));
const redLight = new THREE.PointLight(0xff1a10, 6, 9, 1.6);
let redHidden = false;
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
startDevClient({ assets, onDev: () => {               // development server only (never on GitHub Pages / stable)
  if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname)) return;
  import('./engine/devmenu.js').then(m => m.startDevMenu(devHooks())).catch(e => console.warn('dev menu', e));
} });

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
const note = t => { state.msg = t; state.msgT = t.length > 40 ? 4 : 2.5; say(t); };   // a message that stays up for a moment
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
  renderer.domElement.style.filter = '';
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
  for (const id of ['#doc', '#notebook', '#relayUI', '#c2timer', '#pianoUI']) $(id).classList.add('hidden');
  state.under = null; state.pianoMode = false; state.holding = false; state.layT = null; state.pianoKill = false; state.pianoStreak = 0; state.c3time = 0; state.c3lever = 0; state.c3flags = {}; state.underT = 0; state.tableCheck = null; state.tableAnim = null; state.pianoPending = null; state.c3played = []; state.noteDark = 0; state.humBoost = 0; state.haleSobbed = false; state.sobVisit = false; state.sobLeft = 0; state.exitGrace = 0; sfx.stopSobs?.(); state.c3breaks = {}; state.c3wrong = []; state.c3okT = null; herNotes.reset(); doorFx.clearMarks();
  if (c3.haleAway) haunt.g.haleMoved(false);
  state.gaze = 0; state.gazeTurned = false; state.gazeHint = false; herHead = null; $('#gazeVig').style.opacity = 0;
  state.gazeFx = 0; state.chaseFx = 0; state.gazePulse = 0; $('#gazeGrey').style.display = 'none';
  state.readPages = null; if (state.readFreeze) endReadFreeze(); $('#gazeVig').style.opacity = 0;
  haunt.reset(); state.memCheck = null; state.memPatrolT = 50 + Math.random() * 30; state.wcCount = {}; state.lastWc = null; state.memForce = false; state.memPrev = '';
  train.group.position.z = 0; redGlow.visible = true; c3.group.position.z = 0;
  for (const l of train.pool) l.color.setHex(0xffa860);
  ambient.color.setHex(0x2a3a4a);
  emergency.intensity = 0;
  ambient.intensity = level === 2 ? 0.05 : level === 3 ? 0.2 : 0.25;          // carriage 2 is darker: the flashlight matters
  state.graceT = 0; state.ease = null; state.relayCheck = false; state.c1time = TUNE.c1.time; state.scareT = nextScare();
  if (level === 2) { c2.reset(); state.c2time = TUNE.c2.time; tunnel.setRoute(1); }
  if (level === 3) {
    c3.reset(train.frontDoor()?.pos.z ?? -36.75); state.c3time = TUNE.c3.time; tunnel.setRoute(2);
    for (const L of train.lamps) L.dim = 1;
  }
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
    ? c2ObjectiveHtml()
    : level === 3 ? ''
    : 'IT\'S BREAKING THROUGH<div class="small">Find the override · or hide before the door gives way</div>';
  if (level === 3) c3Objective();                          // (the four things to find, 0/4 to start)
}

/** Carriage 2's objective at the top: what's still to find, so you don't have to keep opening the instructions. */
function c2ObjectiveHtml() {
  const m = c2.missing(), n = 4 - m.length, inside = state.breach <= 0 ? "It's inside · " : '';
  // kept short: where each clue can be is on the TAB checklist
  const short = c2.missingShort();
  const t = !m.length ? 'Set the relay, by the door you came in'
    : m.length === 1 ? `Find ${m[0]} · TAB: checklist`
    : `Find: ${short.join(', ')} · TAB: checklist`;
  return `SWITCH THE TRAIN TOWARD DAYLIGHT · ${n}/4 clues<div class="small">${inside}${t}</div>`;
}
function c2Objective() { if (level === 2 && !c2.solved && state.playing) $('#objective').innerHTML = c2ObjectiveHtml(); }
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
    if (level === 3) c3Objective();
    else $('#objective').innerHTML = level === 2
      ? c2ObjectiveHtml()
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
function briefingGo() {
  $('#c2intro').classList.add('hidden');
  state.paused = false;
  renderer.domElement.requestPointerLock();
}
$('#c2go').onclick = briefingGo;
const C2_BRIEF = $('#c2intro .panel').innerHTML;
const C3_BRIEF = `<div class="small" style="letter-spacing:4px">CARRIAGE 3/7</div><div class="logo" style="font-size:30px;letter-spacing:6px">THE<br/><span>LOUNGE</span></div>
<p class="lead">Someone else made it this far. Find out what happened to them.</p>
<div class="sec"><h3>🎹 THE PIANO</h3><p>Somebody was trying to play a tune on the lounge piano. Find <b>who</b>, and what they wrote down. The tune is <b>10 notes</b>: you will find them in <b>3 places</b>. <b>Every note brings her</b>, faster the more you play in a row: play as many as you dare, listen for her, then <b>hide</b>. If she reaches you at the piano, it's over.</p></div>
<div class="sec"><h3>🔧 THEN THE LEVER</h3><p>When the tune is finished, a lever somewhere in the carriage starts to <b>hum</b>. No light. <b>Find it by sound</b> and pull it (<b>Q</b>). Then run for the green door at the front.</p></div>
<div class="sec"><h3>🫣 HIDE</h3><p>Washrooms are safest. You can crawl <b>under the dining table</b> (from either end): she can't see you, but the longer she is in that car, the likelier she looks underneath. Behind the bar and in the booths, she sometimes checks.</p></div>
<div class="sec"><h3>👁 DON'T LOOK AT HER</h3><p>She can <b>feel you looking</b>. When she's close, keep your eyes off her face. Stare too long and she knows exactly where you are.</p></div>
<div class="sec"><h3>⏱ 20:00 + 7:00</h3><p>20 minutes for the tune, then 7 to find the lever. If either runs out, she knows where you are.</p></div>
<div class="sec"><h3>⚠ AFTER THE LEVER</h3><p>She <b>always knows where you are</b> and chases you, whatever you do. Run for the green door at the front.</p></div>
<p class="ctl">Press <span class="key">I</span> for the full instructions · <span class="key">M</span> for keybinds, any time · <span class="key">TAB</span> Hale's pages<br/>Controller: <b>☰ Menu</b> instructions · <b>D-pad ↓</b> button guide · <b>Ⓐ</b> I&#39;M READY<br/>Read the story again: <span class="key">S</span> · hold <b>Ⓨ</b></p><button id="c2go">I'M READY</button>`;
function setBriefing(n) {
  $('#c2intro .panel').innerHTML = n === 3 ? C3_BRIEF : C2_BRIEF;
  $('#c2go').onclick = briefingGo;
}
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
  if (!state.devTimerHold) state.c2time = Math.max(0, state.c2time - dt);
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
    const prog = setInterval(() => setLoad(0.05 + 0.65 * (level + 1 === 2 ? c2Prog : level + 1 === 3 ? c3Prog : 1)), 120);
    try { await buildWorld(level + 1); } finally { clearInterval(prog); }
    level++;
    resetGame();
    placePanel();
    setLoad(0.75, 'Getting ready…');
    setLoad(0.8, 'Preparing the carriage…'); await warmUp();   // as long as it takes: no stutter once you're in
    setLoad(0.9, 'Preparing the cutscenes…');
    if (level === 1) { await loadKit().catch(() => {}); loopScene.build(); if (loopScene.scene) await warmScene(loopScene.scene, loopScene.camera); }
    if (level === 2) { await loadKit().catch(() => {}); cutscene.build(); await warmScene(cutscene.scene, cutscene.camera); }   // the track-switch cutscene
    if (level === 3) { leverReveal.build(); await warmScene(leverReveal.scene, leverReveal.camera); }                        // the lever reveal
    if (level >= 2 && sfx.recReady) await sfx.recReady;                                                                         // her crying, the bulb
    setLoad(1);
    await wait(Math.max(0, 900 - (performance.now() - shown)));   // long enough to read, no longer
    $('#loading').classList.add('hidden');
    if (level === 2 || level === 3) {                    // briefing: paused until the player is ready
      setBriefing(level);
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
  if (e.code === 'Tab') { e.preventDefault(); if (state.playing && level === 2) toggleNotebook(); else if (state.playing && level === 3) toggleJournal(); return; }
  if (e.repeat) return;
  keys[e.code] = true;
  if (state.panelMode && relayKey(e.code)) return;
  if (state.pianoMode && pianoKey(e.code)) return;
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
  if (state.pianoMode) return closePiano();
  if (state.tableAnim) return;
  if (state.under) return leaveTable();
  if (state.holding) return holdInteract();
  if (state.panelMode) return closeRelay();
  if (state.near === 'alfred') return readAlfred();
  if (state.near === 'herNote') return herNotes.read();          // her page, on the floor by the door
  if (state.hiding && herNotes.ajar) return herNotes.closeAjar();  // she left it open: shut it again
  if (state.hiding) {
    if (breakingIn()) return;   // E is bracing (or getting ready to), not leaving
    return leaveWashroom();
  }
  if (state.near === 'exit' && state.obj) {
    if (level >= TUNE.run.carriages) win();
    else if (level === 3) playDecouple();
    else if (level < TUNE.run.playable) nextCarriage();
    else endOfDemo();
  } else if (state.near === 'c2') c2Interact(state.c2near);
  else if (state.near === 'c3') c3Interact(state.c3near);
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
  else if (n.kind === 'diagram') { c2.found.diagram = true; c2Objective(); showDoc('Railway diagram', c2.diagramText()); }
  else if (n.kind === 'notice') { c2.found.notice = true; c2Objective(); showDoc('Notice', c2.noticeText()); }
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
/** Carriage 2: what you're looking at, and how much of this booth / these drawers you've already read (so you don't read the same things twice). */
function c2SearchSay(s) {
  const mine = c2.searchables.filter(o => o.group === s.group), done = mine.filter(o => o.read).length;
  const tally = mine.length > 1 ? ` (${done}/${mine.length} of ${s.groupName} read)` : s.read ? ' (read)' : '';
  if (s.read) return `E — read it again${tally}`;
  if (s.opened) return state.flash ? `E — read it${tally}` : `Too dark to read — F for your flashlight${tally}`;
  return ['table', 'seat'].includes(s.kind) ? `${s.label}${tally} — E: pick it up and read` : `${s.label}${tally} — hold E: ease open quietly · tap E: yank`;
}
function readFound(s) {                                  // what was in it: a clue, or just junk
  s.read = true;
  if (s.content === 'log') { c2.found.log = true; c2Objective(); showDoc('Maintenance log', c2.logText()); }
  else if (s.content === 'note') { c2.found.note = true; c2Objective(); showDoc("Hale's note", c2.noteText()); }
  else showDoc(s.content[0], s.content[1]);
}
function updateEase(dt) {
  const e = state.ease, open = e.c3 ? openC3Drawer : openSearch;
  const still = e.c3 ? state.near === 'c3' && state.c3near?.s === e.s : state.near === 'c2' && state.c2near?.s === e.s;
  if (!still) { state.ease = null; return; }
  if (!keys.KeyE) { state.ease = null; return open(e.s, false); }   // let go early: yanked open
  e.t += dt;
  if (e.t >= TUNE.c2.easeTime) { state.ease = null; open(e.s, true); }
}
/** Carriage 3's writing-desk drawers: eased open (near silent) or yanked (loud: she hears it and comes to look). */
function openC3Drawer(s, quiet) {
  s.opened = true;
  if (quiet) { sfx.click(); c3Noise(1); }
  else {
    sfx.drawer(); c3Noise(16);
    if (creature.state !== 'outside' && creature.state !== 'hunt' && creatureDist() < 22) {
      const spot = camera.position.clone().setY(0);
      if (!creature.searchAt(spot, false)) { state.lastNoiseZ = spot.z; state.lastKnown = spot; state.perceiveT = 0; }
      state.att = Math.max(state.att, 45);
      note('You yanked it. She heard that.');
    }
  }
  readC3Drawer(s);
}
function readC3Drawer(s) {
  const f = c3.found;
  if (!state.flash) return note('Too dark to read — press F for your flashlight');   // (like carriage 2: the drawer's open, but you need light)
  s.read = true;
  if (s.content === 'songbook') { if (!f.book) { f.book = true; c3Objective(); } return showHand('The songbook (in the drawer)', c3.songbookText()); }
  return showDoc(s.content[0], s.content[1]);
}
function showDoc(title, text) {
  state.docOpen = true; $('#doc').classList.remove('hand');
  $('#doc').innerHTML = `<h3>${title}</h3><pre></pre><div class="small">E — put it away · TAB — notebook</div>`;
  $('#doc pre').textContent = text;
  $('#doc').classList.remove('hidden');
}
// ---- Hale's suitcase and the note in his pocket: the first time you read a page, time stops (so the story gets read, not skimmed).
// Only for pages you haven't read yet, and never when she's hunting you, has just noticed you, or is close: then the
// clock keeps running, as for everything else. Re-reading (in the case or in the TAB journal) runs in real time.
// Time stopped for you, not for her: now and then, when you close the case, something in the lounge has moved.
function readFreeze(pages, what = 'CASE') {
  const seen = state.readPages || (state.readPages = new Set());
  const fresh = pages.filter(([h]) => !seen.has(h));
  for (const [h] of pages) seen.add(h);
  const tag = $('#doc').querySelector('.freeze');
  if (!fresh.length) return;
  const danger = state.desperate || ['hunt', 'notice', 'lunge', 'stunned'].includes(creature.state) ||
    (creature.root.visible && creature.state !== 'outside' && creatureDist() < 6);
  const el = document.createElement('div'); el.className = 'freeze' + (danger ? ' live' : '');
  el.innerHTML = danger ? 'SHE IS TOO CLOSE · TIME WILL NOT STOP FOR YOU NOW' : `TIME HAS STOPPED · READ IT ALL, CAREFULLY · IT STARTS AGAIN WHEN YOU ${what === 'NOTE' ? 'PUT THE NOTE AWAY' : 'CLOSE THE CASE'}`;
  if (tag) tag.remove();
  $('#doc').prepend(el);
  if (danger) return;
  state.readFreeze = true;
  document.body.classList.add('frozen');
  if (sfx.master && sfx.ctx) { const g = sfx.master.gain, t = sfx.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.25, t + 0.4); }
}
function endReadFreeze() {
  if (!state.readFreeze) return;
  state.readFreeze = false;
  document.body.classList.remove('frozen');
  if (sfx.master && sfx.ctx) { const g = sfx.master.gain, t = sfx.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.8, t + 0.6); }
  if (level === 3 && !state.dying && Math.random() < 0.3) {               // ... but something moved while you read
    try { haunt.changeNow(); } catch (e) { console.error('haunt', e); }
  }
}
function closeDoc() { endReadFreeze(); state.docOpen = false; $('#doc').classList.add('hidden'); $('#doc').classList.remove('her', 'sticky', 'caps', 'torn', 'ripped', 'handp'); if (herNotes.reading) herNotes.onClosed(); }
/** One of her pages: lavender, torn, a red-brown scrawl. */
function showHer(text, style) {
  state.docOpen = true; const d = $('#doc'); d.classList.remove('hand', 'caps', 'torn', 'ripped', 'handp'); d.classList.add('her');
  if (style) d.classList.add(style === 'hand' ? 'handp' : style, 'ripped');
  d.innerHTML = '<div class="herw"></div><div class="small">E — put it down</div>';
  d.querySelector('.herw').textContent = text;
  if (style === 'hand') d.querySelector('.herw').innerHTML = HANDPRINT;
  d.classList.remove('hidden');
}
// her handprint, in red paint, dragged down the page
const HANDPRINT = (() => {
  // her hand: long, too long, thin fingers, pressed flat in blood and dragged down the page
  const F = [[-46, -38, 16, 64, -0.62], [-24, -66, 15.5, 92, -0.2], [0, -74, 16, 104, 0], [23, -68, 15.5, 94, 0.17], [43, -48, 14, 74, 0.42]];
  const fing = F.map(([x, y, w, l, a]) => `<g transform="translate(${x} ${y}) rotate(${a * 57.3})"><rect x="${-w / 2}" y="${-l}" width="${w}" height="${l + 18}" rx="${w / 2}"/><ellipse cx="0" cy="${-l * 0.55}" rx="${w * 0.62}" ry="${w * 0.55}"/><ellipse cx="0" cy="${-l * 0.2}" rx="${w * 0.6}" ry="${w * 0.5}"/></g>`).join('');
  const drips = [[-30, 44, 120], [-14, 52, 160], [2, 50, 110], [18, 48, 150], [33, 40, 90], [-40, 30, 70]].map(([x, y, l]) => `<rect x="${x - 3}" y="${y}" width="6" height="${l}" rx="3"/><ellipse cx="${x}" cy="${y + l}" rx="5" ry="6.5"/>`).join('');
  return `<svg viewBox="-110 -190 220 380" width="250" height="430" style="display:block;margin:-10px auto 0">
<defs><filter id="smr" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="3" seed="11"/><feDisplacementMap in="SourceGraphic" scale="12"/></filter>
<filter id="wet"><feGaussianBlur stdDeviation="2.4"/></filter></defs>
<g filter="url(#smr)" transform="rotate(-8)">
 <g fill="#2e0403" opacity=".55" filter="url(#wet)" transform="translate(3 4)"><path d="M-55 -20 Q-62 30 -40 52 Q0 74 40 50 Q60 28 52 -26 Q30 -44 0 -42 Q-34 -44 -55 -20Z"/>${fing}</g>
 <g fill="#6c0d08" opacity=".92"><path d="M-55 -20 Q-62 30 -40 52 Q0 74 40 50 Q60 28 52 -26 Q30 -44 0 -42 Q-34 -44 -55 -20Z"/>${fing}<path d="M-56 -8 Q-84 -20 -92 -52 Q-88 -60 -80 -54 Q-70 -30 -48 -22Z"/></g>
 <g fill="#5a0906" opacity=".6">${drips}</g>
 <g fill="#b0201a" opacity=".22"><ellipse cx="-4" cy="6" rx="24" ry="20"/><ellipse cx="0" cy="-118" rx="5" ry="16"/></g>
</g></svg>`;
})();
/** Alfred's note: a yellow sticky note, in pencil. */
function readAlfred() {
  alfred.seen = true; sfx.paper();
  state.docOpen = true; const d = $('#doc'); d.classList.remove('her'); d.classList.add('hand', 'sticky');
  d.innerHTML = `<div class="hw"></div><div class="small">E — put it back</div>`;
  d.querySelector('.hw').innerHTML = alfred.text().replace(/\n/g, '<br/>');
  d.classList.remove('hidden');
}
function toggleNotebook() {
  const nb = $('#notebook');
  if (!nb.classList.contains('hidden')) return nb.classList.add('hidden');
  // the checklist: each clue still to find is a line to tick off; once found, the clue itself takes its place
  const f = c2.found, parts = [], esc = t => t.replace(/</g, '&lt;');
  const todo = (what, where) => parts.push(`<div class="todo"><b>☐ ${what}</b><div>${where}</div></div>`);
  if (f.log) parts.push(`<pre>${esc(c2.logText())}</pre>`); else todo('The maintenance log', 'In a drawer, on a booth seat or on a booth table.');
  if (f.note) parts.push(`<pre>${esc(c2.noteText())}</pre>`); else todo("Hale's note", 'In a drawer, on a booth seat or on a booth table.');
  if (f.diagram) parts.push(`<pre>${esc(c2.diagramText())}</pre>`); else todo('The railway diagram', 'On a wall.');
  if (f.notice) parts.push(`<pre>${esc(c2.noticeText())}</pre>`); else todo('The warning notice', 'On a wall.');
  if (alfred.seen) parts.push(`<pre>${esc('A yellow note, inside a washroom door:\n\n' + alfred.text())}</pre>`);
  const n = c2.foundCount();
  nb.innerHTML = `<h3>NOTEBOOK — ${n}/4 clues</h3><div class="cards">${parts.join('')}</div>` +
    `<div class="small">${n === 4 ? 'All four found: set the signal relay, by the door you came in · ' : ''}TAB — close</div>`;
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
  else if (level === 3) h += '<h3>CARRIAGE 3</h3><table>' + row('Ⓐ', 'turn him over · open his case · the music box · read · a drawer') + row('Ⓐ', 'at a table end: crawl under the table / out') +
       row('Ⓐ', 'sit at the piano · step away') + row('D-pad ← →', 'at the piano: choose a key') + row('Ⓧ', 'at the piano: play it') + row('Ⓧ', 'pull the uncoupling lever (once it hums)') + row('⧉ View', "Hale's pages and the tune") + '</table>';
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
  else if (level === 3) h += '<h3>CARRIAGE 3</h3><table>' + row(K('E'), 'turn him over · open his case · the music box · read · a drawer') + row(K('E'), 'at either end of the dining table: crawl under it / out') +
       row(K('E'), 'sit at the piano · step away') + row(K('←') + K('→') + ' or ' + K('A') + K('D'), 'at the piano: choose a key') + row(K('SPACE'), 'at the piano: play it') +
       row(K('Q'), 'pull the uncoupling lever (once it hums)') + row(K('TAB'), "Hale's pages and the tune") + '</table>';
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
  } else if (level === 3) {
    h += sec('🎯 GOAL', 'Find out who was playing the lounge piano → find the 10 notes of the tune → play them → find the humming lever → pull it → run for the green door at the front.');
    h += sec('🧍 HALE', 'A man lies in the middle car, the Lounge. <b>E</b> to turn him over: the note in his pocket has the <b>first 6 notes</b>. His <b>suitcase</b> is somewhere in the carriage, different every game: on a booth seat, on a booth table, or up on a luggage rack, in any car (opening it is loud). His pages say where the rest are.');
    h += sec('🎵 THE OTHER 4 NOTES', 'Notes 7 and 8: the <b>music box</b> (it isn\'t always where Hale found it: his journal says where he left it). Notes 9 and 10: the <b>songbook</b>, in a drawer of one of the writing desks in the <b>Library</b> (front car). <b>TAB</b> shows everything you have read and the tune so far.');
    h += sec('🎹 THE PIANO', '<b>E</b> sit down · <b>← →</b> choose a key (the playable keys are labelled C to C) · <b>SPACE</b> play · <b>E</b> step away. A right note rings; a wrong one is sour, louder, and loses your last 2 notes. <b>Every note brings her</b>, and the more you play in a row, the faster she comes (4 in a row and she charges). Listen for her footsteps: play as many as you dare, then run and hide. If she reaches you at the piano, it\'s over.');
    h += sec('🔊 THE LEVER', 'When the tune is done you see what the lever looks like, never where it is. It <b>hums</b>, with no light: stand still and listen (it goes quiet when she is near). Pull it with <b>Q</b>, then run for the green door at the front.');
    h += sec('🫣 HIDE', 'Washrooms are safest. <b>Under the dining table</b> (crawl in from either end): she can\'t see you, but the longer she stays in the Lounge, the likelier she looks under it. Booths and behind the bar: she sometimes checks. <b>Behind her is not safe any more.</b>');
    h += sec('👁 DON\'T LOOK AT HER', 'She can <b>feel you looking</b>. When she is close (wherever you are, booths and cover too), keep your eyes off her face: your heart starts pounding, then she stops and turns her head... look away. Stare too long and she knows exactly where you are. Her feet under a washroom door, or from under the table, are safe to watch.');
    h += sec('⏱ 20:00 + 7:00', '20 minutes for the tune, then 7 to find the lever. If either runs out, she knows where you are.');
    h += sec('⚠ AFTER THE LEVER', 'Once you pull it, she <b>always knows where you are</b> and comes for you, whatever you do. Run for the green door at the front. A washroom only buys you a moment.');
  } else {
    h += sec('🎯 GOAL', 'Find 4 clues → set the relay → pull it → run to the green door at the far end.');
    h += sec('🧩 CLUES', '<b>Two on the walls</b>: the <b>diagram</b> and the <b>notice</b>, each on an end wall or a partition between the seats. The diagram turns symbols into numbers; the notice says how one smudged lever changed.<br/><b>Two hidden</b>: the <b>maintenance log</b> and <b>Hale\'s note</b>, each in a drawer, on a booth seat, or on a booth table. The log gives the lever settings as symbols (one smudged, one torn out); the note says where the torn-out lever sits.<br/>The four are never all in one car. <b>TAB</b> notebook keeps every clue you have found.');
    h += sec('🎚 RELAY', 'Always in the <b>back car, by the door you came in</b>. Locked until you have found all 4 clues. <b>E</b> step up · <b>1 2 3</b> click a lever · <b>Q</b> pull. Wrong pulls are loud; two jam it for 20 s.');
    h += sec('👁 IT IS PARTLY BLIND', 'It hunts by <b>sound and movement</b> more than sight. Stay low and still. Your flashlight gives you away, but you need it to read.');
    h += sec('🚪 HIDE', 'Washrooms, or crouch in a booth with your light off. <b>It sometimes checks booths.</b>');
    h += sec('👁 DON\'T LOOK AT HER', 'She can <b>feel you looking</b>. When she is close, keep your eyes off her face: your heart starts pounding, then she stops and turns her head... look away. Stare too long and she knows exactly where you are. Her feet under a washroom door are safe to watch.');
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
    const LEN = cutscene.length ?? SWITCH_CUTSCENE_LENGTH;
    const cap = $('#cineCaption'), n = Math.max(0, Math.floor((t - (cutscene.captionAt ?? 3.7)) * 30));
    cap.textContent = state.cineCaption.slice(0, n);
    cap.style.opacity = Math.max(0, Math.min(1, (LEN - 0.7 - t) / 0.6)).toFixed(2);
    // fade in from black, fade out at the end
    $('#cineFade').style.opacity = Math.max(0, Math.min(1, Math.max(1 - t / 0.35, (t - (LEN - 0.45)) / 0.45))).toFixed(3);
  } else if (cineFadeT > 0) {
    cineFadeT = Math.max(0, cineFadeT - raw);
    $('#cineFade').style.opacity = (cineFadeT / 0.45).toFixed(3);
  }
}

// The override has its own key (Q) so it can never be pulled by accident with E.
function pullLever() {
  if (!state.playing || state.over || state.dying || state.trans) return;
  if (level === 2) { if (state.panelMode) pullRelay(); return; }
  if (level === 3) {
    if (state.pianoMode) return;
    if (state.near === 'c3' && state.c3near?.kind === 'lever') pullC3Lever();
    return;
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
  state.saw = creature.state !== 'outside' && ((creature.state === 'hunt' && d < 14) || d < 6);   // (not through the end door before she's even in)
  state.unbraced = 0;
  creature.canReturn = true;                     // she may fake leaving once during this hide
  state.wcTimer = TUNE.hideLimit;
  state.wcBeep = 4;
  herNotes.enteredWashroom(wc);
  if (alfred.level !== level) alfred.reset(level);   // (a carriage it hasn't been set up for yet)
  alfred.onHide(wc);
  startTransition('enter', wc);
  // she was right on your heels: you don't get the door shut in time
  if (creature.state === 'hunt' && d < (state.desperate ? 3.0 : 2.4)) state.trans.grab = true;
  state.lastWc = wc; state.memForce = false;
  if (level === 3) {
    const key = 'wc:' + wc.id, n = state.wcCount[key] = (state.wcCount[key] || 0) + 1;
    if (n === 3) remember(key);                               // the same washroom again and again: she notices the habit
    const m = remembers(key);
    if (m && !state.saw && Math.random() < Math.min(0.9, 0.55 + 0.2 * m)) state.memCheck = { key, wc, t: (2.5 + Math.random() * 5) / (m > 1 ? 1.5 : 1), sus: m > 1 };
  }
  if (state.saw) creature.goToDoor(wc, true);
  else {
    if (state.att >= TUNE.stages.hunted) state.att = state.desperate ? 92 : 80;     // it lost you (but keeps searching when desperate)
    if (creature.state !== 'outside' && state.entryAtt >= 60 && Math.random() < TUNE.washroom.rattleIfHot) creature.goToDoor(wc, false);
  }
}

function leaveWashroom() {
  herNotes.leftWashroom();
  state.memCheck = null;
  if (level === 3) haunt.cameOut();
  const wc = state.hiding;
  state.graceT = 3.2;                                          // a moment to slip away before it registers you
  const d = Math.hypot(creature.pos.x - wc.doorPos.x, creature.pos.z - wc.doorPos.z);
  startTransition('exit', wc);
  // she's at your door (any part of a visit, including walking off or her fake leave), or simply standing right outside it.
  // (Visiting the washroom next door doesn't count: you get out, and a moment before she can turn on you.)
  const elsewhere = creature.wc && creature.wc !== wc;
  if ((d < 3.2 && !elsewhere && ['linger', 'rattle', 'toDoor', 'force', 'leave', 'away'].includes(creature.state)) || (d < 2.2 && creature.state !== 'outside' && !elsewhere)) {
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
      state.hiding = null; state.exitGrace = 1.0;                  // a second after the door, before anything can get you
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
  if (state.dying || state.over || state.devGhost) return;          // (dev menu ghost: she can't catch you)
  if (state.exitGrace > 0 && !state.trans) return;                   // just out of a washroom: a second's grace
  remember(hideKey() || (state.trans?.wc ? 'wc:' + state.trans.wc.id : null));   // she'll look there first next time
  state.dying = true;
  if (state.docOpen) closeDoc();                                    // (whatever you were reading: she's here)
  state.deathT = 0; state.scareCut = false;
  state.deathReason = reason;
  if (state.hiding) state.hiding.door.rotation.y = state.hiding.baseRot - 1.3;   // the door bursts open
  // four kinds of kill, never the same one twice in a row. She never comes through anything: the kill comes from where
  // she really is (she reached you along the open paths). In front of you: lunge / loom / twist; behind you: you turn round.
  const fromCeiling = creature.ceilK > 0.5;
  const toHer = new THREE.Vector3(creature.pos.x - camera.position.x, 0, creature.pos.z - camera.position.z);
  const herDist = Math.max(0.3, toHer.length()); toHer.normalize();
  const herYaw = Math.atan2(-toHer.x, -toHer.z);
  const ahead = -Math.sin(state.yaw) * toHer.x - Math.cos(state.yaw) * toHer.z;     // 1 = straight ahead, -1 = right behind you
  const pool = (ahead > -0.2 ? ['lunge', 'loom', 'twist'] : ['behind', 'loom']).filter(k => k !== state.lastScare);   // from behind: you turn, or you're knocked down and spun round
  const kind = state.scare = state.lastScare = state.pianoKill ? 'piano' : state.under ? 'table'
    : fromCeiling ? (level === 1 && state.obj ? (Math.random() < 0.5 ? 'neck' : 'dropfront') : 'drop')
    : (pool.length ? pool : ahead > -0.2 ? ['loom'] : ['behind'])[Math.floor(Math.random() * Math.max(1, pool.length))];
  state.scareHit = false; state.yawStart = state.yaw; state.yaw0 = fromCeiling ? state.yaw : herYaw; state.eye0 = camera.position.clone(); state.neckSet = false; state.neckMax = 0; state.neckS = 0; state.landed = false;
  state.herDist = herDist;
  const fwd = new THREE.Vector3(-Math.sin(state.yaw0), 0, -Math.cos(state.yaw0));
  camera.rotation.set(0, kind === 'behind' ? state.yaw : state.yaw0, 0, 'YXZ');
  sfx.setChase(false);
  if (kind === 'piano') {                               // grabbed from behind and dragged off the stool onto the floor
    creature.scarePose('Loom'); creature.root.visible = true;
    sfx.burst({ freq: 140, gain: 1.2, dur: 0.3 }); sfx.sourNote(0);
  } else if (kind === 'table') {                               // the cloth lifts at the end of the table: she's down there with you
    // face-on, at your height under the table (the rest of her is below the floor line, out of sight), bleeding, grinning
    creature.scarePose('Scare'); creature.scareFace(true); creature.placeFace(camera.position, fwd, Math.max(0.6, herDist - 0.3), 0.02);
    sfx.burst({ freq: 300, q: 1, type: 'bandpass', gain: 0.5, dur: 0.3 }); sfx.cloth(0.3);
  } else if (kind === 'lunge') { creature.lunge(camera); scareHit(); }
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
    creature.scarePose('Twist'); creature.placeFace(camera.position, fwd, Math.min(1.0, herDist));
    sfx.growl(1.0, 0);
  }
  if (['loom', 'twist', 'drop', 'neck', 'dropfront', 'table'].includes(kind)) flashOn(true);   // so you see her face, not a silhouette
  $('#hud').style.visibility = 'hidden';
  if (padMode) pad.rumble(900, 1, 1);
}
function scareHit() {                                    // the moment of the scare: shriek, flash, rumble
  if (state.scareHit) return;
  state.scareHit = state.deathT || 0.0001;
  if (!sfx.jumpscare()) sfx.doorScreech?.();              // her scream (or, before it has loaded, the door shriek)
  $('#scareFlash').style.opacity = 1;
  renderer.domElement.style.filter = 'grayscale(1) contrast(1.35) brightness(0.95)';   // the colour drains out of everything
  if (padMode) pad.rumble(900, 1, 1);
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
  if (state.pianoMode && i === 1) return closePiano();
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
  if ((flashlight.intensity > 0) !== !!state.flash) flashOn(state.flash);
  const p = camera.position;
  const S = TUNE.stamina;

  // ---- movement + stamina
  let moving = false, sprinting = false, sneaking = false;
  if (state.panelMode || state.docOpen || state.pianoMode || state.holding) {
    // standing still at the relay / reading / at the piano / holding Hale up: no walking (mouse look still works)
    if (state.pianoMode) { state.crouch = 0; p.y = TUNE.eye - 0.25; }
    if (state.holding) {
      state.crouch = 0; p.y = state.holdY;
      const mv = keys[CTRL.fwd] || keys[CTRL.back] || keys[CTRL.left] || keys[CTRL.right] || (padMode && pad.mag > 0.5);
      if (mv && !state.docOpen && state.layT == null) layDown();                                  // moving lets him go
    }
  } else if (state.tableAnim) {
    updateTableAnim(dt);
    sneaking = true; state.sneaking = true;                 // getting down / crawling out: you're low, not stood up in the open
  } else if (state.under) {
    // under the dining table: crawling, quiet, inside the cloth
    const B = c3.underBounds();
    const inMove = keys[CTRL.fwd] || keys[CTRL.back] || keys[CTRL.left] || keys[CTRL.right] || (padMode && pad.mag > 0);
    if (inMove) {
      fwd.set(Math.sin(state.yaw), 0, Math.cos(state.yaw)); right.set(fwd.z, 0, -fwd.x); move.set(0, 0, 0);
      if (keys[CTRL.fwd]) move.sub(fwd);
      if (keys[CTRL.back]) move.add(fwd);
      if (keys[CTRL.left]) move.sub(right);
      if (keys[CTRL.right]) move.add(right);
      if (padMode && pad.mag > 0) move.addScaledVector(fwd, pad.ly).addScaledVector(right, pad.lx);
      move.normalize().multiplyScalar(0.7 * dt);
      p.x = THREE.MathUtils.clamp(p.x + move.x, B.minX, B.maxX);
      p.z = THREE.MathUtils.clamp(p.z + move.z, B.minZ, B.maxZ);
    }
    state.sneaking = true; state.crouch = 0;
    p.y = 0.3 + (inMove ? Math.sin(t * 7) * 0.008 : 0);
  } else if (!state.hiding) {
    // standing inside a piece of furniture (it can happen as you get up from under the table, or off your knees):
    // you'd never be able to move, so step out to the nearest free spot
    if (!state.trans && !state.tableAnim && !state.holding && !state.pianoMode && train.blocked(camera.position.x, camera.position.z, TUNE.radius)) unstick();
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
    state.crouch = THREE.MathUtils.lerp(state.crouch || 0, sneaking ? (level === 2 || level === 3 ? 1.1 : 0.35) : 0, Math.min(1, dt * 7));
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
  if (level === 3) updateC3(dt, t, moving);
  if (level === 1 && !state.obj && !state.desperate && state.c1time > 0) {
    if (!state.devTimerHold) state.c1time = Math.max(0, state.c1time - dt);
    if (state.c1time <= 0) {                                       // out of time: as if the lever was pulled, but the door stays red
      state.desperate = true; state.att = 100; state.lastNoiseZ = camera.position.z; state.perceiveT = 0;
      sfx.sting(); sfx.growl(0);
      $('#objective').innerHTML = 'OUT OF TIME — IT KNOWS WHERE YOU ARE<div class="small">The override still works. Find it.</div>';
    }
  }
  if (state.graceT > 0) state.graceT -= dt;
  if (state.exitGrace > 0) state.exitGrace -= dt;
  updateScares(dt);
  if (state.ease) updateEase(dt);
  // ---- attention: noise you make, scaled by how close it is
  const d = creature.state === 'outside' ? 99 : creatureDist();
  let noise = 0;
  if (!state.hiding && !state.under && moving) noise = sneaking ? TUNE.noise.sneak : sprinting ? TUNE.noise.sprint : TUNE.noise.walk;
  if (state.exhausted && !state.hiding) noise += TUNE.noise.exhausted;
  if (state.critical) noise *= 2;                       // carriage 2 critical state: it hears everything
  const prox = THREE.MathUtils.clamp(1.7 - d / 22, 0.35, 1.7);
  // sight: a 120-degree cone in front of it. Flashlight makes you visible from further away;
  // sneaking low between the seats makes you much harder to spot. Bulkheads block the view
  // unless you're in line with the doorway.
  state.seen = false;
  let sightGain = 0;
  if (!state.hiding && !state.under && creature.state !== 'lunge' && creature.state !== 'outside') {
    const vx = (p.x - creature.pos.x) / Math.max(d, 1e-3), vz = (p.z - creature.pos.z) / Math.max(d, 1e-3);
    const f = creature.forward;
    const SG = TUNE.sight;
    const inSeats = Math.abs(p.x) > (level === 2 ? 0.5 : 0.55);   // tucked into a seat bay
    let range = state.flash ? SG.rangeLight : SG.rangeDark;
    if (state.desperate) range = sneaking ? SG.desperateSneak : TUNE.desperate.sightRange;
    else if (sneaking) range *= SG.sneakMul;
    if (sneaking && inSeats) range = Math.min(range, SG.seatsRange);
    if (level === 3 && !state.desperate && sneaking && inSeats)                // booths and cover work as in carriage 2: crouched, light off, she has to be on top of you
      range = Math.min(range, state.flash ? TUNE.c2.sight.boothLit : TUNE.c2.sight.booth);
    if (state.tableAnim) range = Math.min(range, state.flash ? TUNE.c2.sight.boothLit : 1.5);   // getting under the cloth: low, half in already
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
    const boothed = (level === 2 || level === 3) && !state.desperate && sneaking && inSeats;      // crouched in a booth: it can't hear you breathe from the aisle
    if (!walled && d < (boothed ? TUNE.c2.sight.booth : feel)) state.seen = true;
    if (boothed && level === 2 && creature.state === 'wander' && d < 5 && Math.random() < dt * (c2.coverAt(p) === 'booth' ? 0.02 : 0.01)) {   // she checks your hiding spot: 2% a second in a booth, 1% in other cover
      creature.target = new THREE.Vector3(Math.sign(p.x) * 0.95, 0, p.z); creature.pace = 0.9;    // it checks a booth: yours
    }                          // it hears you right behind it
    if (state.desperate && sprinting) state.seen = true;                 // desperate: it hears you sprint anywhere on the train
    if (herNotes.watching) { state.seen = false; state.viewT = 0; }   // she's sitting across from you, watching: not yet
    if (state.seen && !['stunned', 'notice', 'lunge'].includes(creature.state) && creature.state !== 'hunt' && !creature.busy()) {
      creature.notice(TUNE.sight.notice);
    }
    if (state.seen && creature.state !== 'stunned') { if (state.att < 100) sfx.sting(); state.att = 100; sightGain = 1; }
    if (sightGain) { state.lastNoiseZ = p.z; state.lastKnown = p.clone(); state.perceiveT = 0; }
  }
  updateGaze(dt, d);
  updateSobs(dt, d);
  if (noise * prox > 12) { state.lastNoiseZ = p.z; state.lastKnown = p.clone(); state.perceiveT = 0; }
  state.perceiveT += dt;
  if (creature.state === 'outside') state.att = 0;
  else if (state.att < TUNE.stages.hunted || state.hiding || state.under) {
    const wasBelow = state.att < TUNE.stages.hunted;
    state.att += (noise * prox + sightGain) * state.esc * dt - (state.hiding || state.under ? (state.desperate ? 10 : TUNE.decay.hiding) : TUNE.decay.normal) * dt;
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
  if (state.devGhost) { state.att = 0; state.seen = false; }       // dev menu ghost: she ignores you
  const A = state.att, ST = TUNE.stages;
  state.stage = A >= ST.hunted ? 'hunted' : A >= ST.stalked ? 'stalked' : A >= ST.uneasy ? 'uneasy' : 'calm';
  // she's visiting another washroom (not yours) and you've given yourself away: she drops it and comes for you, now
  const visiting = ['toDoor', 'rattle', 'force', 'linger', 'leave', 'away'].includes(creature.state) && creature.wc && creature.wc !== state.hiding;
  if (visiting && state.stage === 'hunted') {
    const w = creature.wc; if (w.door) w.door.rotation.y = w.baseRot;
    creature.wc = null; creature.state = 'hunt'; creature.target = null; creature.pause = 0;
    creature.turnTo?.(Math.atan2(p.x - creature.pos.x, p.z - creature.pos.z), 1, 1);
  }
  creature.setMode({ hunted: 'hunt', stalked: 'stalk', uneasy: 'investigate', calm: 'wander' }[state.stage], state.lastNoiseZ);

  // ---- washroom events while hiding
  if (state.hiding) {
    const wc = state.hiding;
    const dd = Math.hypot(creature.pos.x - wc.doorPos.x, creature.pos.z - wc.doorPos.z);
    if (level === 3) herNotes.maybeStart(dt, wc);
    if (creature.state === 'wander' && dd < 2 && !state.passChecked && !herNotes.active && !herNotes.visitedThisHide) {
      state.passChecked = true;
      if (Math.random() < (state.desperate ? TUNE.desperate.passChance : remembers('wc:' + wc.id) ? 0.75 : TUNE.washroom.passChance)) creature.goToDoor(wc, false);
    }
    if (dd > 4) state.passChecked = false;
    if (state.desperate && state.saw && !creature.busy()) { state.saw = false; creature.goToDoor(wc, true); }
    // time limit: 3-2-1 beeps, then you're pushed out (not while it's forcing the door — that fight finishes first)
    if (herNotes.timerUp) state.wcTimer += dt;                // "take your time": the clock runs backwards
    else if (!state.trans && !herNotes.holdTimer) {
      state.wcTimer = Math.max(0, state.wcTimer - dt);
      const sec = Math.ceil(state.wcTimer);
      if (sec <= 3 && sec >= 1 && sec < state.wcBeep) { state.wcBeep = sec; sfx.countdown(sec); }
      if (state.wcTimer <= 0 && !breakingIn()) { sfx.countdown(0); if (state.docOpen) closeDoc(); leaveWashroom(); }   // (whatever you were reading drops: you're out)
    }
    if (creature.state === 'force' && creature.wc === wc) {
      if (!state.memForce) { state.memForce = true; remember(); }
      if (creature.prevState !== 'force') state.unbraced = 0;
      if (!bracing) state.unbraced += dt;
      if (state.unbraced > TUNE.washroom.braceFail) catchPlayer('The door gave way.');
    }
  }
  creature.prevState = creature.state;
  try { herNotes.update(dt); if (level === 3) herNotes.updateBooth(dt); } catch (e) { console.error('her note failed', e); herNotes.abort(); }   // a note must never freeze the game

  // ---- interactions
  state.near = ''; state.nearWc = null; state.c2near = null; state.c3near = null;
  // the override only shows its prompt when you can actually see it: inside that washroom AND looking at it
  const lookingAtPanel = () => {
    const to = panelModel.position.clone().sub(camera.position).normalize();
    return camera.getWorldDirection(_v).dot(to) > 0.55;
  };
  if (level === 1 && state.hiding && !state.trans && !state.obj && panelSpot.wcId === state.hiding.id && lookingAtPanel()) state.near = 'panel';
  if (state.hiding && !state.trans && !state.docOpen && alfred.looking(camera, state.hiding)) state.near = 'alfred';   // only looking right at it
  if (state.hiding && !state.trans && !state.docOpen && herNotes.canPick()) state.near = 'herNote';   // no prompt: you just look down at it
  if (state.under) state.near = 'under';
  else if (state.holding) state.near = 'holding';
  else if (!state.hiding) {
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
      const n = level === 2 ? c2.near(p, camera.getWorldDirection(_v3)) : level === 3 && !state.pianoMode ? c3.near(p, camera.getWorldDirection(_v3)) : null;
      if (n) {
        const look = camera.getWorldDirection(_v2), facing = q => { _v3.set(q.x - p.x, 0, q.z - p.z).normalize(); return look.x * _v3.x + look.z * _v3.z; };
        if (!state.nearWc || (creature.state !== 'hunt' && facing(n.pos) > facing(state.nearWc.doorFace))) {   // being chased, the door wins
          state.near = level === 3 ? 'c3' : 'c2'; if (level === 3) state.c3near = n; else state.c2near = n; state.nearWc = null;
        }
      }
    }
  }
  const n2 = state.c2near;
  if (state.msgT > 0) state.msgT -= dt;
  if (state.msgT > 0 && !state.trans) say(state.msg);
  else if (state.trans) say('');
  else if (state.near === 'herNote') say('E — pick it up');
  else if (state.near === 'alfred') say('E — read the note');
  else if (state.panelMode || state.pianoMode) say('');
  else if (state.holding) say(state.layT != null ? '' : c3.noteTaken ? 'E — lay him down  ·  (moving lets go of him)' : 'E — take the note from his pocket');
  else if (state.under) say(tableCheckSay());
  else if (state.ease) say(`Easing it open quietly… ${'▮'.repeat(Math.round(state.ease.t / TUNE.c2.easeTime * 8)).padEnd(8, '▯')}  (let go = yank it open)`);
  else if (state.near === 'c3') say(c3Prompt(state.c3near));
  else if (false) say(`Easing it open quietly… ${'▮'.repeat(Math.round(state.ease.t / TUNE.c2.easeTime * 8)).padEnd(8, '▯')}  (let go = yank it open)`);
  else if (state.near === 'c2' && n2.kind === 'search') say(c2SearchSay(n2.s));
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
  else if (level === 3) say(c3Hint());
  else say(controlsHint());

  // ---- creature
  // what the creature believes: your live position only while it can see/hear you (or, after the override,
  // whenever you're out in the open). Otherwise it goes by where it last noticed you.
  const knows = !state.hiding && !state.under && (state.perceiveT < 1.5 || state.desperate);
  const hideP = knows ? p : (state.lastKnown || creature.pos);
  if (!state.devFreeze) creature.update(dt, {
    player: hideP, listener: p, zMin: Z_MIN() + 0.3, zMax: Z_MAX, doors: train.doors, esc: state.esc,
    huntSpeed: state.desperate ? TUNE.speed.sprint * TUNE.desperate.speedMult : 0,
    forceChance, lingerChance: TUNE.washroom.linger, onCatch: () => catchPlayer(), hiding: state.hiding,
    allFours: !!state.obj,                              // the door is green: she drops onto all fours
    ceilingChance: level === 1 && state.obj ? 0.5 : 0.2,
    speedMul: level === 3 ? 1.25 : 1, patrolAny: level === 3,
    hidingIn: state.hiding && !state.trans ? state.hiding : null,   // carriage 3 is cramped: she's quicker
    noCeiling: level === 3 ? z => c3.noCeiling(z) : null,   // the lounge's chandelier: she drops off the ceiling to pass it
    bridge: level === 3,                                // carriage 3: behind her is no longer safe
    aisleX: level === 3 ? (z, x) => c3.aisleX(z, x) : null,
    fixTarget: level === 3 ? v => c3.fixTarget(v) : null,   // she takes to the ceiling: 1 in 5 chases, 1 in 2 on the run for the green door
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
  const nd = state.noteDark || 0;                                          // one of her notes put your light out
  if (nd) ambient.intensity *= 1 - 0.92 * nd;
  scene.environmentIntensity = 0.12 * (1 - 0.85 * nd);
  sfx.update(dt, { attention: state.att, exhausted: state.exhausted, near: creature.state === 'outside' ? 99 : creatureDist(),
                   door: atMyDoor ? (creature.state === 'force' ? 2 : 1) : 0,
                   panelDist: state.obj || level !== 1 ? 99 : Math.hypot(p.x - panelModel.position.x, p.z - panelModel.position.z) });
}

/** The jump scares. Each: a short build (or none), the hit (shriek, flash, shaking view), a hard cut to black. */
function deathSequence(dt) {
  state.deathT += dt;
  const t = state.deathT, kind = state.scare;
  const fwd = new THREE.Vector3(-Math.sin(state.yaw0), 0, -Math.cos(state.yaw0));
  const turn = Math.atan2(Math.sin(state.yaw0 - (state.yawStart ?? state.yaw0)), Math.cos(state.yaw0 - (state.yawStart ?? state.yaw0)));
  let yaw = state.yaw0, pitch = 0, roll = 0;
  if (kind !== 'behind') yaw = state.yawStart + turn * smooth(seg(t, 0, 0.1));   // a snap of the head towards her
  if (kind === 'behind') {
    yaw = state.yawStart + turn * smooth(seg(t, 0.12, 0.3));
    creature.root.visible = t >= 0.2;                     // only there once you've turned
    if (t >= 0.28) scareHit();
  } else if (kind === 'piano') {                         // yanked backwards towards her, down onto the floor; she's over you
    const k = smooth(seg(t, 0, 0.42)), back = new THREE.Vector3(Math.sin(state.yaw0), 0, Math.cos(state.yaw0));   // from her, towards you... reversed below
    camera.position.copy(state.eye0).addScaledVector(fwd, 0.55 * k); camera.position.y = state.eye0.y + (0.32 - state.eye0.y) * k;
    pitch = 1.05 * k; roll = -0.3 * k;
    if (t >= 0.3) { const up = fwd.clone().multiplyScalar(Math.cos(1.05)).add(new THREE.Vector3(0, Math.sin(1.05), 0)); creature.placeFace(camera.position, up, 0.55, 0.05); }
    if (t >= 0.42) scareHit();
  } else if (kind === 'table') {                         // the cloth lifts at the end she's at... and she comes in under it, at you
    const k = smooth(seg(t, 0.12, 0.36));                                // she rushes in under the cloth, straight at your face
    creature.placeFace(camera.position, fwd, Math.max(0.28, (state.herDist - 0.3) * (1 - k) + 0.28 * k), -0.1);
    pitch = -0.02; if (t >= 0.36) { scareHit(); camera.position.x += (Math.random() - 0.5) * 0.03; camera.position.y += (Math.random() - 0.5) * 0.02; }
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
  const shake = h >= 0 && h < 1.7 ? 0.05 * (1 - h / 1.9) : 0;
  camera.rotation.set(pitch + (Math.random() - 0.5) * shake, yaw + (Math.random() - 0.5) * shake, roll + (Math.random() - 0.5) * shake * 1.5, 'YXZ');
  $('#scareFlash').style.opacity = h >= 0 ? Math.max(0, 1 - h / 0.12) : 0;
  $('#redfilter').style.opacity = 0;                      // (black and white now, no red wash)
  creature.update(dt, {});
  if (kind === 'neck' && state.neckS) creature.setNeck(state.neckS);    // the animation must not undo the stretch
  if (h >= 1.5 && !state.scareCut) {                     // hold on her, drained of colour... then everything fades to black
    state.scareCut = true;
    const f = $('#fade'); f.style.transition = 'opacity 1.3s ease-in'; f.style.opacity = 1;
  }
  if (h >= 2.9 && creature.root.visible) creature.root.visible = false;
  if (h >= 3.4 && !state.over) {                         // a moment of black and silence, then GAME OVER fades in on the black
    renderer.domElement.style.filter = '';
    showGameOver();
    const f = $('#fade'); setTimeout(() => { f.style.transition = 'none'; f.style.opacity = 0; setTimeout(() => { f.style.transition = ''; }, 50); }, 60);
  }
}

// -------------------------------------------------------------------- HUD
const STAGE_COL = { calm: '#46dd83', uneasy: '#f3cb4d', stalked: '#ff8a3a', hunted: '#ff3b3b' };
function hud(t) {
  // carriage 2, crouched off the aisle: the objective line becomes a plain warning about the risk
  const obj = $('#objective'), covered = (level === 2 || level === 3) && !state.hiding && !state.desperate && ((state.sneaking && Math.abs(camera.position.x) > 0.5) || state.under);
  if (covered) {
    const where = state.under ? 'table' : level === 3 ? c3.coverAt(camera.position) : c2.coverAt(camera.position);
    const note = where === 'table' ? 'UNDER THE TABLE<div class="small">She can\'t see you. The longer she stays in this car, the likelier she looks underneath.</div>'
               : where === 'booth' ? 'HIDING IN A BOOTH<div class="small">She sometimes checks booths, but she could get you. A washroom is safer.</div>'
               : where === 'bar' ? 'BEHIND THE BAR<div class="small">She sometimes checks behind it, but she could get you. A washroom is safer.</div>'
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
  const showC2 = (level === 2 && !c2.solved && state.breach <= 0) || (level === 1 && !state.obj) || (level === 3 && !c3.pulled && state.breach <= 0);
  $('#c2timer').classList.toggle('hidden', !showC2);
  if (showC2) {
    const T = Math.ceil(level === 1 ? state.c1time : level === 3 ? (c3.solved ? state.c3lever : state.c3time) : state.c2time), m = Math.floor(T / 60), sec = String(T % 60).padStart(2, '0');
    const out = level === 2 ? state.critical : T <= 0;
    const label = level === 3 ? (c3.solved ? 'FIND THE LEVER' : 'THE TUNE') : `CARRIAGE ${level}`;
    $('#c2timer').innerHTML = out ? `<span>${label}</span>${level === 2 ? 'CRITICAL' : 'OUT OF TIME'}` : `<span>${label} — REMAINING</span>${m}:${sec}`;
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


// ====================================================================== carriage 3: the lounge
// ---- carriage 3: the lounge rearranges itself when you're not looking; and, rarely, Hale at the piano
const alfred = new Alfred(scene);   // a yellow note from a passenger before you: one washroom per carriage
const haunt = new Haunt({
  camera, get c3() { return c3; }, haleBody: () => haleBody,
  lastWc: () => state.hiding || state.lastWc || null,
  holding: () => !!state.holding || !!state.cutscene,
  pianoBusy: () => state.pianoMode || !!c3.haleAway || herNotes.active,
  herBusy: () => herNotes.active || herNotes.watching || creature.state === 'hunt',
  keyMoving: k => state.keyAnim?.[k] > 0,
  paused: () => !state.playing || state.over || state.dying || !!state.cutscene || level !== 3,
  late: () => c3.solved || c3.progress >= 6 || state.c3time < 480,
  slip: () => sfx.piano(0, 0.25, -0.4, -30),
  haleMoved: away => {                                      // his spot on the floor is free while he's at the piano
    c3.haleAway = away;
    const C = c3.extraColliders.find(c => c.hale);
    if (C) { if (away) { C.was = { ...C }; C.minX = C.maxX = 99; } else if (C.was) { C.minX = C.was.minX; C.maxX = C.was.maxX; } }
  },
});

const c3World = { scene, train, creature, sfx, c3, playerCam: camera, piano: (k, v) => sfx.piano(k, v), others: [],
                  doorZ: () => train.frontDoor()?.pos.z ?? -36.75, hideDoor: h => { redGlow.visible = !h; redHidden = h; } };
const liftScene = new LiftScene(c3World), flipScene = new FlipScene(c3World), songScene = new SongScene(c3World), leverReveal = new LeverReveal(c3World), decoupleScene = new DecoupleScene(c3World);

function c3Objective() {
  const f = c3.found, o = $('#objective');
  let h;
  if (c3.pulled) h = 'THE COUPLING IS GIVING WAY — SHE KNOWS WHERE YOU ARE<div class="small">She\'s coming for you, whatever you do. Run for the green door at the front · hiding only buys you time</div>';
  else if (c3.solved) h = 'FIND THE LEVER<div class="small">Listen for its hum — there\'s no light. Stand still to hear it. Q to pull it.</div>';
  else if (!c3.allNotes()) {                             // (the suitcase only tells you where the music box is: not needed once you have all 10)
    // the four things, found in any order: say how many, and what's still out there (and what you can already play)
    // kept short: the details (where each one is, which notes) are on the TAB checklist
    const skipCase = f.box && !f.case, total = skipCase ? 3 : 4;   // found the box without the suitcase: it isn't needed
    const n = [f.note, f.case, f.box, f.book].filter(Boolean).length, left = [];
    if (!f.note) left.push(['who was playing the piano', 'the middle car']);
    if (!f.case && !skipCase) left.push([f.note ? "Hale's suitcase" : 'a suitcase', 'a seat, a table or a luggage rack']);
    if (!f.box) left.push(['the music box', f.case ? c3.musicWhere() : null]);
    if (!f.book) left.push(['the songbook', 'the library, front car']);
    const known = c3.knownTune(), run = known.indexOf('?') < 0 ? 10 : known.indexOf('?');
    const play = run > c3.progress ? ` · Play notes 1–${run}` : '';
    const what = left.length === 1 ? `Find ${left[0][0]}${left[0][1] ? ` (${left[0][1]})` : ''}` : `Find: ${left.map(l => l[0]).join(', ')}`;
    h = `THE TUNE · ${n}/${total} found<div class="small">${what}${play} · TAB: checklist</div>`;
  }
  else h = `PLAY THE TUNE<div class="small">${c3.progress}/10 notes · every note brings her, faster each time · TAB: the tune</div>`;
  if (state.coverNote) state.objBackup = h; else o.innerHTML = h;
}
function c3Hint() {
  const f = c3.found;
  if (c3.pulled) return 'RUN — the green door at the front!';
  if (c3.solved) return 'Listen for the lever\'s hum · Q to pull it';
  if (!f.note) return 'Who was playing the piano? · TAB: Hale\'s pages';
  if (!f.case && !f.box) return "Find Hale's suitcase: a seat, a table or a luggage rack · TAB: Hale's pages";
  return 'Every note brings her: play, listen for her, run · TAB: the tune';
}
function c3Prompt(n) {
  const f = c3.found;
  switch (n.kind) {
    case 'hale': return !c3.flipped ? 'E — turn him over' : 'Charles Hale · E — read his note again';
    case 'case': return f.case ? "E — read Hale's pages again" : "Hale's suitcase · E — open it (the latches are loud)";
    case 'box': return f.box ? 'E — wind the music box again' : 'A music box · E — open it';
    case 'book': return f.book ? 'E — read the songbook again' : 'A songbook, one page folded down · E — read it';
    case 'piano': return !f.note ? "The piano · the first notes are on Hale's body" : c3.lock > 0 ? `She heard it. Hide first — ${Math.ceil(c3.lock)} s` : 'E — sit at the piano';
    case 'drawer': {
      const mine = c3.drawers.filter(d => d.desk === n.s.desk), done = mine.filter(d => d.read).length;
      const tally = `(${done}/${mine.length} of this desk read)`;
      if (n.s.opened) return state.flash ? `E — look again ${tally}` : `Too dark to read — F for your flashlight ${tally}`;
      return `${n.s.label} ${tally} · hold E — ease it open quietly (tap = yank it, loud)`;
    }
    case 'painting': return state.flash ? 'E — look at the painting' : 'A painting · too dark to make out — F for your flashlight';
    case 'table': return 'E — crawl under the table';
    case 'lever': return !c3.solved ? "A lever on the wall. It won't move. Not yet." : c3.pulled ? '' : 'Q — PULL THE UNCOUPLING LEVER';
  }
  return '';
}
/** She's going to look under the table: first she stops and turns to it (3 s), then walks to the end nearer her. */
function startTableCheck() {
  const T = c3.table, e = Math.sign(creature.pos.z - T.z) || 1;            // the end nearer her
  state.tableCheck = { e, wait: 3.0 };
  creature.state = 'wander'; creature.target = null;
}
function tableCheckSay() {
  if (state.tableCheck) return "SHE'S COMING TO LOOK UNDER THE TABLE · E — crawl out the far end";
  return 'Under the table · E — crawl out (the way you are facing)';
}
function c3Noise(amount) {
  const prox = THREE.MathUtils.clamp(1.7 - creatureDist() / 22, 0.35, 1.7);
  if (creature.state !== 'outside') state.att = Math.min(99, state.att + amount * prox * state.esc);
  if (prox > 0.9) { state.lastNoiseZ = camera.position.z; state.lastKnown = camera.position.clone(); state.perceiveT = 0; }
}
function showHand(title, html) {
  state.docOpen = true;
  const d = $('#doc'); d.classList.add('hand');
  d.innerHTML = `<h3>${title}</h3><div class="hw"></div><div class="small">E — put it away · TAB — Hale's pages</div>`;
  d.querySelector('.hw').innerHTML = html.replace(/\n/g, '<br/>');
  d.classList.remove('hidden');
}
function c3Interact(n) {
  if (!n) return;
  const f = c3.found;
  if (n.kind === 'hale') {
    if (c3.flipped) {                                            // already turned over: (take and) read the note in his pocket
      if (!f.note) { f.note = true; c3.noteTaken = true; if (haleBody?.note) haleBody.note.visible = false; c3.haleNote.visible = false; sfx.paper(); c3Objective(); }
      showHand("Hale's note", c3.pocketNote()); readFreeze([["Hale's note"]], 'NOTE'); return;
    }
    if (haleBody) return playSwitchCutscene(startHolding, liftScene, '', 'ltSeenLift');   // kneel, turn him over, sit him up
    return playSwitchCutscene(() => {
      c3.noteTaken = true; c3.haleNote.visible = false; f.note = true;
      showHand("A note in his shirt pocket", c3.pocketNote()); readFreeze([["Hale's note"]], 'NOTE'); c3Objective();
    }, flipScene, '', 'ltSeenFlip');
  }
  if (n.kind === 'case') {
    if (!f.case) {
      f.case = true; if (c3.caseLid) c3.caseLid.rotation.z = 1.5;
      sfx.click(); sfx.click(); sfx.burst({ freq: 1800, q: 5, type: 'bandpass', gain: 0.6, dur: 0.06 }); sfx.burst({ freq: 1600, q: 5, type: 'bandpass', gain: 0.6, dur: 0.06, delay: 0.18 });
      c3Noise(18); c3Objective();
      if (creature.state !== 'outside' && creature.state !== 'hunt') {    // the latches crack loud: she comes to look, quickly
        const spot = camera.position.clone().setY(0);
        if (!creature.searchAt(spot, true)) { state.lastNoiseZ = spot.z; state.lastKnown = spot; state.perceiveT = 0; }
        state.att = Math.max(state.att, 60);
        note('The latches cracked loud. She heard it.');
      }
    }
    const pages = c3.casePages();
    showPages("HALE'S SUITCASE", pages);
    readFreeze(pages);
    return;
  }
  if (n.kind === 'box') {
    if (c3.musicLid) c3.musicLid.rotation.z = 1.2;
    sfx.musicBox([5, 4]); c3Noise(4);
    {                                                                    // the tune carries the whole carriage: she comes (walking) to look, and sees it through
      const spot = camera.position.clone().setY(0);
      if (creature.state === 'search' && creature.search) { creature.search.spot.copy(spot); creature.search.phase = 'go'; creature.search.t = 0; }
      else if (creature.state === 'outside' || creature.busy()) state.pianoPending = { spot, jog: false };   // as soon as she can
      else if (creature.state !== 'hunt') {
        if (['investigate', 'stalk'].includes(creature.state)) { creature.state = 'wander'; creature.target = null; }
        if (!creature.searchAt(spot, false)) { state.att = Math.max(state.att, 45); state.lastNoiseZ = spot.z; state.lastKnown = spot; state.perceiveT = 0; }
      }
      state.att = Math.max(state.att, 30);
      note('The tune carries. She heard it.');
    }
    if (!f.box) { f.box = true; c3Objective(); }
    return showHand('The music box', c3.musicBoxText());
  }
  if (n.kind === 'book') { if (!f.book) { f.book = true; c3Objective(); } sfx.click(); return showHand('The songbook', c3.songbookText()); }
  if (n.kind === 'piano') {
    if (!f.note) return note("You don't know the first notes yet. Hale had them on him: turn him over (find his body in the lounge).");
    if (c3.lock > 0) return note('Not now. She heard that. Hide until she\'s gone.');
    return openPiano();
  }
  if (n.kind === 'drawer') {
    if (!n.s.opened) { state.ease = { s: n.s, t: 0, c3: true }; return; }   // hold E = ease it open quietly, tap = yank it
    return readC3Drawer(n.s);
  }
  if (n.kind === 'painting') {
    if (!state.flash) return note('Too dark to make it out — press F for your flashlight');
    const P = n.P, T = { lounge: ['The Lounge Car', 'Oil on canvas. This lounge, painted from the door you came in by: the piano, the long table, the chandelier. There is nobody in it.'],
      fruit: ['Still life', 'A bowl of fruit. Some of it has started to go.'], sea: ['A storm at sea', 'A small boat, far from shore, heading into it.'],
      sea2: ['Calm water', 'The same small boat, the sea flat and grey. No one on board.'], founder: ['The Founder', 'A stern old man in a railway company uniform. NORTHLINE in brass along the frame.'],
      farm: ['Country scene', 'A farmhouse, three cows, a field in daylight.'], portrait2: ['Portrait of a lady', 'Dark hair, a lavender dress. The varnish has gone dark over her face.'] }[P.kind];
    return showDoc(T[0], T[1]);
  }
  if (n.kind === 'table') return enterTable(n.end);
  if (n.kind === 'lever') { if (!c3.solved) note("It won't move. Not yet."); }
}
function showPages(title, pages) {
  state.docOpen = true;
  const d = $('#doc'); d.classList.add('hand');
  d.innerHTML = `<h3>${title}</h3><div class="pages">${pages.map(([h, t]) => `<div class="pg"><b>${h}</b><div class="hw">${t.replace(/\n/g, '<br/>')}</div></div>`).join('')}</div><div class="small">E — put it away · TAB — Hale's pages</div>`;
  d.classList.remove('hidden');
}
function toggleJournal() {
  const nb = $('#notebook');
  if (!nb.classList.contains('hidden')) return nb.classList.add('hidden');
  const f = c3.found, cards = [];
  const tune = c3.knownTune().map((n, i) => `<span class="${i < c3.progress ? 'done' : ''}">${n}</span>`).join(' ');
  // the checklist: each thing still to find is a line to tick off; once found, its pages take its place
  const todo = (what, where) => cards.push(['☐ ' + what, where, 'todo']);
  if (f.note) cards.push(["Hale's note", c3.pocketNote()]); else todo('Who was playing the piano?', 'Someone was here before you. Start in the Lounge, the middle car. (Notes 1–6.)');
  if (f.case) for (const pg of c3.casePages()) cards.push(pg); else if (!f.box) todo(f.note ? "Hale's suitcase" : 'A suitcase someone left', 'On a seat, a table or a luggage rack. Its pages say where the music box is.');
  if (f.box) cards.push(['The music box', c3.musicBoxText()]); else todo('The music box', (f.case ? `It's ${c3.musicWhere()}.` : 'Somewhere in the carriage: the suitcase tells you where.') + ' (Notes 7–8.)');
  if (f.book) cards.push(['The songbook', c3.songbookText()]); else todo('The songbook', 'In a writing-desk drawer in the library, the front car. (Notes 9–10.)');
  if (alfred.seen) cards.push(['A yellow note (washroom door)', alfred.text()]);
  nb.innerHTML = `<h3>HALE'S PAGES</h3><div class="tune">THE TUNE &nbsp; ${tune} <i>(${c3.progress}/10 played)</i></div>` +
    (cards.length ? '<div class="cards hand">' + cards.map(([h, t, k]) => `<div class="pg${k ? ' ' + k : ''}"><b>${h}</b><div class="hw">${t.replace(/\n/g, '<br/>')}</div></div>`).join('') + '</div>'
                  : '<p>Nothing yet. Somebody was playing the piano in the Lounge, the middle car.</p>') + '<div class="small">TAB — close</div>';
  nb.classList.remove('hidden');
}

// ---- the piano
function openPiano() {
  state.unknownSaid = false;
  state.pianoMode = true; state.pianoSel = state.pianoSel ?? 2;
  camera.position.set(-0.2, TUNE.eye - 0.25, c3.pianoPos.z); state.yaw = Math.PI / 2; state.pitch = -0.35;
  drawPiano(); $('#pianoUI').classList.remove('hidden');
}
function closePiano() { state.pianoMode = false; $('#pianoUI').classList.add('hidden'); state.pitch = 0; }
function pianoKey(code) {
  if (['ArrowLeft', 'KeyA', 'Digit1'].includes(code)) { state.pianoSel = Math.max(0, state.pianoSel - 1); drawPiano(); return true; }
  if (['ArrowRight', 'KeyD', 'Digit3'].includes(code)) { state.pianoSel = Math.min(12, state.pianoSel + 1); drawPiano(); return true; }
  if (['Space', 'Enter', 'KeyQ', 'Digit2'].includes(code)) { playKey(state.pianoSel); return true; }
  const n = { KeyZ: 0, KeyS: 1, KeyX: 2 }[code];
  return n !== undefined && false;
}
function drawPiano() {
  const sel = state.pianoSel, known = c3.knownTune();
  const whites = [0, 2, 4, 5, 7, 9, 11, 12];
  let keysH = '<div class="kb">';
  whites.forEach((k, i) => { keysH += `<div class="w${k === sel ? ' sel' : ''}" style="left:${i * 46}px">${KEYS[k]}</div>`; });
  BLACK.forEach(k => { const wi = whites.indexOf(k - 1); keysH += `<div class="b${k === sel ? ' sel' : ''}" style="left:${wi * 46 + 31}px">${KEYS[k]}</div>`; });
  keysH += '</div>';
  const tune = known.map((n, i) => `<span class="${i < c3.progress ? 'done' : i === c3.progress ? 'next' : ''}">${n}</span>${i % 2 ? '<b>|</b>' : ''}`).join('');
  $('#pianoUI').innerHTML = `<h3>THE PIANO</h3>${keysH}<div class="tune">${tune}</div>` +
    `<div class="small">${padMode ? '<b>D-pad ← →</b> choose a key · <b>Ⓧ</b> play it · <b>Ⓑ</b> step away' : '<b>← →</b> or <b>A D</b> choose a key · <b>SPACE</b> play it · <b>E</b> step away'} · every note brings her: the more in a row, the faster · if she reaches you here, it's over</div>`;
}
function playKey(k) {
  if (c3.solved) return;
  state.keyAnim = state.keyAnim || {}; state.keyAnim[k] = 0.22;
  const want = MEL[c3.progress];
  // every note carries: the more you play in a row, the faster she comes. Wrong notes are louder (and cost you 2 notes).
  const now = clock.elapsedTime;
  if (now - (state.pianoLastT ?? -99) > 7) state.pianoStreak = 0;
  (state.c3played = state.c3played || []).push({ k, wrong: k !== want });
  // you can only play the tune as far as you know it: Hale's note 1–6, the music box 7–8, the songbook 9–10.
  // past that, any key is just a note (loud, she hears it) and the tune doesn't move on, even if you remember it.
  const f = c3.found, known = !f.note ? 0 : !f.box ? 6 : !f.book ? 8 : 10;
  if (c3.progress >= known) {
    sfx.piano(k, 0.8);
    state.pianoStreak = (state.pianoStreak || 0) + 1;
    if (!state.unknownSaid) { state.unknownSaid = true; note(known === 6 ? "You don't know what comes after note 6. The music box has the next two." : "You don't know the last two notes. They're in the songbook."); }
    pianoHeard(state.pianoStreak);
    if (state.pianoMode) drawPiano();
    return;
  }
  state.pianoLastT = now;
  // (for her notes: where you keep breaking off to hide, and the notes you get wrong)
  if (k === want) {
    if (c3.progress > 0 && now - (state.c3okT ?? now) > 6) { const B = state.c3breaks ||= {}; B[c3.progress] = (B[c3.progress] || 0) + 1; }
    state.c3okT = now;
  } else (state.c3wrong ||= []).push({ idx: c3.progress, got: k, want });
  if (k === want) {
    sfx.piano(k, 0.8);
    c3.progress++;
    state.pianoStreak = (state.pianoStreak || 0) + 1;
  } else {
    sfx.sourNote(k);
    const lost = Math.min(2, c3.progress);
    c3.progress -= lost;
    state.pianoStreak = (state.pianoStreak || 0) + 2;
    note(`A wrong note — loud.${lost ? ' Back to note ' + (c3.progress + 1) + '.' : ''}`);
  }
  pianoHeard(state.pianoStreak);
  c3Objective();
  if (c3.progress >= 10) return tuneDone();
  if (state.pianoMode) drawPiano();
}
/** She hears the piano: the first notes bring her to look (walking, then jogging); keep going and she charges. */
function pianoHeard(streak) {
  const spot = new THREE.Vector3(-0.2, 0, c3.pianoPos.z);
  c3Noise(TUNE.c3.noteNoise);
  if (creature.state === 'hunt') return;
  if (creature.state === 'outside' || creature.busy()) {          // she isn't in yet (or is busy): she comes to the piano as soon as she can
    if (state.pianoPending || Math.random() < (streak >= 2 ? 0.85 : 0.7)) state.pianoPending = { spot, jog: streak >= 2 || !!state.pianoPending?.jog };
    if (streak < 4) return;
  }
  if (streak >= 4) {                                            // too much: she knows exactly where you are
    state.att = 100; state.lastKnown = camera.position.clone(); state.lastNoiseZ = camera.position.z; state.perceiveT = 0;
    if (!creature.busy()) creature.notice(0.3);
    return;
  }
  const jog = streak >= 2;
  if (creature.state === 'search' && creature.search) {        // already coming: straight to the piano, and faster
    creature.search.spot.copy(spot); creature.search.phase = 'go'; creature.search.jog = creature.search.jog || jog; creature.search.t = 0;
  } else if (Math.random() > (jog ? 0.85 : 0.7)) {
    state.att = Math.max(state.att, 20 + 10 * streak);            // this time she doesn't come (not every time: you can't count on it either way)
  } else {
    // she commits to it: a real search of the piano (not just following your attention, which drains away while you hide)
    if (['investigate', 'stalk'].includes(creature.state)) { creature.state = 'wander'; creature.target = null; }
    if (!creature.searchAt(spot, jog)) { state.att = Math.max(state.att, 40 + 10 * streak); state.lastNoiseZ = spot.z; state.lastKnown = spot.clone(); state.perceiveT = 0; }
  }
  state.att = Math.max(state.att, 25 + 12 * streak);
}
function tuneDone() {
  c3.solved = true; closePiano();
  state.c3lever = TUNE.c3.leverTime;
  playSwitchCutscene(() => {
    playSwitchCutscene(() => {                         // she knows something has changed: she prowls harder
      state.esc += 0.15;
      if (!creature.searchAt(new THREE.Vector3(-0.2, 0, c3.pianoPos.z), true)) state.att = Math.max(state.att, 45);
      c3Objective(); note('Listen. Somewhere, the lever is humming.');
    }, leverReveal, '', 'ltSeenLeverC3');
  }, songScene, '', 'ltSeenSong');
}
function pullC3Lever() {
  if (!c3.solved) return note("It won't move. Not yet.");
  if (c3.pulled) return;
  c3.pulled = true; state.leverAnim = 0;
  sfx.lever(); sfx.clank(); sfx.leverHum(0);
  state.obj = 1; state.desperate = true; state.att = 100;
  state.lastNoiseZ = camera.position.z; state.lastKnown = camera.position.clone(); state.perceiveT = 0;
  setExitDoor(true); train.flare?.(0.6); state.shake2 = 1.2;
  creature.stun(1.4);
  if (!sfx.scream(true, 1, panOf(creature.pos), 0.45)) sfx.growl(Math.min(creatureDist(), 18), panOf(creature.pos));   // she screams: she knows
  c3Objective();
  const al = $('#alert'); al.innerHTML = 'SHE KNOWS WHERE YOU ARE<div class="small">She\'ll chase you no matter what. Get to the green door.</div>';   // (like carriage 1's override)
  al.classList.remove('show'); void al.offsetWidth; al.classList.add('show');
}
function chandelierDrop() {
  if (!c3.dropChandelier()) return;
  const at = c3.chandPos, p = panOf(at);
  sfx.scream(true, 1.15, panOf(creature.root.position));                       // she screams, and it comes down
  sfx.burst({ freq: 900, q: 6, type: 'bandpass', gain: 0.4, dur: 0.25 });        // the chain snapping
  c3.onImpact = () => {
    sfx.clank(); sfx.burst({ freq: 60, gain: 2.0, dur: 0.8 }); sfx.burst({ freq: 3200, q: 0.8, type: 'bandpass', gain: 0.9, dur: 0.6 });
    for (let i = 0; i < 6; i++) setTimeout(() => sfx.bulbBurst(p + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.5), i * 70 + Math.random() * 60);
    state.shake2 = Math.max(state.shake2 || 0, 0.9); if (padMode) pad.rumble(500, 0.9, 0.9);
    if (Math.abs(creature.root.position.z - at.z) < 3.2) creature.stun(1.1);      // she has to get round it
    for (const L of train.lamps) if (Math.abs(L.pos.z - at.z) < 4 && L.mode === 'on') { L.mode = 'faulty'; (c3.dropLamps ||= []).push(L); }
  };
}
function playDecouple() {
  closeDoc(); $('#notebook').classList.add('hidden');
  creature.state = 'lunge';
  playSwitchCutscene(() => endOfDemo(), decoupleScene, '', 'ltSeenDecouple');
}


// ---- holding Hale up after the lift: look around, take the note, lay him down (or just move: you let go)
function startHolding() {
  state.holding = true; state.layT = null;
  const d = camera.getWorldDirection(_v);
  state.yaw = Math.atan2(-d.x, -d.z); state.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)); state.holdY = camera.position.y;
  for (const k in keys) keys[k] = false;
  if (!c3.noteTaken) holdInteract();                    // sat up: you take the note from his pocket and read it straight away
}
function holdInteract() {
  if (state.layT != null) return;
  if (!c3.noteTaken) {
    c3.noteTaken = true; c3.found.note = true; c3.flipped = true; haleBody.note.visible = false; c3.haleNote.visible = false;
    sfx.paper();
    showHand('A note in his shirt pocket', c3.pocketNote()); readFreeze([["Hale's note"]], 'NOTE'); c3Objective();
    return;
  }
  layDown();
}
/** Step out of anything you've ended up inside (e.g. standing up after kneeling over Hale): the nearest free spot. */
function unstick() {
  const p = camera.position;
  p.y = TUNE.eye;
  if (!train.blocked(p.x, p.z, TUNE.radius)) return;
  for (let r = 0.1; r < 2.5; r += 0.1) for (let a = 0; a < 16; a++) {
    const x = THREE.MathUtils.clamp(p.x + r * Math.cos(a * Math.PI / 8), -X_LIM, X_LIM), z = p.z + r * Math.sin(a * Math.PI / 8);
    if (!train.blocked(x, z, TUNE.radius)) { p.x = x; p.z = z; return; }
  }
}
function layDown() { state.layT = 0; c3.flipped = true; sfx.cloth(0.8); }
function updateHolding(dt, t) {
  if (!haleBody) return;
  const H = haleBody;
  if (state.layT != null) {                                         // easing him back down onto the floor
    state.layT = Math.min(1, state.layT + dt / 0.9);
    H.setPose(0, 1 - state.layT);
    if (state.layT >= 1) {
      state.holding = false; state.layT = null; for (const a of H.arms) a.visible = false; H.update(dt);
      unstick(); return;                                            // you were kneeling over him: stand up clear of him
    }
  }
  H.update(dt);
  camera.updateMatrixWorld();
  H.setArms(camera, H.handTargets(camera, 'sit'), state.layT != null ? 1 - state.layT : 1, t);
}

// ---- under the dining table
function enterTable(end) {
  const T = c3.table;
  // (if she's already on her way to look, she still comes: crawling back in now is a gamble)
  // down on your knees at the end of the table, onto your hands, lift the cloth, and crawl in
  const yawIn = end > 0 ? 0 : Math.PI;
  state.tableAnim = { type: 'in', t: 0, end, from: camera.position.clone(), yaw0: state.yaw, pitch0: state.pitch, yaw1: yawIn,
    // (already crouched: you don't bob back up first)
    kneel: new THREE.Vector3(0, Math.min(0.78, camera.position.y), T.z + end * (T.hz + 0.42)), hands: new THREE.Vector3(0, 0.46, T.z + end * (T.hz + 0.22)),
    inside: new THREE.Vector3(0, 0.3, T.z + end * (T.hz - 0.3)),
    grab: creature.state === 'hunt' && creatureDist() < (state.desperate ? 3.0 : 2.4) };   // she's right on you: you don't make it under
}
function leaveTable() {
  const T = c3.table, p = camera.position;
  const f = -Math.cos(state.yaw);                         // the end you're facing (forward z)
  let end = Math.abs(f) > 0.3 ? Math.sign(f) : Math.sign(p.z - T.z) || 1;
  if (state.tableCheck) end = -state.tableCheck.e;                       // she's coming to one end: you go out the other
  state.under = null;   // (if she was coming to look, she still comes: she finds nothing and wanders off)
  if (state.memCheck?.key === 'table') state.memCheck = null;
  haunt.cameOut();
  // crawl out from under the cloth, then get up off your knees
  state.tableAnim = { type: 'out', t: 0, end, from: camera.position.clone(), yaw0: state.yaw, pitch0: state.pitch, yaw1: end > 0 ? Math.PI : 0,
    edge: new THREE.Vector3(p.x * 0.5, 0.36, T.z + end * (T.hz + 0.2)), kneel: new THREE.Vector3(0, 0.8, T.z + end * (T.hz + 0.4)),
    stand: new THREE.Vector3(0, keys.KeyC ? TUNE.eye - 1.1 : TUNE.eye, T.z + end * (T.hz + 0.45)) };   // holding crouch: you come out low   // (held keys stay held: you can sprint straight off)
  c3Noise(4);
}
/** The table animations (like the washroom door): about a second and a half, then you're under (or out). */
function updateTableAnim(dt) {
  const A = state.tableAnim; A.t += dt;
  const t = A.t, s = k => k * k * (3 - 2 * k);
  if (A.type === 'in') {
    const a = s(seg(t, 0, 0.5)), b = s(seg(t, 0.5, 0.85)), c = s(seg(t, 0.85, 1.55));
    camera.position.copy(A.from).lerp(A.kneel, a).lerp(A.hands, b).lerp(A.inside, c);
    camera.position.y += Math.sin(seg(t, 0.85, 1.55) * Math.PI * 3) * 0.02 * (1 - c);      // a shuffle on your hands
    state.yaw = lerpAngle(A.yaw0, A.yaw1, s(seg(t, 0, 0.45)));
    state.pitch = A.pitch0 + (-0.45 - A.pitch0) * a + (0.2) * b + (0.17) * c;             // look down at the cloth, then ahead under it
    state.roll = 0.05 * Math.sin(Math.PI * seg(t, 0.35, 0.9));
    if (!A.k1 && t > 0.45) { A.k1 = true; sfx.burst({ freq: 110, gain: 0.35, dur: 0.18 }); }   // knees on the floor
    if (!A.k2 && t > 0.8) { A.k2 = true; sfx.burst({ freq: 160, gain: 0.2, dur: 0.12 }); sfx.cloth(0.6); }   // hands down, the cloth lifts
    if (A.grab && t > 0.5) { state.tableAnim = null; state.roll = 0; return catchPlayer('She caught you before you got under the table.'); }
    if (t >= 1.55) { state.tableAnim = null; state.roll = 0; state.under = { end: A.end }; state.underT = 0; state.pitch = -0.08; }
  } else {
    const a = s(seg(t, 0, 0.55)), b = s(seg(t, 0.55, 0.85)), c = s(seg(t, 0.85, 1.45));
    camera.position.copy(A.from).lerp(A.edge, a).lerp(A.kneel, b).lerp(A.stand, c);
    state.yaw = lerpAngle(A.yaw0, A.yaw1, s(seg(t, 0.5, 1.2)));
    state.pitch = A.pitch0 * (1 - c);
    if (!A.k1 && t > 0.1) { A.k1 = true; sfx.cloth(0.6); }
    if (!A.k2 && t > 0.9) { A.k2 = true; sfx.burst({ freq: 120, gain: 0.25, dur: 0.15 }); }
    if (t >= 1.45) { state.tableAnim = null; state.roll = 0; if (keys.KeyC) state.crouch = level === 3 ? 1.1 : 0.35; }   // (still holding crouch: stay low)
  }
}

// ---- carriage 3: she checks the places she found you before
function updateMemory(dt, p) {
  const free = () => creature.state !== 'outside' && !creature.busy() && creature.state !== 'hunt' && !herNotes.active && !herNotes.watching && !state.tableCheck && !state.cutscene;
  // found you in cover (a booth, behind the bar, under the table): that's a place she'll remember
  if (creature.state === 'notice' && state.memPrev !== 'notice') { const k = hideKey(); if (k && !k.startsWith('wc')) remember(k); }
  state.memPrev = creature.state;
  // you've gone back to a place she remembers: she comes to look, soon
  if (!state.memCheck && !state.hiding && (state.under || state.sneaking)) {
    const k = hideKey(), m = remembers(k);
    if (m && state.memKey !== k) { state.memKey = k; if (Math.random() < Math.min(0.9, 0.5 + 0.2 * m)) state.memCheck = { key: k, t: 3 + Math.random() * 5 }; }
  }
  if (!state.under && !state.sneaking) state.memKey = null;
  const M = state.memCheck;
  if (M && (M.t -= dt) <= 0) {
    if (hideKey() !== M.key) state.memCheck = null;                          // you've moved on
    else if (free()) {
      state.memCheck = null;
      if (M.wc) { creature.goToDoor(M.wc, false); if (M.sus) creature.suspicious = true; }
      else if (M.key === 'table') {
        startTableCheck();
      } else { creature.state = 'wander'; creature.target = new THREE.Vector3(Math.sign(p.x) * 0.95, 0, p.z); creature.pace = 1; creature.pause = 0; }
    } else M.t = 1;                                                       // busy: as soon as she can
  }
  // and now and then, on her own, she goes back to one of them (knocking at an empty washroom, looking into a bay)
  if (herMemory.size && (state.memPatrolT -= dt) <= 0) {
    state.memPatrolT = 45 + Math.random() * 35;
    if (free() && creature.state === 'wander') {
      const all = [...herMemory.values()], m = all[Math.floor(Math.random() * all.length)];
      if (m.wc) creature.goToDoor(m.wc, false);
      else if (m.key === 'table') { const T = c3.table, e = Math.sign(creature.pos.z - T.z) || 1; creature.target = new THREE.Vector3(0, 0, T.z + e * (T.hz + 0.5)); creature.pace = 1; creature.pause = 0; }
      else if (m.pos) { creature.target = m.pos.clone(); creature.pace = 1; creature.pause = 0; }
    }
  }
}

// ---- carriages 2 and 3: she cries (the Mourner). Never while wandering: at your washroom door, when she's lost you,
// and over Hale's body. Rarer in carriage 2. (The crying is a real recording; a different sob each time.)
// You never see her cry. She only sobs where you can't see her (you're in a washroom, round a corner, far off);
// and if you look at her while she's crying, she stops. At once. (She knows you're there.)
const _sf = new THREE.Frustum(), _sm = new THREE.Matrix4(), _ss = new THREE.Sphere(), _sh = new THREE.Vector3();
function herSeen(d) {
  if (state.hiding || !creature.root.visible || creature.state === 'outside' || d > 35) return false;
  const her = creature.root.position;
  camera.updateMatrixWorld(); _sm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _sf.setFromProjectionMatrix(_sm);
  if (state.under) return d < 7 && _sf.intersectsSphere(_ss.set(_sh.set(her.x, 0.25, her.z), 0.4));   // her feet, from under the cloth
  if (!_sf.intersectsSphere(_ss.set(_sh.set(her.x, 1.1, her.z), 0.7))) return false;
  return gazeClear(camera.position, _sh.set(her.x, 1.0, her.z)) || gazeClear(camera.position, _sh.set(her.x, 1.55, her.z));
}
function updateSobs(dt, d) {
  if (state.sobLeft > 0) {                                                // crying where you can't see her... until you look
    state.sobLeft -= dt;
    if (herSeen(d)) { sfx.stopSobs(); state.sobLeft = 0; if (creature.pause > 0.5) creature.pause = 0.5; creature.look = 0; }
  }
  if (level < 2 || state.dying || state.over || state.cutscene) { state.sobPrev = creature.state; if (state.sobLeft > 0) { sfx.stopSobs(); state.sobLeft = 0; } return; }
  const c3l = level === 3, st = creature.state, prev = state.sobPrev, her = creature.root.position;
  const gain = () => Math.min(1, 1.3 / (1 + d / 4)), through = !!state.hiding;
  // at your washroom door: once a visit, sometimes
  const atMyDoor = state.hiding && creature.wc === state.hiding && ['rattle', 'linger'].includes(st) && !herNotes.active;
  if (atMyDoor && !state.sobVisit) {
    state.sobVisit = true;
    if (Math.random() < (c3l ? 0.45 : 0.2)) { const dl = 1.2 + Math.random() * 1.5; state.sobLeft = dl + sfx.sobRec(st === 'linger' ? 'long' : 'short', herNotes.g.pan(state.hiding.doorPos), 1, dl, true); }
  }
  if (!['rattle', 'linger', 'toDoor', 'force'].includes(st)) state.sobVisit = false;
  // she's lost you: she stops, and cries, before she goes on looking
  if ((prev === 'hunt' || prev === 'search') && st === 'wander' && !herSeen(d) && Math.random() < (c3l ? 0.65 : 0.35)) {
    creature.target = null; creature.pause = Math.max(creature.pause || 0, 3.8);
    state.sobLeft = 0.3 + sfx.sobRec('long', herNotes.g.pan(her), gain(), 0.3, through);
  }
  // over Hale (carriage 3, rarely): she stops at his body and cries over him
  if (c3l && st === 'wander' && !state.haleSobbed && !c3.haleAway && !state.holding && state.c3time < TUNE.c3.time - 45 && c3.halePos) {
    const hd = Math.hypot(her.x - c3.halePos.x, her.z - c3.halePos.z);
    if (hd < 2.3 && !herSeen(d)) {                                       // (in view: she walks on. She might come back to him later)
      state.haleSobbed = true;                                         // (one roll a life)
      if (Math.random() < 0.5) {
        const hx = c3.halePos.x - her.x, hz = c3.halePos.z - her.z;
        creature.target = null; creature.pause = 6.5; creature.look = 6; creature.lookYaw = Math.atan2(-hx, -hz);
        sfx.sobRec('long', herNotes.g.pan(her), gain(), 0.4, through);
        state.sobLeft = 3.2 + sfx.sobRec('long', herNotes.g.pan(her), gain() * 0.85, 3.2, through);
      }
    }
  }
  state.sobPrev = st;
}

// ---- carriages 2 and 3: don't look at her face. She can feel you looking.
// Looking straight at her face from close by (within 8 m, nothing in the way) fills a hidden meter
// (2 s far off, about 1.3 s up close); looking away drains it. A third: your heart pounds and the edges of the screen close in.
// Half: she stops, and slowly turns her head towards you (your last chance). Full: she knows where you are.
// Her feet under a washroom door, or from under the table, don't count.
const GAZE = { range: 8, cos: 0.975, fill: 1 / 2.0, drain: 0.7, turn: 0.5 };
const _gh = new THREE.Vector3(), _gf = new THREE.Vector3();
let herHead = null;
/** Is the line from your eye to her face clear? (against the furniture's collision boxes and their heights: no raycast) */
function gazeClear(eye, head) {
  const dx = head.x - eye.x, dy = head.y - eye.y, dz = head.z - eye.z, len = Math.hypot(dx, dz), n = Math.ceil(len / 0.08);
  if (train.doors.some(dr => (dr.pos.z - eye.z) * (dr.pos.z - head.z) < 0 && Math.abs(eye.x) > 0.45)) return false;   // the bulkhead between cars
  for (let i = 3; i < n - 4; i++) {                                     // (not right at your eye, nor the last 30 cm round her)
    const k = i / n, x = eye.x + dx * k, y = eye.y + dy * k, z = eye.z + dz * k;
    for (const c of train.colliders) {
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      if (y < (c.maxY ?? (c.table ? 0.78 : c.hale ? 0.45 : 0.95))) return false;   // (furniture without a height: about seat-back high)
    }
  }
  return true;
}
function updateGaze(dt, d) {
  const g = state.gaze || 0;
  const can = (level === 2 || level === 3) && !state.hiding && !state.under && !state.desperate && !state.cutscene && !state.trans && !state.tableAnim &&
    creature.root.visible && !['outside', 'lunge', 'hunt', 'notice', 'stunned'].includes(creature.state) && d < GAZE.range && !state.devGhost;
  let looking = false;
  if (can) {
    herHead = herHead || creature.root.getObjectByName('head');
    if (herHead) {
      herHead.getWorldPosition(_gh); _gh.y += 0.08;                     // (the bone is at the jaw: aim at the face)
      camera.getWorldDirection(_gf);
      const to = _gh.clone().sub(camera.position), dist = to.length();
      if (_gf.dot(to.divideScalar(dist)) > GAZE.cos) {
        state.gazeLosT = (state.gazeLosT || 0) - dt;                    // (the sightline check is cheap, but only a few times a second)
        if (state.gazeLosT <= 0) { state.gazeLos = gazeClear(camera.position, _gh); state.gazeLosT = 0.12; }
        looking = state.gazeLos;
      } else state.gazeLosT = 0;
    }
  }
  const watchK = herNotes.watching ? 1.1 : 1;                          // sitting across from you, she feels it faster
  state.gaze = looking ? Math.min(1, g + dt * GAZE.fill * watchK * (1 + 0.65 * (GAZE.range - d) / GAZE.range))
                       : Math.max(0, g - dt * GAZE.drain);
  if (!can && !herNotes.watching) state.gaze = Math.max(0, state.gaze - dt * 2);
  // your heart: from half full
  if (state.gaze > 0.35 && (state.gazeBeat = (state.gazeBeat || 0) - dt) <= 0) { sfx.soloBeat(0.25 + 0.6 * state.gaze); state.gazeBeat = 0.75 - 0.4 * state.gaze; state.gazePulse = 1; }
  // she stops, and her head turns to you (only while she's walking about)
  if (state.gaze > GAZE.turn && !state.gazeTurned && creature.state === 'wander') {
    state.gazeTurned = true;
    const p = camera.position, lx = p.x - creature.pos.x, lz = p.z - creature.pos.z;
    creature.target = null; creature.pause = 2.5; creature.look = 2.2; creature.lookYaw = Math.atan2(-lx, -lz);
  }
  if (state.gaze < 0.4) state.gazeTurned = false;
  // the first few times, a warning (one hint per carriage)
  if (state.gaze > 0.3 && !state.gazeHint) {                          // every time: the red warning, with the sting
    state.gazeHint = true;
    sfx.sting(); sfx.growl(Math.min(creatureDist(), 18), panOf(creature.pos));
    const al = $('#alert'); al.innerHTML = 'DON\'T LOOK AT HER FACE<div class="small">She can feel it. Look away.</div>';
    al.classList.remove('show'); void al.offsetWidth; al.classList.add('show');
  }
  if (state.gaze < 0.05) state.gazeHint = false;                        // (looked away long enough: it can warn you again)
  // full: she knows
  if (state.gaze >= 1) {
    state.gaze = 0.5; state.gazeTurned = false;
    const p = camera.position;
    if (herNotes.watching) herNotes.feltYou();
    else { creature.notice(0.4); }
    remember();
    state.att = 100; state.lastNoiseZ = p.z; state.lastKnown = p.clone(); state.perceiveT = 0; sfx.sting();
  }
  // the look of it: while your heart pounds, red at the edges of the screen in time with each beat, and the colour drains
  // out of everything (almost black and white, as if you're about to die). It only comes back once she has walked
  // away: while she's still close, it lingers.
  const want = THREE.MathUtils.smoothstep(state.gaze, 0.3, 0.95), herNear = creature.root.visible && creature.state !== 'outside' && d < GAZE.range;
  state.gazeFx = want > (state.gazeFx || 0) ? want : Math.max(want, (state.gazeFx || 0) - dt * (herNear && !state.dying ? 0.08 : 0.5));
  state.gazePulse = Math.max(0, (state.gazePulse || 0) - dt * 3.2);
  // ... and the same when she's hunting you (every carriage): the colour drains as she comes for you (about 1.5 s),
  // and only creeps back once she's lost you (3 or 4 s)
  const chasing = !state.dying && !state.cutscene && (['notice', 'hunt', 'lunge'].includes(creature.state) || (creature.state === 'stunned' && (state.desperate || state.att >= 99)));
  state.chaseFx = chasing ? Math.min(1, (state.chaseFx || 0) + dt / 1.5) : Math.max(0, (state.chaseFx || 0) - dt / (state.cutscene ? 0.4 : 3.5));
  const ck = THREE.MathUtils.smoothstep(state.chaseFx, 0, 1), cPulse = 0.5 + 0.5 * Math.sin(performance.now() / 1000 * 2 * Math.PI * 1.4);
  const k = Math.max(state.gazeFx, ck);
  const vig = $('#gazeVig'); if (vig) vig.style.opacity = Math.max(state.gazeFx * (0.45 + 0.55 * state.gazePulse), ck * (0.35 + 0.4 * cPulse)).toFixed(3);
  const grey = $('#gazeGrey');
  if (grey) {
    const on = k > 0.01; grey.style.display = on ? 'block' : 'none';
    if (on) grey.style.backdropFilter = grey.style.webkitBackdropFilter = `saturate(${(1 - 0.92 * k).toFixed(3)}) contrast(${(1 + 0.12 * k).toFixed(3)})`;
  }
}

// ---- every frame in carriage 3
function updateC3(dt, t, moving) {
  const p = camera.position, d = creature.state === 'outside' ? 99 : creatureDist();
  if (c3.lock > 0) c3.lock = Math.max(0, c3.lock - dt * (d > 9 ? 1.6 : 1));
  if (state.pianoPending && creature.state !== 'outside' && !creature.busy() && creature.state !== 'hunt') {   // she heard it from outside: now she comes
    const P = state.pianoPending; state.pianoPending = null;
    if (['investigate', 'stalk'].includes(creature.state)) { creature.state = 'wander'; creature.target = null; }
    if (creature.state === 'search' && creature.search) { creature.search.spot.copy(P.spot); creature.search.phase = 'go'; creature.search.jog = P.jog; creature.search.t = 0; }
    else creature.searchAt(P.spot, P.jog);
  }
  if (state.pianoMode && creature.root.visible && creature.state !== 'outside' && d < 1.25) {   // still playing when she gets there
    state.pianoKill = true; closePiano(); catchPlayer('She pulled you off the piano stool.'); return;
  }
  // the clocks: 20:00 for the tune, then 7:00 for the lever
  if (state.breach <= 0 && !c3.pulled) {
    const F = state.c3flags;
    if (state.devTimerHold) { /* dev menu: clock paused */ } else if (!c3.solved) state.c3time = Math.max(0, state.c3time - dt); else state.c3lever = Math.max(0, state.c3lever - dt);
    const out = c3.solved ? state.c3lever <= 0 : state.c3time <= 0;
    if (out && !F[c3.solved ? 'b' : 'a']) {
      F[c3.solved ? 'b' : 'a'] = 1;
      state.desperate = true; state.att = 100; state.lastNoiseZ = p.z; state.perceiveT = 0;
      sfx.sting(); sfx.growl(0);
      $('#objective').innerHTML = `OUT OF TIME — IT KNOWS WHERE YOU ARE<div class="small">${c3.solved ? 'The lever still works. Find it.' : 'The piano still plays. Finish the tune.'}</div>`;
    }
  }
  // piano keys spring back
  if (state.keyAnim) for (const k in state.keyAnim) {
    state.keyAnim[k] -= dt;
    const key = c3.pianoKeys[k]; if (key) key.rotation.z = state.keyAnim[k] > 0 ? -0.07 : 0;
  }
  haunt.update(dt);
  updateMemory(dt, p);
  // the lever: hums once the tune is done (quiet when she's near), handle trembles when you're right by it
  const L = c3.leverSpot;
  if (c3.solved && !c3.pulled && !state.cutscene && L) {
    const dl = Math.hypot(p.x - L.pos.x, p.z - L.pos.z);
    let lvl = d < 6 ? 0 : Math.pow(THREE.MathUtils.clamp(1 - dl / 9, 0, 1), 1.6) * 0.9;
    if (state.humBoost) lvl = Math.max(lvl, state.humBoost);   // her note: she can hear it too
    sfx.leverHum(lvl, panOf(L.pos));
    c3.leverHandle.rotation.x = dl < 1.2 ? (Math.random() - 0.5) * 0.03 : 0;
  } else if (!state.cutscene) sfx.leverHum(0);
  if (state.leverAnim !== undefined && state.leverAnim < 1) { state.leverAnim = Math.min(1, state.leverAnim + dt * 3); c3.leverHandle.rotation.x = -1.4 * state.leverAnim; }
  // the lights go red after the tune
  if (c3.red > 0) {
    for (const l of train.pool) l.color.setRGB(1, 0.66 - 0.55 * c3.red, 0.38 - 0.33 * c3.red);
    for (const Lp of train.lamps) if (!Lp.wc) Lp.dim = 1 - 0.3 * c3.red;
    if (!state.c3flags.faulty) { state.c3flags.faulty = 1; for (const Lp of train.lamps) if (!Lp.wc && Lp.mode === 'on' && Math.random() < 0.5) Lp.mode = 'faulty'; }
    ambient.color.setRGB(0.16 + 0.34 * c3.red, 0.23 - 0.17 * c3.red, 0.29 - 0.21 * c3.red);
  }
  if (state.holding) updateHolding(dt, t); else if (haleBody && !state.cutscene) haleBody.update(dt);
  c3.update(t, dt, d);
  // running from her after the lever, through the lounge: the chandelier comes down behind you, between you and her
  if (c3.pulled && !c3.drop && c3.chandRig && creature.state === 'hunt' && !state.cutscene) {
    const zc = c3.chandPos.z, pz = camera.position.z, hz = creature.root.position.z;
    const past = Math.abs(pz - zc) > 1.1 && Math.abs(pz - zc) < 4.5, behind = Math.sign(pz - zc) !== Math.sign(hz - zc) || Math.abs(hz - zc) < 1.2;
    if (past && behind && Math.abs(hz - zc) < 4 && d > 2.2 && d < 10) chandelierDrop();
  }
  c3.updatePaintings(dt, camera, camera.getWorldDirection(_v));
  // under the table: the longer she's in the Lounge, the likelier she looks (1% a second, then 2%, 3%...)
  const T = c3.table;
  if (state.under) {
    const inLounge = creature.root.visible && creature.state !== 'outside' && Math.abs(creature.pos.z - T.z) < 7.5;
    state.underT = inLounge ? state.underT + dt : 0;
    if (!state.tableCheck && inLounge && ['wander', 'search', 'investigate', 'stalk'].includes(creature.state) && Math.random() < dt * TUNE.c3.tableRate * state.underT) {
      startTableCheck();
    }
  }
  // safety net: she only stands at a spot while something is using her there (a table check, a note, the booth, a cutscene)
  if (['atSpot', 'toSpot'].includes(creature.state) && !state.tableCheck && !herNotes.active && !herNotes.watching && !state.cutscene) {
    state.orphanT = (state.orphanT || 0) + dt;
    if (state.orphanT > 1.5) { creature.state = 'wander'; creature.target = null; creature.pause = 0.5; state.orphanT = 0; }
  } else state.orphanT = 0;
  if (state.tableCheck?.wait > 0) {                                    // she's stopped, looking at the table: your moment to get out
    const C = state.tableCheck;
    if (creature.state === 'hunt' || creature.state === 'outside' || !state.under) state.tableCheck = null;
    else {
      creature.target = null; creature.pause = Math.max(creature.pause || 0, 0.2);
      creature.look = 0.3; creature.lookYaw = Math.atan2(-(0 - creature.pos.x), -(T.z - creature.pos.z));
      if ((C.wait -= dt) <= 0) { C.wait = 0; creature.sendTo(new THREE.Vector3(0, 0, T.z + C.e * (T.hz + 0.5)), false, { x: 0, z: T.z }); creature.pace = 0.75; }
    }
  } else if (state.tableCheck) {
    if (creature.state === 'atSpot') {
      if (state.under) catchPlayer('She looked under the table.');
      else { creature.state = 'wander'; creature.pause = 1; state.tableCheck = null; }
    } else if (creature.state !== 'toSpot') state.tableCheck = null;
  }
  // in a booth or behind the bar: she sometimes checks (2% a second in a booth, 1% elsewhere)
  if (!state.under && !state.hiding && !state.desperate && state.sneaking && Math.abs(p.x) > 0.5 && creature.state === 'wander' && d < 5 &&
      Math.random() < dt * (c3.coverAt(p) === 'booth' ? 0.02 : 0.01)) {
    creature.target = new THREE.Vector3(Math.sign(p.x) * 0.95, 0, p.z); creature.pace = 0.9;
  }
  // behind her is no longer safe: walking around back there, she may bend over backwards and come for you
  if (!state.under && !state.hiding && !state.desperate && moving && !state.sneaking && ['wander', 'search'].includes(creature.state) && d > 2.6 && d < 9) {
    const f = creature.forward, tx = (p.x - creature.pos.x) / d, tz = (p.z - creature.pos.z) / d;
    if (f.x * tx + f.z * tz < -0.5 && Math.random() < dt * 0.22) {
      creature.notice(0.6); state.att = 100; sfx.sting();
      state.lastNoiseZ = p.z; state.lastKnown = p.clone(); state.perceiveT = 0;
    }
  }
}


// ====================================================================== developer-only hooks (the dev menu)
// Only src/engine/devmenu.js uses these, and it is only loaded by the local dev server. They drive the SAME carriage
// code the normal run uses (buildWorld + resetGame), so nothing here is a second copy of a carriage.
function devHooks() {
  const stopCutscene = () => {
    for (const cs of [cutscene, loopScene, flipScene, songScene, leverReveal, decoupleScene]) if (cs?.active) { cs.active = false; cs.end?.(); }
    state.cutscene = false; document.body.classList.remove('cinema'); $('#cineFade').style.opacity = 0; sfx.leverHum?.(0);
  };
  const timer = () => {
    if (level === 1) return state.obj ? null : { label: 'CARRIAGE 1', key: 'c1time', full: TUNE.c1.time };
    if (level === 2) return c2.solved ? null : { label: 'CARRIAGE 2', key: 'c2time', full: TUNE.c2.time };
    if (level === 3) return c3.pulled ? null : c3.solved ? { label: 'THE LEVER', key: 'c3lever', full: TUNE.c3.leverTime } : { label: 'THE TUNE', key: 'c3time', full: TUNE.c3.time };
    return null;
  };
  const completeObjective = () => {
    if (level === 1) { state.obj = 1; setPanelState(true); setExitDoor(true); $('#objective').innerHTML = 'OVERRIDE PULLED (dev)<div class="small">The door is green.</div>'; }
    if (level === 2) {
      Object.assign(c2.found, { log: true, note: true, diagram: true, notice: true }); c2.levelPos = [...c2.puzzle.ans]; c2.setLevers();
      c2.solved = true; c2.setLamp(true); state.obj = 1; setExitDoor(true); tunnel.setRoute(2);
      $('#objective').innerHTML = 'TRACK SWITCHED (dev)<div class="small">The door is green.</div>';
    }
    if (level === 3) {
      Object.assign(c3.found, { note: true, case: true, box: true, book: true }); c3.flipped = true; c3.noteTaken = true; c3.haleNote.visible = false;
      c3.hale.rotation.z = 0; if (haleBody) { haleBody.setPose(0, 0); haleBody.note.visible = false; haleBody.update(0); } c3.progress = 10; c3.solved = true; c3.red = 1; c3.pulled = true; c3.leverHandle.rotation.x = -1.4;
      state.obj = 1; setExitDoor(true); c3Objective();
    }
  };
  const herNear = () => {                                    // in your car, about 8 m ahead of you, walking away from you
    const p = camera.position, dir = p.z > Z_MIN() + 10 ? -1 : 1;
    creature.reset(THREE.MathUtils.clamp(p.z + dir * 8, Z_MIN() + 1, Z_MAX - 1)); creature.state = 'wander';
    creature.yaw = dir < 0 ? Math.PI : 0; creature.root.rotation.y = creature.yaw;
    creature.target = new THREE.Vector3(0, 0, THREE.MathUtils.clamp(creature.pos.z + dir * 6, Z_MIN() + 1, Z_MAX - 1));
    state.att = 0;
  };
  const condition = cond => {
    state.devCond = cond;
    if (cond === 'normal') return;
    state.breach = 0; train.setRearDoor(false);                           // no break-in: you start with the carriage to yourself
    if (cond === 'explore') { creature.hold(60); state.devTimerHold = true; }
    if (cond === 'objective') { creature.reset(Z_MIN() + 4); creature.state = 'wander'; completeObjective(); }
    if (cond === 'creature') herNear();
    if (level === 3 && cond !== 'objective') c3Objective();
  };
  async function jump(n, cond = 'normal') {
    if (n < 1 || n > TUNE.run.playable) return false;
    stopCutscene();
    for (const e of document.querySelectorAll('.screen')) e.classList.add('hidden');
    $('#loading').classList.add('hidden'); bootReady = false;
    for (const id of ['#doc', '#notebook', '#relayUI', '#pianoUI', '#keys']) $(id).classList.add('hidden');
    for (const id of ['#fade', '#scareFlash', '#redfilter']) { $(id).style.transition = 'none'; $(id).style.opacity = 0; }
    $('#levelBanner').style.opacity = 0; $('#hud').style.visibility = ''; $('#hud').classList.remove('hidden');
    setTimeout(() => { for (const id of ['#fade', '#scareFlash', '#redfilter']) $(id).style.transition = ''; }, 50);
    endReadFreeze(); state.docOpen = false; state.panelMode = false; state.pianoMode = false; guideKind = null;
    sfx.start();
    // a proper loading screen, the same as between carriages: build it, prepare every shader, then let you in
    state.playing = false;
    loadEl('loadSub').textContent = 'dev'; loadEl('loadHint').classList.add('hidden');
    loadEl('loadLogo').innerHTML = `CARRIAGE<br/><span>${n} / ${TUNE.run.carriages}</span>`;
    setLoad(0.1, 'Loading the carriage…'); $('#loading').classList.remove('hidden');
    try {
      await buildWorld(n);
      level = n;
      state.devTimerHold = false;
      resetGame(); placePanel();
      setLoad(0.6, 'Preparing the cutscenes…');
      if (n === 1) { await loadKit().catch(() => {}); loopScene.build(); await warmScene(loopScene.scene, loopScene.camera); }
      if (n === 2) { await loadKit().catch(() => {}); cutscene.build(); await warmScene(cutscene.scene, cutscene.camera); }
      if (n === 3) { leverReveal.build(); await warmScene(leverReveal.scene, leverReveal.camera); }
      if (n >= 2 && sfx.recReady) await sfx.recReady;
      setLoad(0.8, 'Preparing the carriage…'); await warmUp();
      setLoad(1, 'Ready');
    } finally { $('#loading').classList.add('hidden'); loadEl('loadSub').textContent = ''; }
    state.playing = true; state.paused = false; state.over = false; state.dying = false;
    condition(cond);
    musicUntil = 0;
    say(controlsHint());
    if (cond === 'normal') {                                   // exactly as a player gets it: the carriage's instructions first, paused until you're ready
      state.paused = true; document.exitPointerLock?.();
      if (n === 1) {
        $('#howto').classList.remove('hidden');
        const next = $('#howtoNext').onclick;
        $('#howtoNext').onclick = () => { $('#howto').classList.add('hidden'); $('#howtoNext').onclick = next; state.paused = false; try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch { /* click to grab */ } };
      } else { setBriefing(n); $('#c2intro').classList.remove('hidden'); }
      return true;
    }
    try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch { /* click the game to grab the mouse */ }
    return true;
  }
  return {
    carriages: TUNE.run.carriages, playable: TUNE.run.playable,
    level: () => level, playing: () => state.playing && !state.over, condition: () => state.devCond || 'normal',
    ready: () => { try { return bootReady || $('#loading').classList.contains('hidden'); } catch { return false; } },
    jump, reset: () => jump(level, state.devCond || 'normal'),
    pause: on => { state.paused = on; if (on) { document.exitPointerLock?.(); for (const k in keys) keys[k] = false; } else if (state.playing) { try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch { /* click to grab */ } } },
    timer: () => { const T = timer(); return T && { label: T.label, secs: state[T.key], full: T.full, held: !!state.devTimerHold }; },
    setTimer: secs => { const T = timer(); if (T) state[T.key] = Math.max(0, Math.min(T.full * 2, secs)); },
    holdTimer: on => { state.devTimerHold = on; },
    completeObjective,
    creature: {
      hunt: () => { if (creature.state === 'outside') herNear(); state.att = 100; state.lastKnown = camera.position.clone(); state.lastNoiseZ = camera.position.z; state.perceiveT = 0; creature.notice(0.4); },
      calm: () => { state.att = 0; state.desperate = false; creature.setMode('wander'); if (creature.state !== 'outside') { creature.state = 'wander'; creature.target = null; } },
      near: herNear,
      away: () => { creature.hold(60); state.att = 0; },
      freeze: on => { state.devFreeze = on; },
      ghost: on => { state.devGhost = on; },
      info: () => `${creature.state}${state.devFreeze ? ' (frozen)' : ''} · ${creature.state === 'outside' ? 'not aboard' : creatureDist().toFixed(1) + ' m away'} · attention ${Math.round(state.att)}`,
    },
  };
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
  // (time only stays stopped while Hale's pages are actually on screen: anything else that closes them, or a death, ends it)
  if (state.readFreeze && (!state.docOpen || $('#doc').classList.contains('hidden') || state.dying || state.over || !state.playing)) endReadFreeze();
  if (state.playing && !state.over && !state.paused && !state.cutscene && !state.readFreeze) { tick(dt, t); hud(t); }
  else if (state.over && state.dying) creature.update(dt, {});
  updateCutscene(dt, raw);
  train.update(t, dt, camera.position, creature.root.visible ? creature.pos : null);
  if (state.breach > 0 && train.rearLeaf) train.rearLeaf.updateMatrixWorld();
  tunnel.update(dt);
  redLight.intensity = redHidden ? 0 : 5 + Math.sin(t * 2.1) * 0.6;   // (dimmed, never hidden: see flashOn)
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
  await warmUp();                                                     // as long as it takes
  if (level === 1) {                                                  // carriage 1's cutscene too, before you can play
    setLoad(0.95, 'Preparing the cutscenes…');
    await loadKit().catch(() => {}); loopScene.build(); if (loopScene.scene) await warmScene(loopScene.scene, loopScene.camera);
  }
  await Promise.race([musicReady, wait(Math.max(0, left()))]);
  setLoad(1, ['Ready · performance mode', 'Ready · balanced graphics', 'Ready'][quality]);
  bootReady = true;
  loadEl('loadHint').classList.remove('hidden');
  setTimeout(() => loadKit(), 600);                                   // the cutscene models, long before the lever
  setTimeout(() => c2Promise || loadC2().catch(() => {}), 1500);    // fetch carriage 2 quietly in the background
  setInterval(() => { if (level >= 2 && !c3Promise) loadC3().catch(() => {}); }, 5000);   // and carriage 3 once you're in carriage 2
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

// (only on this computer's dev server: on the public site nobody gets a console handle on the game)
if (['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname)) window.__game = { liftScene, haunt, alfred, c3Objective, herMemory, get haleBody() { return haleBody; }, cineStep: (secs, dt = 1 / 30) => { for (let i = 0; i < secs / dt; i++) updateCutscene(dt, dt); }, c3, flipScene, songScene, leverReveal, decoupleScene, enterTable, leaveTable, openPiano, playKey, pullC3Lever, playDecouple, toggleJournal, cutscene, loopScene, loadKit, pullLever, openSearch, keys, c2, buildWorld, pullRelay, nextCarriage, getLevel: () => level, setLevel: n => { level = n; }, resetGame, interact, advance, startTransition, placePanel, panelSpot: () => panelSpot, scene, camera, train, state, assets, renderer, creature, TUNE, catchPlayer, enterWashroom, leaveWashroom, herNotes, warmUp, interact2: () => interact(), panel: () => panelModel };
