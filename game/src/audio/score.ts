/** Music written for this game: the title cue and what the radio finds. All rights reserved, see LICENSE-ASSETS.md. */
import type { Synth } from './synth';

const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
interface Song { step: number; len: number; play(s: Synth, out: AudioNode, t: number, i: number, round: number): void }

/* ---------- instruments ---------- */
const bongo = (s: Synth, o: AudioNode, t: number, hi: boolean, g: number) => { const f = hi ? 410 : 265; s.tone(o, t, 'sine', f * 1.25, f, g, 0.001, hi ? 0.07 : 0.13); s.puff(o, t, 'bandpass', hi ? 1900 : 1100, 1.2, g * 0.5, 0.001, 0.018); };
const hat = (s: Synth, o: AudioNode, t: number, g: number, d = 0.03) => s.puff(o, t, 'highpass', 6500, 0.6, g, 0.001, d);
const bass = (s: Synth, o: AudioNode, t: number, n: number, d: number) => { const f = hz(n); s.tone(o, t, 'triangle', f, f, 0.6, 0.006, d); s.tone(o, t, 'sine', f, f, 0.35, 0.004, d * 1.2); s.puff(o, t, 'bandpass', 900, 1, 0.12, 0.001, 0.02); };
/** muted chord through a pedal that opens and closes */
function wah(s: Synth, o: AudioNode, t: number, notes: number[], d: number, up: boolean, g = 0.3): void {
  const f = s.filter(o, 'bandpass', up ? 500 : 1700, 4), p = f.frequency; p.setValueAtTime(up ? 500 : 1700, t); p.exponentialRampToValueAtTime(up ? 2100 : 520, t + d);
  const v = s.pluck(f, t, g, 0.003, d); for (const n of notes) s.osc(v, 'sawtooth', hz(n), t, d + 0.02); s.hiss(s.gain(v, 0.5), t, 0.02);
}
function flute(s: Synth, o: AudioNode, t: number, n: number, d: number, slide = 0, g = 0.34): void {
  const v = s.gain(o, 0), f = hz(n), a = v.gain; a.setValueAtTime(0, t); a.linearRampToValueAtTime(g, t + 0.025); a.setValueAtTime(g * 0.85, t + Math.max(0.03, d - 0.05)); a.linearRampToValueAtTime(0, t + d);
  const w = s.osc(v, 'sine', f * 0.985, t, d + 0.02), w2 = s.osc(s.gain(v, 0.16), 'triangle', f * 2, t, d + 0.02); w.frequency.exponentialRampToValueAtTime(f, t + 0.04); if (slide) { w.frequency.exponentialRampToValueAtTime(f * 2 ** (slide / 12), t + d); w2.frequency.exponentialRampToValueAtTime(2 * f * 2 ** (slide / 12), t + d); }
  if (d > 0.25) { const l = s.ac.createGain(); l.gain.value = f * 0.012; l.connect(w.frequency); s.osc(l, 'sine', 5.4, t + 0.12, d - 0.1); }
  s.hiss(s.filter(s.gain(v, 0.3), 'bandpass', Math.min(5000, f * 2.2), 1.5), t, Math.min(d, 0.09));
}
function brass(s: Synth, o: AudioNode, t: number, notes: number[], d: number, g = 0.2): void {
  const f = s.filter(o, 'lowpass', 500, 1.2), p = f.frequency; p.setValueAtTime(450, t); p.exponentialRampToValueAtTime(3200, t + 0.05); p.exponentialRampToValueAtTime(900, t + d);
  const v = s.gain(f, 0); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + 0.02); v.gain.setValueAtTime(g * 0.8, t + Math.max(0.03, d - 0.05)); v.gain.linearRampToValueAtTime(0, t + d);
  for (const n of notes) for (const c of [-7, 6]) s.osc(v, 'sawtooth', hz(n), t, d + 0.02).detune.value = c;
}
/** two reeds a little apart */
function reed(s: Synth, o: AudioNode, t: number, n: number, d: number, g = 0.14): void {
  const v = s.gain(s.filter(o, 'lowpass', 2600), 0); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + 0.03); v.gain.setValueAtTime(g * 0.9, t + Math.max(0.04, d - 0.05)); v.gain.linearRampToValueAtTime(0, t + d);
  for (const c of [-9, 9]) s.osc(v, 'square', hz(n), t, d + 0.02).detune.value = c;
}

/* ---------- "The Professional": title cue, D minor, eight bars of sixteenths ---------- */
const WALK = [38, 0, 0, 38, 0, 0, 41, 0, 43, 0, 44, 0, 45, 0, 48, 0], WALK2 = [43, 0, 0, 43, 0, 0, 46, 0, 45, 0, 43, 0, 41, 0, 40, 0];
// [step, note, length, slide]: sneaks up, looks around, trips over the last bar
const TUNE: number[][] = [[32, 74, 1.5], [35, 77, 1.5], [38, 80, 1], [39, 81, 5], [46, 77, 1.5], [48, 79, 1.5], [51, 76, 1.5], [54, 73, 1], [55, 74, 6], [64, 74, 1.5], [67, 77, 1.5], [70, 80, 1], [71, 81, 3], [75, 84, 1.5], [78, 86, 5], [86, 84, 1], [87, 82, 1], [88, 81, 6], [96, 86, 1], [98, 85, 1], [100, 84, 1], [102, 83, 1], [104, 82, 1], [106, 81, 1], [108, 80, 3, -9]];
const title: Song = { step: 60 / 116 / 4, len: 128, play(s, o, t0, i, round) {
  const bar = i >> 4, b = i & 15, t = t0 + (i & 1 ? 0.022 : 0), trip = i > 109, q = 60 / 116 / 4; // light swing
  if (trip) { // the band falls down the stairs, waits, and starts again as if nothing happened
    if ([110, 111, 112, 114, 115].includes(i)) bongo(s, o, t, i % 2 > 0, 0.6 - (i - 110) * 0.05); if (i === 114) s.ring(o, t, 0.25, [[430, 0.5, 0.35], [1130, 0.4, 0.6], [2870, 0.15, 0.3]]); if (i === 120) brass(s, o, t, [50, 57, 60, 65], 0.12); if (i === 122) brass(s, o, t, [49, 56, 61, 64], 0.4, 0.23); return;
  }
  const w = (bar % 4 === 2 ? WALK2 : WALK)[b]!; if (w) bass(s, o, t, w, 0.24);
  if (b % 2 === 0) hat(s, o, t, b % 4 === 2 ? 0.13 : 0.07, b === 14 ? 0.12 : 0.03);
  if ([0, 3, 6, 8, 11, 12, 14].includes(b)) bongo(s, o, t, b % 4 !== 0, b === 0 || b === 12 ? 0.5 : 0.32);
  if (bar > 0 || round) { const c = bar % 4 === 2 ? [55, 58, 62] : [57, 60, 65]; if (b === 4 || b === 12) wah(s, o, t, c, 0.2, true); if ([6, 7, 10, 15].includes(b)) wah(s, o, t, c, 0.06, b % 2 === 0, 0.2); }
  if (bar === 3 || bar === 5) { if (b === 10) brass(s, o, t, [57, 60, 64, 69], 0.11); if (b === 12) brass(s, o, t, [58, 62, 65, 70], 0.3); }
  for (const [at, n, l, sl] of TUNE) if (at === i) flute(s, o, t, n!, l! * q * 0.95, sl ?? 0);
} };

/* ---------- the radio ---------- */
/** "Waltz of the Waiting List", one entry per beat */
const LEAD = [69, 0, 72, 71, 69, 68, 69, 76, 0, 74, 72, 71, 72, 0, 74, 76, 77, 74, 76, 0, 71, 72, 0, 0, 77, 0, 76, 74, 72, 74, 76, 81, 0, 79, 77, 76, 74, 0, 71, 68, 71, 74, 72, 71, 68, 69, 0, 0];
const ROOT = [45, 40, 45, 45, 38, 38, 40, 45, 38, 38, 45, 45, 40, 40, 40, 45], MAJOR = new Set([6, 12, 13, 14]);
const waltz: Song = { step: 60 / 152, len: 48, play(s, o, t, i) {
  const bar = Math.floor(i / 3), n = LEAD[i]!, r = ROOT[bar]!, hold = LEAD[(i + 1) % 48] ? 0.36 : 0.72;
  if (n) { reed(s, o, t, n, hold, 0.13); if (bar > 7) reed(s, o, t, n - (MAJOR.has(bar) ? 4 : 3), hold, 0.07); }
  if (i % 3 === 0) bass(s, o, t, r + 12 > 55 ? r : r + 12, 0.3); else for (const c of [0, MAJOR.has(bar) ? 4 : 3, 7]) reed(s, o, t, r + 24 + c - (r > 43 ? 12 : 0), 0.11, 0.05);
} };
/** "March of the Second Shift" */
const M = [67, 0, 64, 67, 72, 0, 67, 0, 69, 71, 72, 69, 67, 0, 0, 0, 65, 0, 62, 65, 71, 0, 67, 0, 74, 72, 71, 69, 67, 0, 0, 0];
const march: Song = { step: 60 / 118 / 2, len: 32, play(s, o, t, i) {
  const n = M[i]!, bar = i >> 3, c = bar < 2 ? [60, 64, 67] : [59, 62, 65]; if (n) brass(s, o, t, [n, n - 12], M[i + 1] ? 0.2 : 0.4, 0.13);
  if (i % 4 === 0) bass(s, o, t, i % 8 ? 43 : bar < 2 ? 48 : 47, 0.2); if (i % 4 === 2) brass(s, o, t, c, 0.08, 0.05); s.puff(o, t, 'bandpass', 2400, 0.8, i % 4 === 2 ? 0.2 : 0.07, 0.001, 0.06);
} };
export const STATIONS: (Song | null)[] = [null, waltz, march, null /* a lecture: spoken */, title];

/** Keeps the next third of a second written. The caller pumps it. */
export class Band {
  readonly level: GainNode; private next = 0; private i = 0; private round = 0; private song: Song | null = null;
  constructor(private s: Synth, out: AudioNode) { this.level = s.gain(out, 0); }
  set(song: Song | null, t: number, loud: number, fade = 0.08): void {
    const g = this.level.gain; if (song === this.song) { if (song) g.setTargetAtTime(loud, t, 0.1); return; }
    g.cancelScheduledValues(t); g.setTargetAtTime(song ? loud : 0, t, fade); if (song) { this.i = this.round = 0; this.next = t + 0.12; } this.song = song;
  }
  get on(): boolean { return !!this.song; }
  pump(t: number): void {
    const q = this.song; if (!q) return; if (this.next < t - 0.4) this.next = t + 0.05; // the tab was asleep
    while (this.next < t + 0.33) { q.play(this.s, this.level, this.next, this.i, this.round); this.next += q.step; if (++this.i >= q.len) { this.i = 0; this.round++; } }
  }
}
export const TITLE = title;
/** seconds of the loops in public/audio */
export const LENGTH = { waltz: waltz.len * waltz.step, march: march.len * 2 * march.step };
/** length of the loop inside public/audio/title.mp3, which has a quarter second of itself at both ends for a seamless join */
export const CUE = title.len * title.step;
/** How title.mp3 was made. The game plays the file, so the cue cannot stutter while shaders compile. */
export async function renderTitle(make: (ac: BaseAudioContext) => Synth): Promise<AudioBuffer> {
  const R = 44100, n = Math.round(title.len * title.step * R), tail = R, ac = new OfflineAudioContext(1, n + tail, R), s = make(ac);
  for (let i = 0; i < title.len; i++) title.play(s, ac.destination, i * title.step, i, 1);
  const x = (await ac.startRendering()).getChannelData(0), b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: R }), y = b.getChannelData(0); y.set(x.subarray(0, n)); for (let i = 0; i < tail; i++) y[i]! += x[n + i]!; return b;
}
