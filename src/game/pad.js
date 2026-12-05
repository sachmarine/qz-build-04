// Xbox / standard gamepad support (browser Gamepad API).
// Buttons are turned into the same key presses the keyboard makes, so every game action
// (doors, hiding, searching, the relay, guides...) works with no extra code paths.

const DEAD = 0.18;
// standard mapping: 0 A, 1 B, 2 X, 3 Y, 8 View, 9 Menu, 10 L3, 12-15 D-pad up/down/left/right
export const BUTTON_KEYS = { 0: 'KeyE', 1: 'KeyC', 2: 'KeyQ', 3: 'KeyF', 8: 'Tab', 9: 'KeyI', 10: 'ShiftLeft',
                             13: 'KeyM', 14: 'Digit1', 12: 'Digit2', 15: 'Digit3' };

export class Pad {
  constructor() {
    this.index = null;            // which gamepad slot we use
    this.prev = [];               // button states last frame
    this.lx = 0; this.ly = 0; this.rx = 0; this.ry = 0; this.mag = 0;
    this.seenInput = false;       // a button was pressed since the last connect
    addEventListener('gamepadconnected', e => { if (this.index === null) this.index = e.gamepad.index; });
    addEventListener('gamepaddisconnected', e => { if (e.gamepad.index === this.index) { this.index = null; this.prev = []; } });
  }
  get gp() {
    const all = navigator.getGamepads ? navigator.getGamepads() : [];
    if (this.index !== null && all[this.index]) return all[this.index];
    for (const g of all) if (g && g.connected) { this.index = g.index; return g; }
    this.index = null; return null;
  }
  get connected() { return !!this.gp; }

  /** Read the pad. onDown(i)/onUp(i) fire on button edges. Returns true if anything was touched. */
  poll(onDown, onUp) {
    const g = this.gp;
    if (!g) { this.lx = this.ly = this.rx = this.ry = this.mag = 0; return false; }
    const dz = v => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));
    this.lx = dz(g.axes[0] || 0); this.ly = dz(g.axes[1] || 0);
    this.rx = dz(g.axes[2] || 0); this.ry = dz(g.axes[3] || 0);
    this.mag = Math.min(1, Math.hypot(this.lx, this.ly));
    let touched = this.mag > 0 || Math.abs(this.rx) + Math.abs(this.ry) > 0;
    g.buttons.forEach((b, i) => {
      const down = b.pressed || b.value > 0.5;
      if (down && !this.prev[i]) { touched = true; this.seenInput = true; onDown?.(i); }
      if (!down && this.prev[i]) onUp?.(i);
      this.prev[i] = down;
    });
    return touched;
  }
  held(i) { return !!this.prev[i]; }

  rumble(ms, strong = 0.6, weak = 0.6) {
    const a = this.gp?.vibrationActuator;
    if (!a) return;
    try { a.playEffect(a.type || 'dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch { /* not supported */ }
  }
}

/** Swap keyboard words in a hint for controller buttons. */
export function padText(t) {
  return t
    .replace(/\bHOLD\s+E\b/g, 'HOLD Ⓐ').replace(/hold E\b/g, 'hold Ⓐ').replace(/tap E\b/g, 'tap Ⓐ').replace(/\bE —/g, 'Ⓐ —').replace(/\bE to\b/g, 'Ⓐ to')
    .replace(/\bE again\b/g, 'Ⓐ again').replace(/\bQ —/g, 'Ⓧ —').replace(/\bQ to\b/g, 'Ⓧ to')
    .replace(/press F\b/g, 'press Ⓨ').replace(/· F flashlight/g, '· Ⓨ flashlight').replace(/\bTAB\b/g, 'VIEW');
}
