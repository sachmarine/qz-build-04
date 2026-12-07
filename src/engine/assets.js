// Asset library: loads Blender-exported GLB models listed in assets/manifest.json
// and hot-swaps them when the dev server reports a new export.
import { GLTFLoader } from '../../vendor/addons/loaders/GLTFLoader.js';

export class AssetLibrary {
  constructor() {
    this.loader = new GLTFLoader();
    this.manifest = { models: {} };
    this.cache = new Map();       // name -> gltf
    this.listeners = new Map();   // name -> [callback(gltf, oldGltf)]
  }

  async init() {
    try {
      const r = await fetch('assets/manifest.json', { cache: 'no-store' });
      if (r.ok) this.manifest = await r.json();
    } catch { /* no manifest: fall back to default file names */ }
    return this;
  }

  url(name, version) {
    const e = this.manifest.models?.[name];
    const file = e?.file || `assets/models/${name}.glb`;
    return `${file}?v=${encodeURIComponent(version || e?.version || 'dev')}`;
  }

  async load(name, version, onProgress) {
    const gltf = await this.loader.loadAsync(this.url(name, version),
      onProgress && (e => e.total && onProgress(Math.min(1, e.loaded / e.total))));
    this.cache.set(name, gltf);
    return gltf;
  }

  get(name) { return this.cache.get(name); }

  /** Register a callback that rebuilds whatever uses this model after a hot reload. */
  onChange(name, cb) {
    if (!this.listeners.has(name)) this.listeners.set(name, []);
    this.listeners.get(name).push(cb);
  }

  /** Called by the dev client. Returns false if the game doesn't use this model yet. */
  async hotReload(name, version) {
    if (!this.listeners.has(name)) return false;
    const old = this.cache.get(name);
    const gltf = await this.load(name, version);
    for (const cb of this.listeners.get(name)) cb(gltf, old);
    if (old) disposeObject(old.scene);
    return true;
  }
}

export function disposeObject(root) {
  root.traverse(o => {
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const k in m) if (m[k]?.isTexture) m[k].dispose();
      m.dispose();
    }
  });
}
