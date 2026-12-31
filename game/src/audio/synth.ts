/** Every sound in the game as a recipe. Works the same in a live and in an offline AudioContext. Times are absolute context seconds. */
export type Material = 'metal' | 'glass' | 'china' | 'wood' | 'soft';
export interface Params { power?: number; material?: Material; which?: number }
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
  /** the cue to press the next key: short, dry, always the clearest thing in the room */
  step(s, out, t, p) {
    const g = 0.7 + 0.25 * (p.power ?? 0.5), k = (p.which ? 1.08 : 0.95) * s.vary(1, 0.05), roll = 0.045 + 0.02 * s.rnd();
    boom(s, out, t, 150 * k, 1.15 * g, 0.09); s.ring(out, t, 0.9 * g, [[390 * k, 0.7, 0.045], [870 * k, 0.4, 0.03]]); s.puff(out, t, 'bandpass', 1050 * k, 0.6, 1.8 * g, 0.001, 0.03); click(s, out, t + 0.002, 2300 * k, 0.9 * g, 0.012);
    s.puff(out, t + roll, 'lowpass', 900 * k, 0.7, 0.55 * g, 0.004, 0.05); s.puff(out, t + roll, 'bandpass', 3100, 0.8, 0.13 * g, 0.012, 0.07); s.puff(out, t + 0.09, 'bandpass', 1500, 0.5, 0.05, 0.04, 0.09); return 0.24;
  },
  /** neighbors: 0 slippers, 1 boots */
  shuffle(s, out, t, p) { const boots = p.which === 1, g = p.power ?? 0.5; if (boots) { boom(s, out, t, 130, 0.7 * g, 0.08); s.puff(out, t, 'bandpass', 950, 0.7, 0.8 * g, 0.001, 0.03); s.ring(out, t + 0.03, 0.06, [[3300, 0.4, 0.06]]); return 0.16; } s.puff(out, t, 'bandpass', 1700, 0.5, 0.45 * g, 0.03, 0.08); s.puff(out, t + 0.07, 'lowpass', 520, 0.7, 1.1 * g, 0.004, 0.05); return 0.18; },
  cloth(s, out, t, p) { const g = p.power ?? 0.5; s.puff(out, t, 'bandpass', s.vary(2100, 0.2), 0.5, 0.2 * g, 0.05, 0.12); s.puff(out, t + 0.08, 'bandpass', 1300, 0.6, 0.13 * g, 0.03, 0.09); return 0.25; },
  fall(s, out, t, p) {
    const g = 0.7 + 0.3 * (p.power ?? 0.5); boom(s, out, t, 98, 1.1 * g, 0.3); s.puff(out, t, 'lowpass', 430, 0.7, 1.1 * g, 0.003, 0.15); s.puff(out, t, 'bandpass', 1900, 0.5, 0.25 * g, 0.01, 0.16);
    boom(s, out, t + 0.12, 125, 0.7 * g, 0.18); s.puff(out, t + 0.12, 'lowpass', 700, 0.7, 0.6 * g, 0.002, 0.09); boom(s, out, t + 0.27, 150, 0.35 * g, 0.09);
    for (const [x, k] of [[0.06, 1], [0.17, 1.3], [0.29, 0.9]] as const) s.ring(out, t + x, 0.1, MODES.metal, k * s.vary(1, 0.1)); return 0.75;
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
  /* the pointless and wonderful */
  accordion(s, out, t, p) { const lp = s.filter(out, 'lowpass', 2300), up = s.rnd() > 0.5, d = 0.75; for (const n of up ? [57, 64, 69, 72] : [55, 62, 67, 71]) { const v = s.gain(lp, 0); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(0.11 + 0.05 * (p.power ?? 0.5), t + 0.12); v.gain.setTargetAtTime(0, t + 0.45, 0.1); for (const c of [-13, 12]) { const o = s.osc(v, 'square', 440 * 2 ** ((n - 69) / 12), t, d + 0.3); o.detune.setValueAtTime(c - 60, t); o.detune.linearRampToValueAtTime(c, t + 0.15); o.detune.linearRampToValueAtTime(c - 90, t + d); } } s.puff(out, t, 'bandpass', 700, 0.6, 0.25, 0.15, 0.6); return 1.1; },
  song(s, out, t) { const q = 0.21; for (const [i, n] of [69, 72, 76, 74, 72, 71, 72, 69, 68, 71, 69].entries()) { const at = t + i * q, l = i === 10 ? 0.7 : 0.19, v = s.gain(s.filter(out, 'lowpass', 2600), 0); v.gain.setValueAtTime(0, at); v.gain.linearRampToValueAtTime(0.18, at + 0.03); v.gain.setValueAtTime(0.16, at + l - 0.05); v.gain.linearRampToValueAtTime(0, at + l); for (const c of [-11, 11]) s.osc(v, 'square', 440 * 2 ** ((n - 69) / 12), at, l + 0.02).detune.value = c; if (i % 2 === 0) s.tone(out, at, 'triangle', 110, 110, 0.3, 0.01, 0.2); } return 3; },
  purr(s, out, t) { for (const [x, d, f] of [[0, 0.8, 26], [0.95, 0.95, 23]] as const) { const v = s.gain(s.filter(out, 'lowpass', 620), 0), a = v.gain; a.setValueAtTime(0, t + x); a.linearRampToValueAtTime(0.6, t + x + 0.15); a.linearRampToValueAtTime(0, t + x + d); const m = s.gain(v, 0.5), l = s.gain(m.gain as unknown as AudioNode, 0.5); s.osc(l, 'sawtooth', f, t + x, d); s.hiss(m, t + x, d); s.osc(s.gain(m, 0.4), 'sawtooth', f * 4, t + x, d); } return 1.95; },
  yowl(s, out, t) { for (const [f, q, g] of [[950, 5, 1], [1900, 7, 0.6]] as const) { const b = s.filter(out, 'bandpass', f, q), v = s.gain(b, 0), a = v.gain; b.frequency.linearRampToValueAtTime(f * 1.5, t + 0.25); b.frequency.linearRampToValueAtTime(f * 0.8, t + 0.7); a.setValueAtTime(0, t); a.linearRampToValueAtTime(0.75 * g, t + 0.06); a.setValueAtTime(0.7 * g, t + 0.4); a.linearRampToValueAtTime(0, t + 0.75); const o = s.osc(v, 'sawtooth', 430, t, 0.78); o.frequency.exponentialRampToValueAtTime(820, t + 0.22); o.frequency.exponentialRampToValueAtTime(380, t + 0.72); } s.puff(out, t + 0.62, 'highpass', 3000, 0.7, 0.16, 0.03, 0.3); return 1; },
  flap(s, out, t) { s.tone(out, t, 'sawtooth', 380, 640, 0.05, 0.05, 0.14); s.ring(out, t + 0.2, 0.55, MODES.metal, 0.72); s.puff(out, t + 0.2, 'lowpass', 1200, 0.7, 0.4, 0.001, 0.05); return 0.85; },
  chute(s, out, t) { s.ring(out, t, 0.5, MODES.metal, 0.7); for (let i = 0, x = 0.1; i < 11; i++, x += 0.13 * (1 - i * 0.045)) { const g = 0.5 * (1 - i / 13), lp = s.filter(out, 'lowpass', 2400 - 180 * i); s.ring(lp, t + x + 0.03 * s.rnd(), g, MODES.metal, 0.5 + 0.35 * s.rnd()); boom(s, lp, t + x, 120, 0.5 * g, 0.08); } return 1.6; },
  chuteCrash(s, out, t) { const lp = s.filter(out, 'lowpass', 1100); boom(s, lp, t, 70, 1, 0.5); s.puff(lp, t, 'lowpass', 800, 0.7, 0.9, 0.002, 0.3); for (let i = 0; i < 9; i++) s.ring(lp, t + 0.05 + 0.7 * s.rnd() ** 1.4, 0.4 * (1 - i / 12), MODES[i % 3 ? 'metal' : 'glass'], 0.5 + 0.8 * s.rnd()); boom(s, lp, t + 0.62, 95, 0.5, 0.2); s.puff(lp, t + 1.25, 'bandpass', 500, 2, 0.3, 0.03, 0.12); return 1.6; },
  pram(s, out, t) { for (let i = 0; i < 9; i++) { const x = t + i * (0.21 - 0.008 * i), g = 0.75 - 0.05 * i; boom(s, out, x, 135, g, 0.09); s.ring(out, x, 0.35 * g, MODES.metal, 0.9 + 0.3 * s.rnd()); s.tone(out, x + 0.05, 'triangle', 1500 + 300 * s.rnd(), 1150, 0.07, 0.01, 0.06); } return 1.9; },
  crash(s, out, t) { boom(s, out, t, 90, 0.9, 0.25); s.puff(out, t, 'lowpass', 1500, 0.7, 0.8, 0.001, 0.12); for (let i = 0; i < 5; i++) s.ring(out, t + 0.09 * i + 0.05 * s.rnd(), 0.5 - 0.08 * i, MODES.metal, 0.7 + 0.6 * s.rnd()); for (let i = 0; i < 6; i++) click(s, out, t + 0.5 + i * 0.09 * (1 + i * 0.12), 2400, 0.16); return 1.5; },
  paper(s, out, t) { for (let i = 0; i < 4; i++) s.puff(out, t + 0.06 * i + 0.04 * s.rnd(), 'bandpass', 2300 + 1200 * s.rnd(), 0.8, 0.3, 0.012, 0.06); return 0.4; },
  tear(s, out, t) { const v = s.gain(s.filter(s.filter(out, 'lowpass', 6000), 'bandpass', 2400, 0.7), 0); v.gain.setValueAtTime(0, t); for (let x = 0; x < 0.36; x += 0.009) v.gain.linearRampToValueAtTime((0.2 + 0.7 * s.rnd()) * (0.5 + x), t + x + 0.009); v.gain.linearRampToValueAtTime(0, t + 0.42); s.hiss(v, t, 0.44); s.puff(out, t + 0.48, 'bandpass', 1900, 0.8, 0.2, 0.02, 0.1); return 0.62; },
  toggle(s, out, t, p) { const k = p.which ? 1 : 0.82; click(s, out, t, 2100 * k, 0.7, 0.014); s.ring(out, t, 0.4, [[720 * k, 0.6, 0.035], [1750 * k, 0.3, 0.02]]); click(s, out, t + 0.02, 1300, 0.35, 0.012); return 0.09; },
  deadBell(s, out, t) { click(s, out, t, 1500, 0.5, 0.015); s.ring(out, t, 0.3, [[340, 0.6, 0.04]]); click(s, out, t + 0.22, 1150, 0.35, 0.015); return 0.28; },
  line(s, out, t) { const bp = s.filter(s.filter(out, 'lowpass', 2800), 'highpass', 350), v = s.gain(bp, 0); v.gain.setValueAtTime(0, t); for (const x of [0.05, 1.3, 2.55]) { v.gain.setValueAtTime(0.28, t + x); v.gain.setValueAtTime(0, t + x + 0.7); } s.osc(v, 'sine', 425, t, 3.4); s.puff(bp, t, 'bandpass', 1500, 0.4, 0.09, 0.1, 3.2); click(s, out, t, 1400, 0.5); return 3.4; },
  boing(s, out, t) { const o = s.osc(s.pluck(out, t, 0.4, 0.004, 0.5), 'triangle', 190, t, 0.55); for (let i = 0; i < 9; i++) o.frequency.linearRampToValueAtTime(i % 2 ? 180 : 330 - 15 * i, t + 0.05 * (i + 1)); return 0.55; },
  fanfare(s, out, t) { const lp = s.filter(out, 'lowpass', 2300); for (const [x, n, l] of [[0, 67, 0.1], [0.13, 67, 0.1], [0.26, 72, 0.5], [0.26, 64, 0.5]] as const) { const v = s.gain(lp, 0); v.gain.setValueAtTime(0, t + x); v.gain.linearRampToValueAtTime(0.22, t + x + 0.02); v.gain.linearRampToValueAtTime(0, t + x + l); for (const c of [-8, 8]) s.osc(v, 'sawtooth', 440 * 2 ** ((n - 69) / 12), t + x, l + 0.02).detune.value = c; } return 0.85; },
  snore(s, out, t) { for (const [x, d, f, g] of [[0, 1.15, 420, 0.8], [1.55, 0.95, 900, 0.3]] as const) { const v = s.gain(s.filter(out, 'bandpass', f, 1.2), 0), a = v.gain; a.setValueAtTime(0, t + x); a.linearRampToValueAtTime(g, t + x + d * 0.6); a.linearRampToValueAtTime(0, t + x + d); const m = s.gain(v, 0.45), l = s.gain(m.gain as unknown as AudioNode, 0.55); s.osc(l, 'sawtooth', x ? 7 : 31, t + x, d); s.hiss(m, t + x, d); if (!x) s.osc(s.gain(m, 0.7), 'sawtooth', 62, t + x, d); } return 2.55; },
  /* the building minds its own business */
  pipes(s, out, t) { const lp = s.filter(out, 'lowpass', 900); for (let i = 0; i < 4; i++) s.ring(lp, t + i * 0.23 + 0.1 * s.rnd(), 0.5 - 0.09 * i, [[210, 0.7, 0.35], [545, 0.4, 0.25], [830, 0.2, 0.15]], s.vary(1, 0.04)); return 1.6; },
  flush(s, out, t) { const lp = s.filter(out, 'lowpass', 700); s.puff(lp, t, 'lowpass', 600, 0.6, 0.55, 0.4, 2.6); for (let i = 0; i < 16; i++) s.tone(lp, t + 0.3 + 2.2 * s.rnd(), 'sine', 220 + 250 * s.rnd(), 380, 0.12, 0.02, 0.07); return 3.2; },
  dog(s, out, t) { const lp = s.filter(out, 'lowpass', 850), n = 2 + Math.floor(s.rnd() * 3); for (let i = 0; i < n; i++) { const x = t + i * s.vary(0.34, 0.2); for (const f of [480, 780]) { const o = s.osc(s.pluck(s.filter(lp, 'bandpass', f, 2.5), x, 0.9, 0.012, 0.14), 'sawtooth', 210, x, 0.17); o.frequency.exponentialRampToValueAtTime(330, x + 0.04); o.frequency.exponentialRampToValueAtTime(150, x + 0.15); } s.puff(lp, x, 'bandpass', 700, 1, 0.35, 0.006, 0.07); } return 1.7; },
  lift(s, out, t) { const lp = s.filter(out, 'lowpass', 420), v = s.gain(lp, 0); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(0.35, t + 0.5); v.gain.setValueAtTime(0.35, t + 2.6); v.gain.linearRampToValueAtTime(0, t + 3); const o = s.osc(v, 'sawtooth', 62, t, 3.1); o.frequency.linearRampToValueAtTime(78, t + 0.8); boom(s, lp, t + 3, 80, 0.7, 0.2); return 3.4; },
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
/** what a stone landing sounds like when nobody speaks */
export function room(s: Synth, out: AudioNode): Loop {
  const level = s.gain(out, 0), lp = s.filter(level, 'lowpass', 260, 0.4), air = s.filter(s.gain(level, 0.05), 'bandpass', 1200, 0.3), b = s.ac.createBufferSource(); b.buffer = s.noise; b.loop = true; b.connect(lp); b.connect(air); b.start(); return { level, stop: () => { b.stop(); level.disconnect(); } };
}
/** tempers: a low beating fifth that opens up as the landing gets angrier */
export function drone(s: Synth, out: AudioNode): Loop & { mood(x: number, t: number): void } {
  const level = s.gain(out, 0), lp = s.filter(level, 'lowpass', 140, 1.5), all: OscillatorNode[] = [];
  for (const [f, g] of [[55, 0.5], [55.7, 0.5], [82.6, 0.3], [110.4, 0.22], [116.5, 0.1]] as const) { const o = s.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(s.gain(lp, g)); o.start(); all.push(o); }
  return { level, mood: (x, t) => { level.gain.setTargetAtTime(0.055 * x * x, t, 0.9); lp.frequency.setTargetAtTime(130 + 520 * x * x, t, 1.2); }, stop: () => { all.forEach((o) => o.stop()); level.disconnect(); } };
}
/** floor polisher: motor, brush, and a wobble */
export function motor(s: Synth, out: AudioNode): Loop {
  const level = s.gain(out, 0), lp = s.filter(level, 'lowpass', 1500), a = s.ac.createOscillator(), b = s.ac.createBufferSource(), w = s.ac.createOscillator(), d = s.gain(a.detune as unknown as AudioNode, 45);
  a.type = 'sawtooth'; a.frequency.value = 98; a.connect(s.gain(lp, 0.4)); w.frequency.value = 6.3; w.connect(d); b.buffer = s.noise; b.loop = true; b.connect(s.filter(s.gain(lp, 0.35), 'bandpass', 900, 0.6)); a.start(); b.start(); w.start(); return { level, stop: () => { a.stop(); b.stop(); w.stop(); level.disconnect(); } };
}
/** our own stairwell: a few hard early echoes, then a dark tail */
export function stairwell(ac: BaseAudioContext, sec = 1.7): AudioBuffer {
  const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate); let r = 99; const rnd = () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 2147483648) - 1;
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let y = 0;
    for (let i = 0; i < n; i++) { const t = i / ac.sampleRate, k = Math.max(0.12, 0.75 - t * 0.6); y += k * (rnd() - y); d[i] = t < 0.012 ? 0 : y * Math.exp(-t * 4.3) * Math.min(1, (t - 0.012) / 0.03) * 0.5; }
    for (const [ms, g] of [[11, 0.5], [17, -0.42], [23, 0.36], [31, 0.3], [41, -0.26], [53, 0.2], [67, 0.15]] as const) { const i = Math.floor(ac.sampleRate * (ms + ch * 1.7) / 1000); for (let j = 0; j < 6; j++) d[i + j]! += g * (1 - j / 6); }
  }
  return b;
}

/** everything -> limiter -> soft ceiling -> volume */
export function master(ac: BaseAudioContext): { input: GainNode; volume: GainNode } {
  const input = ac.createGain(), lim = ac.createDynamicsCompressor(), trim = ac.createGain(), sat = ac.createWaveShaper(), volume = ac.createGain();
  lim.threshold.value = -9; lim.knee.value = 4; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
  trim.gain.value = 0.62; // the browser adds make-up gain by itself
  const c = new Float32Array(2049); for (let i = 0; i < c.length; i++) { const x = (i / 1024 - 1), a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.22 * Math.tanh((a - 0.7) / 0.22)); } sat.curve = c;
  input.connect(lim); lim.connect(trim); trim.connect(sat); sat.connect(volume); volume.connect(ac.destination); return { input, volume };
}
