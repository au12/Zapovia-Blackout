/** Everything on paper: title, HUD, pause, tribunal. Text here is covered by LICENSE-ASSETS.md. */
import type { ActorId, Ctx, FlatId, Module, Result, Settings } from '../contract';
import type { GameActions } from '../core/game';
import { project } from '../core/lens';
import { downloadReport, VERSION } from '../core/report';
import type { HeroX } from '../hero';
import type { WorldX } from '../world';
import type { CircuitX } from '../circuit';
import { chargeSheet } from '../story/charges';
import { CSS } from './style';

const NAMES: Record<ActorId, string> = { hero: 'Gennady', valya: 'Valya, flat 11', tikhon: 'Tikhon, flat 12', olga: 'Olga, flat 13', officer: 'The officer' };
const ANGER = ['Quiet', 'Muttering', 'Complaining', 'Shouting', 'Dialing', 'Officer!'];
const SECTION = { door: ['The panel door', 110], flats: ['The flats cover', 230], main: ['The main cover', 400] } as const;
const FLATS: FlatId[] = ['f11', 'f12', 'f13', 'f14', 'f16'];
const HINTS: [id: string, html: string][] = [
  ['walk', '<kbd>A</kbd><kbd>D</kbd> hold to lift a leg, release to step'],
  ['reach', '<kbd>Left</kbd><kbd>Right</kbd> mouse: hold on a thing until he grips it'],
  ['drop', 'Tap that button again to let go'],
  ['drink', 'To drink: hold that button, aim at his face'],
  ['bow', '<kbd>W</kbd> bow <kbd>S</kbd> lean back'],
  ['view', '<kbd>V</kbd> bodycam'],
];
const LS = 'zapovia-settings', ACT = (a: string, t: string, go = false) => `<button type="button" data-act="${a}"${go ? ' class="go"' : ''}>${t}</button>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (m) => `&#${m.charCodeAt(0)};`);

export function createUi(root: HTMLElement, actions: GameActions): Module {
  let c: Ctx, off: (() => void)[] = [];
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const make = (cls: string, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; root.append(d); return d; };
  const hud = make('zb-hud', `
    <div class="zb-slip zb-job"><span class="zb-cap">Work order 12</span><b data-e="goal"></b><i data-e="tip"></i><div class="zb-bar" data-e="passbar"><span data-e="pass"></span></div></div>
    <div class="zb-meters">
      <div class="zb-slip zb-volts"><span class="zb-cap">Insulation</span><div><b data-e="volts"></b></div><div class="zb-scale" data-e="scale"><span></span><span></span><span></span><span></span><em>door</em><em>flats</em><em></em><em>main</em></div></div>
      <div class="zb-slip zb-anger" data-e="anger"><span class="zb-cap">The landing</span><div class="zb-steps"><span></span><span></span><span></span><span></span><span></span></div><b data-e="mood"></b></div>
    </div>
    <div class="zb-keys">${HINTS.map(([k, h]) => `<div class="zb-key" data-k="${k}">${h}</div>`).join('')}</div>
    <div class="zb-mark" data-e="markL" hidden><i></i><span></span></div><div class="zb-mark" data-e="markR" hidden><i></i><span></span></div>
    <div class="zb-dot" data-e="dot"></div>
    <div class="zb-phone" data-e="phone" hidden>FLAT 13, PHONE, BATTERY 4%</div>
    <div class="zb-slip zb-up" data-e="up" hidden></div>
    <div class="zb-slip zb-refuse" data-e="refuse" hidden></div>
    <div class="zb-alert" data-e="alert" hidden></div>
    <div class="zb-say" data-e="say" role="status" hidden></div>`);
  const screen = make('zb-screen'); screen.hidden = true;
  const el = (n: string) => hud.querySelector<HTMLElement>(`[data-e="${n}"]`)!;
  const E = Object.fromEntries(['goal', 'tip', 'pass', 'passbar', 'volts', 'scale', 'anger', 'mood', 'markL', 'markR', 'dot', 'phone', 'up', 'refuse', 'alert', 'say'].map((n) => [n, el(n)])) as Record<string, HTMLElement>;
  const keys = Object.fromEntries(HINTS.map(([k]) => [k, hud.querySelector<HTMLElement>(`[data-k="${k}"]`)!])) as Record<string, HTMLElement>;
  // write to the page only when something changed
  const cache = new WeakMap<HTMLElement, string>();
  const html = (e: HTMLElement, s: string) => { if (cache.get(e) !== s) { cache.set(e, s); e.innerHTML = s; } };
  const show = (e: HTMLElement, on: boolean) => { if (e.hidden === on) e.hidden = !on; };

  let settingsOpen = false, saved = '', sayT = 0, refuseT = 0, steps = 0, grabs = 0, lit = 0, wasLit = false, holdT = -1, viewT = -1, result: Result | null = null;
  const open = new Set<string>(), used = new Set<string>();
  const use = (k: string) => { if (used.has(k)) return; used.add(k); const n = keys[k]!; n.classList.add('done'); setTimeout(() => { if (used.has(k)) n.hidden = true; }, 900); };

  function objective(): [string, string] {
    const m = c.state.measures, p = c.circuit.flatPowered('f12');
    if (c.state.phase === 'won') return ['Flat 12 has light', 'Sign here. Do not touch anything.'];
    if (p) return [`Keep flat 12 lit: ${Math.max(0, Math.ceil(10 - lit))} s`, 'Nobody breathe.'];
    if (!open.has('door')) return m < 1 ? ['Get rated for 100 V', 'Regulation 40. The bottle is on the east table.'] : ['Open the panel door', 'North wall. Take the handle.'];
    if (!open.has('flats')) return m < 2 ? ['Get rated for 200 V', 'The flats cover needs two measures.'] : ['Open the flats cover', 'It is behind the panel door.'];
    if (wasLit && FLATS.every((f) => !c.circuit.flatPowered(f))) {
      if (!open.has('main')) return m < 4 ? ['Main tripped. Get rated for 400 V', 'The main cover needs four measures.'] : ['Open the main cover', 'Everyone is waiting. In the dark.'];
      return ['Reset the main switch', 'Drag it fully down, then up.'];
    }
    const p12 = (c.world as WorldX).panel, w12 = p12?.ends?.get('wire-n12');
    if (w12?.clamped && w12.at === 'stud-n12' && !p12.taped.has('stud-n12')) return ['That stud is burnt', 'The wire only glows. Hold tape on it (west table), or pull it off and use another stud.'];
    const sw = (c.circuit as CircuitX).switchState('main');
    if (sw !== 'on') return open.has('main') ? ['Reset the main switch', 'Drag it fully down, then up.'] : m < 4 ? ['Main is off. Get rated for 400 V', 'The main cover needs four measures.'] : ['Open the main cover', 'The main switch is behind it.'];
    return wasLit ? ['Flat 12 is dark again', 'Check its wire, its breaker, then the main.'] : ['Reconnect flat 12', 'Blue wire, middle column. Hold it on a stud.'];
  }
  function settingsHtml(): string {
    const s = c.settings, opt = (v: string) => `<option value="${v}"${s.quality === v ? ' selected' : ''}>${v[0]!.toUpperCase()}${v.slice(1)}</option>`;
    return `<div class="zb-set"><label for="zb-v">Volume</label><input id="zb-v" data-set="volume" type="range" min="0" max="1" step=".05" value="${s.volume}">
      <label for="zb-m">Mouse speed</label><input id="zb-m" data-set="mouse" type="range" min="1" max="2" step=".1" value="${s.mouse}">
      <label for="zb-q">Picture quality</label><select id="zb-q" data-set="quality">${['auto', 'high', 'medium', 'low'].map(opt).join('')}</select>
      <label for="zb-r">Reduced motion</label><input id="zb-r" data-set="motion" type="checkbox"${s.motion === 'reduced' ? ' checked' : ''}>
      <label for="zb-f">Reduced flashes</label><input id="zb-f" data-set="flashes" type="checkbox"${s.flashes ? '' : ' checked'}></div>`;
  }
  const head = (form: string) => `<div class="zb-head"><b>Zapovia Municipal Housing Department</b><span>${form}</span></div>`;
  const foot = `<p class="zb-foot">A comedy. Nothing here is real electrical advice. Asset credits: <a href="./CREDITS.md" target="_blank" rel="noopener">CREDITS.md</a>. Version ${esc(VERSION)}.</p>`;
  function paint(): void {
    const p = c.state.phase, was = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.act : undefined;
    root.classList.toggle('zb-calm', c.settings.motion === 'reduced');
    hud.hidden = p === 'title' || p === 'loading' || p === 'tribunal';
    screen.hidden = !(p === 'title' || p === 'paused' || p === 'tribunal');
    if (screen.hidden) { screen.innerHTML = ''; return; }
    if (p === 'title') {
      const touch = matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches;
      screen.innerHTML = `<div class="zb-form">${head('Work order 12')}<h1>Zapovia Blackout</h1><div class="zb-cols"><div>
        <div class="zb-field"><span class="zb-cap">Complaint</span>Flat 12 has no light.</div>
        <div class="zb-field"><span class="zb-cap">Since</span>Tuesday. He did not say which.</div>
        <div class="zb-field"><span class="zb-cap">Electrician sent</span>Gennady. Others were busy.</div>
        <div class="zb-field"><span class="zb-cap">Regulation 40</span>One measure per full 100 volts, before touching.</div></div>
        <ul class="zb-list"><li><kbd>A</kbd><kbd>D</kbd> hold to lift a leg, release to step</li><li><kbd>Left</kbd><kbd>Right</kbd> mouse: his hands</li><li><kbd>W</kbd> bow <kbd>S</kbd> lean back</li><li><kbd>V</kbd> bodycam <kbd>Esc</kbd> pause <kbd>R</kbd> restart</li></ul></div>
        ${touch ? '<p><b>This version needs a keyboard and mouse.</b> Phones come later.</p>' : ''}
        <div class="zb-btns">${ACT('start', 'Accept the job', true)}${ACT('settings', settingsOpen ? 'Hide settings' : 'Settings')}</div>${settingsOpen ? settingsHtml() : ''}${foot}</div>`;
    } else if (p === 'paused') {
      screen.innerHTML = `<div class="zb-form small">${head('Form 9: work suspended')}<h2>Gennady is thinking</h2>
        <div class="zb-btns">${ACT('resume', 'Resume', true)}${ACT('restart', 'Restart')}${ACT('report', 'Save report')}</div>${saved ? `<p class="zb-foot">${saved}</p>` : ''}${settingsHtml()}${foot}</div>`;
    } else if (result) {
      const s = chargeSheet(result), t = Math.round(result.time), clock = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      screen.innerHTML = `<div class="zb-form">${head('Tribunal of minor and other damages')}<h2>${esc(s.title)}</h2>
        <div class="zb-stamp${result.won ? ' pass' : ''}">${result.won ? 'Light: yes' : 'Detained'}<small>${result.won ? 'manner: regrettable' : 'still explaining'}</small></div>
        <p class="zb-foot">Time ${clock}. Flats lit ${result.flatsLit.length} of ${FLATS.length}. Falls ${result.falls}. Shocks ${result.shocks}.</p>
        <table class="zb-bill">${s.items.map((i) => `<tr><td>${esc(i.text)}</td><td>${i.fine}</td></tr>`).join('')}<tr><td>Total owed to the Department</td><td>${s.total}</td></tr></table>
        <p><b>Verdict.</b> ${esc(s.verdict)}<br><b>Gennady's statement.</b> "${esc(s.statement)}"</p>
        <div class="zb-btns">${ACT('restart', 'Take the job again', true)}${ACT('report', 'Save report')}</div>${saved ? `<p class="zb-foot">${saved}</p>` : ''}${foot}</div>`;
    }
    (screen.querySelector<HTMLElement>(`[data-act="${was}"]`) ?? screen.querySelector<HTMLElement>('.go'))?.focus({ preventScroll: true });
  }
  function mark(side: 'L' | 'R', w: number, h: number): void {
    const e = side === 'L' ? E.markL! : E.markR!, hero = c.hero as HeroX, t = c.state.phase === 'play' ? hero.target?.(side) : null, at = t?.id ? project(c, t.point) : null;
    show(e, !!at); if (!t || !at) return;
    const x = ((at[0] + 1) / 2) * w, y = ((1 - at[1]) / 2) * h;
    e.style.transform = `translate(${x}px,${y}px)`; e.classList.toggle('ready', t.ready); e.classList.toggle('flip', x > w * 0.72);
    html(e.lastElementChild as HTMLElement, esc(t.ready ? `${t.label}: got it` : t.far ? `${t.label}: step closer` : t.label));
  }
  const clean = () => {
    sayT = refuseT = steps = grabs = lit = 0; wasLit = false; holdT = viewT = -1; result = null; saved = ''; open.clear(); used.clear();
    hud.querySelectorAll<HTMLElement>('.zb-key').forEach((k) => { k.hidden = false; k.classList.remove('done'); });
    for (const n of ['say', 'refuse', 'alert', 'up', 'markL', 'markR']) show(E[n]!, false);
  };
  const click = (e: Event) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (a === 'start') actions.start(); else if (a === 'resume') actions.resume(); else if (a === 'restart') actions.restart();
    else if (a === 'settings') { settingsOpen = !settingsOpen; paint(); }
    else if (a === 'report') { downloadReport(actions.report()); saved = 'Report saved to your downloads.'; paint(); }
  };
  const change = (e: Event) => {
    const i = e.target as HTMLInputElement, k = i.dataset.set as keyof Settings | undefined, s = c.settings; if (!k) return;
    if (k === 'volume' || k === 'mouse') s[k] = Number(i.value); else if (k === 'quality') s.quality = i.value as Settings['quality'];
    else if (k === 'motion') { s.motion = i.checked ? 'reduced' : 'full'; root.classList.toggle('zb-calm', i.checked); } else if (k === 'flashes') s.flashes = !i.checked;
    try { localStorage.setItem(LS, JSON.stringify(s)); } catch { /* private window */ }
    if (e.type === 'change') i.blur(); // so Esc and R reach the game again
  };

  return {
    name: 'ui',
    init(ctx) {
      c = ctx; const s = c.settings;
      if (matchMedia('(prefers-reduced-motion:reduce)').matches) { s.motion = 'reduced'; s.flashes = false; }
      try {
        const o = JSON.parse(localStorage.getItem(LS) ?? '{}') as Partial<Settings>;
        if (typeof o.volume === 'number') s.volume = Math.min(1, Math.max(0, o.volume)); if (typeof o.mouse === 'number') s.mouse = Math.min(2, Math.max(1, o.mouse));
        if (o.quality && ['auto', 'high', 'medium', 'low'].includes(o.quality)) s.quality = o.quality; if (o.motion === 'full' || o.motion === 'reduced') s.motion = o.motion; if (typeof o.flashes === 'boolean') s.flashes = o.flashes;
      } catch { /* bad or blocked storage */ }
      screen.addEventListener('click', click); screen.addEventListener('input', change); screen.addEventListener('change', change);
      const b = c.bus;
      off = [
        b.on('game:phase', () => { saved = ''; paint(); }),
        b.on('result', (r) => { result = r; }),
        b.on('hero:step', () => { if (++steps >= 4) use('walk'); }),
        b.on('hero:grab', () => { if (++grabs >= 2) use('reach'); }),
        b.on('hero:release', () => use('drop')),
        b.on('hero:drink', () => use('drink')), b.on('hero:tea', () => use('drink')),
        b.on('section:open', (e) => { open.add(e.section); refuseT = 0; }),
        b.on('section:refused', (e) => {
          const [name, v] = SECTION[e.section];
          html(E.refuse!, `<span class="zb-cap">Refusal, Regulation 40</span><b>${name}: ${v} V</b>You are insulated to ${c.state.measures * 100} V. Still owed: ${e.owed} ${e.owed === 1 ? 'measure' : 'measures'}.`); refuseT = 5;
        }),
        b.on('subtitle', (e) => {
          const name = (e as typeof e & { name?: string }).name ?? NAMES[e.who];
          E.say!.className = `zb-say ${e.who}${e.heard ? ' heard' : ''}`;
          html(E.say!, e.heard ? `<small>${esc(name)}, as he hears it</small><b>${esc(e.heard)}</b><p><u>Really said:</u> ${esc(e.truth)}</p>` : `<small>${esc(name)}</small><b>${esc(e.truth)}</b>`);
          sayT = e.sec;
        }),
        b.on('police', (e) => { holdT = e.state === 'holding' ? 0 : -1; }),
      ];
      paint();
    },
    reset: clean,
    fixed(dt) {
      if (c.state.phase !== 'play') return;
      const p = c.circuit.flatPowered('f12'); lit = p ? lit + dt : 0; if (p) wasLit = true;
      if (holdT >= 0) holdT += dt; refuseT -= dt; sayT -= dt;
      if (c.input.bow || c.input.lean) use('bow'); if (c.state.camera === 'bodycam') use('view');
    },
    frame() {
      if (hud.hidden) return;
      const w = hud.clientWidth, h = hud.clientHeight, m = c.state.measures, playing = c.state.phase === 'play', hero = c.hero as HeroX;
      const [g, t] = objective(); html(E.goal!, g); html(E.tip!, t); show(E.passbar!, lit > 0); E.pass!.style.width = `${Math.min(100, lit * 10)}%`;
      html(E.volts!, `${m * 100} V`);
      for (let i = 0; i < 4; i++) { E.scale!.children[i]!.classList.toggle('on', m > i); E.scale!.children[i + 4]!.classList.toggle('ok', m > i); }
      const heat = Math.max(0, Math.min(5, Math.round(c.npc.heat()))); if (E.anger!.dataset.n !== String(heat)) { E.anger!.dataset.n = String(heat); E.anger!.querySelectorAll('.zb-steps span').forEach((x, i) => x.classList.toggle('on', i < heat)); }
      html(E.mood!, ANGER[heat]!);
      show(E.dot!, playing); E.dot!.style.transform = `translate(${((c.input.aim[0] + 1) / 2) * w}px,${((1 - c.input.aim[1]) / 2) * h}px)`;
      const has = [hero.held('L'), hero.held('R')];
      for (const [k, on] of [['drop', !!(has[0] || has[1])], ['drink', has.some((i) => i === 'bottle' || i === 'glass' || i === 'tea')]] as const) if (!used.has(k)) show(keys[k]!, on);
      // the lesser keys take their turn, so the list never covers the floor he walks on
      const time = c.state.time; if (!used.has('bow')) show(keys.bow!, time > 20 && time < 45);
      if (!used.has('view')) { if (open.has('door') && viewT < 0) viewT = time; show(keys.view!, viewT >= 0 && time - viewT < 25); }
      mark('L', w, h); mark('R', w, h); show(E.phone!, c.state.cut === 'phone');
      const down = playing && c.hero.fallen; show(E.up!, down);
      if (down) { const n = hero.rise?.done ?? 0; html(E.up!, `<span class="zb-cap">Get up</span><br><kbd${n % 2 ? '' : ' class="now"'}>A</kbd>, then <kbd${n % 2 ? ' class="now"' : ''}>D</kbd>${hero.rise ? ` <small>${Math.min(n, hero.rise.need)}/${hero.rise.need}</small>` : ''}`); }
      show(E.refuse!, playing && refuseT > 0); show(E.say!, sayT > 0 && (playing || c.state.phase === 'won' || c.state.phase === 'lost'));
      const end = c.state.phase === 'won' ? 'Flat 12 has light!<small>The committee is on its way.</small>' : c.state.phase === 'lost' ? 'Held for questioning<small>He is still explaining.</small>' : '';
      show(E.alert!, !!end || holdT >= 0); E.alert!.classList.toggle('good', c.state.phase === 'won'); if (end) html(E.alert!, end); else if (holdT >= 0) html(E.alert!, `He has you! Walk away!<small>Three seconds and it is over</small><div class="zb-bar"><span style="width:${Math.min(100, Math.round(holdT * 20) / 0.6)}%"></span></div>`);
    },
    dispose() { off.forEach((f) => f()); style.remove(); hud.remove(); screen.remove(); },
  };
}
