/** A second tap right after a throw, meant as letting go, must not throw the lever back. */
import { expect, it } from 'vitest';
import { ghost } from './ghost';
it('a thrown lever rests before it can be gripped again', async () => {
  const r = await ghost(); r.flats(); r.drink(2); r.open('cover-main'); r.run(2); r.lever('lever-main', false); expect(r.circuit.switchState('main')).toBe('off');
  const can = () => r.world.interactables.get('lever-main')!.verbs.includes('grab'); r.lever('lever-main', true); expect(r.circuit.switchState('main')).toBe('on'); expect(can()).toBe(false); const k = (r.world.panel as any).k, was = k.pressing; k.pressing = () => true; r.run(5); expect(can(), 'a hand still reaching from that tap must not get it').toBe(false); k.pressing = was; r.run(0.1); expect(can()).toBe(true);
});
