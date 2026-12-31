/** Sound. Listens to the bus and the state, never changes them. Nothing exists until the first click or key unlocks it. */
import type { ActorId, Ctx, Events, FlatId, Module, NpcId, Vec3 } from '../contract';
import { DOORS, PANEL, ROOM } from '../layout';
import { cameraPose } from '../core/lens';
import type { WorldX } from '../world/index';
import { type Loop, type Material, type Params, Radio, SOUNDS, type SoundName, Synth, type Voice, hum, master, siren } from './synth';

const FLATS = Object.keys(DOORS) as FlatId[], MAX = 24, LOOPS = FLATS.length + 2;
const BELL: Record<FlatId, number> = { f11: 1, f12: 0, f13: 3, f14: 4, f16: 2 }, HOME: Record<NpcId, FlatId | null> = { valya: 'f11', tikhon: 'f12', olga: 'f13', officer: null };
const STUFF: Record<string, Material> = { pan: 'metal', fork: 'metal', colander: 'metal', bucket: 'metal', lever: 'metal', panel: 'metal', 'panel-door': 'metal', 'panel-knob': 'metal', pipe: 'metal', glass: 'glass', bottle: 'glass', 'test-lamp': 'glass', tea: 'glass', plate: 'china', chair: 'wood', door: 'wood', radio: 'wood', toolbag: 'soft', boot: 'soft', sausage: 'soft', tape: 'soft', wire: 'soft' };
const LIVELY: Record<Material, number> = { metal: 4, glass: 3, china: 3, wood: 2, soft: 1 };
interface Playing { out: GainNode; pan: PannerNode | null; end: number; prio: number; who?: string }
interface Rig { ac: AudioContext; s: Synth; m: ReturnType<typeof master>; live: Playing[]; hums: Map<FlatId, Loop>; siren: Loop; radio: Radio; radioPan: PannerNode }

export function createAudio(): Module {
  let c: Ctx, r: Rig | null = null, police: Events['police']['state'] | '' = '', ringAt = 0, comingAt = 0, sleep: ReturnType<typeof setTimeout> | undefined;
  const off: (() => void)[] = [], doors = new Map<FlatId, boolean>(), barks = new Map<string, { anger: number; pos: Vec3; at: number }>(), quiet = new Map<string, number>();
  const paused = () => c.state.phase === 'paused' || c.state.phase === 'loading';
  const doorAt = (f: FlatId, y = 1.4): Vec3 => [DOORS[f].pos[0], y, DOORS[f].pos[2]];

  function place(n: PannerNode, p: Vec3): void { if (n.positionX) { n.positionX.value = p[0]; n.positionY.value = p[1]; n.positionZ.value = p[2]; } else n.setPosition(...p); }
  function panner(ac: AudioContext, out: AudioNode, p: Vec3): PannerNode { const n = ac.createPanner(); n.panningModel = 'equalpower'; n.distanceModel = 'inverse'; n.refDistance = 4; n.rolloffFactor = 0.8; place(n, p); n.connect(out); return n; }
  function drop(p: Playing): void { p.out.disconnect(); p.pan?.disconnect(); }
  function cut(p: Playing): void { const t = r!.ac.currentTime; p.out.gain.cancelScheduledValues(t); p.out.gain.setTargetAtTime(0, t, 0.006); p.end = Math.min(p.end, t + 0.04); p.prio = -1; }

  function play(name: SoundName, pos: Vec3 | null, prio: number, p: Params = {}, o: { gain?: number; delay?: number; who?: string; muffled?: boolean } = {}): void {
    if (!r || r.ac.state !== 'running' || paused()) return;
    const { ac, s, live } = r, t = ac.currentTime + 0.004 + (o.delay ?? 0);
    if (o.who) for (const x of live) if (x.who === o.who && x.prio >= 0) cut(x);
    if (live.filter((x) => x.prio >= 0).length >= MAX - LOOPS) { const w = live.filter((x) => x.prio >= 0).reduce((a, b) => (b.prio < a.prio || (b.prio === a.prio && b.end < a.end) ? b : a)); if (w.prio > prio) return; cut(w); }
    const pan = pos ? panner(ac, r.m.input, pos) : null, out = s.gain(pan ?? r.m.input, o.gain ?? 1), into = o.muffled ? s.filter(out, 'lowpass', 750) : out;
    live.push({ out, pan, prio, who: o.who, end: t + SOUNDS[name](s, into, t, p) + 0.05 });
  }
  /** true at most once per `sec` for this key */
  function fresh(key: string, sec: number): boolean { const t = r?.ac.currentTime ?? 0; if ((quiet.get(key) ?? -1) > t) return false; quiet.set(key, t + sec); return true; }

  function unlock(): void {
    if (!r) {
      const ac = new AudioContext({ latencyHint: 'interactive' }), s = new Synth(ac), m = master(ac); m.volume.gain.value = 0;
      const radioPan = panner(ac, m.input, doorAt('f12')), far = panner(ac, m.input, [1.9, -3, 9]); far.rolloffFactor = 0;
      r = { ac, s, m, live: [], hums: new Map(FLATS.map((f, i) => [f, hum(s, panner(ac, m.input, doorAt(f, 2.3)), (i - 2) * 7)])), siren: siren(s, far), radio: new Radio(s, radioPan), radioPan };
    }
    if (r.ac.state !== 'running' && !paused()) void r.ac.resume();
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

  function say(e: Events['subtitle'] & { voice?: Voice; pos?: Vec3 }): void {
    const b = barks.get(e.who), known = b && c.state.time - b.at < 1.5 ? b : null, voice: Voice = e.voice ?? e.who;
    const at: Vec3 = e.pos ?? (e.who === 'hero' ? c.hero.head() : (known?.pos ?? c.npc.list().find((n) => n.id === e.who)?.pos ?? doorAt('f14')));
    const home = e.voice === 'professor' ? 'f14' : e.who === 'hero' ? null : HOME[e.who as NpcId], outside = at[0] < ROOM.minX || at[0] > ROOM.maxX || at[2] < ROOM.minZ;
    play('speak', [at[0], Math.max(at[1], 1.2), at[2]], 8, { voice, text: e.truth, sec: e.sec, anger: e.who === 'hero' ? 0 : (known?.anger ?? 0.3), stage: c.state.stage }, { who: voice, gain: e.who === 'hero' ? 0.85 : 1, muffled: e.voice === 'professor' || (outside && !!home && c.world.doorOpen(home) < 0.15) });
  }

  function use(e: Events['prop:use']): void {
    const at = c.world.interactables.get(e.id)?.gripPoint() ?? c.hero.head();
    if (e.id.startsWith('bell-')) { const f = e.id.slice(5) as FlatId; play('bell', doorAt(f), 6, { which: BELL[f] ?? 0 }, { who: e.id, gain: 0.7 }); }
    else if (e.id.startsWith('bulb-')) play('bulb', doorAt(e.id.slice(5) as FlatId), 3);
    else if (e.id === 'glass') play('pour', at, 4); else if (e.id === 'bucket') play('splash', at, 5); else if (e.id === 'sausage') play('munch', at, 4);
    else if (e.id === 'colander') play('hit', at, 5, { material: 'metal', power: 0.7 }); else if (e.id === 'radio') play('breaker', at, 3, { which: 1 }, { gain: 0.35 });
  }

  function quietAll(): void { if (r) for (const p of r.live) if (p.prio >= 0) cut(p); }

  return {
    name: 'audio',
    init(ctx) {
      c = ctx; const bus = c.bus, panel = PANEL.pos, hand = () => c.hero.chest().pos;
      for (const k of ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const) { addEventListener(k, unlock, { capture: true, passive: true }); off.push(() => removeEventListener(k, unlock, { capture: true })); }
      off.push(
        bus.on('game:phase', (e) => {
          clearTimeout(sleep); if (!r) return;
          if (e.phase === 'paused') { r.m.volume.gain.setTargetAtTime(0, r.ac.currentTime, 0.01); sleep = setTimeout(() => { if (r && paused()) void r.ac.suspend(); }, 70); } else if (r.ac.state !== 'running') void r.ac.resume();
        }),
        bus.on('hero:step', (e) => play('step', e.pos, 9, { which: e.side === 'L' ? 0 : 1, power: Math.min(1, e.speed) })),
        bus.on('hero:fall', (e) => play('fall', e.pos, 9, { power: Math.min(1, e.speed / 3) })),
        bus.on('hero:grab', (e) => play('pat', c.hero.hand(e.side), 2, {}, { gain: 0.45 })),
        bus.on('hero:drink', () => play('gulp', c.hero.head(), 6)), bus.on('hero:tea', () => play('sip', c.hero.head(), 6)),
        bus.on('hero:shock', (e) => play('shock', e.pos, 9, {}, { who: 'shock' })),
        bus.on('spark', (e) => { if (fresh('spark', 0.06)) play('arc', e.pos, 6, { power: e.power }, { gain: 0.8 }); }),
        bus.on('impact', impact),
        bus.on('prop:break', (e) => play('smash', e.pos, 7, { material: e.id === 'radio' ? 'wood' : e.id === 'plate' ? 'china' : 'glass' })), bus.on('prop:use', use),
        bus.on('section:open', () => play('cover', panel, 6)), bus.on('section:refused', () => { if (fresh('refused', 0.3)) play('refuse', panel, 6); }),
        bus.on('terminal:connect', () => play('clamp', hand(), 5, { which: 1 }, { gain: 0.7 })), bus.on('terminal:disconnect', () => play('clamp', hand(), 4, {}, { gain: 0.5 })),
        bus.on('breaker', (e) => (e.id === 'main' ? play('main', panel, 9) : play('breaker', panel, 7, { which: e.on ? 1 : 0 }))),
        bus.on('tape', (e) => (e.state === 'done' ? play('pat', hand(), 5) : play('rip', hand(), 6, { power: e.state === 'start' ? 1 : 0.2 }, { gain: 0.8 }))),
        bus.on('flat:power', (e) => play(e.on ? 'lightOn' : 'lightOff', doorAt(e.flat, 2.2), 3, {}, { gain: 0.5 })),
        bus.on('npc:bark', (e) => barks.set(e.npc, { anger: e.anger, pos: e.pos, at: c.state.time })), bus.on('subtitle', say),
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
      for (const [flat, h] of r.hums) h.level.gain.setTargetAtTime(playing ? 0.03 * Math.min(1.8, c.circuit.lamp(flat)) : 0, t, 0.03);
      const set = c.world.interactables.get('radio'), on = !!set && playing && c.circuit.lamp('f12') > 0.3 && !(c.world as Partial<WorldX>).radioOn;
      if (set) place(r.radioPan, set.gripPoint()); r.radio.set(on, t, 0.5); r.radio.pump(t);
      // half a minute from the far end of the district to the front door
      r.siren.level.gain.setTargetAtTime(playing && police === 'coming' ? 0.03 + 0.09 * Math.min(1, (c.state.time - comingAt) / 30) : 0, t, police === 'arrived' ? 0.8 : 0.4);
      if (!playing) return;
      if (police === 'call' && t >= ringAt) { ringAt = t + 2.2; play('phone', olga(), 5, {}, { who: 'phone', gain: 0.8 }); }
      for (const d of FLATS) { const open = c.world.doorOpen(d), was = doors.get(d) ?? open > 0.06, now = was ? open > 0.03 : open > 0.06; if (now !== was) play(now ? 'doorOpen' : 'doorShut', doorAt(d, 1), 5, {}, { who: `door-${d}`, gain: 0.7 }); doors.set(d, now); }
    },
    reset() { police = ''; ringAt = comingAt = 0; barks.clear(); quiet.clear(); doors.clear(); quietAll(); },
    dispose() { clearTimeout(sleep); off.splice(0).forEach((f) => f()); void r?.ac.close(); r = null; },
  };
  function olga(): Vec3 { const n = c.npc.list().find((x) => x.id === ('olga' satisfies ActorId)); return n ? [n.pos[0], 1.3, n.pos[2]] : doorAt('f13'); }
}
