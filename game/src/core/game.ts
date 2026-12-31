import type { CircuitApi, Ctx, GameState, Hero, Input, Module, NpcApi, Phase, RenderApi, Settings, Sim, WorldApi } from '../contract';
import { createBus, type LoggedBus } from './bus';
import { createRng } from './rng';
import { DT, createStepper } from './loop';
import { resetLens, stepLens } from './lens';
import { buildReport } from './report';
import * as S from './stubs';

/** What the menus can do. */
export interface GameActions {
  start(): void; pause(): void; resume(): void; restart(): void; toggleCamera(): void;
  /** the debug report as plain text */
  report(): string;
}
export type Slot = 'sim' | 'input' | 'hero' | 'world' | 'circuit' | 'npc' | 'rules' | 'comedy' | 'render' | 'audio' | 'ui';
export interface GameOptions {
  headless?: boolean; seed?: number;
  /** a ready input (the bot) instead of keyboard and mouse */
  input?: Input & Partial<Module>;
  /** force stand-ins for these */
  stubs?: Slot[];
  /** throw on any module error instead of carrying on */
  strict?: boolean;
  canvas?: HTMLCanvasElement; ui?: HTMLElement;
  settings?: Partial<Settings>;
  progress?(part: number, what: string): void;
}
export interface Game {
  ctx: Ctx; bus: LoggedBus; actions: GameActions; modules: Module[];
  stubbed: Slot[]; errors: { t: number; where: string; text: string; n: number }[]; fps: number[];
  /** one fixed step */
  step(): void;
  /** one drawn frame of `dt` seconds */
  frame(dt: number): void;
  dispose(): void;
}

export async function createGame(o: GameOptions = {}): Promise<Game> {
  const seed = o.seed ?? 1, errors: Game['errors'] = [], stubbed: Slot[] = [], fps: number[] = [];
  const state: GameState = { phase: 'loading', stage: 0, measures: 0, time: 0, camera: 'third', cut: 'none' };
  const settings: Settings = { quality: 'auto', volume: 0.8, motion: 'full', flashes: true, truthAlways: true, mouse: 1, ...o.settings };
  let clock = 0;
  const fail = (where: string, e: unknown) => {
    const text = e instanceof Error ? `${e.message}\n${(e.stack ?? '').split('\n').slice(1, 5).join('\n')}` : String(e);
    const old = errors.find((x) => x.where === where && x.text === text);
    if (old) old.n++; else { if (errors.length < 30) errors.push({ t: clock, where, text, n: 1 }); console.error(`[${where}]`, e); }
    if (o.strict) throw e;
  };
  const rng = createRng(seed), bus = createBus(() => clock, fail);

  let done = 0;
  async function load<T>(slot: Slot, make: () => Promise<T>, fallback: () => T | Promise<T>): Promise<T> {
    o.progress?.(done++ / 11, slot);
    let m: T | undefined;
    if (!o.stubs?.includes(slot)) try { m = await make(); } catch (e) { fail(`load ${slot}`, e); }
    m ??= await fallback();
    if (S.isStub(m)) stubbed.push(slot);
    return m;
  }
  const actions: GameActions = {
    start() { restart(); },
    pause() { if (state.phase === 'play') phase('paused'); },
    resume() { if (state.phase === 'paused') phase('play'); },
    restart() { restart(); },
    toggleCamera() { state.camera = state.camera === 'third' ? 'bodycam' : 'third'; },
    report: () => buildReport(game),
  };

  const sim = await load<Sim>('sim', async () => (await import('../sim/index')).createSim({ seed }), S.stubSim);
  const source = o.input ?? await load<Module & Input>('input', async () => o.headless ? S.stubInput() : (await import('../input/index')).createInput(o.canvas!), S.stubInput);
  const world = await load<Module & WorldApi>('world', async () => (await import('../world/index')).createWorld(), S.stubWorld);
  const circuit = await load<Module & CircuitApi>('circuit', async () => (await import('../circuit/index')).createCircuit(), S.stubCircuit);
  const hero = await load<Module & Hero>('hero', async () => (await import('../hero/index')).createHero(), S.stubHero);
  const npc = await load<Module & NpcApi>('npc', async () => (await import('../npc/index')).createNpc(), S.stubNpc);
  const rules = await load<Module>('rules', async () => (await import('../rules/index')).createRules(), () => S.stubModule('rules'));
  const comedy = await load<Module>('comedy', async () => (await import('../comedy/index')).createComedy(), () => S.stubModule('comedy'));
  let render: (Module & RenderApi) | null = null, audio: Module | null = null, ui: Module | null = null;
  if (!o.headless) {
    render = await load<Module & RenderApi>('render', async () => (await import('../render/index')).createRender(o.canvas!), async () => (await import('./stubs/render')).stubRender(o.canvas!));
    audio = await load<Module>('audio', async () => (await import('../audio/index')).createAudio(), () => S.stubModule('audio'));
    ui = await load<Module>('ui', async () => (await import('../ui/index')).createUi(o.ui!, actions), () => S.stubModule('ui'));
  }

  // The game only sees the player's keys while playing.
  const input: Input = { legL: false, legR: false, bow: false, lean: false, handL: false, handR: false, aim: [0, 0], toggleCamera: false, pause: false, restart: false };
  const ctx: Ctx = { sim, bus, input, rng, state, settings, hero, world, circuit, npc, render };
  const on = (l: (Module | null)[]) => l.filter((m): m is Module => !!m);
  const initOrder = on([world, circuit, hero, npc, rules, comedy, render, audio, ui]);
  const before = on([npc, hero, world]), after = on([circuit, rules, comedy, audio, ui, render]), drawn = on([hero, world, npc, comedy, audio, ui, render]);
  const guard = (m: Module, what: string, f: () => void) => { try { f(); } catch (e) { fail(`${m.name}.${what}`, e); } };

  function phase(p: Phase) { state.phase = p; bus.emit('game:phase', { phase: p }); }
  function restart() {
    state.stage = 0; state.measures = 0; state.time = 0; state.cut = 'none';
    rng.seed(seed); bus.clear();
    for (const m of initOrder) guard(m, 'reset', () => m.reset?.());
    resetLens(ctx); phase('play');
  }
  function gate(live: boolean) {
    input.legL = live && source.legL; input.legR = live && source.legR; input.bow = live && source.bow; input.lean = live && source.lean;
    input.handL = live && source.handL; input.handR = live && source.handR;
    input.aim[0] = live ? source.aim[0] : 0; input.aim[1] = live ? source.aim[1] : 0;
    input.toggleCamera = live && source.toggleCamera; input.pause = source.pause; input.restart = source.restart;
  }
  const stepper = createStepper(step);
  function step() {
    clock += DT;
    source.fixed?.(DT);
    if (source.pause) { if (state.phase === 'paused') actions.resume(); else actions.pause(); }
    if (source.restart && state.phase !== 'loading' && state.phase !== 'title') restart();
    if (state.phase === 'loading' || state.phase === 'paused') return;
    gate(state.phase === 'play');
    if (input.toggleCamera) actions.toggleCamera();
    if (state.phase === 'play') state.time += DT;
    stepLens(ctx, DT);
    for (const m of before) guard(m, 'fixed', () => m.fixed?.(DT));
    try { sim.step(DT); } catch (e) { fail('sim.step', e); }
    for (const m of after) guard(m, 'fixed', () => m.fixed?.(DT));
  }

  const game: Game = {
    ctx, bus, actions, modules: initOrder, stubbed, errors, fps, step,
    frame(dt) {
      const t = stepper.advance(dt), alpha = ctx.state.phase === 'paused' ? 1 : t; // paused: stand on the last step, no trembling
      try { (sim as Sim & { sample?(a: number): void }).sample?.(alpha); } catch (e) { fail('sim.sample', e); }
      for (const m of drawn) guard(m, 'frame', () => m.frame?.(alpha, dt));
    },
    dispose() { for (const m of [...initOrder].reverse()) guard(m, 'dispose', () => m.dispose?.()); source.dispose?.(); sim.dispose(); },
  };
  for (const m of initOrder) { o.progress?.(Math.min(1, done / 11), m.name); try { await m.init(ctx); } catch (e) { fail(`${m.name}.init`, e); } }
  if (!o.input) await (source as Module).init(ctx);
  resetLens(ctx); phase('title');
  return game;
}
