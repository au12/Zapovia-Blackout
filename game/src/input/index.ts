/** Keyboard and mouse. Held keys survive nothing: blur, a hidden tab or a lost pointer releases everything. */
import type { Ctx, Input, Module } from '../contract';

type Held = 'legL' | 'legR' | 'bow' | 'lean' | 'handL' | 'handR';
type Edge = 'toggleCamera' | 'pause' | 'restart';
/** By key position, so the layout is the same on every keyboard. */
const HELD: Record<string, Held> = { KeyA: 'legL', KeyD: 'legR', KeyW: 'bow', KeyS: 'lean' };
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
  constructor(out: Input = blankInput()) { this.out = out; }
  press(k: Held) { this.down.add(k); this.tapped.add(k); }
  release(k: Held) { this.down.delete(k); }
  edge(k: Edge) { this.edges.add(k); }
  move(x: number, y: number) { this.raw = [x, y]; }
  clear() { this.down.clear(); this.tapped.clear(); this.edges.clear(); }
  step(gain = 1) {
    const o = this.out, c = (v: number) => Math.max(-1, Math.min(1, v * gain));
    for (const k of HELD_ALL) o[k] = this.down.has(k) || this.tapped.has(k);
    for (const k of EDGE_ALL) o[k] = this.edges.has(k);
    o.aim[0] = c(this.raw[0]); o.aim[1] = c(this.raw[1]);
    this.tapped.clear(); this.edges.clear();
  }
}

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
  const hand = (b: number): Held | null => (b === 0 ? 'handL' : b === 2 ? 'handR' : null);
  const aim = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) state.move(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
  };
  const clear = () => state.clear();
  if (typeof window !== 'undefined') {
    listen(window, 'keydown', (e: KeyboardEvent) => {
      // macOS sends no keyup while Cmd is down, so a shortcut would leave a leg in the air
      if (e.ctrlKey || e.metaKey || e.altKey) { clear(); return; }
      if (typing(e)) return;
      const h = HELD[e.code], g = EDGE[e.code];
      if (h) { if (!e.repeat) state.press(h); e.preventDefault(); }
      else if (g && !e.repeat) state.edge(g);
    });
    listen(window, 'keyup', (e: KeyboardEvent) => { const h = HELD[e.code]; if (h) state.release(h); });
    listen(window, 'blur', clear);
    listen(document, 'visibilitychange', () => { if (document.hidden) clear(); });
    listen(canvas, 'contextmenu', (e: Event) => e.preventDefault());
    listen(canvas, 'dragstart', (e: Event) => e.preventDefault());
    // Pointer events report only the first button of a chord, so both hands at once need mouse events for the buttons.
    listen(canvas, 'pointerdown', (e: PointerEvent) => { aim(e); try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } });
    listen(canvas, 'mousedown', (e: MouseEvent) => { const h = hand(e.button); if (h) state.press(h); canvas.focus?.({ preventScroll: true }); e.preventDefault(); });
    listen(window, 'mouseup', (e: MouseEvent) => { const h = hand(e.button); if (h) state.release(h); });
    listen(window, 'pointermove', (e: PointerEvent) => {
      aim(e);
      // a button let go outside the window never sends mouseup
      if (e.pointerType === 'mouse') { if (!(e.buttons & 1)) state.release('handL'); if (!(e.buttons & 2)) state.release('handR'); }
    });
    listen(canvas, 'pointercancel', () => { state.release('handL'); state.release('handR'); });
  }
  return Object.assign(state.out, {
    name: 'input',
    init(c: Ctx) { ctx = c; },
    fixed() { state.step(ctx?.settings.mouse || 1); },
    reset: clear,
    dispose() { off.splice(0).forEach(f => f()); },
  });
}
