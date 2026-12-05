#!/usr/bin/env node
// Freezes the current game into stable/ so it keeps working while development continues.
//   node tools/snapshot.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'stable');
const ITEMS = ['index.html', 'src', 'vendor', 'assets'];

if (fs.existsSync(OUT)) {
  const prev = path.join(ROOT, 'stable_previous');
  fs.rmSync(prev, { recursive: true, force: true });
  fs.renameSync(OUT, prev);
}
fs.mkdirSync(OUT, { recursive: true });
for (const item of ITEMS) {
  const src = path.join(ROOT, item);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(OUT, item), { recursive: true, filter: f => !f.endsWith('.tmp.glb') });
}
fs.writeFileSync(path.join(OUT, 'STABLE_INFO.txt'), `Snapshot taken ${new Date().toLocaleString()}\n`);
console.log(`\nStable version saved to ${OUT}`);
console.log('(The one before it is kept in stable_previous/ in case you need to roll back.)\n');
