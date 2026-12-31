/** Recorded Zapovian. Picks a clip by mood and length, never the same one twice running, and knows how far each mouth is open. */
import type { ActorId } from '../contract';

export type Voice = ActorId | 'professor' | 'dispatcher';
export type Tone = 'calm' | 'plead' | 'angry' | 'scream' | 's0' | 's1' | 's2' | 's3' | 'fx';
export interface Clip { id: string; m: Tone; t: number; d: number; /** loudness 0..9, 25 a second */ e: string }
type Book = Record<Voice, Clip[]>;
interface Running { who: Voice; clip: Clip; start: number; rate: number; end: number; src: AudioBufferSourceNode }

const NEXT: Record<Tone, Tone[]> = { calm: ['angry'], plead: ['angry', 'calm'], angry: ['scream', 'plead', 'calm'], scream: ['angry', 'plead', 'calm'], s0: ['s1'], s1: ['s0'], s2: ['s1'], s3: ['s2'], fx: [] };
const files = new Map<Voice, ArrayBuffer>(), sound = new Map<Voice, AudioBuffer>(), last = new Map<Voice, string[]>();
let book: Book | null = null, loading: Promise<void> | null = null, running: Running[] = [], clock: BaseAudioContext | null = null, seed = 5;
const chance = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

/** Download only: works before the first click. */
export function fetchVoices(base = 'audio/'): Promise<void> {
  return (loading ??= (async () => {
    const get = async (u: string) => { const q = await fetch(base + u); if (!q.ok) throw new Error(`${u} ${q.status}`); return q; };
    const b = await (await get('voices.json')).json() as Book;
    await Promise.all((Object.keys(b) as Voice[]).map(async (w) => files.set(w, await (await get(`${w}.mp3`)).arrayBuffer())));
    book = b;
  })().catch((e: unknown) => { loading = null; console.warn('voices:', e); }));
}
export async function decodeVoices(ac: BaseAudioContext): Promise<void> {
  clock = ac; await fetchVoices();
  for (const [w, f] of files) { try { sound.set(w, await ac.decodeAudioData(f)); files.delete(w); } catch (e) { console.warn(`voice ${w}:`, e); } }
}
export const ready = (w: Voice) => !!book && sound.has(w);
export const book_ = () => book;

export function pick(w: Voice, tone: Tone, sec: number, name?: string): Clip | null {
  const all = book?.[w]; if (!all) return null;
  if (name) return all.find((c) => c.id === name) ?? null;
  let list = all.filter((c) => c.m === tone); for (const m of NEXT[tone]) if (list.length < 2) list = list.concat(all.filter((c) => c.m === m));
  const used = last.get(w) ?? [], fresh = list.filter((c) => !used.includes(c.id)); if (fresh.length) list = fresh; if (!list.length) return null;
  const want = Math.max(0.5, sec * 0.85), cost = (c: Clip) => Math.abs(c.d - want) * (c.d > sec + 0.35 ? 3 : 1);
  list = [...list].sort((a, b) => cost(a) - cost(b)); const best = list.slice(0, 3).filter((c) => cost(c) < cost(list[0]!) + 0.7), got = best[Math.floor(chance() * best.length)]!;
  last.set(w, [...used, got.id].slice(-3)); return got;
}
/** starts a clip and returns its length in seconds */
export function start(ac: BaseAudioContext, out: AudioNode, w: Voice, clip: Clip, t: number, bend = 1): number {
  const buf = sound.get(w); if (!buf) return 0;
  const src = ac.createBufferSource(), rate = bend * (0.965 + 0.07 * chance()), d = clip.d / rate; src.buffer = buf; src.playbackRate.value = rate; src.connect(out);
  // a hair early and late: decoders disagree about MP3 padding, and the clips have silence between them
  src.start(t, Math.max(0, clip.t - 0.03), clip.d + 0.09); running = running.filter((r) => r.end > ac.currentTime); running.push({ who: w, clip, start: t, rate, end: t + d, src }); return d;
}
export function hush(w: Voice, t: number): void { for (const r of running) if (r.who === w && r.end > t) { r.end = Math.min(r.end, t + 0.05); try { r.src.stop(t + 0.06); } catch { /* not started */ } } }
export const speaking = (t: number) => running.filter((r) => r.start <= t && r.end > t);
/** How far the mouth is open now, 0..1. undefined = no recorded voices (sound still locked): animate from the subtitle instead. */
export function talkLevel(who: Voice): number | undefined {
  if (!clock || clock.state !== 'running' || !ready(who)) return undefined; const t = clock.currentTime; let v = 0;
  for (const r of running) if (r.who === who && t >= r.start && t < r.end) { const x = (t - r.start) * r.rate * 25, i = Math.floor(x), a = +(r.clip.e[i] ?? 0), b = +(r.clip.e[i + 1] ?? 0); v = Math.max(v, (a + (b - a) * (x - i)) / 9); }
  return v;
}
