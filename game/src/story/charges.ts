/** Charge sheet writing. All rights reserved: see LICENSE-ASSETS.md in the repository root. */
import type { Result } from '../contract';
import type { StampResult } from './stamps';
export interface ChargeSheet { title: string; items: { text: string; fine: number }[]; total: number; verdict: string; statement: string; /** how the light was made, one sentence */ finding: string; /** what the neighbors told the form */ witnesses: { who: string; text: string }[]; stamps: StampResult[] }
type More = Partial<{ stamps: StampResult[]; route: string; uses: Record<string, number>; darkFish: number }>;

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const pick = <T>(a: readonly T[], k: number): T => a[Math.abs(Math.floor(k)) % a.length]!;
const ROUTE: Record<string, string> = {
  tape: 'The wire is on its own stud, taped. The inspector asked who did it.',
  earth: 'Flat 12 now returns its electricity through the earth bar. The earth was not asked.',
  pipe: 'Flat 12 now returns its electricity through the heating. Do not touch radiators.',
  neighbor: "Flat 12 now lives on a neighbor's stud. The neighbor has begun counting.",
  lead: 'Flat 12 is powered by a cord across the landing. Residents step over it, in order of age.',
  fork: 'Flat 12 is powered by cutlery. Dinner is postponed.',
  none: 'No repair was found. A search is under way.',
};

/** The same result always gives the same sheet. Fines are in stamps. */
export function chargeSheet(r: Result & More): ChargeSheet {
  const items: ChargeSheet['items'] = [], add = (text: string, fine: number) => items.push({ text, fine }), u = (id: string) => r.uses?.[id] ?? 0;
  const got = (id: string) => !!r.stamps?.some((s) => s.id === id && s.got);
  if (r.blackouts) add(`Darkness, supplied to the whole landing, ${n(r.blackouts, 'delivery', 'deliveries')}`, 40 * r.blackouts);
  if (r.shocks) add(`Use of own body as a wire, ${n(r.shocks, 'time')}`, 25 * r.shocks);
  if (r.falls) add(`Unscheduled inspection of the floor, ${n(r.falls, 'time')}`, 5 * r.falls);
  // the rules module counts breakages only in its text line
  const broken = Number(/Destruction of property, (\d+)/.exec(r.charges.join('\n'))?.[1] ?? 0);
  if (broken) add(`Property converted into smaller property, ${n(broken, 'item')}`, 15 * broken);
  if (r.measures > 4) add(`Insulation beyond the regulation, ${n(r.measures - 4, 'measure')}`, 30 * (r.measures - 4));
  if (u('wedged-sausage')) add('Food in a live cabinet', 18);
  if (u('chute')) add(`Residents' belongings sent to the ground floor, ${n(u('chute'), 'item')}`, 8 * u('chute'));
  if (u('pram-stairs')) add('One pram, unaccompanied, on the stairs', 22);
  if (u('accordion') > 5) add('Accordion without a license', 30);
  if (u('polisher')) add('Taken for a ride by municipal equipment', 12);
  if (u('cat-leap')) add(`Distress to a cat, ${n(u('cat-leap'), 'time')}. The cat pressed charges`, 9 * u('cat-leap'));
  if (u('tape-bell')) add('A doorbell that cannot stop', 14);
  if (u('housephone')) add('Private conversation with a wall', 3);
  if (u('switch-landing') > 2) add(`Turning the landing lamp off, ${n(u('switch-landing'), 'time')}, on purpose`, 4 * u('switch-landing'));
  if ((r.darkFish ?? 0) > 60) add(`Emotional damage to ${n(3, 'fish', 'fish')}, ${n(r.darkFish!, 'second')} of night`, 27);
  if (r.time > 900) add('Labor billed by the hour, hours not located', 20);
  if (!r.won) add('Explaining while being held', 50);
  if (got('announced')) add('Reduction: he hung a sign', -10);
  if (got('post')) add('Reduction: he delivered the mail', -5);
  if (!items.some((i) => i.fine > 0)) add('Nothing found. Fee for looking', 11);
  add('Paper for this form', 2);
  const total = Math.max(1, items.reduce((s, i) => s + i.fine, 0)), k = r.falls + r.shocks * 3 + r.blackouts * 5 + Math.floor(r.time);
  const verdict = r.won
    ? got('proper') && !r.shocks ? 'Flat 12 was repaired correctly. The committee demands an explanation.' : total < 60 ? 'Flat 12 has light. The committee has no explanation.' : pick(['Flat 12 has light. Everyone else has a complaint.', 'The light works. The committee asks him to stop there.', 'Repair accepted. Applause is not recorded, as there was none.', 'Flat 12 has light. Three flats have asked for candles instead.'], k)
    : pick(['Flat 12 remains dark. So does the committee.', 'The job is open. The electrician is not available.', 'He may return when the landing has forgotten.'], k);
  const statement = r.won
    ? pick(['You are welcome. All of you.', 'It was like this when I fixed it.', 'I will frame this bill.', 'Such crowds. Such feeling.', 'They wept. I assume from joy.'], k)
    : pick(['He would not let go. A true admirer.', 'I was nearly finished being right.', 'The wire started it.', 'Tell flat 12 it is a design choice.'], k);
  const witnesses: ChargeSheet['witnesses'] = [
    { who: 'Valya, flat 11', text: r.shocks ? 'He lit up before the lamp did. I made tea.' : r.falls > 2 ? `He fell ${n(r.falls, 'time')}. I have seen toddlers with a plan.` : got('guest') ? 'He drank the tea. That is all I ask of a man.' : 'Nice boy. Keep him away from things.' },
    { who: 'Tikhon, flat 12', text: got('post') ? 'He brought my bill. We will not discuss the bill.' : r.won ? pick(['I had almost fixed it. He merely finished.', 'Now I can see my flat. I regret it.'], k) : 'Eleven days. What is a twelfth?' },
    { who: 'Olga, flat 13', text: u('switch-landing') ? 'He started it with the switch. I have dates.' : r.blackouts > 1 ? `${r.blackouts} blackouts. I numbered them. I have favorites.` : 'I filmed everything. My thumb is in all of it.' },
  ];
  if (u('cat-leap')) witnesses.push({ who: 'The cat', text: 'Left the room during questioning.' });
  return { title: r.won ? 'The light is on. The bill follows.' : 'Taken away, still talking', items, total, verdict, statement, finding: ROUTE[r.won ? r.route ?? 'none' : 'none'] ?? ROUTE.none!, witnesses, stamps: (r.stamps ?? []).filter((s) => s.got || !s.secret) };
}
