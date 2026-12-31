/** Sound. Listens to the bus and the state, never changes them. Nothing exists until the first click or key unlocks it. */
import type { ActorId, Ctx, Events, FlatId, Module, NpcId, Vec3 } from '../contract';
import { DOORS, PANEL, ROOM } from '../layout';
import { cameraPose } from '../core/lens';
import type { WorldX } from '../world/index';
import { bored } from '../comedy/bored';
import { poolFor } from '../story/lines';
import type { NpcX } from '../npc/index';
import { CUE, LENGTH } from './score';
import { Tune, decodeEffects, fetchEffects, playRecorded } from './effects';
import { type Loop, type Material, type Params, SOUNDS, type SoundName, Synth, drone, hum, master, motor, room, siren, stairwell } from './synth';
import { type Clip, type Tone, type Voice, decodeVoices, fetchVoices, hush, pick, ready, speaking, start, talkLevel } from './voices';
export { talkLevel };

/** The title cue. Safe to call at any time and as often as you like; it starts once sound is unlocked. */
let wantTitle = false; const nudge = new Set<() => void>();
export function playTitle(): void { wantTitle = true; nudge.forEach((f) => f()); }
export function stopTitle(): void { wantTitle = false; nudge.forEach((f) => f()); }

const FLATS = Object.keys(DOORS) as FlatId[], MAX = 24, LOOPS = 0;
const BELL: Record<FlatId, number> = { f11: 1, f12: 0, f13: 3, f14: 4, f16: 2 }, HOME: Record<NpcId, FlatId | null> = { valya: 'f11', tikhon: 'f12', olga: 'f13', officer: null };
const STUFF: Record<string, Material> = { pan: 'metal', fork: 'metal', colander: 'metal', bucket: 'metal', lever: 'metal', panel: 'metal', 'panel-door': 'metal', 'panel-knob': 'metal', pipe: 'metal', glass: 'glass', bottle: 'glass', 'test-lamp': 'glass', tea: 'glass', plate: 'china', chair: 'wood', door: 'wood', radio: 'wood', toolbag: 'soft', boot: 'soft', sausage: 'soft', tape: 'soft', wire: 'soft' };
const LIVELY: Record<Material, number> = { metal: 4, glass: 3, china: 3, wood: 2, soft: 1 };
interface Playing { out: GainNode; pan: PannerNode | null; end: number; prio: number; full: number; who?: string }
type Bus = 'voices' | 'sounds' | 'music';
interface Rig { ac: AudioContext; s: Synth; m: ReturnType<typeof master>; bus: Record<Bus, GainNode>; echo: GainNode; live: Playing[]; hums: Map<FlatId, Loop>; siren: Loop; cue: Tune; radio: Tune[]; radioBox: GainNode; radioPan: PannerNode; motor: Loop; motorPan: PannerNode; room: Loop; drone: ReturnType<typeof drone> }
/** what a trigger sounds like when the anger number alone would mislead */
const PLEAD = new Set(['giveback', 'broke', 'candle', 'blackout', 'helpup', 'doorstuck', 'letgo', 'shield', 'comfort', 'letter', 'phonecut']), LOW = new Set(['mutter', 'whisper', 'whisperback', 'gossip', 'gossipback', 'sneak', 'sulk', 'phoning', 'notes', 'peek', 'bye']), YELL = new Set(['down', 'hit', 'flee', 'doshove', 'phonetaken']);
const LEVEL: Record<Tone, number> = { calm: 1.02, plead: 0.9, angry: 0.95, scream: 1.15, s0: 1.05, s1: 0.9, s2: 0.9, s3: 1.05, fx: 0.85 }, FAR = ['pipes', 'flush', 'dog', 'lift', 'doorShut', 'tv', 'pipes', 'dog'] as const;

export function createAudio(): Module {
  let c: Ctx, r: Rig | null = null, police: Events['police']['state'] | '' = '', ringAt = 0, comingAt = 0, heat = 0, polish = false, farAt = 0, tick: ReturnType<typeof setInterval> | undefined, tension = 0, tenseT = 0, duckT = 0, sleep: ReturnType<typeof setTimeout> | undefined;
  const off: (() => void)[] = [], doors = new Map<FlatId, boolean>(), barks = new Map<string, { anger: number; pos: Vec3; at: number; trigger: string }>(), walk = new Map<NpcId, { p: Vec3; gone: number; foot: number }>(), quiet = new Map<string, number>();
  const paused = () => c.state.phase === 'paused' || c.state.phase === 'loading';
  const doorAt = (f: FlatId, y = 1.4): Vec3 => [DOORS[f].pos[0], y, DOORS[f].pos[2]];

  function place(n: PannerNode, p: Vec3): void { if (n.positionX) { n.positionX.value = p[0]; n.positionY.value = p[1]; n.positionZ.value = p[2]; } else n.setPosition(...p); }
  function panner(ac: AudioContext, out: AudioNode, p: Vec3): PannerNode { const n = ac.createPanner(); n.panningModel = 'equalpower'; n.distanceModel = 'inverse'; n.refDistance = 4; n.rolloffFactor = 0.8; place(n, p); n.connect(out); return n; }
  function drop(p: Playing): void { p.out.disconnect(); p.pan?.disconnect(); }
  function cut(p: Playing): void { const t = r!.ac.currentTime; p.out.gain.cancelScheduledValues(t); p.out.gain.setTargetAtTime(0, t, 0.006); p.end = Math.min(p.end, t + 0.04); p.prio = -1; }

  function play(name: SoundName, pos: Vec3 | null, prio: number, p: Params = {}, o: { gain?: number; delay?: number; who?: string; muffled?: boolean; bus?: Bus; dry?: boolean } = {}): void {
    if (!r || r.ac.state !== 'running' || paused()) return;
    const { ac, s, live } = r, t = ac.currentTime + 0.004 + (o.delay ?? 0), dest = r.bus[o.bus ?? 'sounds'];
    if (o.who) for (const x of live) if (x.who === o.who && x.prio >= 0) cut(x);
    if (live.filter((x) => x.prio >= 0).length >= MAX - LOOPS) { const w = live.filter((x) => x.prio >= 0).reduce((a, b) => (b.prio < a.prio || (b.prio === a.prio && b.end < a.end) ? b : a)); if (w.prio > prio) return; cut(w); }
    const pan = pos ? panner(ac, dest, pos) : null, out = s.gain(pan ?? dest, o.gain ?? 1), into = o.muffled ? s.filter(out, 'lowpass', 1900) : out;
    live.push({ out, pan, prio, who: o.who, full: o.gain ?? 1, end: t + (playRecorded(ac, into, t, name, p, () => s.rnd()) || SOUNDS[name](s, into, t, p)) + 0.05 });
  }
  /** One recorded line. A new line cuts the same mouth's old one; other mouths drop back while somebody louder shouts. */
  function voice(w: Voice, clip: Clip | null, pos: Vec3 | null, o: { gain?: number; muffled?: boolean; delay?: number; bend?: number; bus?: Bus; from?: AudioNode; prio?: number } = {}): number {
    if (!r || !clip || r.ac.state !== 'running' || paused() || !ready(w)) return 0;
    const { ac, s, live } = r, t = ac.currentTime + 0.004 + (o.delay ?? 0), loud = LEVEL[clip.m] * (o.gain ?? 1), who = `say-${w}`;
    if (!o.delay) { for (const x of live) if (x.who === who && x.prio >= 0) cut(x); hush(w, ac.currentTime); }
    const others = speaking(ac.currentTime).filter((x) => x.who !== w); let duck = 1;
    if (others.length && !o.from) { if ((clip.m === 'angry' || clip.m === 'scream')) { for (const x of live) if (x.who?.startsWith('say-') && x.who !== who && x.prio >= 0) x.out.gain.setTargetAtTime(x.full * 0.4, t, 0.07); } else duck = others.length > 1 ? 0.35 : 0.5; }
    const dest = o.from ?? r.bus.voices, pan = pos && !o.from ? panner(ac, dest, pos) : null, full = loud * duck, out = s.gain(pan ?? dest, full), into = o.muffled ? s.filter(out, 'lowpass', 1800, 0.6) : out;
    const d = start(ac, into, w, clip, t, o.bend); live.push({ out, pan, prio: o.prio ?? 8, who, full, end: t + d + 0.1 }); return d + (o.delay ?? 0);
  }
  /** Gennady's own noises: never over another within `sec` */
  function noise(name: string, sec = 0.6, gain = 1, delay = 0): void { if (fresh('hero-fx', sec)) voice('hero', pick('hero', 'fx', 1, name), c.hero.head(), { gain, delay, bend: 1 - 0.02 * c.state.stage }); }
  /** true at most once per `sec` for this key */
  function fresh(key: string, sec: number): boolean { const t = r?.ac.currentTime ?? 0; if ((quiet.get(key) ?? -1) > t) return false; quiet.set(key, t + sec); return true; }

  function unlock(): void {
    if (!r) {
      const ac = new AudioContext({ latencyHint: 'balanced' }), s = new Synth(ac), m = master(ac); m.volume.gain.value = 0;
      const bus = { voices: s.gain(m.input), sounds: s.gain(m.input), music: s.gain(m.input) }, conv = ac.createConvolver(), echo = s.gain(conv, 0.3); conv.buffer = stairwell(ac); conv.connect(s.gain(m.input, 0.8)); bus.voices.connect(echo); bus.sounds.connect(s.gain(echo, 0.55));
      const radioPan = panner(ac, bus.music, doorAt('f12')), far = panner(ac, bus.sounds, [1.9, -3, 9]), motorPan = panner(ac, bus.sounds, [0, 0.3, 0]); far.rolloffFactor = 0;
      const box = s.filter(s.filter(s.gain(radioPan, 1.5), 'lowpass', 5200, 0.5), 'highpass', 170, 0.5);
      r = { ac, s, m, bus, echo, live: [], hums: new Map(FLATS.map((f, i) => [f, hum(s, panner(ac, bus.sounds, doorAt(f, 2.3)), (i - 2) * 7)])), siren: siren(s, far), cue: new Tune(ac, bus.music, 'audio/title.mp3', CUE), radio: [new Tune(ac, box, 'audio/waltz.mp3', LENGTH.waltz), new Tune(ac, box, 'audio/march.mp3', LENGTH.march), new Tune(ac, box, 'audio/title.mp3', CUE)], radioBox: s.gain(box, 1), radioPan, motor: motor(s, motorPan), motorPan, room: room(s, bus.sounds), drone: drone(s, bus.music) };
      void decodeVoices(ac); void decodeEffects(ac); tick = setInterval(music, 90); nudge.add(music);
    }
    if (r.ac.state !== 'running' && !paused()) r.ac.resume().catch(() => { /* Safari: not yet, the next click or key tries again */ });
  }

  /** runs on its own clock: the title must not stutter while models load */
  function music(): void {
    if (!r) return; const t = r.ac.currentTime, x = c.settings as { voices?: number; sounds?: number; music?: number };
    if (!paused()) { r.m.volume.gain.setTargetAtTime(Math.max(0, Math.min(1, c.settings.volume)), t, 0.03); for (const k of ['voices', 'sounds', 'music'] as const) r.bus[k].gain.setTargetAtTime(Math.max(0, Math.min(1, x[k] ?? 1)), t, 0.03); }
    r.cue.set(wantTitle && c.state.phase === 'title' ? 0.5 : 0, wantTitle ? 0.9 : 0.35); // only behind the title, never cutting in
  }

  function impact(e: Events['impact']): void {
    const kind = (t: string) => (/^(hero|valya|tikhon|olga|officer)/.test(t) ? 'body' : STUFF[t] ? t : 'room'), a = kind(e.tagA), b = kind(e.tagB);
    if ((a === 'body' || a === 'room') && (b === 'body' || b === 'room')) { // feet have 'hero:step', falls 'hero:fall'
      if (/foot|leg|shin|calf|thigh/.test(e.tagA + e.tagB) || e.impulse < 4 || !fresh('body', 0.18)) return;
      play('hit', e.pos, 2, { material: 'soft', power: Math.min(1, e.impulse / 40) }, { gain: 0.6 }); return;
    }
    const [ma, mb] = [STUFF[e.tagA], STUFF[e.tagB]], m = (LIVELY[ma!] ?? 0) >= (LIVELY[mb!] ?? 0) ? ma! : mb!;
    const power = Math.min(1, (e.impulse / (m === 'glass' || m === 'china' ? 1.5 : 6)) ** 0.6); if (!fresh(`${e.tagA}|${e.tagB}`, 0.09) || !fresh(`hit${Math.floor(c.state.time * 60) % 3}`, 0.03)) return;
    play('hit', e.pos, 1 + power, { material: a === 'body' || b === 'body' ? (m === 'soft' ? 'soft' : m) : m, power }, { gain: 0.25 + 0.65 * power });
  }

  /** Comedy may hold a line for seconds while the same mouth barks again: find the bark this line answers, not the latest one. */
  function barkOf(who: string, truth: string, trigger?: string) {
    if (who === 'hero') return null; const mine = [...barks.entries()].filter(([k, b]) => k.startsWith(`${who}|`) && c.state.time - b.at < 6).map(([, b]) => b).sort((a, b) => b.at - a.at);
    return mine.find((b) => (trigger ? b.trigger === trigger : poolFor(who as NpcId, b.trigger).some((l) => l[0] === truth))) ?? null;
  }
  function say(e: Events['subtitle'] & { voice?: Voice; pos?: Vec3; name?: string; trigger?: string; anger?: number }): void {
    const known = barkOf(e.who, e.truth, e.trigger), w: Voice = e.voice ?? (/profess/i.test(e.name ?? '') ? 'professor' : /dispatch/i.test(e.name ?? '') ? 'dispatcher' : e.who);
    const view = c.npc.list().find((n) => n.id === e.who), at: Vec3 = e.pos ?? (e.who === 'hero' ? c.hero.head() : (view?.pos ? [view.pos[0], known?.pos[1] ?? 1.5, view.pos[2]] as Vec3 : known?.pos ?? doorAt('f14')));
    const home = w === 'professor' ? 'f14' : e.who === 'hero' ? null : HOME[e.who as NpcId], outside = at[0] < ROOM.minX || at[0] > ROOM.maxX || at[2] < ROOM.minZ, k = e.trigger ?? known?.trigger ?? '', anger = e.anger ?? known?.anger ?? 0.2;
    const tone: Tone = e.who === 'hero' ? (`s${c.state.stage}` as Tone) : LOW.has(k) ? 'calm' : anger >= 0.72 || (YELL.has(k) && anger > 0.2) ? 'scream' : PLEAD.has(k) || view?.mood === 'pleading' ? 'plead' : anger >= 0.3 || /!\s*$/.test(e.truth) ? 'angry' : 'calm';
    const p: Vec3 = [at[0], Math.max(at[1], 1.2), at[2]], o = { muffled: w === 'professor' || (outside && !!home && c.world.doorOpen(home) < 0.15), gain: k.startsWith('whisper') ? 0.45 : 1 }, first = pick(w, tone, e.sec), d = voice(w, first, p, o);
    if (d && e.sec - d > 1.1) voice(w, pick(w, tone, e.sec - d - 0.3), p, { ...o, delay: d + 0.22 }); // long lines get a second breath
  }

  function use(e: Events['prop:use']): void {
    const at = c.world.interactables.get(e.id)?.gripPoint() ?? c.hero.head();
    if (TOY[e.id]) TOY[e.id]!(at);
    else if (e.id.startsWith('bell-') && e.id.slice(5) in DOORS) { const f = e.id.slice(5) as FlatId; play('bell', doorAt(f), 6, { which: BELL[f] ?? 0 }, { who: e.id, gain: 0.7 }); }
    else if (e.id.startsWith('bulb-') && e.id.slice(5) in DOORS) play('bulb', doorAt(e.id.slice(5) as FlatId), 3);
    else if (e.id === 'glass') play('pour', at, 4); else if (e.id === 'bucket') play('splash', at, 5); else if (e.id === 'sausage') play('munch', at, 4);
    else if (e.id === 'colander') play('hit', at, 5, { material: 'metal', power: 0.7 }); else if (e.id === 'radio') play('toggle', at, 3, { which: 1 }, { gain: 0.6 });
  }

  const TOY: Record<string, (at: Vec3) => void> = {
    'fuse-blown': () => { play('arc', PANEL.pos, 8, { power: 0.9 }); play('breaker', PANEL.pos, 7, {}, { delay: 0.05 }); }, 'fuse-in': (p) => play('clamp', p, 6, { which: 1 }), 'fork-in': (p) => play('hit', p, 6, { material: 'metal', power: 0.6 }), 'sausage-in': (p) => play('hit', p, 5, { material: 'soft', power: 0.5 }), 'sausage-cooked': (p) => play('arc', p, 5, { power: 0.3 }),
    'bell-dead': (p) => play('deadBell', p, 5), sign: (p) => play('hit', p, 5, { material: 'metal', power: 0.5 }), accordion: (p) => play('accordion', p, 5, { power: 0.7 }, { who: 'accordion' }), 'accordion-song': (p) => play('song', p, 7, {}, { who: 'accordion' }),
    cat: (p) => play('purr', p, 4, {}, { who: 'cat', gain: 0.7 }), 'cat-leap': (p) => play('yowl', p, 6, {}, { who: 'cat', gain: 0.75 }), chute: (p) => play('chute', p, 6), 'chute-crash': () => play('chuteCrash', [2.4, -4, 1], 7), 'chute-flap': (p) => play('flap', p, 5), mailbox: (p) => play('flap', p, 4, {}, { gain: 0.6 }),
    'pram-stairs': (p) => play('pram', p, 7, {}, { who: 'pram' }), 'down-stairs': (p) => play('pram', p, 5, {}, { who: 'down', gain: 0.6 }), 'pram-crash': (p) => play('crash', p, 8), polisher: () => { polish = true; }, 'polisher-off': () => { polish = false; },
    'letter-found': (p) => play('paper', p, 4), letter: (p) => play('paper', p, 4), calendar: (p) => play('tear', p, 5), housephone: (p) => { play('line', p, 4, {}, { who: 'line', gain: 0.8 }); if (r && r.s.rnd() < 0.6) voice('dispatcher', pick('dispatcher', 'calm', 2.4), p, { delay: 1, gain: 0.7 }); },
    'switch-landing': (p) => play('toggle', p, 5, { which: 1 }), 'switch-dead': (p) => play('toggle', p, 5), 'stair-button': (p) => play('breaker', p, 5, { which: 1 }, { gain: 0.6 }), 'tape-bell': (p) => play('rip', p, 5, { power: 0.6 }), 'trick-shot': (p) => play('boing', p, 5), ushanka: (p) => play('cloth', p, 4, { power: 1 }), lampshade: (p) => play('boing', p, 4, {}, { gain: 0.6 }),
    'duel-won': () => play('fanfare', null, 6, {}, { gain: 0.6 }), 'three-hats': () => play('fanfare', null, 6, {}, { gain: 0.7 }), 'found-live': () => play('arc', c.hero.hand('R'), 4, { power: 0.15 }), 'found-fault': () => play('bulb', c.hero.hand('R'), 4),
    snore: (p) => play('snore', p, 5, {}, { who: 'snore', bus: 'voices' }),
  };

  function quietAll(): void { if (r) for (const p of r.live) if (p.prio >= 0) cut(p); }

  return {
    name: 'audio',
    init(ctx) {
      c = ctx; void fetchVoices(); fetchEffects(); const bus = c.bus, panel = PANEL.pos, hand = () => c.hero.chest().pos;
      for (const k of ['pointerdown', 'pointerup', 'mousedown', 'click', 'keydown', 'touchend'] as const) { addEventListener(k, unlock, { capture: true, passive: true }); off.push(() => removeEventListener(k, unlock, { capture: true })); }
      off.push(
        bus.on('game:phase', (e) => {
          clearTimeout(sleep); if (!r) return;
          if (e.phase === 'paused') { r.m.volume.gain.setTargetAtTime(0, r.ac.currentTime, 0.01); sleep = setTimeout(() => { if (r && paused()) void r.ac.suspend(); }, 70); } else if (r.ac.state !== 'running') r.ac.resume().catch(() => { /* Safari: not yet, the next click or key tries again */ });
        }),
        bus.on('hero:step', (e) => { play('step', e.pos, 9, { which: e.side === 'L' ? 0 : 1, power: Math.min(1, 0.35 + e.speed) }); play('cloth', c.hero.chest().pos, 1, { power: 0.5 }, { gain: 0.6 }); if (c.state.stage >= 2 && r && r.s.rnd() < 0.12) noise(r.s.rnd() < 0.5 ? 'grunt1' : 'grunt2', 4, 0.5); }),
        bus.on('hero:fall', (e) => { play('fall', e.pos, 9, { power: Math.min(1, e.speed / 3) }); noise(e.speed > 2 ? 'shout-fall' : 'shout-fall2', 1.5, 0.9); }), bus.on('hero:up', () => noise('grunt3', 2, 0.6)), bus.on('hero:bow', () => noise('laugh2', 3, 0.7, 0.15)),
        bus.on('hero:grab', (e) => play('pat', c.hero.hand(e.side), 2, {}, { gain: 0.45 })),
        bus.on('hero:drink', () => { play('gulp', c.hero.head(), 6); noise(c.state.stage % 2 ? 'cough1' : 'sigh2', 1, 0.75, 1.15); }), bus.on('hero:tea', () => { play('sip', c.hero.head(), 6); noise('sigh2', 1, 0.6, 0.6); }),
        bus.on('hero:shock', (e) => { play('shock', e.pos, 9, {}, { who: 'shock' }); noise(e.volts > 60 ? 'zap1' : 'gasp2', 0.8, 1, 0.05); }), bus.on('heat', (e) => { heat = e.level; }),
        bus.on('spark', (e) => { if (fresh('spark', 0.06)) play('arc', e.pos, 6, { power: e.power }, { gain: 0.8 }); }),
        bus.on('impact', impact),
        bus.on('prop:break', (e) => play('smash', e.pos, 7, { material: e.id === 'radio' ? 'wood' : e.id === 'plate' ? 'china' : 'glass' })), bus.on('prop:use', use),
        bus.on('section:open', () => play('cover', panel, 6)), bus.on('section:refused', () => { if (fresh('refused', 0.3)) play('refuse', panel, 6); }),
        bus.on('terminal:connect', () => play('clamp', hand(), 5, { which: 1 }, { gain: 0.7 })), bus.on('terminal:disconnect', () => play('clamp', hand(), 4, {}, { gain: 0.5 })),
        bus.on('breaker', (e) => (e.id === 'main' ? play('main', panel, 9) : play('breaker', panel, 7, { which: e.on ? 1 : 0 }))),
        bus.on('tape', (e) => (e.state === 'done' ? play('pat', hand(), 5) : play('rip', hand(), 6, { power: e.state === 'start' ? 1 : 0.2 }, { gain: 0.8 }))),
        bus.on('flat:power', (e) => play(e.on ? 'lightOn' : 'lightOff', doorAt(e.flat, 2.2), 3, {}, { gain: 0.5 })),
        bus.on('npc:bark', (e) => barks.set(`${e.npc}|${e.trigger}`, { anger: e.anger, pos: e.pos, at: c.state.time, trigger: e.trigger })), bus.on('subtitle', say),
        bus.on('police', (e) => { if (e.state === 'cancelled' && police === 'call') play('hangUp', olga(), 6); if (e.state === 'call') ringAt = 0; if (e.state === 'coming') comingAt = c.state.time; police = e.state; }),
        bus.on('result', () => { for (const [i, d] of [0.6, 1.1, 1.6].entries()) play('stamp', null, 10, {}, { delay: d, gain: 0.7 + 0.1 * i }); }),
      );
    },
    frame() {
      if (!r) return;
      const { ac, m, live } = r, t = ac.currentTime, playing = c.state.phase === 'play', { pos, forward: f, up: u } = cameraPose(c), l = ac.listener;
      for (let i = live.length - 1; i >= 0; i--) if (live[i]!.end < t) { drop(live[i]!); live.splice(i, 1); }
      if (paused()) return;
      m.volume.gain.setTargetAtTime(Math.max(0, Math.min(1, c.settings.volume)), t, 0.03);
      if (l.positionX) { l.positionX.value = pos[0]; l.positionY.value = pos[1]; l.positionZ.value = pos[2]; l.forwardX.value = f[0]; l.forwardY.value = f[1]; l.forwardZ.value = f[2]; l.upX.value = u[0]; l.upY.value = u[1]; l.upZ.value = u[2]; } else { l.setPosition(...pos); l.setOrientation(...f, ...u); }
      for (const [flat, h] of r.hums) h.level.gain.setTargetAtTime(playing ? 0.017 * Math.min(1.8, c.circuit.lamp(flat)) : 0, t, 0.03);
      const set = c.world.interactables.get('radio'), station = set && playing ? ((c.world as Partial<WorldX>).station ?? 0) : 0; if (set) place(r.radioPan, set.gripPoint());
      const talking = live.some((x) => x.who?.startsWith('say-') && x.prio >= 2 && x.end > t); duckT = talking ? t : duckT;
      // the set stays down through a whole conversation instead of jumping up between two sentences
      const loud = t - duckT < 2.5 ? 0.2 : 0.4; r.radio.forEach((q, i) => q.set(station === [1, 2, 4][i] ? loud : 0));
      if (station === 3 && t > (quiet.get('lecture') ?? 0)) { const k = pick('professor', 'calm', 2.5); if (k && ready('professor')) quiet.set('lecture', t + start(ac, r.radioBox, 'professor', k, t + 0.05, 0.94) + 0.5); r.radioBox.gain.setTargetAtTime(talking ? 0.35 : 0.8, t, 0.3); }
      const pol = c.world.interactables.get('polisher'); if (pol) place(r.motorPan, pol.gripPoint()); r.motor.level.gain.setTargetAtTime(playing && polish ? 0.3 : 0, t, polish ? 0.12 : 0.35);
      const x = (c.npc as Partial<NpcX>).tension, temper = playing ? Math.max(0, Math.min(1, Math.max(heat / 5, (x ?? 0) * 0.8))) : 0, gone = Math.min(0.1, Math.max(0, t - tenseT)); tenseT = t; tension += Math.max(-gone / 14, Math.min(gone / 10, temper - tension)); r.drone.mood(tension, t); // it creeps up on you, ten seconds from nothing to all of it r.room.level.gain.setTargetAtTime(playing ? 0.05 : 0, t, 0.5);
      // half a minute from the far end of the district to the front door
      r.siren.level.gain.setTargetAtTime(playing && police === 'coming' ? 0.03 + 0.09 * Math.min(1, (c.state.time - comingAt) / 30) : 0, t, police === 'arrived' ? 0.8 : 0.4);
      if (!playing) return;
      const idle = bored(c); if (idle?.kind === 'sleep' && idle.t > 1.2 && idle.t < idle.sec - 1.5) { if (fresh('snore', 3.1)) TOY.snore!(c.hero.head()); } else if (!idle || idle.kind !== 'sleep') { for (const q of live) if (q.who === 'snore' && q.prio >= 0) { cut(q); quiet.delete('snore'); } }
      if (idle?.kind === 'medal' && idle.t > 0.5) { if (fresh('hum', 20)) noise('hum1', 1, 0.7); }
      if (farAt === 0) farAt = t + 4; else if (t > farAt) { farAt = t + 7 + 13 * r.s.rnd(); const k = FAR[Math.floor(r.s.rnd() * FAR.length)]!, from: Vec3 = [r.s.rnd() < 0.5 ? -4 : 5, r.s.rnd() < 0.5 ? 5 : -3, 4 * r.s.rnd() - 1]; if (k === 'tv') { const w = r.s.rnd() < 0.5 ? 'dispatcher' : 'professor' as const; voice(w, pick(w, 'calm', 3), from, { muffled: true, gain: 0.3, prio: 1 }); } else play(k, from, 0, {}, { gain: 0.3, muffled: true }); }
      for (const n of c.npc.list()) { const w = walk.get(n.id) ?? { p: [...n.pos] as Vec3, gone: 0, foot: 0 }, d = Math.hypot(n.pos[0] - w.p[0], n.pos[2] - w.p[2]); walk.set(n.id, w); w.p = [...n.pos]; if (d > 0.5 || !n.visible) continue; w.gone += d; if (w.gone > (n.id === 'officer' ? 0.62 : 0.5)) { w.gone = 0; w.foot++; play('shuffle', [n.pos[0], 0.05, n.pos[2]], n.id === 'officer' ? 4 : 1, { which: n.id === 'officer' ? 1 : 0, power: n.id === 'officer' ? 0.9 : 0.6 }, { gain: 0.7 }); } }
      if (police === 'call' && t >= ringAt) { ringAt = t + 2.2; play('phone', olga(), 5, {}, { who: 'phone', gain: 0.8 }); }
      for (const d of FLATS) { const open = c.world.doorOpen(d), was = doors.get(d) ?? open > 0.06, now = was ? open > 0.03 : open > 0.06; if (now !== was) play(now ? 'doorOpen' : 'doorShut', doorAt(d, 1), 5, {}, { who: `door-${d}`, gain: 0.7 }); doors.set(d, now); }
    },
    reset() { police = ''; ringAt = comingAt = heat = farAt = tension = 0; polish = false; walk.clear(); barks.clear(); quiet.clear(); doors.clear(); quietAll(); },
    dispose() { clearTimeout(sleep); clearInterval(tick); nudge.delete(music); off.splice(0).forEach((f) => f()); void r?.ac.close(); r = null; },
  };
  function olga(): Vec3 { const n = c.npc.list().find((x) => x.id === ('olga' satisfies ActorId)); return n ? [n.pos[0], 1.3, n.pos[2]] : doorAt('f13'); }
}
