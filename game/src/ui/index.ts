/** Everything on paper: menus, briefing, HUD, results. Text here is covered by LICENSE-ASSETS.md. */
import type { ActorId, Ctx, Module, Settings, Side, Vec3 } from '../contract';
import type { GameActions } from '../core/game';
import { project } from '../core/lens';
import { downloadReport } from '../core/report';
import type { HeroX } from '../hero';
import { scheme, type Scheme } from '../input';
import { job } from '../rules/job';
import { chargeSheet } from '../story/charges';
import { cap, esc } from './art';
import { createCoach } from './coach';
import * as page from './screens';
import type { Best, ResultX, SettingsX } from './screens';
import { CSS } from './style';

const NAMES: Record<ActorId, string> = { hero: 'Gennady', valya: 'Valya, flat 11', tikhon: 'Tikhon, flat 12', olga: 'Olga, flat 13', officer: 'The officer' };
const ANGER = ['Quiet', 'Muttering', 'Complaining', 'Shouting', 'Dialing', 'Officer!'];
const SECTION = { door: ['The panel door', 110], flats: ['The flats cover', 230], main: ['The main cover', 400] } as const;
const LS = 'zapovia-settings', FILE = 'zapovia-file-1', SIDES: Side[] = ['L', 'R'];
const read = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null; } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
interface Tune { playTitle?(): void; stopTitle?(): void }

export function createUi(root: HTMLElement, actions: GameActions): Module {
  let c: Ctx, off: (() => void)[] = [];
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const make = (cls: string, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; root.append(d); return d; };
  const chip = (n: string) => `<div class="zb-mark" data-e="${n}" hidden><i></i><span></span></div>`;
  const hud = make('zb-hud', `
    <div class="zb-job" data-e="job"><span class="zb-cap" data-e="act"></span><b data-e="goal"></b><p data-e="tip"></p><div class="zb-bar" data-e="passbar" hidden><span data-e="pass"></span></div></div>
    <div class="zb-meters"><div class="zb-volts" data-e="volts" title="Insulation"><span class="zb-cap">Insulated to</span><b data-e="v"></b><ol><li>110</li><li>230</li><li></li><li>400</li></ol></div>
      <div class="zb-anger" data-e="anger"><span class="zb-cap">Landing</span><b data-e="mood"></b><ol><li></li><li></li><li></li><li></li><li></li></ol></div></div>
    <div class="zb-arrow" data-e="arrow" hidden><svg viewBox="0 0 40 46"><path d="M13 2h14v20h11L20 44 2 22h11z"/></svg></div>
    ${chip('hover')}${chip('markL')}${chip('markR')}<div class="zb-dot" data-e="dot"></div>
    <div class="zb-coach" data-e="coach" hidden></div>
    <div class="zb-phone" data-e="phone" hidden>FLAT 13, PHONE, BATTERY 4%</div>
    <div class="zb-up" data-e="up" hidden></div><div class="zb-refuse" data-e="refuse" hidden></div><div class="zb-alert" data-e="alert" hidden></div>
    <div class="zb-say" data-e="say" role="status" hidden></div>`);
  const screen = make('zb-screen'); screen.hidden = true;
  const grain = make('zb-grain'), wipe = make('zb-wipe'); grain.hidden = wipe.hidden = true; // the same film stock as the opening
  { const k = document.createElement('canvas'); k.width = k.height = 192; const g = k.getContext('2d'); if (g) { const d = g.createImageData(192, 192); for (let i = 0; i < d.data.length; i += 4) { const n = Math.random(); d.data[i] = d.data[i + 1] = d.data[i + 2] = n > 0.5 ? 255 : 0; d.data[i + 3] = Math.abs(n - 0.5) * 50; } g.putImageData(d, 0, 0); grain.style.background = `url(${k.toDataURL()}) 0 0/288px`; } }
  const PAPER: Record<string, string> = { title: '#17120f', brief: '#e6a723', how: '#1b6863', settings: '#43203a', credits: '#43203a', tribunal: '#cf4125' }; let shown = '';
  /** the old card tears into bands and leaves */
  const tear = (from: string) => { wipe.innerHTML = Array.from({ length: 5 }, (_, i) => `<i style="top:${i * 20 - 0.7}%;background:${i % 2 ? '#17120f' : PAPER[from]};animation-delay:${i * 0.03}s"></i>`).join(''); wipe.hidden = false; setTimeout(() => { wipe.hidden = true; wipe.innerHTML = ''; }, 520); };
  const E = Object.fromEntries([...hud.querySelectorAll<HTMLElement>('[data-e]')].map((e) => [e.dataset.e!, e])) as Record<string, HTMLElement>;
  // write to the page only when something changed
  const cache = new WeakMap<HTMLElement, string>();
  const html = (e: HTMLElement, s: string) => { if (cache.get(e) === s) return false; cache.set(e, s); e.innerHTML = s; return true; };
  const show = (e: HTMLElement, on: boolean) => { if (e.hidden === on) e.hidden = !on; };
  const cls = (e: HTMLElement, n: string, on: boolean) => { if (e.classList.contains(n) !== on) e.classList.toggle(n, on); };
  const again = (e: HTMLElement, n: string) => { e.classList.remove(n); void e.offsetWidth; e.classList.add(n); };

  let view: 'title' | 'brief' | 'how' | 'settings' | 'credits' = 'title', saved = '', forced: Scheme['pointer'] | null = null, tune: Tune | null = null, touched = false;
  let sayT = 0, refuseT = 0, lit = 0, holdT = -1, goalT = 0, goalId = '', heat = 0, sayUp = false, room = 0, roomUp = 0, result: ResultX | null = null, best: Best | null = null, before: Best | null = null;
  const age: Record<Side, number> = { L: 99, R: 99 }, down = new Set<string>();
  const coach = createCoach(() => c);
  const dev = (): Scheme => ({ ...scheme(), ...(forced ? { pointer: forced } : {}) });
  const opts = () => c.settings as SettingsX;

  function apply(): void {
    const s = opts(); root.classList.toggle('zb-calm', s.motion === 'reduced'); root.style.setProperty('--sub', String(s.subs ?? 1));
  }
  function paint(): void {
    const p = c.state.phase, act = document.activeElement instanceof HTMLElement ? document.activeElement.dataset : {}, was = act.act, wasPick = act.pick && `[data-pick="${act.pick}"][data-v="${act.v}"]`, scroll = screen.scrollTop; apply();
    hud.hidden = p === 'title' || p === 'loading' || p === 'tribunal';
    const on = p === 'title' || p === 'paused' || p === 'tribunal'; screen.hidden = !on;
    screen.className = `zb-screen on-${p === 'title' ? view : p}`; root.classList.toggle('zb-paused', p === 'paused');
    if (p !== 'title' || !touched) tune?.stopTitle?.(); else tune?.playTitle?.();
    const card = p === 'title' ? view : p, soft = p === 'paused' || shown === 'paused' || opts().motion === 'reduced'; if (card !== shown) { if (!soft && PAPER[shown] && (PAPER[card] || p === 'play')) tear(shown); shown = card; }
    grain.hidden = !on || p === 'paused' || (p === 'title' && view === 'title'); document.body.classList.toggle('zb-poster', p === 'title' && view === 'title');
    if (!on) { screen.innerHTML = ''; return; }
    if (p === 'title') {
      const touch = matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches;
      screen.innerHTML = view === 'brief' ? page.brief(dev(), best) : view === 'how' ? page.how(dev()) : view === 'settings' ? page.options(opts()) : view === 'credits' ? page.credits() : page.title(best, touch);
    } else if (p === 'paused') screen.innerHTML = page.pause(opts(), dev(), job(c).title, saved);
    else if (result) screen.innerHTML = page.results(result, before, saved);
    screen.scrollTop = scroll;
    const f = (wasPick && screen.querySelector<HTMLElement>(wasPick)) || (was && screen.querySelector<HTMLElement>(`[data-act="${was}"]`)) || screen.querySelector<HTMLElement>('.go'); f?.focus({ preventScroll: true });
  }
  const go = (v: typeof view) => { view = v; saved = ''; paint(); };

  const place = (e: HTMLElement, p: Vec3, w: number, h: number): boolean => {
    const at = project(c, p); show(e, !!at); if (!at) return false;
    const x = Math.max(12, Math.min(w - 12, ((at[0] + 1) / 2) * w)), y = Math.max(12, Math.min(h - 12, ((1 - at[1]) / 2) * h)); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; cls(e, 'flip', x > w * 0.72); return true;
  };
  /** what each hand is doing, said at the place where it happens */
  function hands(w: number, h: number, playing: boolean): void {
    const hero = c.hero as HeroX; let busy = false;
    for (const s of SIDES) {
      const e = E[`mark${s}`]!, k = s === 'L' ? 'Q' : 'E', t = playing && !hero.fallen ? hero.target?.(s) : null, tag = e.lastElementChild as HTMLElement, held = hero.held(s);
      if (t?.id) { busy = true; if (place(e, t.point, w, h)) { cls(e, 'ready', t.ready); cls(e, 'held', false); html(tag, `${cap(k)}${esc(t.label)}${t.far ? '<small>a step closer</small>' : ''}`); } }
      else if (playing && held && age[s] < 3.5) { const l = c.world.interactables.get(held)?.label ?? ''; if (place(e, hero.hand(s), w, h)) { cls(e, 'ready', false); cls(e, 'held', true); html(tag, `${cap(k)}let go${l ? `<small>${esc(l)}</small>` : ''}`); } }
      else show(e, false);
    }
    const v = playing && !busy && !hero.fallen ? hero.hover?.() : null, e = E.hover!;
    if (v && !(hero.held('L') && hero.held('R')) && place(e, v.point, w, h)) { cls(e, 'dim', v.far); html(e.lastElementChild as HTMLElement, `${v.far ? '' : hero.held('L') ? cap('E') : hero.held('R') ? cap('Q') : cap('Q') + cap('E')}${esc(v.label)}${v.far ? '<small>too far</small>' : ''}`); } else show(e, false);
  }

  const click = (e: Event) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-pick]'); if (!t) return; const a = t.dataset.act;
    if (t.dataset.pick) { set(t.dataset.pick, t.dataset.v!); t.parentElement!.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === t))); return; }
    if (a === 'start') { view = 'title'; actions.start(); } else if (a === 'resume') actions.resume(); else if (a === 'restart') actions.restart();
    else if (a === 'brief' || a === 'how' || a === 'settings' || a === 'credits') go(a); else if (a === 'home') go('title');
    else if (a === 'leave') { view = 'title'; actions.restart(); /* everybody back to their places */ c.state.phase = 'title'; c.bus.emit('game:phase', { phase: 'title' }); }
    else if (a === 'device') { forced = dev().pointer === 'trackpad' ? 'mouse' : 'trackpad'; paint(); }
    else if (a === 'film') dispatchEvent(new Event('zapovia:film'));
    else if (a === 'report') { downloadReport(actions.report()); saved = 'Saved to your downloads.'; paint(); }
  };
  function set(k: string, v: string | number): void {
    const s = opts(), n = Number(v);
    if (k === 'quality') s.quality = v as Settings['quality']; else if (k === 'flashes') s.flashes = v === '1'; else if (k === 'hands') s.hands = v as SettingsX['hands'];
    else if (k === 'shake') { s.shake = n; s.motion = n < 0.3 ? 'reduced' : 'full'; } else if (['volume', 'mouse', 'voices', 'sounds', 'music', 'subs'].includes(k)) (s as unknown as Record<string, number>)[k] = n;
    apply(); write(LS, s);
  }
  const input = (e: Event) => { const i = e.target as HTMLInputElement; if (!i.dataset.set) return; i.style.setProperty('--v', `${((+i.value - +i.min) / (+i.max - +i.min)) * 100}%`); set(i.dataset.set, i.value); if (e.type === 'change') i.blur(); /* so Esc and R reach the game again */ };
  const NAME: Record<string, string> = { Escape: 'Esc' }, light = (e: KeyboardEvent, on: boolean) => { // the drawn keys move with the real ones
    const k = NAME[e.code] ?? (e.code.startsWith('Key') ? e.code.slice(3) : ''); if (!k) return; on ? down.add(k) : down.delete(k); root.querySelectorAll(`[data-key="${k}"]`).forEach((x) => x.classList.toggle('on', on));
  };
  const kd = (e: KeyboardEvent) => { light(e, true); wake(); if (e.code === 'Escape' && c.state.phase === 'title' && view !== 'title') go('title'); }, ku = (e: KeyboardEvent) => light(e, false);
  const wake = () => { if (touched) return; touched = true; if (c.state.phase === 'title') setTimeout(() => { if (c.state.phase === 'title') tune?.playTitle?.(); }, 60); };
  const file = (r: ResultX) => {
    before = best; const total = chargeSheet(r).total, got = (r.stamps ?? []).filter((x) => x.got).map((x) => x.id), b: Best = best ? { ...best } : { time: 0, total: 0, stamps: [], wins: 0, tries: 0 };
    b.tries++; if (r.won) { if (!b.wins || r.time < b.time) { b.time = r.time; b.total = total; } b.wins++; } b.stamps = [...new Set([...b.stamps, ...got])]; best = b; write(FILE, b);
  };

  return {
    name: 'ui',
    init(ctx) {
      c = ctx; const s = opts();
      if (matchMedia('(prefers-reduced-motion:reduce)').matches) { s.motion = 'reduced'; s.shake = 0; s.flashes = false; }
      const o = read<Record<string, unknown>>(LS) ?? {}, num = (k: 'volume' | 'mouse' | 'voices' | 'sounds' | 'music' | 'shake' | 'subs', a: number, b: number) => { const v = o[k]; if (typeof v === 'number' && Number.isFinite(v)) s[k] = Math.min(b, Math.max(a, v)); };
      num('volume', 0, 1); num('mouse', 1, 2); num('voices', 0, 1); num('sounds', 0, 1); num('music', 0, 1); num('shake', 0, 1); num('subs', 1, 1.5);
      if (['auto', 'high', 'medium', 'low'].includes(String(o.quality))) s.quality = o.quality as Settings['quality']; if (o.motion === 'full' || o.motion === 'reduced') s.motion = o.motion; if (typeof o.flashes === 'boolean') s.flashes = o.flashes; if (o.hands === 'auto' || o.hands === 'latch' || o.hands === 'hold') s.hands = o.hands;
      const b0 = read<Best>(FILE); if (b0 && Array.isArray(b0.stamps) && typeof b0.tries === 'number') best = b0;
      void import('../audio/index').then((m) => { tune = m as unknown as Tune; }).catch(() => { /* silent title */ });
      screen.addEventListener('click', click); screen.addEventListener('input', input); screen.addEventListener('change', input);
      addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('pointerdown', wake); addEventListener('zapovia:open', paint);
      const b = c.bus;
      off = [
        () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('pointerdown', wake); removeEventListener('zapovia:open', paint); },
        b.on('game:phase', () => { saved = ''; paint(); }),
        b.on('result', (r) => { result = r; file(r); }),
        b.on('hero:step', (e) => coach.step(e.side)),
        b.on('hero:grab', (e) => { age[e.side] = 0; coach.grab(); }), b.on('hero:release', () => coach.drop()),
        b.on('hero:drink', () => again(E.volts!, 'bump')),
        b.on('section:open', () => { refuseT = 0; }),
        b.on('section:refused', (e) => {
          const [name, v] = SECTION[e.section]; if (refuseT <= 0) again(E.refuse!, 'thump');
          html(E.refuse!, `<b>Refused</b><p>${name} is ${v} V.<br>He is insulated to ${c.state.measures * 100} V.</p><small>Regulation 40. Owed: ${e.owed} ${e.owed === 1 ? 'measure' : 'measures'}</small>`); refuseT = 4.5;
        }),
        b.on('subtitle', (e) => {
          const name = (e as typeof e & { name?: string }).name ?? NAMES[e.who];
          E.say!.className = `zb-say ${e.who}${e.heard ? ' heard' : ''}${sayUp ? ' high' : ''}`;
          html(E.say!, e.heard ? `<small>${esc(name)}, as he hears it</small><b>${esc(e.heard)}</b><p><u>Really</u> ${esc(e.truth)}</p>` : `<small>${esc(name)}</small><b>${esc(e.truth)}</b>`); again(E.say!, 'in'); sayT = e.sec;
        }),
        b.on('police', (e) => { holdT = e.state === 'holding' ? 0 : -1; }),
      ];
      paint();
    },
    reset() {
      sayT = refuseT = lit = goalT = heat = 0; holdT = -1; goalId = ''; result = null; saved = ''; sayUp = false; age.L = age.R = 99; coach.reset(!!best?.tries);
      for (const n of ['say', 'refuse', 'alert', 'up', 'markL', 'markR', 'hover', 'arrow', 'coach']) show(E[n]!, false);
    },
    fixed(dt) {
      if (c.state.phase !== 'play') return;
      lit = c.circuit.flatPowered('f12') ? lit + dt : 0; if (holdT >= 0) holdT += dt; refuseT -= dt; sayT -= dt; goalT += dt; age.L += dt; age.R += dt; coach.fixed(dt);
    },
    frame() {
      if (hud.hidden) return;
      const w = hud.clientWidth, h = hud.clientHeight, m = c.state.measures, playing = c.state.phase === 'play', hero = c.hero as HeroX, j = job(c);
      // one goal at a time: the old one is stamped, the new one slides in, the advice folds away once read
      if (j.id !== goalId) { if (goalId) again(E.job!, 'new'); goalId = j.id; goalT = 0; }
      html(E.act!, ['', 'Work order 12', 'Regulation 40', 'The repair', 'Everyone is up', 'Last minutes'][j.act] ?? 'Work order 12'); html(E.goal!, esc(lit > 0 && playing ? `Keep it lit: ${Math.max(0, Math.ceil(10 - lit))}` : j.title));
      const tip = j.plain ?? j.tip; html(E.tip!, esc(tip)); cls(E.job!, 'shut', !tip || (goalT > 14 && j.stall < 25 && !j.plain));
      show(E.passbar!, lit > 0); if (lit > 0) E.pass!.style.width = `${Math.min(100, lit * 10).toFixed(1)}%`;
      if (html(E.v!, `${m * 100} V`)) E.volts!.querySelectorAll('li').forEach((x, i) => x.classList.toggle('on', m > i));
      const now = Math.max(0, Math.min(5, Math.round(c.npc.heat()))); if (now !== heat || !cache.has(E.mood!)) { if (now > heat) again(E.anger!, 'bump'); heat = now; html(E.mood!, ANGER[heat]!); E.anger!.dataset.n = String(heat); E.anger!.querySelectorAll('li').forEach((x, i) => x.classList.toggle('on', i < heat)); }
      show(E.dot!, playing); E.dot!.style.transform = `translate(${(((c.input.aim[0] + 1) / 2) * w).toFixed(1)}px,${(((1 - c.input.aim[1]) / 2) * h).toFixed(1)}px)`;
      hands(w, h, playing);
      const goal = playing && j.highlight ? c.world.interactables.get(j.highlight) : null; if (goal) place(E.arrow!, goal.gripPoint(), w, h); else show(E.arrow!, false);
      const say = playing && holdT < 0 ? coach.say : ''; show(E.coach!, !!say); if (say) { if (html(E.coach!, say)) for (const k of down) E.coach!.querySelectorAll(`[data-key="${k}"]`).forEach((x) => x.classList.add('on')); cls(E.coach!, 'good', coach.done); }
      show(E.phone!, c.state.cut === 'phone');
      const fell = playing && hero.fallen; show(E.up!, fell);
      if (fell) { const n = hero.rise?.done ?? 0, need = hero.rise?.need ?? 2; html(E.up!, `<b>Up</b>${Array.from({ length: need }, (_, i) => cap(i % 2 ? 'D' : 'A', i < n ? 'was' : i === n ? 'now' : '')).join('')}`); }
      show(E.refuse!, playing && refuseT > 0);
      const talk = sayT > 0 && (playing || c.state.phase === 'won' || c.state.phase === 'lost'); show(E.say!, talk);
      if (talk) { // words move to the top while his hands are down where they would stand
        const low = c.state.camera === 'bodycam' && c.state.cut !== 'phone' || SIDES.some((s) => { const p = project(c, hero.hand(s)); return !!p && p[1] < (sayUp ? -0.3 : -0.42) && Math.abs(p[0]) < 0.55 && p[1] > -1.05 && (!!hero.held(s) || !!hero.target?.(s)); });
        if (low !== sayUp) { sayUp = low; cls(E.say!, 'high', low); }
        // long lines wrap: whatever shares their edge makes room for the real height
        const up = playing && refuseT > 0 ? E.refuse!.offsetTop + E.refuse!.offsetHeight + 26 : 0, tall = low ? 0 : E.say!.offsetHeight;
        if (up !== roomUp) { roomUp = up; E.say!.style.setProperty('--under', `${up}px`); } if (tall !== room) { room = tall; E.coach!.style.setProperty('--over', `${tall}px`); }
      }
      const end = c.state.phase === 'won' ? '<b>Light!</b><small>The committee is on its way.</small>' : c.state.phase === 'lost' ? '<b>Detained</b><small>He is still explaining.</small>' : '';
      show(E.alert!, !!end || (playing && holdT >= 0)); cls(E.alert!, 'good', c.state.phase === 'won'); if (end) html(E.alert!, end); else if (holdT >= 0) html(E.alert!, `<b>He has you!</b><small>Walk. Any direction.</small><div class="zb-bar"><span style="width:${Math.min(100, Math.round(holdT * 20) / 0.6)}%"></span></div>`);
    },
    dispose() { off.forEach((f) => f()); style.remove(); hud.remove(); screen.remove(); grain.remove(); wipe.remove(); document.body.classList.remove('zb-poster'); },
  };
}
