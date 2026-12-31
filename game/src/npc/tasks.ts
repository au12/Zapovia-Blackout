/** What a neighbor may do next. Each task scores itself from needs, moods and memories; the highest wins. */
import type { ActorId, Vec3 } from '../contract';
import { DOORS, PANEL, ROOM } from '../layout';
import type { HeroX } from '../hero';
import { atDoor } from './nav';
import type { Mind, Step, Task, Town } from './town';
import { flat, wrap, type Neighbor } from './types';

export const CALL_SEC = 9;
const AT_PANEL: Vec3 = [PANEL.pos[0] + 0.25, 0, ROOM.minZ + 0.62];
const ERRANDS: Record<Neighbor, { at: Vec3; gesture: 'hips' | 'film' | 'fold' | 'point' }[]> = {
  valya: [{ at: [-2.6, 0, 1.5], gesture: 'hips' }, { at: [-0.4, 0, 1.6], gesture: 'fold' }],
  tikhon: [{ at: [1.9, 0, 1.6], gesture: 'fold' }, { at: [2.4, 0, 0.1], gesture: 'hips' }],
  olga: [{ at: [-2.7, 0, 1.6], gesture: 'film' }, { at: [2.9, 0, 1.5], gesture: 'film' }],
};
const hot = (m: Mind, a: ActorId): number => m.grudge[a] / 100;

/** candidate tasks with their scores, best first */
export function options(w: Town, m: Mind): Task[] {
  const c = w.c, hero = c.hero as HeroX, b = m.body, out: Task[] = [], f = m.p.flat, lvl = w.level, hp = hero.pelvis();
  const ready = (id: string) => w.t > (m.cool.get(id) ?? 0);
  const rest = (id: string, sec: number) => { m.cool.set(id, w.t + sec); };
  const add = (t: Task) => { if (t.score > 0 && ready(t.id)) out.push(t); };
  const sawHero = m.seen.hero && w.t - m.seen.hero.t < 4;
  const others = w.minds.filter((o) => o !== m);

  /* life goes on */
  { let n = 0, side = 0, d = 1.3, idle = 0;
    add({ id: 'home', mood: 'calm', score: 12, max: 14 + c.rng() * 8, step(dt, t) {
      if (n === 0 || t > n) { n = t + 4 + c.rng() * 5; d = 1.2 + c.rng() * 0.25; /* clear of the door's swing */ side = (c.rng() - 0.5) * 0.3; idle = c.rng(); }
      w.pose(m, m.candle ? 'candle' : idle < 0.35 ? 'fold' : idle < 0.6 ? 'hips' : 'none');
      const r = w.go(m, w.home(m, d, side), 0.15, dt);
      if (r === 'there') { b.stand(DOORS[f].yaw + (idle - 0.5) * 2); if (lvl >= 1 && m.grudge.hero > 8) w.bark(m.id, 'mutter', hot(m, 'hero') * 0.6, 9); }
      return r === 'stuck' ? 'fail' : 'run';
    } }); }
  if (lvl < 4 && m.fear < 20) { const e = ERRANDS[m.id][Math.floor(c.rng() * 2)]!; let there = 0;
    add({ id: 'errand', mood: 'calm', score: 14, max: 22, step(dt) {
      if (there > 0) { there += dt; w.pose(m, e.gesture === 'film' && m.id === 'olga' && !hasPhone(w, m) ? 'hips' : e.gesture); return there > 7 ? 'done' : 'run'; }
      w.pose(m, m.candle ? 'candle' : 'none');
      const r = w.go(m, w.nav.snap(e.at), 0.25, dt); if (r === 'there') { there = dt; b.stand(c.rng() * 6.28); }
      return r === 'stuck' ? 'fail' : 'run';
    }, end: () => rest('errand', 16 + c.rng() * 25) }); }

  /* curiosity: come out and look */
  if (m.nosy > 18 && m.fear < 40 && lvl >= 1) { const until = 6 + c.rng() * 5; let there = 0;
    add({ id: 'watch', mood: 'curious', score: 18 + m.nosy * 0.35, max: 20, step(dt) {
      if (!there) { const r = w.go(m, w.stoop(m), 0.3, dt); if (r === 'stuck') return 'fail'; if (r === 'there') { there = 1; w.bark(m.id, hero.fallen ? 'fell' : 'curious', 0, 4); } return 'run'; }
      there += dt; m.nosy = Math.max(0, m.nosy - dt * 8); w.watch(m, 'hero'); w.pose(m, m.candle ? 'candle' : 'fold');
      return there > until ? 'done' : 'run';
    }, end: () => rest('watch', 6) }); }

  /* dark flat: candle first */
  if (!w.powered(f) && f !== 'f12' && !m.candle) { let n = 0;
    add({ id: 'candle', mood: 'pleading', score: 44, max: 16, step(dt) {
      const r = w.go(m, w.home(m, 1.2), 0.25, dt); if (r === 'stuck') return 'fail';
      if (r === 'there') { n += dt; w.pose(m, 'fiddle'); if (n > 2) { m.candle = true; w.bark(m.id, 'candle', 0.1); w.tell(m.id, 'candle'); return 'done'; } }
      return 'run';
    }, end: () => rest('candle', 5) }); }

  /* fear */
  if (m.fear > 42) add({ id: 'flee', mood: 'scared', score: 50 + m.fear * 0.4, max: 25, step(dt, t) {
    if (t < dt * 1.5) { w.bark(m.id, 'flee', 0); w.tell(m.id, 'flee', 'hero'); }
    w.pose(m, 'afraid'); const r = w.go(m, w.home(m, 1.3), 0.2, dt, m.p.speed * 1.25);
    if (r === 'there') { w.pose(m, 'none'); b.stand(DOORS[f].yaw); return m.fear < 15 ? 'done' : 'run'; }
    return r === 'stuck' ? 'fail' : 'run';
  }, end: () => rest('flee', 4) });
  if (w.t < m.sulkUntil) add({ id: 'sulk', mood: 'resigned', score: 46, max: 20, step(dt, t) {
    if (t < dt * 1.5) w.bark(m.id, 'sulk', 0.2);
    w.pose(m, 'fold'); const r = w.go(m, w.home(m, 1.3), 0.2, dt); if (r === 'there') b.stand(DOORS[f].yaw + Math.PI);
    return r === 'stuck' ? 'fail' : w.t > m.sulkUntil ? 'done' : 'run';
  }, end: () => rest('sulk', 10) });

  /* anger: at him, or at each other */
  for (const a of ['hero', ...others.map((o) => o.id)] as ActorId[]) {
    const g = m.grudge[a], o = w.mind(a), base = m.p.dislikes[a] ?? 0;
    if (g < base + 20 || (a === 'hero' && (lvl < 2 || (!sawHero && lvl < 3))) || m.fear > 45) continue;
    if (o && (!o.body.steady || o.task?.firm)) continue;
    let said = 0, next = 0;
    add({ id: `scold:${a}`, mood: g > 65 ? 'furious' : 'angry', score: 24 + (g - base) * 0.6, max: 18, about: a, step(dt, t) {
      let to = w.where(a); const hidden = !!o && w.inside(o, to);
      if (hidden) to = w.stoop(o!);
      if (o && !o.body.steady) return 'done';
      const r = w.go(m, to, hidden ? 0.4 : 1.1, dt);
      w.pose(m, 'none'); if (r === 'stuck') return b.far(to) < 2.2 && said < 3 ? talk() : 'fail';
      return r === 'there' || b.far(to) < 1.25 ? talk() : 'run';
      function talk(): Step {
        b.stand(b.yaw(to)); w.pose(m, said % 2 ? 'point' : 'wag');
        if (t < next) return 'run';
        if (said === 3) return 'done';
        next = t + 2.3; said++;
        if (a !== 'hero' && said === 1) w.tell(m.id, 'blame', a);
        w.bark(m.id, a === 'hero' ? 'scold' : 'blame', hot(m, a));
        m.grudge[a] = Math.max(base, m.grudge[a] - 9); // shouting helps
        if (o) { o.grudge[m.id] = Math.min(100, o.grudge[m.id] + 9 * o.p.temper); o.nosy += 30; if (said === 2) w.bark(o.id, 'scold', hot(o, m.id)); if (!hidden && (!o.task || o.task.score < 40)) o.body.stand(o.body.yaw(b.pos)); }
        return 'run';
      }
    }, end: () => rest(`scold:${a}`, 11 + c.rng() * 8) });

    if (g > 52 - m.p.bold * 10 && m.p.bold > 0.5 && (a !== 'hero' || (lvl >= 3 && !hero.fallen))) { let wind = 0;
      add({ id: `shove:${a}`, mood: 'furious', score: 30 + (g - base) * 0.6 + m.p.bold * 5, max: 9, about: a, step(dt) {
        const to = w.where(a); if ((o && (!o.body.steady || w.inside(o, to))) || (a === 'hero' && hero.fallen)) return 'fail';
        const r = b.far(to) < 0.95 ? 'there' : w.go(m, to, 0.9, dt, m.p.speed * 1.15);
        if (r === 'stuck') return 'fail';
        if (r === 'going' && !wind) return 'run';
        b.stand(b.yaw(to)); w.pose(m, 'shove'); wind += dt; if (wind < 0.55) return 'run';
        if (b.far(to) < 1.15) {
          const d: Vec3 = [to[0] - b.pos[0], 0, to[2] - b.pos[2]], l = Math.hypot(d[0], d[2]) || 1, dir: Vec3 = [d[0] / l, 0.05, d[2] / l];
          w.bark(m.id, 'doshove', 0.9); w.tell(m.id, 'shove', a);
          if (o) { o.lastHitBy = { who: m.id, t: w.t }; o.body.knock(dir, 62); w.report({ kind: 'shove', actor: m.id, victim: o.id, pos: to, loud: 5 }); }
          else w.shoveHero(dir);
        }
        m.grudge[a] = Math.max(base, m.grudge[a] - 26); return 'done';
      }, end: () => rest(`shove:${a}`, 14) }); }
  }

  /* her things */
  for (const it of c.world.interactables.values()) {
    if (w.ownerOf(it) !== m || m.item || !w.sim.has(it.body)) continue;
    const home = w.homes.get(it.id), at = w.sim.pos(it.body), side = w.heldByHero(it.id), holder = others.find((o) => o.item === it.id);
    const phone = it.id === 'olga-phone';
    if (!home || holder || (!phone && !side && flat(at, home) < 0.9) || (!side && flat(at, PANEL.pos) < 0.7 && at[1] > 0.8)) continue;
    if (!w.onLanding(at) && !w.inside(m, at)) continue;
    const knows = m.facts.some((x) => x.kind === 'theft' && w.t - x.t < 60) || phone;
    if (!knows) continue;
    let ask = 0, carry = false;
    add({ id: `retrieve:${it.id}`, mood: 'angry', score: phone ? 62 : 38 + m.grudge.hero * 0.2, max: 28, about: side ? 'hero' : undefined, step(dt) {
      if (!w.sim.has(it.body)) return 'fail';
      if (carry) {
        if (m.item !== it.id) return 'fail';
        if (phone) return 'done';
        w.pose(m, 'carry'); const r = w.go(m, w.nav.snap(home), 0.35, dt); if (r === 'going') return 'run';
        w.drop(m); w.sim.setPose(it.body, home); w.sim.setVel(it.body, [0, 0, 0]); return 'done';
      }
      const s = w.heldByHero(it.id), p = w.sim.pos(it.body), to = s ? hp : p; if (s) { const q = hero.pelvis(); to[0] = q[0]; to[2] = q[2]; }
      if (w.go(m, w.nav.snap(to), s ? 0.95 : 0.6, dt) === 'stuck' && b.far(to) > 1.3) return 'fail';
      if (b.far(to) > (s ? 1.2 : 0.95)) return 'run';
      b.stand(b.yaw(to)); w.pose(m, 'reach'); if (!ask) w.bark(m.id, 'giveback', 0.5);
      if ((ask += dt) < (s ? 2.4 : 0.7)) return 'run';
      if (s) c.hero.release(s);
      if (w.heldByHero(it.id)) return 'fail'; // his hand is locked
      carry = true; w.take(m, it.id); w.bark(m.id, 'gotback', 0.2); w.tell(m.id, 'retrieve', 'hero'); m.facts = m.facts.filter((x) => x.kind !== 'theft'); m.grudge.hero = Math.max(0, m.grudge.hero - 10); return 'run';
    }, end: () => { if (m.item === it.id && !phone) w.drop(m); rest(`retrieve:${it.id}`, 14); } });
  }

  /* kindness */
  for (const o of others) if (o.body.mode === 'down' && w.sees(m, o.body.pos) && m.grudge[o.id] < 40 && m.p.kind * 40 + m.trust[o.id] > 8) { let n = 0;
    add({ id: `helpup:${o.id}`, mood: 'helping', score: 36 + m.p.kind * 14, max: 14, about: o.id, step(dt) {
      if (w.go(m, o.body.pos, 1.05, dt) === 'stuck') return 'fail';
      if (b.far(o.body.pos) > 1.3) return 'run';
      b.stand(b.yaw(o.body.pos)); w.pose(m, 'reach'); if (!n) { w.bark(m.id, 'helpup', 0); w.tell(m.id, 'helpup', o.id); }
      n += dt;
      if (o.body.steady && n > 0.5) { o.trust[m.id] += 15; o.grudge[m.id] = Math.max(0, o.grudge[m.id] - 15); m.trust[o.id] += 5; w.bark(o.id, 'thanks', 0); return 'done'; }
      return 'run';
    }, end: () => rest(`helpup:${o.id}`, 6) }); }
  if (m.id === 'valya' && w.powered(f) && m.trust.hero > 5 && m.grudge.hero < 45 && w.onLanding(hp)) {
    const need = hero.fallen ? 34 : c.state.stage >= 1 ? (hero.wobble ?? 0) * 40 : 0; let on = 0, calm = 0;
    if (need > 12 || w.t < w.rescue) add({ id: 'steady', mood: 'helping', score: 24 + need + (w.t < w.rescue ? 40 : 0), max: 22, about: 'hero', step(dt) {
      const p = hero.pelvis(), h = hero.heading, behind: Vec3 = [p[0] - Math.sin(h) * 0.74, 0, p[2] - Math.cos(h) * 0.74], d = b.far(p);
      if (!on) { if (d > 1.0) return w.go(m, d > 1.5 ? p : w.nav.snap(behind), 0.18, dt, 1.1) === 'stuck' ? 'fail' : 'run'; on = dt; w.bark(m.id, 'haul', 0); w.tell(m.id, 'haul', 'hero'); }
      if (!w.powered(f)) { w.bark(m.id, 'letgo', 0.5); w.tell(m.id, 'letgo', 'hero'); return 'done'; }
      if (d > 1.35) return 'done'; // he walked out of her hands
      on += dt; b.stand(b.yaw(p)); w.pose(m, 'reach');
      const v = w.sim.vel(hero.body ? hero.body.part('pelvis') : hero.handBody('L')), k = Math.min(1, 130 / (90 * Math.hypot(v[0], v[2]) + 1e-3));
      hero.pull([-v[0] * 90 * k, hero.fallen ? 230 : 150, -v[2] * 90 * k]);
      calm = hero.fallen || (hero.wobble ?? 0) > 0.25 ? 0 : calm + dt; return calm > 4 ? 'done' : 'run';
    }, end: () => rest('steady', 5) }); }
  if (m.id === 'valya' && w.officerHere && m.trust.hero > 10 && m.grudge.hero < 40) add({ id: 'shield', mood: 'pleading', score: 48, max: 14, about: 'officer', step(dt) {
    const o = w.officer.pos, p = hero.pelvis(), mid: Vec3 = [o[0] * 0.55 + p[0] * 0.45, 0, o[2] * 0.55 + p[2] * 0.45];
    if (flat(o, p) < 1.1) { b.stand(b.yaw(o)); w.pose(m, 'wag'); } else if (w.go(m, w.nav.snap(mid), 0.3, dt, 1.1) === 'stuck') return 'fail'; else w.pose(m, 'afraid');
    if (b.far(o) < 1.8) { b.stand(b.yaw(o)); if (w.bark(m.id, 'shield', 0, 3)) w.tell(m.id, 'shield', 'officer'); }
    return 'run';
  }, end: () => rest('shield', 12) });

  /* gossip: spreads grudges, never exactly right */
  { const fact = m.facts.filter((x) => x.culprit && Math.abs(x.sev) >= 5 && w.t - x.t < 70 && others.some((o) => !x.told.has(o.id) && o.id !== x.culprit)).pop();
    const o = fact && others.filter((x) => !fact.told.has(x.id) && x.id !== fact.culprit && x.body.steady && m.grudge[x.id] < (m.p.dislikes[x.id] ?? 0) + 30).sort((x, y) => b.far(x.body.pos) - b.far(y.body.pos))[0];
    if (fact && o && m.fear < 35) { let n = 0;
      add({ id: 'gossip', mood: 'curious', score: 21 + m.p.nosy * 12, max: 18, about: o.id, step(dt) {
        const hid = w.inside(o, o.body.pos), to = hid ? w.stoop(o) : o.body.pos;
        if (!o.body.steady) return 'fail';
        if (!n && w.go(m, to, hid ? 0.35 : 1.05, dt) === 'stuck') return 'fail';
        if (!n && b.far(to) > (hid ? 0.5 : 1.25)) return 'run';
        if (!n) { w.bark(m.id, 'gossip', 0); w.tell(m.id, 'gossip', fact.culprit!); if (!o.task || o.task.score < 40) o.body.stand(o.body.yaw(b.pos)); }
        n += dt; b.stand(b.yaw(o.body.pos)); w.pose(m, 'point'); if (n < 2.6) return 'run';
        fact.told.add(o.id);
        w.believe(o, { ...fact, sev: fact.sev * (m.trust[o.id] < 0 ? 0.5 : 0.8) * 1.3, firsthand: false, sure: false, t: w.t, told: new Set([...fact.told]) }, false);
        o.nosy = Math.min(100, o.nosy + 30); w.bark(o.id, 'gossipback', 0); return 'done';
      }, end: () => rest('gossip', 13) }); } }

  /* Tikhon has grown to like the dark */
  if (m.id === 'tikhon' && w.powered('f12') && w.sabotages < 2 && w.t - w.litAt > 1.5 && m.fear < 40) { let n = 0;
    const watched = () => !hero.fallen && flat(hero.pelvis(), b.pos) < 1.7 && (flat(hero.pelvis(), b.pos) < 1 || Math.abs(wrap(Math.atan2(b.pos[0] - hero.pelvis()[0], b.pos[2] - hero.pelvis()[2]) - hero.heading)) < 1.3);
    add({ id: 'sneak', mood: 'calm', score: 47, max: 16, step(dt) {
      w.bark(m.id, 'sneak', 0, 6); w.pose(m, 'none');
      if (b.far(AT_PANEL) > 0.75) { if (watched() && b.far(AT_PANEL) < 1.4) return caught(); return w.go(m, w.nav.snap(AT_PANEL), 0.3, dt) === 'stuck' ? caught() : 'run'; }
      if (watched()) return caught();
      b.stand(Math.PI); w.pose(m, 'fiddle'); if ((n += dt) < 3) return 'run';
      w.sabotages++; w.bark(m.id, 'sabotage', 0); w.tell(m.id, 'sabotage'); w.report({ kind: 'sabotage', actor: 'tikhon', pos: [...b.pos], loud: 0 }); return 'done';
      function caught(): Step { w.bark(m.id, 'caught', 0); w.tell(m.id, 'caught', 'hero'); w.pose(m, 'fold'); return 'done'; }
    }, end: () => rest('sneak', 9) }); }

  /* Olga and her phone */
  if (m.id === 'olga') {
    const phone = hasPhone(w, m), show = hero.fallen || w.t - w.lastFall < 3 || others.some((o) => o.body.mode === 'down');
    if (phone && w.battery > 0.5 && lvl < 4 && (show || (lvl >= 2 && m.nosy > 20)) && w.onLanding(hp)) { let n = 0;
      add({ id: 'film', mood: 'curious', score: show ? 40 : 22, max: 16, about: 'hero', step(dt) {
        const d = b.far(hero.pelvis());
        if (!hasPhone(w, m) || w.battery <= 0) { w.bark(m.id, 'phonecut', 0.4, 5); return 'done'; }
        if (d > 2.4 || (!n && !w.sees(m, hero.pelvis()))) return w.go(m, hero.pelvis(), 1.9, dt) === 'stuck' ? 'fail' : 'run';
        w.watch(m, 'hero'); w.pose(m, 'film'); if (!n) { w.bark(m.id, 'film', 0); w.tell(m.id, 'film', 'hero'); }
        n += dt; w.drain(dt); m.nosy = Math.max(0, m.nosy - dt * 6); return n > 8 ? 'done' : 'run';
      }, end: () => rest('film', 12) }); }
    if (lvl >= 4 && w.police === 'none') {
      const own = phone && (w.powered(f) || w.battery > 0.5);
      if (own) add(call(w, m, false)); else if (!phone) w.bark(m.id, 'phonetaken', 0.6, 12);
      if (!own && w.mind('valya')!.grudge.olga < 60) add(call(w, m, true));
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
export const hasPhone = (w: Town, m: Mind): boolean => m.item === 'olga-phone';

/** Nine seconds on the phone. Shove her, take the phone or cut the power and nobody comes. */
function call(w: Town, m: Mind, borrowed: boolean): Task {
  const host = w.mind('valya')!, id = borrowed ? 'borrow' : 'call', b = m.body; let on = 0, ok = false, asked = 0;
  return { id, mood: 'phoning', score: borrowed ? 60 : 72, max: 34, firm: true, about: 'hero', step(dt) {
    const at = borrowed ? w.nav.snap(atDoor(host.p.flat, 0.55)) : w.nav.snap(atDoor(m.p.flat, 0.45));
    if (!on) {
      const r = w.go(m, at, 0.3, dt, 1.15); if (r === 'stuck') return 'fail'; if (r === 'going') return 'run';
      if (borrowed) { if (!asked) { w.bark(m.id, 'borrow', 0.3); w.tell(m.id, 'borrow', 'valya'); w.c.world.setDoor(host.p.flat, 1); } if ((asked += dt) < 2.2) return 'run'; }
      on = dt; w.police = 'call'; w.c.bus.emit('police', { state: 'call' }); w.bark(m.id, 'dial', 0.4); w.tell(m.id, 'phoning', 'hero');
    }
    on += dt; w.watch(m, 'hero'); w.pose(m, 'phone'); w.bark(m.id, 'phoning', 0.3, 2.6);
    if (borrowed ? b.far(at) > 0.9 : !hasPhone(w, m)) return 'fail';
    if (!borrowed) { w.drain(dt); if (w.battery <= 0) { w.bark(m.id, 'phonecut', 0.6); return 'fail'; } }
    if (on < CALL_SEC) return 'run';
    ok = true; w.summon(); w.bark(m.id, 'called', 0.5); return 'done';
  }, end() {
    m.cool.set('call', w.t + 14); m.cool.set('borrow', w.t + 14);
    if (!ok && w.police === 'call') { w.police = 'none'; w.c.bus.emit('police', { state: 'cancelled' }); w.heat(-12, 'The call was cut off'); }
  } };
}
