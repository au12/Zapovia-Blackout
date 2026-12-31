/** Keyboard, trackpad and mouse. Nothing needs a drag. Held keys survive nothing: blur or a hidden tab releases everything. */
import type { Ctx, Input, Module } from '../contract';
import { markInput } from './activity';
import { Cursor } from './cursor';
export { lastInput } from './activity';

type Held = 'legL' | 'legR' | 'bow' | 'lean' | 'handL' | 'handR';
type Edge = 'toggleCamera' | 'pause' | 'restart';
/** By key position, so the layout is the same on every keyboard. */
const HELD: Record<string, Held> = { KeyA: 'legL', KeyD: 'legR', KeyW: 'bow', KeyS: 'lean', KeyQ: 'handL', KeyE: 'handR' };
const ARROW: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const EDGE: Record<string, Edge> = { KeyV: 'toggleCamera', Escape: 'pause', KeyR: 'restart' };
const HELD_ALL: Held[] = ['legL', 'legR', 'bow', 'lean', 'handL', 'handR'];
const EDGE_ALL: Edge[] = ['toggleCamera', 'pause', 'restart'];

export function blankInput(): Input {
  return { legL: false, legR: false, bow: false, lean: false, handL: false, handR: false, aim: [0, 0], toggleCamera: false, pause: false, restart: false };
}

/** Pure state: events go in, one fixed step reads out. No DOM, so tests can drive it. */
export class InputState {
  readonly out: Input;
  private down = new Set<Held>();
  /** pressed since the last step: a tap shorter than one step still counts for one step */
  private tapped = new Set<Held>();
  private edges = new Set<Edge>();
  private raw: [number, number] = [0, 0];
  private arrows = new Map<string, [number, number]>(); private hops: [number, number] = [0, 0];
  cursor: Cursor | null = null;
  private rest: [number, number] = [0, 0]; private known = false;
  constructor(out: Input = blankInput()) { this.out = out; }
  arrow(code: string, on: boolean) { const a = ARROW[code]; if (!a) return; if (on) { this.arrows.set(code, a); this.hops = [a[0], a[1]]; } else this.arrows.delete(code); }
  press(k: Held) { this.down.add(k); this.tapped.add(k); }
  release(k: Held) { this.down.delete(k); }
  edge(k: Edge) { this.edges.add(k); }
  move(x: number, y: number) { this.raw = [x, y]; }
  clear() { this.down.clear(); this.tapped.clear(); this.edges.clear(); this.arrows.clear(); this.hops = [0, 0]; }
  step(gain = 1, dt = 1 / 60) {
    const far = Math.hypot(this.raw[0] - this.rest[0], this.raw[1] - this.rest[1]) > 0.005; // a finger trembling on the pad is rest
    if (this.cursor && (far || !this.known || this.down.size || this.tapped.size || this.edges.size || this.arrows.size || this.hops[0] || this.hops[1])) { this.known = true; this.rest = [this.raw[0], this.raw[1]]; markInput(this.cursor.c); }
    const o = this.out, c = (v: number) => Math.max(-1, Math.min(1, v * gain));
    for (const k of HELD_ALL) o[k] = this.down.has(k) || this.tapped.has(k);
    for (const k of EDGE_ALL) o[k] = this.edges.has(k);
    const p: [number, number] = [c(this.raw[0]), c(this.raw[1])], d: [number, number] = [this.hops[0], this.hops[1]];
    if (this.arrows.size) { d[0] = d[1] = 0; for (const a of this.arrows.values()) { d[0] += a[0]; d[1] += a[1]; } }
    const q = this.cursor?.step(p, d, dt) ?? p; o.aim[0] = q[0]; o.aim[1] = q[1]; this.hops = [0, 0];
    this.tapped.clear(); this.edges.clear();
  }
}

export interface Scheme { /** what the pointer probably is */ pointer: 'trackpad' | 'mouse'; /** he aims with the arrow keys */ keys: boolean; mac: boolean }
/** A guess from what the device does: trackpads scroll in small uneven steps, wheels in big equal ones. */
class Device {
  readonly mac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
  score = this.mac ? 2 : -1; keys = false;
  wheel(e: { deltaMode: number; deltaX: number; deltaY: number }) {
    const y = Math.abs(e.deltaY), notch = e.deltaMode === 1 || (y >= 100 && e.deltaX === 0 && y % 20 === 0);
    this.vote(notch ? -1 : (y > 0 && y < 40) || e.deltaX !== 0 ? 0.25 : 0);
  }
  vote(n: number) { this.score = Math.max(-4, Math.min(4, this.score + n)); }
  get(): Scheme { return { pointer: this.score > 0 ? 'trackpad' : 'mouse', keys: this.keys, mac: this.mac }; }
}
const device = new Device();
/** Which hints to show. Changes as he plays, so ask again each time. */
export function scheme(): Scheme { return device.get(); }

export function createInput(canvas: HTMLElement): Module & Input {
  const state = new InputState(), off: (() => void)[] = [];
  let ctx: Ctx | null = null;
  const listen = (t: EventTarget, type: string, f: (e: any) => void) => {
    const opt = { passive: false };
    t.addEventListener(type, f, opt); off.push(() => t.removeEventListener(type, f));
  };
  const typing = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    return !!t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName ?? ''));
  };
  // Ctrl-click is the Mac's right click
  const hand = (e: MouseEvent): Held | null => (e.button === 2 || (e.button === 0 && e.ctrlKey) ? 'handR' : e.button === 0 ? 'handL' : null);
  const buttons = new Map<number, Held>();
  const letUp = (b: number) => { const h = buttons.get(b); if (h) { state.release(h); buttons.delete(b); } };
  const aim = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) state.move(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
  };
  const clear = () => { state.clear(); buttons.clear(); };
  const live = () => ctx?.state.phase === 'play';
  if (typeof window !== 'undefined') {
    document.documentElement.style.overscrollBehavior = 'none'; // two fingers sideways would leave the page
    listen(window, 'keydown', (e: KeyboardEvent) => {
      if (/^(Control|Shift|Alt)/.test(e.code)) return; // on its own it does nothing: Ctrl may be the start of a Ctrl-click
      // macOS sends no keyup while Cmd is down, so a shortcut would leave a leg in the air
      if (e.ctrlKey || e.metaKey || e.altKey) { clear(); return; }
      if (typing(e)) return;
      const h = HELD[e.code], g = EDGE[e.code];
      if (h) { if (!e.repeat) state.press(h); if (live()) e.preventDefault(); }
      else if (g && !e.repeat) state.edge(g);
      else if (ARROW[e.code] && live()) { if (!e.repeat) state.arrow(e.code, true); device.keys = true; e.preventDefault(); }
      else if (e.code === 'Space' && live()) e.preventDefault(); // would press a button that still has the focus, or scroll
    });
    listen(window, 'keyup', (e: KeyboardEvent) => { const h = HELD[e.code]; if (h) state.release(h); state.arrow(e.code, false); });
    listen(window, 'blur', clear);
    listen(document, 'visibilitychange', () => { if (document.hidden) clear(); });
    listen(window, 'contextmenu', (e: Event) => { if (live()) e.preventDefault(); });
    listen(canvas, 'dragstart', (e: Event) => e.preventDefault());
    listen(window, 'wheel', (e: WheelEvent) => { device.wheel(e); if (live()) e.preventDefault(); }); // scroll and pinch do nothing here
    for (const t of ['gesturestart', 'gesturechange']) listen(window, t, (e: Event) => { if (live()) e.preventDefault(); }); // Safari's pinch
    // Pointer events report only the first button of a chord, so both hands at once need mouse events for the buttons.
    listen(canvas, 'pointerdown', (e: PointerEvent) => { aim(e); try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } });
    listen(canvas, 'mousedown', (e: MouseEvent) => {
      const h = hand(e); if (h) { letUp(e.button); buttons.set(e.button, h); state.press(h); }
      if (e.button === 1) device.vote(-4);
      canvas.focus?.({ preventScroll: true }); e.preventDefault();
    });
    listen(window, 'mouseup', (e: MouseEvent) => letUp(e.button));
    listen(window, 'pointermove', (e: PointerEvent) => {
      aim(e); if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) device.keys = false;
      // a button let go outside the window never sends mouseup
      if (e.pointerType === 'mouse') { if (!(e.buttons & 3)) { letUp(0); letUp(2); } }
    });
    listen(canvas, 'pointercancel', () => { letUp(0); letUp(2); });
  }
  return Object.assign(state.out, {
    name: 'input',
    init(c: Ctx) { ctx = c; state.cursor = new Cursor(c); },
    fixed() { state.step(ctx?.settings.mouse || 1); },
    reset() { clear(); state.cursor?.reset(); },
    dispose() { off.splice(0).forEach(f => f()); },
  });
}
