/** Decides who speaks, when, and what he believes he heard. One voice at a time, with silences. */
import type { Ctx, FlatId, Module, NpcId } from '../contract';
import type { WorldX } from '../world';
import { job } from '../rules/job';
import { Bored } from './bored';
import { GENNADY, poolFor, type Line, type Voice } from '../story/lines';

/** 3 = must be heard, 2 = matters, 1 = chatter */
const TOP = new Set(['arrive', 'reach', 'hold', 'shaken', 'called', 'haul', 'letgo', 'shield', 'caught', 'blackout', 'lend', 'wantsfor', 'thanked', 'notlit', 'traded', 'stolen']);
const LOW = new Set(['mutter', 'curious', 'gossip', 'gossipback', 'candle', 'sulk', 'calm', 'drink', 'sneak', 'film', 'notes', 'thanks', 'whisper', 'whisperback', 'comfort', 'comforted', 'toy', 'toyjoin', 'peek', 'bye', 'gasp']);
const FLATS: FlatId[] = ['f11', 'f12', 'f13', 'f14', 'f16'];
const GAP = 0.9, SAME = 4, WAIT = 2.5, RUN = 4, HUSH = 4.5, IDLE = 16;
interface Want { who: Voice | 'hero'; key: string; rank: number; at: number; until: number; /** how cross, for the voice */ anger: number }

export function createComedy(): Module & { readonly bored: { kind: string; t: number } | null } {
  let c: Ctx, clock = 0, busy = 0, rank = 0, quiet = 0, run = 0, idle = 0, dark = false, lit = false, bows = 0, holding = false, hinted = '', rings: number[] = [], shouted = -99, toy = new Map<string, number>();
  const boredom = new Bored();
  let wants: Want[] = [], said: string[] = [];
  const text = (l: unknown) => String(Array.isArray(l) ? l[0] : l);
  const bags = new Map<string, number[]>(), last = new Map<string, number>(), off: (() => void)[] = [], recent = new Map<string, number>();

  /** Deals a pool like a deck of cards: nothing repeats until all of it was used. */
  function deal<T>(key: string, pool: readonly T[]): T | null {
    if (!pool.length) return null;
    let bag = bags.get(key);
    if (!bag?.length) {
      const old = recent.get(key); bag = pool.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(c.rng() * (i + 1)); [bag[i], bag[j]] = [bag[j]!, bag[i]!]; }
      if (bag.length > 1 && bag[bag.length - 1] === old) bag.reverse(); // not the same line across two decks
      bags.set(key, bag);
    }
    // neighbors share lines: prefer one nobody on the landing said lately
    let at = bag.length - 1; while (at > 0 && said.includes(text(pool[bag[at]!]!))) at--;
    if (said.includes(text(pool[bag[at]!]!))) at = bag.length - 1;
    const i = bag.splice(at, 1)[0]!; recent.set(key, i); said.push(text(pool[i]!)); if (said.length > 24) said.shift();
    return pool[i]!;
  }
  const ask = (who: Want['who'], key: string, r: number, delay = 0, anger = 0) => { if (c.state.phase === 'play' || key === 'won' || key === 'lost') wants.push({ who, key, rank: r, at: clock + delay, until: clock + delay + WAIT, anger }); };
  function speak(w: Want): boolean {
    const id = `${w.who}:${w.key}`;
    let line: Line | null, who: NpcId | 'hero', name: string | undefined;
    if (w.who === 'hero') { const s = deal(id, GENNADY[w.key] ?? []); line = s ? [s] : null; who = 'hero'; }
    else {
      line = deal(id, poolFor(w.who, w.key));
      if (w.who === 'professor') { who = 'tikhon'; name = 'The Professor, behind door 14'; }
      else if (w.who === 'dispatcher') { who = 'olga'; name = 'Dispatcher, on the phone'; } else who = w.who;
    }
    if (!line) return false;
    const heard = who !== 'hero' && c.state.stage > 0 && line[1] && line[1] !== line[0] ? line[1] : undefined;
    const sec = Math.min(4.6, 1.3 + (line[0].length + (heard?.length ?? 0)) * 0.05);
    const e = { who, truth: line[0], sec, trigger: w.key, anger: w.anger, ...(heard ? { heard } : {}), ...(name ? { name } : {}) };
    busy = clock + sec; rank = w.rank; last.set(w.who, clock); idle = 0;
    // after a burst of lines the landing goes quiet, so the next one lands
    quiet = busy + (++run >= RUN ? HUSH : GAP); if (run >= RUN) run = 0;
    c.bus.emit('subtitle', e);
    if (w.who === 'olga' && w.key === 'phoning' && c.rng() < 0.6) ask('dispatcher', 'phoning', 2, sec);
    else if (who !== 'hero' && w.rank === 2 && c.rng() < 0.3) ask('hero', heard ? 'reply' : 'sober', 1, sec);
    return true;
  }
  const clean = () => { clock = busy = rank = quiet = run = idle = bows = 0; dark = lit = holding = false; hinted = ''; rings = []; shouted = -99; toy.clear(); boredom.stop(); wants = []; said = []; bags.clear(); last.clear(); recent.clear(); };

  /** a toy speaks when it has not spoken lately; `near` picks a neighbor to answer */
  function plays(key: string, every: number, rank = 1, delay = 0.4, answer?: string): void {
    if (clock - (toy.get(key) ?? -99) < every) return; toy.set(key, clock); ask('hero', key, rank, delay);
    if (answer) { const h = c.hero.pelvis(), n = c.npc.list().filter((v) => v.id !== 'officer' && v.visible).sort((a, b) => Math.hypot(a.pos[0] - h[0], a.pos[2] - h[2]) - Math.hypot(b.pos[0] - h[0], b.pos[2] - h[2]))[0]; if (n) ask(n.id, answer, 1, delay + 2.2); }
  }
  function used(id: string): void {
    if (id.startsWith('bell-')) {
      rings = rings.filter((t) => clock - t < 20); rings.push(clock); const f = id.slice(5), who = ({ f11: 'valya', f12: 'tikhon', f13: 'olga', f14: 'professor' } as Record<string, Voice>)[f];
      if (f === 'dead') { if (job(c).act === 1) { ask('hero', 'belldead', 3, 0.5); ask('tikhon', 'order', 3, 3, 0.5); } else plays('belldead', 20); }
      else if (who && who !== 'professor') ask(who, rings.length >= 3 ? 'bellagain' : 'bell', 2, 0.9, rings.length >= 3 ? 0.6 : 0.1);
      return;
    }
    switch (id) {
      case 'fuse-in': return ask('hero', 'fusein', 2, 0.4); case 'fork-in': return ask('hero', 'forkin', 2, 0.4); case 'sausage-in': return ask('hero', 'sausagein', 2, 0.4); case 'sausage-cooked': return ask('hero', 'sausagecooked', 3, 0.5);
      case 'sign': return ask('hero', 'sign', 3, 0.4); case 'found-live': return ask('hero', 'foundlive', 3, 0.3); case 'found-fault': return ask('hero', 'foundfault', 3, 0.3);
      case 'mailbox': return plays('mail', 1.5, 2, 0.5); case 'letter-found': return ask('hero', 'letterfound', 3, 3.4); case 'letter': ask('hero', 'letter', 2, 3); return ask('tikhon', 'letter', 3, 0.6);
      case 'calendar': return plays('calendar', 1.5, 2); case 'housephone': return plays('housephone', 3, 2, 0.1);
      case 'chute': return plays('chute', 8, 1, 0.3); case 'chute-crash': return plays('chutecrash', 12, 1, 0.8, 'chute'); case 'pram-stairs': return plays('pramstairs', 6, 2, 2.6, 'chute');
      case 'polisher': return plays('polisher', 14, 2, 0.8, 'polisher'); case 'polisher-off': return plays('polisheroff', 25);
      case 'accordion': return plays('accordion', 14, 1, 0.8, 'music'); case 'accordion-song': return ask('hero', 'song', 3, 0.3);
      case 'cat': return plays('cat', 20, 1, 1); case 'cat-leap': return plays('catleap', 6, 2, 0.8, 'cat');
      case 'ushanka': case 'lampshade': case 'bucket': if (id !== 'bucket' || (c.world as WorldX).hats.includes('bucket')) plays('hat', 10, 2, 0.6, 'hat'); return; case 'three-hats': return ask('hero', 'threehats', 3, 1);
      case 'switch-landing': return plays('switch', 12, 1, 0.4, 'lights'); case 'duel-won': return ask('hero', 'duelwon', 3, 0.5); case 'switch-dead': return plays('switchdead', 15); case 'stair-button': return plays('stair', 30);
      case 'tape-bell': return plays('tapebell', 10, 2); case 'trick-shot': return plays('trickshot', 10, 2, 0.6);
      case 'radio': { const n = (c.world as WorldX).station; if (n) c.bus.emit('subtitle', { who: 'hero', truth: GENNADY.radio![n - 1]!, sec: 2.4 }); return; }
    }
  }
  return {
    name: 'comedy',
    init(ctx) {
      c = ctx; boredom.init(c, (kind, key, delay) => ask('hero', key, 1, delay)); const b = c.bus;
      const once: Record<string, string> = { fork: 'fork', pan: 'pan', sausage: 'sausage', tape: 'tape' };
      off.push(
        b.on('npc:bark', (e) => { if (e.anger > 0.35) shouted = clock; ask(e.npc, e.trigger, TOP.has(e.trigger) ? 3 : LOW.has(e.trigger) ? 1 : 2, 0, e.anger); }),
        b.on('game:phase', (e) => {
          if (e.phase === 'play' && c.state.time === 0) ask('hero', 'start', 3, 1);
          if (e.phase === 'won' || e.phase === 'lost') { wants = []; busy = quiet = 0; ask('hero', e.phase, 3, 0.8); }
        }),
        b.on('hero:fall', () => ask('hero', 'fall', 2, 0.9)), b.on('hero:up', () => { if (c.rng() < 0.5) ask('hero', 'up', 1, 0.3); }),
        b.on('hero:shock', () => { ask('hero', 'shock', 3, 1.1); if (c.rng() < 0.4) ask('professor', 'shock', 2, 3.5); }),
        b.on('hero:drink', () => ask('hero', 'drink', 2, 0.6)), b.on('hero:tea', () => ask('hero', 'tea', 2, 0.6)),
        b.on('hero:bow', () => { if (bows++ % 3 === 0) ask('hero', 'bow', 2, 0.5); }),
        b.on('hero:grab', (e) => { const k = once[e.id]; if (k) ask('hero', k, 1, 0.4); else if (c.world.interactables.get(e.id)?.owner && c.rng() < 0.4) ask('hero', 'grab', 1, 0.4); }),
        b.on('prop:use', (e) => { if (e.id === 'fuse-blown') ask('hero', 'fuseblown', 3, 1); if (e.id === 'bulb-f12') ask('tikhon', 'bulb', 2, 0.5); if (e.id === 'switch-landing' && e.by === 'olga') { if (clock - (toy.get('lights') ?? -99) > 6) { toy.set('lights', clock); ask('olga', 'lights', 2, 0.2); } } if (e.by !== 'hero') return; if (e.id === 'colander') ask('hero', 'colander', 2, 0.4); used(e.id); }),
        b.on('prop:break', () => ask('hero', 'break', 1, 1.4)), b.on('spark', (e) => { if (e.power > 0.3 && c.rng() < 0.35) ask('hero', 'spark', 1, 0.7); }),
        b.on('section:refused', () => ask('hero', 'refused', 2, 0.5)), b.on('section:open', () => ask('hero', 'open', 2, 0.6)),
        b.on('terminal:connect', () => { if (c.state.time < 1) return; ask('hero', 'connect', 2, 0.5); if (c.rng() < 0.35) ask('professor', 'connect', 2, 3); }),
        b.on('police', (e) => { holding = e.state === 'holding'; if (e.state === 'arrived') ask('hero', 'officer', 2, 2.6); if (holding) ask('hero', 'hold', 3, 1.4); }),
      );
    },
    reset: clean,
    fixed(dt) {
      clock += dt;
      const p = c.state.phase; if (p !== 'play' && p !== 'won' && p !== 'lost') return;
      if (p === 'play') {
        const out = c.state.time > 1 && FLATS.every((f) => !c.circuit.flatPowered(f)), on = c.circuit.flatPowered('f12');
        // everything goes dark: nobody says anything for a moment, then everybody does
        if (out && !dark) { quiet = Math.max(quiet, clock + 1.6); wants = wants.filter((w) => w.key === 'blackout'); for (const w of wants) w.until += 2; ask('hero', 'blackout', 3, 1.7); ask('professor', 'blackout', 2, 5); }
        if (on && !lit) { ask('hero', 'lit', 3, 0.8); if (c.rng() < 0.5) ask('professor', 'lit', 2, 4); }
        const j = job(c); if (j.stall > 30 && hinted !== j.id && !c.hero.fallen) { hinted = j.id; ask('hero', `hint_${j.id}`, 2, 0); } else if (j.stall < 1 && hinted === j.id) hinted = '';
        boredom.step(dt, clock - shouted < 6 || busy > clock && rank > 1);
        dark = out; lit = on; idle += dt;
        if (idle > IDLE && !c.hero.fallen && !boredom.now) { idle = -c.rng() * 8; ask('hero', 'idle', 1); }
      }
      if (!wants.length) return;
      wants = wants.filter((w) => w.until > clock);
      let best: Want | null = null;
      for (const w of wants) {
        if (w.at > clock) continue;
        if (w.rank < 3 && clock - (last.get(w.who) ?? -99) < SAME) continue;
        if (!best || w.rank > best.rank) best = w;
      }
      if (!best) return;
      const free = clock >= quiet || (best.rank === 3 && clock >= busy + 0.2 && !dark), cut = best.rank === 3 && rank < 3 && clock < busy && busy - clock > 0.5 && clock - (last.get(best.who) ?? -99) > 1;
      if (free || cut) { wants.splice(wants.indexOf(best), 1); speak(best); }
    },
    get bored() { return boredom.now; },
    dispose() { off.forEach((f) => f()); },
  };
}
