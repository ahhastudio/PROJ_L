import { expect, it } from 'vitest';
import { Group } from 'three';
import { GiantCat, WAKE_SECONDS } from '../../src/render/giant-cat';

const run = (cat: GiantCat, seconds: number, step?: (dt: number) => void): void => {
  for (let t = 0; t < seconds; t += 1 / 30) { step?.(1 / 30); cat.update(1 / 30, 0, 0, true); }
};

it('깨면 대검을 물고 뛰어와 한 번만 내려놓고, 펑 작아진다', () => {
  const cat = new GiantCat(new Group()), heard: string[] = [];
  const sword = (cat as unknown as { sword: { visible: boolean } }).sword;
  let gifts = 0;
  cat.onVoice = v => heard.push(v);
  cat.onGift = () => { gifts++; };
  cat.sleep(); cat.wake();
  run(cat, 1.5);
  expect(sword.visible).toBe(false);
  run(cat, WAKE_SECONDS - 1.5);
  expect(sword.visible).toBe(true);
  expect(heard).toEqual(['meow', 'pounce']);
  cat.bring(0);
  expect(cat.giving).toBe(true);
  expect(cat.state).toBe('hopping');
  run(cat, 8, () => cat.yard());
  expect(gifts).toBe(1);
  expect(heard.slice(2)).toEqual(['purr', 'poof']);
  expect(cat.state).toBe('gone');
  expect(sword.visible).toBe(false);
});
