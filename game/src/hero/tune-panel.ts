/** ?tune: a slider for every number in TUNE, BODY and LENS, plus a copy button. Development only. */
import { LENS } from '../camera';
import { BODY } from './body';
import { TUNE } from './tuning';
import type { HeroX } from './index';

export function openTunePanel(hero: HeroX): void {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:0;top:0;bottom:0;width:300px;overflow:auto;background:#1b1916;color:#e8e0cf;font:12px/1.5 ui-monospace,monospace;padding:8px;z-index:50';
  const live = document.createElement('div'), copy = document.createElement('button');
  copy.textContent = 'Copy values';
  copy.onclick = () => void navigator.clipboard?.writeText(JSON.stringify({ TUNE, BODY, LENS }, null, 1));
  box.append(copy, live);
  const walk = (o: Record<string, any>, path: string, to: HTMLElement) => {
    for (const k of Object.keys(o)) {
      const v = o[k], name = `${path}.${k}`;
      if (typeof v === 'number') {
        const row = document.createElement('label'), r = document.createElement('input'), t = document.createElement('span'), top = Math.max(Math.abs(v) * 3, 0.1);
        row.style.display = 'block'; r.type = 'range'; r.min = String(v < 0 ? -top : 0); r.max = String(v < 0 ? 0 : top); r.step = String(top / 300); r.value = String(v); r.style.width = '100%';
        const show = () => { t.textContent = `${name} ${+o[k].toFixed(3)}`; };
        r.oninput = () => { o[k] = +r.value; show(); }; show(); row.append(t, r); to.append(row);
      } else if (v && typeof v === 'object') {
        const d = document.createElement('details'), s = document.createElement('summary'); s.textContent = name; d.append(s); to.append(d); walk(v, name, d);
      }
    }
  };
  walk(TUNE, 'TUNE', box); walk(BODY, 'BODY', box); walk(LENS, 'LENS', box);
  document.body.append(box);
  setInterval(() => { live.textContent = `wobble ${hero.wobble.toFixed(2)}  ${hero.fault}  ${hero.fallen ? 'DOWN' : ''}`; }, 100);
}
