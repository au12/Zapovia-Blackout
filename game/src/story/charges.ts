/** Charge sheet writing. All rights reserved: see LICENSE-ASSETS.md in the repository root. */
import type { Result } from '../contract';
export interface ChargeSheet { title: string; items: { text: string; fine: number }[]; total: number; verdict: string; statement: string }

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const pick = <T>(a: readonly T[], k: number): T => a[Math.abs(Math.floor(k)) % a.length]!;

/** The same result always gives the same sheet. Fines are in stamps. */
export function chargeSheet(r: Result): ChargeSheet {
  const items: ChargeSheet['items'] = [], add = (text: string, fine: number) => items.push({ text, fine });
  if (r.blackouts) add(`Darkness, supplied to ${n(r.blackouts, 'flat')} without a request form`, 40 * r.blackouts);
  if (r.shocks) add(`Use of own body as a wire, ${n(r.shocks, 'time')}`, 25 * r.shocks);
  if (r.falls) add(`Unscheduled inspection of the floor, ${n(r.falls, 'time')}`, 5 * r.falls);
  // the rules module counts breakages only in its text line
  const broken = Number(/Destruction of property, (\d+)/.exec(r.charges.join('\n'))?.[1] ?? 0);
  if (broken) add(`Property converted into smaller property, ${n(broken, 'item')}`, 15 * broken);
  if (r.measures > 4) add(`Insulation beyond the regulation, ${n(r.measures - 4, 'measure')}`, 30 * (r.measures - 4));
  if (r.time > 600) add('Labor billed by the hour, hours not located', 20);
  if (!r.won) add('Explaining while being held', 50);
  if (!items.length) add('Nothing found. Fee for looking', 1);
  add('Paper for this form', 2);
  const total = items.reduce((s, i) => s + i.fine, 0), k = r.falls + r.shocks * 3 + r.blackouts * 5 + Math.floor(r.time);
  const verdict = r.won
    ? total < 60 ? 'Flat 12 has light. The committee has no explanation.' : pick(['Flat 12 has light. Everyone else has a complaint.', 'The light works. The committee asks him to stop there.', 'Repair accepted. Applause is not recorded, as there was none.'], k)
    : pick(['Flat 12 remains dark. So does the committee.', 'The job is open. The electrician is not available.', 'He may return when the landing has forgotten.'], k);
  const statement = r.won
    ? pick(['You are welcome. All of you.', 'It was like this when I fixed it.', 'I will frame this bill.', 'Such crowds. Such feeling.'], k)
    : pick(['He would not let go. A true admirer.', 'I was nearly finished being right.', 'The wire started it.', 'Tell flat 12 it is a design choice.'], k);
  return { title: r.won ? 'The light is on. The bill follows.' : 'Taken away, still talking', items, total, verdict, statement };
}
