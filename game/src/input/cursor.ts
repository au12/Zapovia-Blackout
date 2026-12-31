/**
 * The game's own cursor. It follows the pointer, but when the pointer rests it sticks to the thing or the place it is on,
 * so he can walk there while a trackpad is frozen by held keys. Arrow keys hop from thing to thing. Runs headless.
 */
import type { Ctx, Interactable, Vec3 } from '../contract';
import { job } from '../rules/job';
import { activeMode, aimPoint, aimRay, lookYaw, project } from '../camera';

type Anchor = { id: string } | { at: Vec3 } | { face: true };
export const CURSOR = {
  /** pointer still this long: stick, s */ rest: 0.08,
  /** sticks to a thing from this far off its ray, m */ stick: 0.27,
  /** a bare spot is dropped when he is this near, m */ near: 0.65,
  /** how fast the cursor finds the real pointer again */ join: 2.5,
  repeatAfter: 0.35, repeat: 0.2, hop: 0.12,
};
/** Things close together share the pointer: what the job needs wins, toys and other people's things give way. */
export const weight = (c: Ctx, i: Interactable): number => (job(c).target === i.id ? 0.65 : i.owner || (i as { toy?: unknown }).toy ? 1.5 : 1);
/** Is a drink what the job asks for? Then his face is easy to hit; otherwise the pointer must mean it. */
export const thirsty = (c: Ctx): boolean => c.state.measures === 0 || job(c).id.startsWith('measure');
const clamp = (v: number, m = 0.97) => Math.max(-m, Math.min(m, v));
const len = (v: number[]) => Math.hypot(...v);

export class Cursor {
  readonly at: [number, number] = [0, 0];
  /** steered with the arrow keys last */
  byKeys = false;
  private raw: [number, number] = [0, 0]; private rest: [number, number] = [0, 0]; private seen = false; private idle = 0; private anchor: Anchor | null = null; private bare = false; private held = 0;
  constructor(readonly c: Ctx) {}
  reset() { this.anchor = null; this.idle = 0; this.held = 0; this.bare = false; this.byKeys = false; this.at[0] = this.raw[0]; this.at[1] = this.raw[1]; }
  /** the thing it sticks to */
  get on(): string | null { return this.anchor && 'id' in this.anchor ? this.anchor.id : null; }

  step(raw: [number, number], dir: [number, number], dt: number): [number, number] {
    const dx = raw[0] - this.raw[0], dy = raw[1] - this.raw[1], d = Math.hypot(dx, dy);
    this.raw = [raw[0], raw[1]];
    if (d > 1e-5) {
      // a finger resting on a trackpad trembles: that is not a move
      const away = Math.hypot(raw[0] - this.rest[0], raw[1] - this.rest[1]);
      if (away > 0.005 || !this.anchor) { this.rest = [raw[0], raw[1]]; this.anchor = null; this.bare = false; this.idle = 0; this.byKeys = false; }
      if (!this.seen) { this.seen = true; this.at[0] = raw[0]; this.at[1] = raw[1]; }
      else if (!this.anchor) { const j = Math.min(1, d * CURSOR.join); this.at[0] += dx; this.at[1] += dy; this.at[0] += (raw[0] - this.at[0]) * j; this.at[1] += (raw[1] - this.at[1]) * j; }
      this.at[0] = clamp(this.at[0], 1); this.at[1] = clamp(this.at[1], 1);
    } else { this.idle += dt; if (this.idle < 0.05) this.rest = [raw[0], raw[1]]; }
    this.arrows(dir, dt);
    if (!this.anchor && !this.bare && this.idle > CURSOR.rest) this.stick();
    if (this.anchor) this.follow();
    return this.at;
  }

  private things(): Iterable<Interactable> { return this.c.world.interactables.values(); }
  private holds(id: string) { const h = this.c.hero; return h.held('L') === id || h.held('R') === id; }
  private drinks(): boolean { const h = this.c.hero, w = this.c.world.interactables; return (['L', 'R'] as const).some((s) => { const i = h.held(s) && (w.get(h.held(s)!) as { drink?: unknown; wear?: boolean } | undefined); return !!i && (!!i.drink || !!i.wear); }); }
  private stick(): void {
    const c = this.c, { origin: o, dir } = aimRay(c, this.at), hit = aimPoint(c), depth = len([hit[0] - o[0], hit[1] - o[1], hit[2] - o[2]]);
    const off = (p: Vec3): [number, number] => { const v = [p[0] - o[0], p[1] - o[1], p[2] - o[2]] as Vec3, t = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]; return [len([v[0] - dir[0] * t, v[1] - dir[1] * t, v[2] - dir[2] * t]), t]; };
    if (this.drinks() && activeMode(c) === 'third' && off(c.hero.head())[0] < (thirsty(c) ? 0.34 : 0.2)) { this.anchor = { face: true }; return; }
    let best: string | null = null, bd = 1;
    for (const i of this.things()) {
      if (this.holds(i.id) || (i as { snap?: boolean }).snap === false) continue;
      const [d, t] = off(i.gripPoint()), k = d / Math.max(i.catchRadius, CURSOR.stick) * weight(c, i);
      if (t > 0.1 && t < depth + 0.5 && k < bd) { bd = k; best = i.id; }
    }
    if (best) { this.anchor = { id: best }; return; }
    const p = c.hero.pelvis();
    if (activeMode(c) === 'third' && Math.hypot(hit[0] - p[0], hit[2] - p[2]) > CURSOR.near + 0.3) this.anchor = { at: hit }; else this.bare = true;
  }
  private follow(): void {
    const c = this.c, a = this.anchor!; let p: Vec3 | null;
    if ('face' in a) p = this.drinks() ? c.hero.head() : null;
    else if ('id' in a) p = this.holds(a.id) ? null : c.world.interactables.get(a.id)?.gripPoint() ?? null;
    else { const q = c.hero.pelvis(); p = activeMode(c) === 'third' && Math.hypot(a.at[0] - q[0], a.at[2] - q[2]) > CURSOR.near ? a.at : null; }
    const q = p && project(c, p);
    if (!q) { this.anchor = null; this.bare = true; return; } // stays where it is on the screen
    this.at[0] += (clamp(q[0]) - this.at[0]) * 0.35; this.at[1] += (clamp(q[1]) - this.at[1]) * 0.35;
  }
  private arrows(dir: [number, number], dt: number): void {
    if (!dir[0] && !dir[1]) { this.held = 0; return; }
    const go = this.held === 0 || this.held > CURSOR.repeatAfter; if (this.held > CURSOR.repeatAfter) this.held -= CURSOR.repeat;
    this.held += dt; this.byKeys = true; if (!go) return;
    const c = this.c, asp = 16 / 9, l = Math.hypot(...dir), ux = dir[0] / l, uy = dir[1] / l; let best: Anchor | null = null, bs = 1.4;
    const offer = (a: Anchor, p: Vec3, w = 1) => {
      const q = project(c, p); if (!q || Math.abs(q[0]) > 0.98 || Math.abs(q[1]) > 0.98) return;
      const x = (q[0] - this.at[0]) * asp, y = q[1] - this.at[1], along = x * ux + y * uy, side = Math.abs(x * uy - y * ux);
      if (along < 0.03 || side > along * 1.3) return;
      const s = (along + side * 1.8) * w; if (s < bs) { bs = s; best = a; }
    };
    for (const i of this.things()) if (!this.holds(i.id) && i.id !== this.on) offer({ id: i.id }, i.gripPoint(), (i as { drink?: unknown }).drink ? 0.45 : weight(c, i) > 1 ? 2.6 : weight(c, i)); // plates and toys only when nothing useful lies that way
    if (this.drinks()) offer({ face: true }, c.hero.head());
    if (best) { this.anchor = best; this.bare = false; }
    else { this.anchor = null; this.bare = false; this.idle = 0; this.at[0] = clamp(this.at[0] + ux * CURSOR.hop); this.at[1] = clamp(this.at[1] + uy * CURSOR.hop * asp); }
  }
  /** for tests */
  get heading() { return lookYaw(this.c); }
}
