/** Every sound in the game as a recipe. Works the same in a live and in an offline AudioContext. Times are absolute context seconds. */
export type Voice = 'hero' | 'valya' | 'tikhon' | 'olga' | 'officer' | 'professor' | 'dispatcher';
export type Material = 'metal' | 'glass' | 'china' | 'wood' | 'soft';
export interface Params { power?: number; material?: Material; voice?: Voice; text?: string; anger?: number; sec?: number; stage?: number; which?: number }
/** builds the sound into `out` at `t` and returns its length in seconds */
export type Recipe = (s: Synth, out: AudioNode, t: number, p: Params) => number;

export class Synth {
  readonly noise: AudioBuffer;
  private seed = 7;
  constructor(readonly ac: BaseAudioContext) {
    const n = ac.sampleRate * 2, d = (this.noise = ac.createBuffer(1, n, ac.sampleRate)).getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = this.rnd() * 2 - 1;
  }
  /** private to audio, so sound never disturbs the game's own chance */
  rnd(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  vary(x: number, by = 0.08): number { return x * (1 + (this.rnd() * 2 - 1) * by); }
  gain(out: AudioNode, g = 1): GainNode { const n = this.ac.createGain(); n.gain.value = g; n.connect(out); return n; }
  filter(out: AudioNode, type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode { const n = this.ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(out); return n; }
  /** attack, then exponential decay */
  pluck(out: AudioNode, t: number, g: number, a: number, d: number): GainNode {
    const n = this.gain(out, 0), p = n.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a); p.exponentialRampToValueAtTime(g * 0.001 + 1e-6, t + a + d); p.linearRampToValueAtTime(0, t + a + d + 0.01); return n;
  }
  osc(out: AudioNode, type: OscillatorType, f: number, t: number, d: number): OscillatorNode { const o = this.ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(out); o.start(t); o.stop(t + d); return o; }
  hiss(out: AudioNode, t: number, d: number): AudioBufferSourceNode { const b = this.ac.createBufferSource(); b.buffer = this.noise; b.loop = true; b.connect(out); b.start(t, this.rnd() * 1.9); b.stop(t + d); return b; }
  tone(out: AudioNode, t: number, type: OscillatorType, f: number, f1: number, g: number, a: number, d: number): void {
    const o = this.osc(this.pluck(out, t, g, a, d), type, f, t, a + d + 0.02); if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  }
  puff(out: AudioNode, t: number, type: BiquadFilterType, f: number, q: number, g: number, a: number, d: number): void { this.hiss(this.filter(this.pluck(out, t, g, a, d), type, f, q), t, a + d + 0.02); }
  /** struck body: [frequency, level, decay] */
  ring(out: AudioNode, t: number, g: number, modes: number[][], k = 1): void { for (const [f, l, d] of modes) this.tone(out, t, 'sine', this.vary(f! * k, 0.02), f! * k, g * l!, 0.002, d!); }
}

const MODES: Record<Material, number[][]> = {
  metal: [[430, 0.5, 0.35], [1130, 0.4, 0.5], [1910, 0.25, 0.35], [2870, 0.12, 0.2]],
  glass: [[1450, 0.4, 0.16], [2500, 0.3, 0.12], [3900, 0.12, 0.07]],
  china: [[820, 0.5, 0.12], [1730, 0.35, 0.09], [2900, 0.12, 0.05]],
  wood: [[140, 0.7, 0.1], [310, 0.5, 0.07], [620, 0.25, 0.04]],
  soft: [[95, 0.8, 0.09], [170, 0.3, 0.05]],
};

/* ---------- voices ---------- */
interface Throat { hz: number; size: number; pace: number; level: number; wave: OscillatorType; shake: number; top: number }
const THROAT: Record<Voice, Throat> = {
  hero: { hz: 98, size: 0.92, pace: 3.9, level: 0.8, wave: 'sawtooth', shake: 3, top: 1500 },
  valya: { hz: 215, size: 1.13, pace: 5.4, level: 1, wave: 'sawtooth', shake: 5, top: 3400 },
  tikhon: { hz: 135, size: 0.98, pace: 4.1, level: 0.95, wave: 'sawtooth', shake: 9, top: 2800 },
  olga: { hz: 262, size: 1.2, pace: 6, level: 0.95, wave: 'sawtooth', shake: 4, top: 3600 },
  officer: { hz: 108, size: 0.95, pace: 4.4, level: 1.05, wave: 'square', shake: 2, top: 2600 },
  professor: { hz: 150, size: 1.02, pace: 4.3, level: 0.9, wave: 'triangle', shake: 7, top: 2400 },
  dispatcher: { hz: 195, size: 1.1, pace: 5, level: 0.8, wave: 'square', shake: 2, top: 2600 },
};
const VOWEL: Record<string, [number, number, number]> = { a: [740, 1200, 2500], e: [500, 1750, 2500], i: [310, 2150, 2900], o: [480, 860, 2400], u: [340, 800, 2250], y: [330, 1500, 2350] };
/** other vowels than the text has, so that nobody hears the real words */
const SWAP: Record<string, string> = { a: 'o', e: 'a', i: 'e', o: 'u', u: 'y', y: 'i' };
export interface Syllable { vowel: string; onset: string; strong: boolean; gap: number }
export function syllables(text: string): Syllable[] {
  const out: Syllable[] = [];
  for (const raw of text.replace(/\d+/g, 'nana').split(/[\s\u2014-]+/)) {
    const w = raw.toLowerCase().replace(/[^a-z]/g, ''); if (!w) continue;
    const v = [...w.matchAll(/[aeiouy]+/g)]; if (v.length > 1 && /[^aeiouyl]e$/.test(w)) v.pop();
    const n = Math.max(1, v.length), loud = raw.length > 1 && raw === raw.toUpperCase();
    for (let i = 0; i < n; i++) { const m = v[i], at = m?.index ?? 0; out.push({ vowel: m ? m[0][0]! : 'y', onset: w[Math.max(0, at - 1)]!, strong: loud || (i === 0 && w.length > 3), gap: 0 }); }
    out[out.length - 1]!.gap = /[.!?;:]/.test(raw) ? 0.2 : /,/.test(raw) ? 0.12 : 0.03;
  }
  return out;
}
export const speak: Recipe = (s, out, t, p) => {
  const who = p.voice ?? 'hero', h = THROAT[who], anger = Math.max(0, Math.min(1, p.anger ?? 0)), text = p.text ?? '', list = syllables(text); if (!list.length) return 0;
  const mumble = who === 'hero', each = 1 / (h.pace * (1 + 0.45 * anger) * (mumble ? 1 - 0.07 * (p.stage ?? 0) : 1));
  const want = list.reduce((a, x) => a + each * (x.strong ? 1.15 : 0.95) + x.gap, 0), k = Math.min(1, ((p.sec ?? 9) * 0.95) / want), len = want * k;
  const level = h.level * (0.95 + 0.6 * anger), base = h.hz * (1 + 0.38 * anger), asks = /\?\s*$/.test(text), cries = /!\s*$/.test(text);
  const end = s.filter(s.gain(out, level), 'lowpass', h.top * (1 + 0.25 * anger), 0.5), amp = s.gain(end, 0), a = amp.gain, bands = [0, 1, 2].map((i) => s.filter(s.gain(amp, [1, 0.75, 0.4][i]), 'bandpass', 500, [5, 8, 10][i]));
  const low = s.filter(s.gain(amp, mumble ? 0.35 : 0.12), 'lowpass', 260 * h.size), src = s.gain(low, h.wave === 'triangle' ? 1.5 : 0.8); for (const b of bands) src.connect(b);
  const o = s.osc(src, h.wave, base, t, len + 0.1), depth = s.ac.createGain();
  depth.gain.value = h.shake * 4; depth.connect(o.detune); s.osc(depth, 'sine', 5.2 + anger, t, len + 0.1);
  a.setValueAtTime(0, t);
  let at = t;
  list.forEach((x, i) => {
    const d = each * (x.strong ? 1.15 : 0.95) * k, f = VOWEL[SWAP[x.vowel] ?? 'a']!, u = i / Math.max(1, list.length - 1);
    const tune = 1 + 0.12 * (1 - u) + (x.strong ? 0.1 + 0.12 * anger : 0) + (s.rnd() - 0.5) * (mumble ? 0.07 : 0.14) + (i === list.length - 1 ? (asks ? 0.35 : cries ? 0.15 : -0.12) : 0);
    o.frequency.setTargetAtTime(base * tune, at, mumble ? 0.05 : 0.025);
    bands.forEach((b, j) => b.frequency.setTargetAtTime(Math.min(f[j]! * h.size, 3600), at, mumble ? 0.045 : 0.022));
    const top = x.strong ? 1 : 0.72, soft = 'mnlrwy'.includes(x.onset);
    a.linearRampToValueAtTime(soft ? 0.3 * top : 0.02, at + 0.012); a.linearRampToValueAtTime(top, at + Math.min(0.05, d * 0.3)); a.setValueAtTime(top * 0.95, at + d * 0.65); a.linearRampToValueAtTime(x.gap > 0.04 ? 0 : 0.18, at + d);
    const q = (mumble ? 0.35 : 1) * (0.8 + 0.4 * anger);
    if ('szcxj'.includes(x.onset)) s.puff(end, at, 'bandpass', 3300, 1.6, 0.16 * q, 0.02, 0.07); else if ('tkpbdgq'.includes(x.onset)) s.puff(end, at, 'bandpass', x.onset === 'p' || x.onset === 'b' ? 700 : 1900, 1.2, 0.3 * q, 0.002, 0.03); else if ('fhv'.includes(x.onset)) s.puff(end, at, 'bandpass', 1500, 0.8, 0.12 * q, 0.02, 0.06);
    at += d + x.gap * k; if (x.gap > 0.04) a.setValueAtTime(0, at - 0.001);
  });
  a.linearRampToValueAtTime(0, at + 0.03);
  return len + 0.12;
};

/* ---------- things ---------- */
const boom = (s: Synth, out: AudioNode, t: number, f: number, g: number, d: number) => s.tone(out, t, 'sine', f, f * 0.45, g, 0.002, d);
const click = (s: Synth, out: AudioNode, t: number, f: number, g: number, d = 0.02) => s.puff(out, t, 'bandpass', f, 1.4, g, 0.001, d);
const crackle: Recipe = (s, out, t, p) => {
  const w = p.power ?? 0.5, d = 0.12 + 0.35 * w, lp = s.filter(out, 'lowpass', 4200), n = Math.round(6 + 16 * w);
  for (let i = 0; i < n; i++) click(s, lp, t + d * s.rnd() ** 1.6, 1200 + 1800 * s.rnd(), (0.35 + 0.55 * w) * (0.4 + 0.6 * s.rnd()), 0.012 + 0.02 * s.rnd());
  const g = s.pluck(lp, t, 0.22 * w + 0.05, 0.002, d); s.osc(g, 'sawtooth', 100, t, d + 0.02); boom(s, out, t, 160, 0.45 * w, 0.1);
  return d + 0.06;
};
const bell: Recipe = (s, out, t, p) => {
  const w = p.which ?? 0;
  if (w === 1) { for (const [i, f] of [660, 523].entries()) s.ring(out, t + i * 0.42, 0.5, [[f, 0.7, 0.8], [f * 2.76, 0.16, 0.3], [f * 2, 0.15, 0.4]]); return 1.4; } // ding dong
  if (w === 2) { const g = s.gain(s.filter(out, 'lowpass', 2200), 0); g.gain.setValueAtTime(0.32, t); g.gain.setValueAtTime(0.32, t + 0.6); g.gain.linearRampToValueAtTime(0, t + 0.63); s.osc(g, 'square', 120, t, 0.65); click(s, out, t, 1500, 0.3); return 0.66; } // buzzer
  if (w === 3) { for (let i = 0; i < 9; i++) s.tone(out, t + i * 0.075, 'triangle', 1500 + 350 * (i % 2) + 40 * i, 1700, 0.28, 0.006, 0.06); return 0.8; } // plastic bird
  for (let i = 0; i < 14; i++) s.ring(out, t + i * 0.05, 0.3 * (w === 4 ? 0.7 : 1), [[w === 4 ? 1240 : 980, 0.7, 0.13], [w === 4 ? 2900 : 2350, 0.25, 0.07]]); return 0.9; // clapper
};
const smash = (s: Synth, out: AudioNode, t: number, m: Material, g: number): number => {
  const lp = s.filter(out, 'lowpass', 5200); s.puff(lp, t, 'bandpass', m === 'glass' ? 2900 : 1700, 0.7, 0.7 * g, 0.001, 0.13);
  for (let i = 0; i < 9; i++) s.ring(lp, t + (i ? 0.03 + 0.5 * s.rnd() ** 1.5 : 0), g * (i ? 0.28 * (0.4 + 0.6 * s.rnd()) : 0.6), MODES[m], 0.8 + 0.7 * s.rnd());
  return 0.75;
};

export const SOUNDS = {
  speak,
  /** the cue to press the next key: short, dry, always the clearest thing in the room */
  step(s, out, t, p) {
    const g = 0.75 + 0.2 * (p.power ?? 0.5), k = p.which ? 1.1 : 0.94;
    boom(s, out, t, 185 * k, 1.2 * g, 0.075); s.ring(out, t, 1.1 * g, [[430 * k, 0.7, 0.05], [940 * k, 0.45, 0.03]]); s.puff(out, t, 'bandpass', 1100 * k, 0.6, 2 * g, 0.001, 0.035); click(s, out, t + 0.002, 2100 * k, 1.1 * g, 0.014); return 0.1;
  },
  fall(s, out, t, p) {
    const g = 0.7 + 0.3 * (p.power ?? 0.5); boom(s, out, t, 115, g, 0.28); s.puff(out, t, 'lowpass', 520, 0.7, g, 0.002, 0.13);
    boom(s, out, t + 0.13, 135, 0.6 * g, 0.16); s.puff(out, t + 0.13, 'lowpass', 750, 0.7, 0.6 * g, 0.002, 0.08); s.ring(out, t + 0.02, 0.12, MODES.metal, 0.8); return 0.62;
  },
  hit(s, out, t, p) {
    const m = p.material ?? 'wood', w = Math.max(0.05, Math.min(1, p.power ?? 0.5)), k = s.vary(1.12 - 0.24 * w, 0.06);
    s.ring(out, t, 0.25 + 0.6 * w, MODES[m], k); s.puff(out, t, 'lowpass', m === 'soft' ? 500 : m === 'wood' ? 1100 : 2600, 0.7, (m === 'soft' ? 0.7 : 0.35) * (0.2 + 0.8 * w), 0.001, 0.03 + 0.04 * w);
    if (m === 'metal' && w > 0.45) { s.ring(out, t + 0.07, 0.3 * w, MODES.metal, k * 1.07); s.ring(out, t + 0.12, 0.18 * w, MODES.metal, k * 0.96); }
    return m === 'metal' ? 0.68 : 0.25;
  },
  smash: (s, out, t, p) => smash(s, out, t, p.material ?? 'glass', 0.8),
  arc: crackle,
  shock(s, out, t) {
    const g = s.gain(s.filter(out, 'lowpass', 1900), 0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.42, t + 0.01); g.gain.setValueAtTime(0.42, t + 0.62); g.gain.linearRampToValueAtTime(0, t + 0.7);
    s.osc(g, 'sawtooth', 50, t, 0.72); s.osc(s.gain(g, 0.5), 'square', 100, t, 0.72); crackle(s, out, t, { power: 0.8 }); return 0.75;
  },
  breaker(s, out, t, p) { const k = p.which ? 1 : 0.85; click(s, out, t, 2300 * k, 0.8, 0.016); s.ring(out, t, 0.5, [[520 * k, 0.6, 0.05], [1350 * k, 0.4, 0.035]]); click(s, out, t + 0.028, 1500 * k, 0.6, 0.02); boom(s, out, t + 0.028, 190, 0.4, 0.05); return 0.14; },
  main(s, out, t) { click(s, out, t, 1300, 0.6, 0.03); boom(s, out, t + 0.03, 88, 0.95, 0.35); s.puff(out, t + 0.03, 'lowpass', 700, 0.8, 0.8, 0.001, 0.09); s.ring(out, t + 0.03, 0.4, [[240, 0.6, 0.4], [610, 0.4, 0.3], [1480, 0.2, 0.18]]); return 0.55; },
  rip(s, out, t, p) {
    const d = 0.22 + 0.4 * (p.power ?? 0.6), f = s.filter(s.filter(out, 'lowpass', 4300), 'bandpass', 1300, 0.9), g = s.gain(f, 0); f.frequency.linearRampToValueAtTime(2600, t + d);
    g.gain.setValueAtTime(0, t); for (let x = 0; x < d; x += 0.011) g.gain.linearRampToValueAtTime(0.25 + 0.6 * s.rnd(), t + x + 0.011); g.gain.linearRampToValueAtTime(0, t + d + 0.03); s.hiss(g, t, d + 0.05); return d + 0.06;
  },
  pat(s, out, t) { s.puff(out, t, 'lowpass', 600, 0.8, 0.6, 0.002, 0.06); boom(s, out, t, 140, 0.35, 0.05); return 0.1; },
  clamp(s, out, t, p) { click(s, out, t, 1800, 0.6); s.ring(out, t + 0.02, 0.35, MODES.metal, p.which ? 1.3 : 1); return 0.7; },
  refuse(s, out, t) { for (const x of [0, 0.13]) { s.ring(out, t + x, 0.55, [[210, 0.7, 0.12], [480, 0.4, 0.09], [1050, 0.15, 0.06]]); click(s, out, t + x, 900, 0.4); } return 0.3; },
  cover(s, out, t) { click(s, out, t, 1700, 0.5); const g = s.gain(s.filter(out, 'bandpass', 900, 2), 0); g.gain.setValueAtTime(0, t + 0.05); g.gain.linearRampToValueAtTime(0.4, t + 0.2); g.gain.linearRampToValueAtTime(0, t + 0.5); const o = s.osc(g, 'sawtooth', 210, t + 0.05, 0.47); o.frequency.linearRampToValueAtTime(330, t + 0.5); s.ring(out, t + 0.5, 0.4, MODES.metal, 0.6); return 1.05; },
  doorOpen(s, out, t) { click(s, out, t, 1200, 0.6, 0.03); s.ring(out, t, 0.4, MODES.wood); const g = s.gain(s.filter(out, 'bandpass', 700, 3), 0); g.gain.setValueAtTime(0, t + 0.06); g.gain.linearRampToValueAtTime(0.5, t + 0.2); g.gain.linearRampToValueAtTime(0, t + 0.55); const o = s.osc(g, 'sawtooth', 85, t + 0.06, 0.5); o.frequency.linearRampToValueAtTime(140, t + 0.35); o.frequency.linearRampToValueAtTime(105, t + 0.55); return 0.6; },
  doorShut(s, out, t) { boom(s, out, t, 105, 0.8, 0.16); s.ring(out, t, 0.6, MODES.wood, 0.8); s.puff(out, t, 'lowpass', 900, 0.7, 0.55, 0.001, 0.06); click(s, out, t + 0.05, 1600, 0.35); return 0.25; },
  bell,
  /** her phone while she dials: two little chirping bars */
  phone(s, out, t) { const lp = s.filter(out, 'lowpass', 3000); for (const [i, n] of [76, 79, 74, 79, 76, 83].entries()) s.tone(lp, t + i * 0.11 + (i > 2 ? 0.12 : 0), 'square', 440 * 2 ** ((n - 69) / 12), 440 * 2 ** ((n - 69) / 12), 0.2, 0.004, 0.1); return 0.95; },
  hangUp(s, out, t) { for (const i of [0, 1, 2]) { const g = s.gain(out, 0); g.gain.setValueAtTime(0.25, t + i * 0.2); g.gain.setTargetAtTime(0, t + i * 0.2 + 0.1, 0.005); s.osc(g, 'sine', 425, t + i * 0.2, 0.15); } return 0.6; },
  gulp(s, out, t) { for (const i of [0, 1]) s.tone(out, t + i * 0.24, 'sine', 210, 420, 0.55, 0.03, 0.09), s.puff(out, t + i * 0.24, 'bandpass', 600, 2, 0.3, 0.02, 0.06); s.puff(out, t + 0.6, 'bandpass', 950, 0.9, 0.3, 0.09, 0.4); return 1.12; },
  sip(s, out, t) { s.puff(out, t, 'bandpass', 1900, 1.5, 0.5, 0.2, 0.12); s.tone(out, t + 0.36, 'sine', 260, 430, 0.3, 0.02, 0.08); return 0.5; },
  pour(s, out, t) { for (let i = 0; i < 7; i++) s.tone(out, t + i * 0.07, 'sine', 320 + 60 * i, 520 + 80 * i, 0.32, 0.012, 0.05); s.puff(out, t, 'bandpass', 1300, 0.8, 0.14, 0.05, 0.45); return 0.56; },
  splash(s, out, t) { s.puff(out, t, 'bandpass', 900, 0.5, 0.8, 0.02, 0.5); for (let i = 0; i < 6; i++) s.tone(out, t + 0.1 + 0.5 * s.rnd(), 'sine', 400 + 500 * s.rnd(), 900, 0.18, 0.01, 0.05); return 0.72; },
  munch(s, out, t) { for (const i of [0, 1, 2]) s.puff(out, t + i * 0.2, 'bandpass', 750, 0.8, 0.6, 0.015, 0.08); return 0.55; },
  bulb(s, out, t) { for (const i of [0, 1, 2]) s.tone(out, t + i * 0.12, 'triangle', 900 + 90 * i, 1050 + 90 * i, 0.22, 0.02, 0.05); s.ring(out, t + 0.42, 0.35, MODES.glass, 1.1); return 0.62; },
  lightOn(s, out, t) { s.ring(out, t, 0.4, [[1650, 0.5, 0.09], [2700, 0.2, 0.05]]); click(s, out, t, 1500, 0.25); return 0.12; },
  lightOff(s, out, t) { s.tone(out, t, 'sawtooth', 100, 32, 0.22, 0.004, 0.35); s.ring(out, t, 0.3, [[1100, 0.5, 0.08]]); return 0.38; },
  stamp(s, out, t) { boom(s, out, t, 135, 1.2, 0.15); s.puff(out, t, 'lowpass', 1800, 0.7, 1.6, 0.001, 0.045); s.ring(out, t, 0.4, MODES.wood, 1.2); click(s, out, t + 0.085, 1500, 0.2); return 0.2; },
} satisfies Record<string, Recipe>;
export type SoundName = keyof typeof SOUNDS;

/* ---------- endless ones: the caller owns the returned level ---------- */
export interface Loop { level: GainNode; stop(): void }
/** lamp and choke hum: 50 Hz with the partials small speakers can play */
export function hum(s: Synth, out: AudioNode, cents = 0): Loop {
  const n = [0, 0.5, 1, 0.3, 0.55, 0.1, 0.3, 0.05, 0.15], w = s.ac.createPeriodicWave(new Float32Array(n.length), new Float32Array(n)), level = s.gain(out, 0), o = s.ac.createOscillator();
  o.setPeriodicWave(w); o.frequency.value = 50; o.detune.value = cents; o.connect(level); o.start(); return { level, stop: () => { o.stop(); level.disconnect(); } };
}
/** heard across the district: two slow tones behind walls */
export function siren(s: Synth, out: AudioNode): Loop {
  const level = s.gain(out, 0), lp = s.filter(level, 'lowpass', 1000, 0.5), o = s.ac.createOscillator(), l = s.ac.createOscillator(), d = s.ac.createGain();
  o.type = 'triangle'; o.frequency.value = 610; l.frequency.value = 0.28; d.gain.value = 170; l.connect(d); d.connect(o.frequency); o.connect(lp); o.start(); l.start(); return { level, stop: () => { o.stop(); l.stop(); level.disconnect(); } };
}
/** "Waltz of the Waiting List", written for this game. One entry per beat, 3/4, 0 = rest. */
const LEAD = [69, 0, 72, 71, 69, 68, 69, 76, 0, 74, 72, 71, 72, 0, 74, 76, 77, 74, 76, 0, 71, 72, 0, 0, 77, 0, 76, 74, 72, 74, 76, 81, 0, 79, 77, 76, 74, 0, 71, 68, 71, 74, 72, 71, 68, 69, 0, 0];
const BASS = [45, 40, 45, 45, 38, 38, 40, 45, 38, 38, 45, 45, 40, 40, 40, 45], MAJOR = new Set([6, 12, 13, 14]);
export const BEAT = 60 / 144;
export class Radio {
  readonly level: GainNode; private readonly input: BiquadFilterNode; private readonly sag: ConstantSourceNode; private next = 0; private beat = 0; private on = false;
  constructor(private s: Synth, out: AudioNode) { this.level = s.gain(out, 0); this.input = s.filter(s.filter(this.level, 'lowpass', 2600), 'highpass', 330); this.sag = s.ac.createConstantSource(); this.sag.offset.value = 0; this.sag.start(); }
  set(on: boolean, t: number, loud = 0.55): void {
    if (on === this.on) return; this.on = on; const g = this.level.gain, d = this.sag.offset; g.cancelScheduledValues(t); d.cancelScheduledValues(t);
    if (on) { this.next = t + 0.5; d.setValueAtTime(0, t); g.setTargetAtTime(loud, t + 0.1, 0.25); } else { d.setTargetAtTime(-1600, t, 0.18); g.setTargetAtTime(0, t, 0.12); } // valves going cold
  }
  /** keep the next quarter second written */
  pump(t: number): void {
    if (!this.on) return; if (this.next < t - 0.5) this.next = t + 0.05;
    while (this.next < t + 0.25) {
      const b = this.beat++ % LEAD.length, bar = Math.floor(b / 3), n = LEAD[b]!, root = BASS[bar]!;
      if (n) this.note(n, 'square', 0.17, 0.42); if (b % 3 === 0) this.note(root + 12, 'triangle', 0.5, 0.3); else for (const i of [0, MAJOR.has(bar) ? 4 : 3, 7]) this.note(root + 24 + i - (root > 43 ? 12 : 0), 'triangle', 0.14, 0.12);
      this.next += BEAT;
    }
  }
  private note(n: number, type: OscillatorType, g: number, d: number): void { const o = this.s.osc(this.s.pluck(this.input, this.next, g, 0.012, d), type, 440 * 2 ** ((n - 69) / 12), this.next, d + 0.03); this.sag.connect(o.detune); o.onended = () => { try { this.sag.disconnect(o.detune); } catch { /* gone */ } }; }
  stop(): void { this.sag.stop(); this.level.disconnect(); }
}

/** everything -> limiter -> soft ceiling -> volume */
export function master(ac: BaseAudioContext): { input: GainNode; volume: GainNode } {
  const input = ac.createGain(), lim = ac.createDynamicsCompressor(), trim = ac.createGain(), sat = ac.createWaveShaper(), volume = ac.createGain();
  lim.threshold.value = -9; lim.knee.value = 4; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
  trim.gain.value = 0.62; // the browser adds make-up gain by itself
  const c = new Float32Array(2049); for (let i = 0; i < c.length; i++) { const x = (i / 1024 - 1), a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.22 * Math.tanh((a - 0.7) / 0.22)); } sat.curve = c;
  input.connect(lim); lim.connect(trim); trim.connect(sat); sat.connect(volume); volume.connect(ac.destination); return { input, volume };
}
