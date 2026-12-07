// What you see through the windows: a dark tunnel wall rushing past, with
// occasional sodium work-lights sweeping along the carriage.
import * as THREE from 'three';

export class Tunnel {
  constructor(scene, { from = 12, to = -75, radius = 3.4, speed = 16 } = {}) {
    this.speed = speed;
    const len = from - to;
    const tex = new THREE.CanvasTexture(paintTunnelWall());
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(len / 6, 3);
    tex.anisotropy = 4;
    this.tex = tex;
    const geo = new THREE.CylinderGeometry(radius, radius, len, 40, 1, true);
    geo.rotateX(Math.PI / 2);
    // swap UVs so the texture runs along the tunnel
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) { const u = uv.getX(i); uv.setXY(i, uv.getY(i), u); }
    const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.BackSide, roughness: 0.95, color: 0x5a5a58 });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.set(0, 1.0, (from + to) / 2);
    scene.add(this.mesh);
    // passing work lights (outside the carriage walls)
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff9a3c, 0, 5.5, 2);
      l.position.set(i % 2 ? 2.4 : -2.4, 1.9, to + i * len / 3);
      scene.add(l);
      this.lights.push(l);
    }
    this.from = from; this.to = to;
  }

  /** After the route change (carriage 2): newer, paler tunnel, brighter work lights, faster. */
  setRoute(n) {
    this.mesh.material.color.set(n > 1 ? 0x8e908a : 0x5a5a58);
    for (const l of this.lights) l.color.set(n > 1 ? 0xdfe8ff : 0xff9a3c);
    this.speed = n > 1 ? 22 : 16;
  }

  update(dt, speedFactor = 1) {
    const v = this.speed * speedFactor;
    this.tex.offset.x -= (v * dt) / 6;
    for (const l of this.lights) {
      l.position.z += v * dt;
      if (l.position.z > this.from) l.position.z = this.to + Math.random() * 6;
      l.intensity = 9 * speedFactor;
    }
  }
}

export function paintTunnelWall() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#1c1d1d'; g.fillRect(0, 0, 512, 256);
  // soot-streaked concrete with brick courses and ribs
  for (let i = 0; i < 3000; i++) {
    const s = Math.random() * 18 + 2;
    g.fillStyle = `rgba(${40 + Math.random() * 30},${38 + Math.random() * 25},${35 + Math.random() * 20},${Math.random() * 0.15})`;
    g.fillRect(Math.random() * 512, Math.random() * 256, s * 3, s);
  }
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1;
  for (let y = 0; y < 256; y += 16) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke();
    for (let x = (y / 16) % 2 ? 0 : 24; x < 512; x += 48) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 16); g.stroke(); }
  }
  for (const x of [0, 256]) {           // structural ribs
    const grd = g.createLinearGradient(x, 0, x + 40, 0);
    grd.addColorStop(0, 'rgba(0,0,0,.7)'); grd.addColorStop(0.5, 'rgba(70,66,60,.5)'); grd.addColorStop(1, 'rgba(0,0,0,.7)');
    g.fillStyle = grd; g.fillRect(x, 0, 40, 256);
  }
  for (let i = 0; i < 40; i++) {         // water stains running down
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.3})`;
    g.fillRect(Math.random() * 512, 0, 2 + Math.random() * 6, 256);
  }
  return c;
}
