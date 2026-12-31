import type { Bus, Events } from '../contract';

export interface LogEntry { t: number; k: keyof Events; e: unknown }
export interface LoggedBus extends Bus { log: LogEntry[]; clear(): void }

const NOISY = new Set<keyof Events>(['hero:step', 'impact']);

/** Typed event bus. Keeps the last 200 quiet events for the debug report and the tests. */
export function createBus(now: () => number, onError: (where: string, e: unknown) => void): LoggedBus {
  const subs = new Map<keyof Events, Set<(e: any) => void>>();
  const log: LogEntry[] = [];
  return {
    log,
    clear() { log.length = 0; },
    on(k, f) {
      let s = subs.get(k);
      if (!s) subs.set(k, (s = new Set()));
      s.add(f);
      return () => { s.delete(f); };
    },
    emit(k, e) {
      if (!NOISY.has(k)) { log.push({ t: now(), k, e }); if (log.length > 200) log.shift(); }
      const s = subs.get(k);
      if (s) for (const f of [...s]) try { f(e); } catch (err) { onError(`event ${k}`, err); }
    },
  };
}
