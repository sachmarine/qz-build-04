#!/usr/bin/env node
/*
 * THE LAST TRAIN — local game server + asset pipeline.  No npm install needed.
 *
 *   node tools/server.mjs dev      http://localhost:5173   (hot reload, auto Blender builds)
 *   node tools/server.mjs stable   http://localhost:5174   (serves the frozen stable/ copy)
 *
 * Dev mode watches:
 *   blender/**\/*.py        -> runs Blender to rebuild the changed asset (lib change = rebuild all)
 *   assets/models/*.glb     -> tells the browser to hot-swap that model (no page reload)
 *   src/**, index.html      -> tells the browser to reload the page
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODE = (process.argv[2] || 'dev').toLowerCase();
const STABLE = MODE === 'stable';
const SERVE_DIR = STABLE ? path.join(ROOT, 'stable') : ROOT;
const PORT = Number(process.env.PORT || (STABLE ? 5174 : 5173));

const config = loadConfig();
const clients = new Set();
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

function loadConfig() {
  const file = path.join(ROOT, 'pipeline.config.json');
  let c = {};
  try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* defaults */ }
  if (process.env.BLENDER) c.blender = process.env.BLENDER;
  if (process.env.BLENDER_IS_PYTHON) c.blenderIsPython = process.env.BLENDER_IS_PYTHON === '1';
  return c;
}

// ------------------------------------------------------------------ logging
const C = { dim: '\x1b[2m', red: '\x1b[31m', grn: '\x1b[32m', yel: '\x1b[33m', cyan: '\x1b[36m', off: '\x1b[0m' };
const log = (col, ...a) => console.log(`${C.dim}${new Date().toLocaleTimeString()}${C.off} ${col}${a.join(' ')}${C.off}`);

// -------------------------------------------------------------- live events
function broadcast(msg) {
  const data = `data: ${JSON.stringify(msg)}\n\n`;
  for (const res of clients) res.write(data);
}

// ------------------------------------------------------------ blender jobs
let building = false;
const queue = new Set();

function blenderCommand(assets) {
  const script = path.join(ROOT, 'blender', 'build.py');
  const assetArgs = assets.includes('*') ? ['--all'] : assets.flatMap(a => ['--asset', a]);
  if (config.blenderIsPython) return [config.blender, [script, ...assetArgs]];
  return [config.blender, ['-b', '--factory-startup', '--python', script, '--', ...assetArgs]];
}

function requestBuild(asset) {
  if (!config.blender || (!config.blenderIsPython && !fs.existsSync(config.blender))) {
    log(C.yel, `Blender not found at "${config.blender}". Edit pipeline.config.json.`);
    broadcast({ type: 'build', state: 'fail', asset, log: 'Blender path not set — see pipeline.config.json' });
    return;
  }
  queue.add(asset);
  if (!building) runQueue();
}

function runQueue() {
  if (!queue.size) { building = false; return; }
  building = true;
  const assets = queue.has('*') ? ['*'] : [...queue];
  queue.clear();
  const label = assets[0] === '*' ? 'all assets' : assets.join(', ');
  const [cmd, args] = blenderCommand(assets);
  log(C.cyan, `Blender: building ${label} ...`);
  broadcast({ type: 'build', state: 'start', asset: label });
  const t0 = Date.now();
  const p = spawn(cmd, args, { cwd: ROOT });
  let out = '';
  const take = d => { out += d; for (const line of String(d).split(/\r?\n/)) if (line.startsWith('[build]')) log(C.dim, line); };
  p.stdout.on('data', take);
  p.stderr.on('data', d => { out += d; });
  p.on('error', e => { out += String(e); });
  p.on('close', code => {
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (code === 0) { log(C.grn, `Blender: ${label} built in ${secs}s`); broadcast({ type: 'build', state: 'done', asset: label, secs }); }
    else {
      const tail = out.split(/\r?\n/).filter(Boolean).slice(-14).join('\n');
      log(C.red, `Blender: ${label} FAILED (exit ${code})\n${tail}`);
      broadcast({ type: 'build', state: 'fail', asset: label, log: tail });
    }
    runQueue();
  });
}

// ----------------------------------------------------------------- watchers
function watch(dir, onChange) {
  if (!fs.existsSync(dir)) return;
  const timers = new Map();
  fs.watch(dir, { recursive: true }, (_ev, file) => {
    if (!file) return;
    file = file.split(path.sep).join('/');
    clearTimeout(timers.get(file));
    timers.set(file, setTimeout(() => { timers.delete(file); onChange(file); }, 250));
  });
}

// Blender writes assets/manifest.json after every export, with a content hash per model.
// Watching the hashes (rather than file events on the .glb) is reliable on every OS.
const modelVersions = new Map();
function readManifest() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'manifest.json'), 'utf8')).models || {}; }
  catch { return null; }
}
function checkManifest() {
  const models = readManifest();
  if (!models) return;
  for (const [name, e] of Object.entries(models)) {
    if (modelVersions.get(name) === e.version) continue;
    const first = !modelVersions.has(name);
    modelVersions.set(name, e.version);
    if (first) continue;
    log(C.grn, `Model updated: ${name} -> hot-swapping in browser`);
    broadcast({ type: 'asset', name, version: e.version });
  }
}

function startWatchers() {
  checkManifest();
  watch(path.join(ROOT, 'blender'), file => {
    if (!file.endsWith('.py') || file.includes('.cache')) return;
    if (file.startsWith('assets/')) requestBuild(path.basename(file, '.py'));
    else if (file.startsWith('lib/') || file === 'build.py') requestBuild('*');
  });
  watch(path.join(ROOT, 'assets'), file => { if (file.endsWith('.json') || file.endsWith('.glb')) checkManifest(); });
  setInterval(checkManifest, 1500);   // belt and braces: also covers GLBs copied in by hand via build runs
  const reload = file => {
    if (/\.(js|mjs|html|css)$/.test(file)) { log(C.yel, `Code changed: ${file} -> reloading page`); broadcast({ type: 'reload', file }); }
  };
  watch(path.join(ROOT, 'src'), reload);
  fs.watch(ROOT, (_e, f) => { if (f === 'index.html') reload(f); });
}

// ------------------------------------------------------------------- server
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__dev/status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ mode: MODE, blender: !!config.blender }));
  }
  if (!STABLE && url.pathname === '/__dev/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`data: ${JSON.stringify({ type: 'hello', mode: MODE })}\n\n`);
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(ping); clients.delete(res); });
    return;
  }
  if (!STABLE && url.pathname === '/__dev/build' && req.method === 'POST') {
    requestBuild(url.searchParams.get('asset') || '*');
    res.writeHead(202); return res.end('queued');
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(SERVE_DIR, rel));
  const top = rel.split('/').filter(Boolean)[0];
  if (!file.startsWith(SERVE_DIR) || ['blender', 'tools', 'stable', 'node_modules'].includes(top)) {
    res.writeHead(404); return res.end('not found');
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': STABLE ? 'no-cache' : 'no-store',
    });
    fs.createReadStream(file).pipe(res);
  });
});

if (STABLE && !fs.existsSync(path.join(SERVE_DIR, 'index.html'))) {
  console.log('\nNo stable version yet. Run make-stable.bat (or: node tools/snapshot.mjs) first.\n');
  process.exit(1);
}

server.listen(PORT, () => {
  console.log(`\n  THE LAST TRAIN — ${STABLE ? 'STABLE' : 'DEVELOPMENT'} server`);
  console.log(`  Open:  ${C.cyan}http://localhost:${PORT}${C.off}`);
  if (!STABLE) {
    console.log(`  Blender: ${config.blender || '(not configured)'}`);
    console.log('  Watching blender/, assets/models/, src/ — edits appear in the browser automatically.');
    startWatchers();
  }
  console.log('  Press Ctrl+C to stop.\n');
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.log(`\nPort ${PORT} is already in use — is the server already running in another window?\n`);
  else console.error(e);
  process.exit(1);
});
