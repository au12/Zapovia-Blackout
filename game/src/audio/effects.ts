/** Effects as recordings: our own physical models, rendered offline into one file. What is not in it, or not decoded yet, falls back to the live recipe. */
import type { Params, SoundName } from './synth';

type Index = Record<string, [at: number, sec: number][]>;
let file: Promise<[ArrayBuffer, Index] | null> | null = null, sound: AudioBuffer | null = null, index: Index = {}, turn = 0; const last = new Map<string, number>();
export function fetchEffects(base = 'audio/'): void {
  file ??= Promise.all([fetch(`${base}effects.mp3`).then((q) => (q.ok ? q.arrayBuffer() : Promise.reject(new Error(String(q.status))))), fetch(`${base}effects.json`).then((q) => q.json() as Promise<Index>)]).catch((e: unknown) => { console.warn('effects:', e); return null; });
}
export async function decodeEffects(ac: BaseAudioContext): Promise<void> { fetchEffects(); const f = await file; file = null; if (f) try { sound = await ac.decodeAudioData(f[0]); index = f[1]; } catch (e) { console.warn('effects:', e); } }

/** the recording for a sound, how loud, and how much its pitch may wander */
export function recorded(name: SoundName, p: Params): [key: string, gain: number, vary: number] | null {
  const w = p.power ?? 0.5;
  switch (name) {
    case 'step': return ['step', 0.62 + 0.3 * w, 0.07]; case 'shuffle': return [p.which === 1 ? 'boot' : 'slipper', 0.6 * (0.5 + w), 0.08]; case 'cloth': return ['cloth', 0.13 + 0.12 * w, 0.15];
    case 'hit': return [`hit_${p.material ?? 'wood'}_${w > 0.45 ? 'hard' : 'soft'}`, 0.4 + 0.5 * w, 0.09]; case 'smash': return [p.material === 'china' ? 'smash_china' : p.material === 'glass' || !p.material ? 'smash_glass' : 'crash', 0.85, 0.06];
    case 'breaker': return [p.which ? 'breaker_on' : 'breaker_off', 0.8, 0.02]; case 'arc': return ['arc', 0.3 + 0.55 * w, 0.12]; case 'toggle': return ['toggle', 0.6, p.which ? 0.03 : 0.08]; case 'rip': return ['rip', 0.35 + 0.35 * w, 0.06];
    case 'fall': return ['fall', 0.7 + 0.3 * w, 0.05]; case 'crash': return ['crash', 0.9, 0.04]; case 'pat': return ['pat', 0.6, 0.08];
    default: return name in index ? [name, 0.7, 0.04] : null;
  }
}
/** plays it into `out` at `t`; returns its length, or 0 when there is no recording */
export function playRecorded(ac: BaseAudioContext, out: AudioNode, t: number, name: SoundName, p: Params, rnd: () => number): number {
  const r = sound && recorded(name, p), list = r && index[r[0]]; if (!sound || !r || !list?.length) return 0;
  let i = Math.floor(rnd() * list.length); if (list.length > 1 && i === last.get(r[0])) i = (i + 1 + (turn++ % (list.length - 1))) % list.length; last.set(r[0], i);
  const src = ac.createBufferSource(), g = ac.createGain(), rate = 1 + (rnd() * 2 - 1) * r[2], [at, sec] = list[i]!; src.buffer = sound; src.playbackRate.value = rate; g.gain.value = r[1]; src.connect(g); g.connect(out);
  src.start(t, Math.max(0, at - 0.004), sec + 0.03); src.onended = () => g.disconnect(); return sec / rate;
}

/** A loop from a file. It always fades in and out, and a station that was on goes on where it was. */
export class Tune {
  readonly level: GainNode; private src: AudioBufferSourceNode | null = null; private buf: AudioBuffer | null = null; private at = 0; private from = 0; private want = 0; private off = 0;
  constructor(private readonly ac: AudioContext, out: AudioNode, url: string, private readonly sec: number) {
    this.level = ac.createGain(); this.level.gain.value = 0; this.level.connect(out);
    fetch(url).then((q) => (q.ok ? q.arrayBuffer() : Promise.reject(new Error(String(q.status))))).then((b) => ac.decodeAudioData(b)).then((b) => { this.buf = b; if (this.want) this.set(this.want); }, (e: unknown) => console.warn('music:', url, e));
  }
  get on(): boolean { return this.want > 0; }
  /** `loud` 0 = fade away. Calling it every frame is fine. */
  set(loud: number, fade = loud ? 0.5 : 0.35): void {
    const t = this.ac.currentTime, was = this.want; this.want = loud; if (!this.buf) return;
    if (loud && !this.src) {
      const s = (this.src = this.ac.createBufferSource()); s.buffer = this.buf; s.loop = true; s.loopStart = 0.25; s.loopEnd = 0.25 + this.sec; s.connect(this.level); s.start(t + 0.02, 0.25 + (this.at % this.sec)); this.from = t - this.at;
      this.level.gain.cancelScheduledValues(t); this.level.gain.setValueAtTime(0, t); this.level.gain.setTargetAtTime(loud, t + 0.02, fade); return;
    }
    if (!this.src || (loud === was && loud)) return;
    if (loud) { this.off = 0; this.level.gain.cancelScheduledValues(t); this.level.gain.setTargetAtTime(loud, t, 0.45); return; }
    if (!this.off) { this.off = t; this.level.gain.cancelScheduledValues(t); this.level.gain.setTargetAtTime(0, t, fade); } else if (t - this.off > fade * 6) { this.at = this.off - this.from; this.src.stop(); this.src.disconnect(); this.src = null; this.off = 0; }
  }
}
