#!/usr/bin/env node
// Runs Blender (path from pipeline.config.json) to rebuild assets.
//   node tools/build.mjs                 all assets
//   node tools/build.mjs carriage        one asset
//   node tools/build.mjs --preview       also render preview PNGs into assets/previews/
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline.config.json'), 'utf8')); } catch {}
const blender = process.env.BLENDER || cfg.blender;
const isPython = process.env.BLENDER_IS_PYTHON === '1' || cfg.blenderIsPython;
if (!blender || (!isPython && !fs.existsSync(blender))) {
  console.log(`\nBlender was not found at:\n  ${blender}\n\nOpen pipeline.config.json in Notepad and fix the "blender" path.\n`);
  process.exit(1);
}
const args = process.argv.slice(2);
const preview = args.includes('--preview');
const names = args.filter(a => !a.startsWith('--'));
const buildArgs = [...(names.length ? names.flatMap(n => ['--asset', n]) : ['--all']), ...(preview ? ['--preview'] : [])];
const script = path.join(ROOT, 'blender', 'build.py');
const full = isPython ? [script, ...buildArgs] : ['-b', '--factory-startup', '--python', script, '--', ...buildArgs];
console.log(`\nBuilding ${names.length ? names.join(', ') : 'all assets'} with Blender...${preview ? ' (with preview renders)' : ''}\n`);
const p = spawn(blender, full, { cwd: ROOT });
let tail = '';
p.stdout.on('data', d => { tail = (tail + d).slice(-4000); for (const l of String(d).split(/\r?\n/)) if (l.startsWith('[build]')) console.log('  ' + l); });
p.stderr.on('data', d => { tail = (tail + d).slice(-4000); });
p.on('close', code => {
  if (code === 0) console.log('\nDone. Models are in assets\\models, previews in assets\\previews.\n');
  else console.log('\nBuild FAILED. Last output:\n\n' + tail.split(/\r?\n/).slice(-20).join('\n') + '\n');
  process.exit(code);
});
