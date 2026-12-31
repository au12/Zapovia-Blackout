import type { Ctx, FlatId, Module, Result, Stage } from '../contract';

/** Seconds of steady light in flat 12 that pass the job, and seconds in the officer's grip that end it. */
export const WIN_HOLD = 10, LOSE_HOLD = 3, CURTAIN = 4;
const FLATS: FlatId[] = ['f11', 'f12', 'f13', 'f14', 'f16'];

export function createRules(): Module & { progress(): number } {
  let c: Ctx, lit = 0, grip = 0, held = false, curtain = 0, falls = 0, shocks = 0, broken = 0, blackouts = 0, lastDark = -9, result: Result | null = null;
  const dark = new Set<FlatId>();
  const zero = () => { lit = grip = curtain = falls = shocks = broken = blackouts = 0; lastDark = -9; held = false; result = null; dark.clear(); };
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
    result = { won, time: c.state.time, measures: c.state.measures, blackouts, falls, shocks, flatsLit, charges };
    c.state.phase = won ? 'won' : 'lost'; curtain = CURTAIN;
    c.bus.emit('game:phase', { phase: c.state.phase });
  }
  return {
    name: 'rules',
    /** 0..1 toward the pass */
    progress: () => Math.min(1, lit / WIN_HOLD),
    init(ctx) {
      c = ctx; const b = c.bus;
      b.on('hero:drink', () => { if (playing()) { c.state.measures++; setStage(c.state.stage + 1); } });
      b.on('hero:tea', () => { if (playing()) setStage(c.state.stage - 1); });
      b.on('hero:fall', () => { if (playing()) falls++; });
      b.on('hero:shock', () => { if (playing()) shocks++; });
      b.on('prop:break', () => { if (playing()) broken++; });
      b.on('flat:power', (e) => { if (!playing() || e.on || e.flat === 'f12') return; dark.add(e.flat); if (c.state.time - lastDark > 1) blackouts++; lastDark = c.state.time; /* the main takes all flats at once: one blackout */ });
      b.on('police', (e) => { held = e.state === 'holding'; if (!held) grip = 0; });
    },
    reset() { zero(); c.hero.setStage(0); },
    fixed(dt) {
      if (playing()) {
        lit = c.circuit.flatPowered('f12') ? lit + dt : 0;
        grip = held ? grip + dt : 0;
        if (lit >= WIN_HOLD) finish(true); else if (grip >= LOSE_HOLD) finish(false);
      } else if (result && curtain > 0 && (curtain -= dt) <= 0) {
        c.bus.emit('result', result);
        c.state.phase = 'tribunal'; c.bus.emit('game:phase', { phase: 'tribunal' });
      }
    },
  };
}
