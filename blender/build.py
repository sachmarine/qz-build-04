"""
THE LAST TRAIN — Blender asset build runner.

Run from the project folder (the .bat files and the dev server do this for you):

  blender -b --factory-startup --python blender/build.py -- --asset carriage
  blender -b --factory-startup --python blender/build.py -- --all --preview

Every module in blender/assets/ is an asset. Each must define build() and may
define preview(). The result is written to assets/models/<name>.glb (atomically)
and recorded in assets/manifest.json, which the game reads at startup and the dev
server uses for hot reloading.
"""
import sys
import os
import json
import time
import hashlib
import importlib
import argparse
import traceback

BLENDER_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(BLENDER_DIR)
sys.path.insert(0, BLENDER_DIR)

import bpy  # noqa: E402
from lib import core  # noqa: E402

MODELS_DIR = os.path.join(PROJECT_DIR, 'assets', 'models')
PREVIEW_DIR = os.path.join(PROJECT_DIR, 'assets', 'previews')
MANIFEST = os.path.join(PROJECT_DIR, 'assets', 'manifest.json')


def all_assets():
    d = os.path.join(BLENDER_DIR, 'assets')
    return sorted(f[:-3] for f in os.listdir(d) if f.endswith('.py') and not f.startswith('_'))


def read_manifest():
    try:
        with open(MANIFEST, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {'models': {}}


def write_manifest(m):
    tmp = MANIFEST + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(m, f, indent=2)
    os.replace(tmp, MANIFEST)


def build_one(name, preview):
    t0 = time.time()
    core.reset_scene()
    core.MATERIAL_TILE.clear()
    core.MATERIAL_UV_KEEP.clear()
    mod = importlib.import_module('assets.' + name)
    importlib.reload(mod)
    info = mod.build() or {}
    stats = core.finalize(name, info.get('groups'))
    if hasattr(mod, 'post'):
        mod.post()
    os.makedirs(MODELS_DIR, exist_ok=True)
    path = os.path.join(MODELS_DIR, name + '.glb')
    size = core.export_glb(path)
    with open(path, 'rb') as f:
        version = hashlib.md5(f.read()).hexdigest()[:10]
    entry = dict(file=f'assets/models/{name}.glb', version=version, builtAt=time.strftime('%Y-%m-%d %H:%M:%S'),
                 bytes=size, buildSeconds=round(time.time() - t0, 1), meta=info.get('meta', {}), **stats)
    print(f'[build] {name}: {stats["triangles"]:,} tris, {stats["meshObjects"]} meshes, '
          f'{size / 1e6:.1f} MB, {entry["buildSeconds"]}s', flush=True)
    if preview and hasattr(mod, 'preview'):
        os.makedirs(PREVIEW_DIR, exist_ok=True)
        pv = mod.preview()
        out = os.path.join(PREVIEW_DIR, name + '.png')
        core.render_preview(out, pv['cam_loc'], pv['cam_target'], pv.get('lights', ()), lens=pv.get('lens', 20),
                            samples=pv.get('samples', 40))
        entry['preview'] = f'assets/previews/{name}.png'
        print(f'[build] {name}: preview -> {out}', flush=True)
    m = read_manifest()
    m.setdefault('models', {})[name] = entry
    write_manifest(m)
    return entry


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--asset', action='append', default=[])
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--preview', action='store_true', help='also render a Cycles preview PNG')
    a = ap.parse_args(argv)
    names = all_assets() if a.all or not a.asset else a.asset
    failed = 0
    for n in names:
        try:
            build_one(n, a.preview)
        except Exception:
            failed += 1
            print(f'[build] {n}: FAILED', flush=True)
            traceback.print_exc()
    print('[build] done' + (f' ({failed} failed)' if failed else ''), flush=True)
    if failed:
        sys.exit(1)


if __name__ == '__main__':
    main()
