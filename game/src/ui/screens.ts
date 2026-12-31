/** Every full page of paper: title, work order, pause, credits, results. All wording: see LICENSE-ASSETS.md. */
import type { Result, Settings } from '../contract';
import { VERSION } from '../core/report';
import { chargeSheet } from '../story/charges';
import { STAMPS, type StampResult } from '../story/stamps';
import type { Scheme } from '../input';
import { cap, esc, keyboard, pointer, portrait, stampArt } from './art';

export interface SettingsX extends Settings { voices?: number; sounds?: number; music?: number; shake?: number; hands?: 'auto' | 'latch' | 'hold'; subs?: number }
export type ResultX = Result & { stamps?: StampResult[]; notes?: string[] };
export interface Best { time: number; total: number; stamps: string[]; wins: number; tries: number }
export const btn = (a: string, t: string, go = false, extra = '') => `<button type="button" data-act="${a}"${go ? ' class="go"' : ''}${extra}>${t}</button>`;
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const head = (form: string, no = '') => `<div class="zb-head"><b>Zapovia Municipal Housing Department</b><span>${form}</span>${no ? `<em>${no}</em>` : ''}</div>`;
/** letters of a failing sign; the unlucky ones get their own rhythm in the stylesheet */
const sign = (s: string, cls: string) => `<span class="${cls}" aria-hidden="true">${[...s].map((l, i) => `<i class="l${i}">${l}</i>`).join('')}</span>`;

export const title = (best: Best | null, touch: boolean) => `<div class="zb-title">
  <div class="zb-slab" aria-hidden="true"></div><div class="zb-lamp" aria-hidden="true"><i></i></div>
  <div class="zb-lead"><h1 aria-label="Zapovia Blackout">${sign('ZAPOVIA', 'w1')}${sign('BLACKOUT', 'w2')}</h1>
  <p class="zb-line">One flat has no light.<br>They sent Gennady.</p>
  ${touch ? '<p class="zb-warn">This version needs a keyboard. Phones come later.</p>' : ''}
  <nav>${btn('brief', best ? 'Back to work' : 'Start', true)}${btn('how', 'How to play')}${btn('settings', 'Settings')}${btn('credits', 'Credits')}</nav></div>
  <p class="zb-small">Version ${esc(VERSION)}${best?.wins ? `. Best shift ${clock(best.time)}` : ''}</p></div>`;

export const controls = (s: Scheme, compact = false) => { const pad = s.pointer === 'trackpad'; return `<div class="zb-ctl${compact ? ' compact' : ''}"><div class="zb-devs">${keyboard()}${pointer(s.pointer)}</div>
  <dl><dt class="foot">${cap('A')}${cap('D')}</dt><dd><b>Walk.</b> Hold one, let go, then the other. He goes where you point.</dd>
  <dt class="hand">${cap('Q')}${cap('E')}</dt><dd><b>Hands.</b> Point at a thing, tap. The arm goes and holds on by itself. Tap again to let go.</dd>
  <dt>${pad ? 'Pad' : 'Mouse'}</dt><dd>${pad ? '<b>Only point.</b> No clicking, no dragging. Arrow keys also aim.' : '<b>Point.</b> The two buttons are also his hands. Arrow keys also aim.'}</dd>
  ${compact ? '' : `<dt>${cap('W')}${cap('S')}</dt><dd><b>Bow</b> and <b>lean back.</b></dd><dt>${cap('V')}${cap('Esc')}</dt><dd><b>Bodycam</b> and <b>pause.</b></dd>`}</dl>
  <button type="button" class="zb-link" data-act="device">I use a ${pad ? 'mouse' : 'trackpad'}</button></div>`; };

const FOLK = [['valya', 'Valya', 'Flat 11', 'Has soup. Has opinions.'], ['tikhon', 'Tikhon', 'Flat 12', 'Fixed it himself. Hence this.'], ['olga', 'Olga', 'Flat 13', 'Is writing it all down.'], ['officer', 'Officer', 'If called', 'Three seconds in his grip ends it.']] as const;
export function brief(s: Scheme, best: Best | null): string {
  return `<div class="zb-form zb-brief">${head('Form 4: Work order', 'No. 12')}
  <div class="zb-three"><section class="a"><h2>No light in flat 12</h2>
    <div class="zb-field"><span class="zb-cap">Address</span>14 Second Cable Street, floor 4</div>
    <div class="zb-field"><span class="zb-cap">Reported</span>Tuesday. He did not say which.</div>
    <blockquote>${portrait('tikhon')}<p>&ldquo;Eleven days dark. I looked at it myself. Now it is worse. Send somebody who knows.&rdquo;<cite>Tikhon, flat 12</cite></p></blockquote>
    <div class="zb-field"><span class="zb-cap">Electrician sent</span>Gennady. Others were busy.</div>
    <div class="zb-field"><span class="zb-cap">Equipment issued</span>One sign. Half a roll of tape.</div>
    <div class="zb-reg"><b>Regulation 40</b>One measure from the bottle per full 100 volts, before opening a cover. It does not help. It is the regulation.</div></section>
  <section class="b"><h3>Operating the electrician</h3>${controls(s)}</section>
  <section class="c"><h3>Persons on the landing</h3><ul class="zb-folk">${FOLK.map(([id, n, f, t]) => `<li>${portrait(id)}<div><b>${n}</b><span>${f}</span><p>${t}</p></div></li>`).join('')}</ul></section></div>
  <div class="zb-earn"><h3>Stamps to earn</h3><ul>${STAMPS.filter((x) => !x.secret || best?.stamps.includes(x.id)).map((x) => `<li class="${best?.stamps.includes(x.id) ? 'got' : ''}" title="${esc(x.how)}">${stampArt(x.id)}<span>${esc(x.name)}<small>${esc(x.how)}</small></span></li>`).join('')}</ul></div>
  <div class="zb-btns">${btn('start', 'Accept the job', true)}${btn('home', 'Back')}<p>${best?.wins ? `Best shift <b>${clock(best.time)}</b>, bill <b>${best.total}</b>, stamps <b>${best.stamps.length}</b> of ${STAMPS.length}` : best?.tries ? `Attempts on file: <b>${best.tries}</b>. Light: <b>none</b>` : 'No earlier result on file. Congratulations.'}</p></div></div>`;
}
export const how = (s: Scheme) => `<div class="zb-form zb-how">${head('Leaflet 2: Operating the electrician')}<h2>He knows. You press the keys.</h2>${controls(s)}
  <ul class="zb-tips"><li>Something is out of reach? Tap his hand anyway. He shuffles the last step.</li><li>Holding a wire: point at a stud and wait. Holding the glass: point at his face.</li><li>Down on the floor: ${cap('A')}, ${cap('D')}, in turn, and he gets up.</li><li>Lost? The paper slip in the corner always knows the next step.</li></ul>
  <div class="zb-btns">${btn('home', 'Understood', true)}</div></div>`;
export const credits = () => `<div class="zb-form small">${head('Form 1: Persons responsible')}<h2>Credits</h2><p>Code under the MIT license. Art, writing, voices and name: all rights reserved.</p><p>Built with three.js, Jolt Physics and ragdom. Lettering cut from Erica One and National Park, under the SIL Open Font License. Every other source is in the full list.</p><p>Voices are computer-generated in an invented language.</p><p><a href="./CREDITS.md" target="_blank" rel="noopener">Full list of sources and licenses</a></p><p class="zb-foot">A comedy. Nothing here is real electrical advice. Zapovia does not exist. It has been informed.</p><div class="zb-btns">${btn('home', 'Back', true)}${btn('film', 'Watch the opening again')}</div></div>`;

const range = (id: string, label: string, v: number, min = 0, max = 1, step = 0.05) => `<label for="zb-${id}">${label}</label><input id="zb-${id}" data-set="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${v}" style="--v:${((v - min) / (max - min)) * 100}%">`;
const pick = (id: string, label: string, v: string, o: [string, string][]) => `<span id="zb-l-${id}">${label}</span><div class="zb-pick" role="radiogroup" aria-labelledby="zb-l-${id}">${o.map(([k, t]) => `<button type="button" role="radio" aria-checked="${k === v}" data-pick="${id}" data-v="${k}">${t}</button>`).join('')}</div>`;
export function settings(s: SettingsX): string {
  return `<div class="zb-set"><fieldset><legend>Picture</legend>${pick('quality', 'Quality', s.quality, [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']])}${range('shake', 'Camera motion', s.shake ?? 1)}${pick('flashes', 'Flashes', s.flashes ? '1' : '0', [['1', 'Full'], ['0', 'Soft']])}</fieldset>
  <fieldset><legend>Hands</legend>${pick('hands', 'Q and E', s.hands ?? 'auto', [['auto', 'Either'], ['latch', 'Tap'], ['hold', 'Hold']])}${range('mouse', 'Pointer reach', s.mouse, 1, 2, 0.1)}</fieldset>
  <fieldset><legend>Sound</legend>${range('volume', 'Everything', s.volume)}${range('voices', 'Shouting', s.voices ?? 1)}${range('sounds', 'Objects', s.sounds ?? 1)}${range('music', 'Music', s.music ?? 1)}</fieldset>
  <fieldset><legend>Words</legend>${pick('subs', 'Subtitle size', String(s.subs ?? 1), [['1', 'Normal'], ['1.25', 'Large'], ['1.5', 'Shouting']])}</fieldset></div>`;
}
export const options = (s: SettingsX) => `<div class="zb-form zb-opts">${head('Form 7: Adjustments')}<h2>Settings</h2>${settings(s)}<div class="zb-btns">${btn('home', 'Done', true)}</div></div>`;
export const pause = (s: SettingsX, sch: Scheme, goal: string, saved: string) => `<div class="zb-form zb-opts">${head('Form 9: Work suspended')}<div class="zb-two"><div class="zb-side">${portrait('hero')}<h2>Gennady is thinking</h2><p class="zb-now"><span class="zb-cap">Unfinished</span>${esc(goal)}</p>
  <div class="zb-btns col">${btn('resume', 'Resume', true)}${btn('restart', 'Start over')}${btn('report', 'Save a bug report')}</div>${saved ? `<p class="zb-foot">${saved}</p>` : ''}</div><div>${settings(s)}${controls(sch, true)}</div></div></div>`;

export function results(r: ResultX, before: Best | null, saved: string): string {
  const s = chargeSheet(r), got = (r.stamps ?? []).filter((x) => x.got), missed = (r.stamps ?? []).filter((x) => !x.got && !x.secret), secret = (r.stamps ?? []).filter((x) => !x.got && x.secret).length, record = r.won && !!before?.wins && r.time < before.time;
  let n = 0; const at = (k: number) => ` style="animation-delay:${k.toFixed(2)}s"`;
  return `<div class="zb-form zb-result">${head('Tribunal of minor and other damages', 'Form 14')}
  <div class="zb-big ${r.won ? 'pass' : 'fail'}">${r.won ? 'Light: yes' : 'Detained'}<small>${r.won ? 'manner: regrettable' : 'still explaining'}</small></div>
  <h2>${esc(s.title)}</h2>
  <p class="zb-facts"><span><b>${clock(r.time)}</b> on the job${record ? ', a record' : ''}</span><span><b>${r.flatsLit.length}</b> of 5 flats lit</span><span><b>${r.falls}</b> ${r.falls === 1 ? 'fall' : 'falls'}</span><span><b>${r.shocks}</b> ${r.shocks === 1 ? 'shock' : 'shocks'}</span></p>
  <div class="zb-two"><div><table class="zb-bill"><caption>Bill</caption>${s.items.map((i, k) => `<tr${at(0.35 + k * 0.13)}><td>${esc(i.text)}</td><td>${i.fine}</td></tr>`).join('')}<tr class="sum"${at(0.45 + s.items.length * 0.13)}><td>Owed to the Department</td><td>${s.total}</td></tr></table></div>
  <div class="zb-words"><p${at(0.9)}><span class="zb-cap">Verdict</span>${esc(s.verdict)}</p><p${at(1.2)}><span class="zb-cap">Statement of the electrician</span>&ldquo;${esc(s.statement)}&rdquo;</p>${(r.notes ?? []).slice(0, 3).map((x, k) => `<p class="note"${at(1.4 + k * 0.15)}>${esc(x)}</p>`).join('')}</div></div>
  ${r.stamps ? `<div class="zb-earn"><h3>Stamps</h3><ul>${got.map((x) => `<li class="got new"${at(n < 2 ? 1.1 + 0.5 * n++ : 1.6 + 0.22 * (n++ - 1))}>${stampArt(x.id)}<span>${esc(x.name)}<small>${esc(x.how)}</small></span></li>`).join('')}${missed.map((x) => `<li>${stampArt(x.id)}<span>${esc(x.name)}<small>${esc(x.how)}</small></span></li>`).join('')}${secret ? `<li class="more"><span>${secret} more<small>The Department will not say</small></span></li>` : ''}</ul></div>` : ''}
  <div class="zb-btns">${btn('restart', 'Take the job again', true)}${btn('leave', 'Title')}${btn('report', 'Save a bug report')}${saved ? `<p>${saved}</p>` : ''}</div></div>`;
}
