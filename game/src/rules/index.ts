import type { Ctx, FlatId, Module, Result, Stage } from '../contract';
import type { WorldX } from '../world';
import type { CircuitX } from '../circuit';
import { STAMPS, type StampResult } from '../story/stamps';
import { Beats } from './beats';
export { job, type Job } from './job';
/** the result as it is sent: with stamps, and what the form writer needs */
export interface ResultX extends Result { stamps: StampResult[]; notes: string[]; route: 'tape' | 'earth' | 'pipe' | 'neighbor' | 'lead' | 'fork' | 'none'; uses: Record<string, number>; darkFish: number }

/** Seconds of steady light in flat 12 that pass the job, and seconds in the officer's grip that end it. */
export const WIN_HOLD = 10, /** if nobody fetches Tikhon, steady light for this long does it too */ LONG_HOLD = 60, LOSE_HOLD = 3, CURTAIN = 4;
const FLATS: FlatId[] = ['f11', 'f12', 'f13', 'f14', 'f16'];

export function createRules(): Module & { progress(): number } {
  let c: Ctx, beats: Beats, uses: Record<string, number> = {}, heat = 0, fish = 0, polish = 0, polishing = false, tea = false, lit = 0, grip = 0, held = false, curtain = 0, thanked = false, falls = 0, shocks = 0, broken = 0, blackouts = 0, lastDark = -9, result: Result | null = null;
  const dark = new Set<FlatId>();
  const zero = () => { lit = grip = curtain = falls = shocks = broken = blackouts = 0; lastDark = -9; held = thanked = false; result = null; dark.clear(); uses = {}; heat = fish = polish = 0; polishing = tea = false; };
  const playing = () => c.state.phase === 'play';
  const setStage = (n: number) => {
    const s = Math.max(0, Math.min(3, n)) as Stage;
    if (s !== c.state.stage) { c.state.stage = s; c.hero.setStage(s); c.bus.emit('stage', { stage: s }); }
  };
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  function finish(won: boolean) {
    const flatsLit = FLATS.filter((f) => c.circuit.flatPowered(f)), charges: string[] = [];
    if (dark.size) charges.push(`Depriving ${plural(dark.size, 'flat')} of electricity`);
    if (shocks) charges.push(`Unlicensed use of the body as a conductor, ${plural(shocks, 'count')}`);
    if (falls) charges.push(`Lying down on duty, ${plural(falls, 'count')}`);
    if (broken) charges.push(`Destruction of property, ${plural(broken, 'item')}`);
    if (!won) charges.push('Being held by an officer while still explaining');
    if (!charges.length) charges.push('None. The committee is suspicious.');
    const w = c.world as WorldX, p = w.panel, x = c.circuit as CircuitX, at = p?.ends.get('wire-n12')?.at, wedged = (id: string) => !!p?.wedges.has(id), n = (id: string) => uses[id] ?? 0;
    const route: ResultX['route'] = !won ? 'none' : wedged('fork') || wedged('pan') ? 'fork' : p?.plugIn('socket-f12') ? 'lead' : at === 'stud-n12' ? 'tape' : at === 'stud-pipe' ? 'pipe' : at === 'stud-pe' ? 'earth' : 'neighbor';
    const got: Record<string, boolean> = {
      proper: route === 'tape' && x.flatPowered('f11') && x.flatPowered('f13'), announced: w.signUp, quiet: heat <= 2, upright: falls === 0, insulated: shocks === 0, fish: won && fish < 60, dressed: won && w.hats?.length > 0, fork: won && (route === 'fork' && wedged('fork') || w.fuse?.inside === 'fork'), lent: won && w.fuse?.inside === 'fuse-lent', guest: tea, post: w.letterGiven,
      sausage: n('wedged-sausage') > 0, hats: n('three-hats') > 0, duel: n('duel-won') > 0, song: n('accordion-song') > 0, chute: n('chute') >= 5, cat: n('cat-leap') >= 3, polish: polish > 20, trick: n('trick-shot') > 0,
    };
    const notes = Object.keys(uses);
    const full: ResultX = { won, time: c.state.time, measures: c.state.measures, blackouts, falls, shocks, flatsLit, charges, stamps: STAMPS.map((s) => ({ ...s, got: !!got[s.id] })), notes, route, uses: { ...uses }, darkFish: Math.round(fish) }; result = full;
    c.state.phase = won ? 'won' : 'lost'; curtain = CURTAIN;
    c.bus.emit('game:phase', { phase: c.state.phase });
  }
  return {
    name: 'rules',
    /** 0..1 toward the pass */
    progress: () => Math.min(1, lit / ((c?.world as WorldX | undefined)?.fuse ? LONG_HOLD : WIN_HOLD)),
    init(ctx) {
      c = ctx; beats = new Beats(c); const b = c.bus;
      b.on('prop:use', (e) => { if (!playing()) return; if (e.by === 'hero') uses[e.id] = (uses[e.id] ?? 0) + 1; if (e.by === 'hero' && /^bell-(f12|dead)$/.test(e.id) && (e as { flat?: FlatId }).flat !== 'f11') beats.rang = true; if (e.id === 'sausage' && e.by === 'hero') setStage(c.state.stage - 1); if (e.id === 'polisher') polishing = true; if (e.id === 'polisher-off') polishing = false; });
      b.on('section:refused', (e) => { if (e.section === 'door') beats.refused = true; beats.moved(); });
      b.on('terminal:connect', (e) => { if (playing() && e.via === 'sausage') uses['wedged-sausage'] = 1; });
      b.on('npc:event', (e) => { if (e.npc !== 'tikhon') return; if (e.kind === 'thanking') beats.thanking = true; if (e.kind === 'notlit') beats.thanking = false; if (e.kind === 'thanked' && c.circuit.flatPowered('f12')) thanked = true; });
      b.on('heat', (e) => { heat = Math.max(heat, e.level); });
      b.on('hero:drink', () => { if (playing()) { c.state.measures++; setStage(c.state.stage + 1); } });
      b.on('hero:tea', () => { if (playing()) { tea = true; setStage(c.state.stage - 1); } });
      b.on('hero:fall', () => { if (playing()) { falls++; beats.fell(); } });
      b.on('hero:shock', () => { if (playing()) shocks++; });
      b.on('prop:break', () => { if (playing()) broken++; });
      b.on('flat:power', (e) => { if (!playing() || e.on || e.flat === 'f12') return; dark.add(e.flat); if (c.state.time - lastDark > 1) blackouts++; lastDark = c.state.time; /* the main takes all flats at once: one blackout */ });
      b.on('police', (e) => { held = e.state === 'holding'; if (!held) grip = 0; });
    },
    reset() { zero(); beats?.reset(); c.hero.setStage(0); },
    fixed(dt) {
      if (playing()) {
        const w = c.world as WorldX, fuse = w.fuse, on = c.circuit.flatPowered('f12'), whole = !fuse || fuse.good || !!w.panel?.plugIn('socket-f12');
        lit = on && whole ? lit + dt : 0; if (on) beats.lit = true; else beats.thanking = false;
        if (!c.circuit.flatPowered('f16')) fish += dt; if (polishing) polish += dt;
        grip = held ? grip + dt : 0;
        if (fuse ? on && (thanked || lit >= LONG_HOLD) : lit >= WIN_HOLD) finish(true); else if (grip >= LOSE_HOLD) finish(false); else beats.step(WIN_HOLD - lit, dt);
      } else if (result && curtain > 0 && (curtain -= dt) <= 0) {
        c.bus.emit('result', result);
        c.state.phase = 'tribunal'; c.bus.emit('game:phase', { phase: 'tribunal' });
      }
    },
  };
}
