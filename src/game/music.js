// The theme on menu screens. Fades in when wanted, fades out and rewinds when not.
export class Music {
  constructor(src, vol = 0.55) {
    this.a = new Audio(src); this.a.loop = true; this.a.volume = 0; this.a.preload = 'auto';
    this.vol = vol; this.want = false; this.pending = false; this.lastTry = 0; this.wantT = 0; this.blocked = false;
    // browsers only allow sound after a click or key: when that comes, start the 1 s wait over
    const kick = () => { if (this.blocked) { this.blocked = false; this.wantT = 0; this.lastTry = 0; } };
    for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, kick, true);
  }
  tryPlay(force) {
    const now = performance.now();
    if (!this.a.paused || this.pending || (!force && now - this.lastTry < 1000)) return;
    this.lastTry = now; this.pending = true;
    this.a.play().catch(() => { this.blocked = true; }).finally(() => { this.pending = false; });
  }
  update(dt, want) {
    this.want = want;
    this.wantT = want ? this.wantT + dt : 0;
    const go = want && (!this.a.paused || this.wantT >= 1);       // a second of silence first, then it fades in
    if (go) this.tryPlay(false);
    want = go;
    const v = this.a.volume, target = want ? this.vol : 0;
    this.a.volume = target > v ? Math.min(target, v + dt * 0.45) : Math.max(target, v - dt * 0.8);
    if (!want && this.a.volume === 0 && !this.a.paused) { this.a.pause(); this.a.currentTime = 0; }
  }
}
