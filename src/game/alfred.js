// Alfred: a passenger from before. One yellow note per carriage, stuck on the inside of a washroom door at about
// eye height, a little off to the side: in the second washroom you hide in (so almost everyone finds it, but not
// quite everyone). Each carriage he remembers a little less of himself. E reads it, but only while you're looking
// right at it (otherwise E is still the door).
import * as THREE from 'three';

const TEXT = {
  1: 'ALFRED WAS HERE.\nDAY 3',
  2: 'ALFERD WAS HERE.\nDAY 41',
  3: 'ALFRD? WAS HERE.\nTAY 93',
};
const FONT = "'Caveat','Segoe Script','Bradley Hand','Comic Sans MS',cursive";

export class Alfred {
  constructor(scene) {
    this.scene = scene;
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = 256;
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.92 }));
    this.mesh.name = 'AlfredNote'; this.mesh.visible = false;
    scene.add(this.mesh);                                   // (hidden in the scene from the start: the warm-up compiles it)
    this.level = 0; this.wc = null; this.hides = 0; this.seen = false;
  }
  text() { return TEXT[this.level] || ''; }

  /** A new carriage: a new note, not stuck up anywhere yet. */
  reset(level) {
    this.level = level; this.wc = null; this.hides = 0; this.seen = false;
    if (this.mesh.parent !== this.scene) this.scene.attach(this.mesh);
    this.mesh.visible = false;
    this.draw();
  }
  draw() {
    const g = this.cv.getContext('2d'), W = 256;
    const bg = g.createLinearGradient(0, 0, W, W); bg.addColorStop(0, '#f6e27a'); bg.addColorStop(1, '#e3c652');
    g.fillStyle = bg; g.fillRect(0, 0, W, W);
    g.fillStyle = 'rgba(120,90,20,0.18)'; g.fillRect(0, 0, W, 18);                        // the sticky strip, a little darker
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.moveTo(W, W); g.lineTo(W - 46, W); g.lineTo(W, W - 46); g.fill();   // a curled corner
    g.save(); g.translate(W / 2, W / 2 + 6); g.rotate(-0.05);
    g.fillStyle = '#2a2318'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines = this.text().split('\n');
    lines.forEach((l, i) => { g.font = `${i ? 40 : 36}px ${FONT}`; g.fillText(l, (i % 2 ? 6 : -4), (i - (lines.length - 1) / 2) * 52); });
    g.restore();
    this.tex.needsUpdate = true;
  }

  /** You've gone into a washroom to hide: the second time in this carriage, the note is there. */
  onHide(wc) {
    if (this.wc || !TEXT[this.level] || !wc?.door || !wc.doorFace) return;
    if (++this.hides < 2) return;
    this.wc = wc;
    const door = wc.door, rot = door.rotation.y, n = wc.normal;
    door.rotation.y = wc.baseRot; door.updateMatrixWorld(true);          // (stuck on with the door shut)
    const side = Math.random() < 0.5 ? -1 : 1;
    const p = wc.doorFace.clone().addScaledVector(n, -0.065); p.y = 1.72;   // (the inside face of the door) p.z += side * 0.15;
    if (this.mesh.parent !== this.scene) this.scene.attach(this.mesh);
    this.mesh.position.copy(p); this.mesh.rotation.set(0, 0, 0);
    this.mesh.lookAt(p.clone().addScaledVector(n, -1));                // its face towards the inside of the washroom
    this.mesh.rotateZ((Math.random() - 0.5) * 0.25);
    this.mesh.updateMatrixWorld(true);
    door.attach(this.mesh);                                             // it opens with the door
    door.rotation.y = rot; door.updateMatrixWorld(true);
    this.mesh.visible = true;
  }

  /** Looking straight at it, from inside its washroom? */
  looking(camera, hiding) {
    if (!this.wc || hiding !== this.wc || !this.mesh.visible) return false;
    const to = this.mesh.getWorldPosition(new THREE.Vector3()).sub(camera.position);
    if (to.length() > 1.5) return false;
    return camera.getWorldDirection(new THREE.Vector3()).dot(to.normalize()) > 0.985;
  }
}
