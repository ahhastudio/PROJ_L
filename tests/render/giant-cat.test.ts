import { expect, it } from 'vitest';
import { Group, type Vector3 } from 'three';
import { GiantCat, WAKE_SECONDS } from '../../src/render/giant-cat';

const run = (cat: GiantCat, seconds: number, step?: (dt: number) => void): void => {
  for (let t = 0; t < seconds; t += 1 / 30) { step?.(1 / 30); cat.update(1 / 30, 0, 0, true); }
};

it('깨면 대검을 뽑아 물고 걸어와 한 번만 내려놓고, 펑 작아진다', () => {
  const cat = new GiantCat(new Group()), heard: string[] = [];
  const sword = (cat as unknown as { sword: { visible: boolean; scale: Vector3 } }).sword;
  let gifts = 0;
  cat.onVoice = v => heard.push(v);
  cat.onGift = () => { gifts++; };
  cat.sleep(); cat.wake();
  // 자는 동안에도 뼈 옆에 꽂혀 있다
  run(cat, .5);
  expect(sword.visible).toBe(true);
  expect(sword.scale.x).toBeCloseTo(78);
  run(cat, WAKE_SECONDS - .5);
  expect(sword.scale.x).toBeCloseTo(17.2);
  expect(sword.visible).toBe(true);
  expect(heard).toEqual(['meow', 'pounce']);
  cat.bring(0);
  expect(cat.giving).toBe(true);
  expect(cat.state).toBe('walking');
  // 땅에 붙어 걸어온다
  const at = (cat as unknown as { at: Vector3 }).at;
  let stepped = 0, most = 0;
  for (let i = 0; i < 600 && cat.state !== 'giving'; i++) {
    const was = Math.hypot(at.x, at.z), walking = cat.state === 'walking';
    // 멈춘 프레임(dt 0)이 끼어도 걸음이 끊기지 않는다
    cat.yard(); cat.update(0, 0, 0, true); cat.update(1 / 30, 0, 0, true);
    if (!walking || cat.state !== 'walking') continue;
    expect(cat.giving).toBe(true);
    expect(at.y).toBe(0);
    stepped += was - Math.hypot(at.x, at.z);
    most = Math.max(most, was - Math.hypot(at.x, at.z));
  }
  expect(stepped).toBeGreaterThan(200);
  expect(most).toBeGreaterThan(2.5);
  expect(most).toBeLessThan(5);
  expect(cat.state).toBe('giving');
  run(cat, 5, () => cat.yard());
  expect(gifts).toBe(1);
  expect(heard.slice(2)).toEqual(['purr', 'poof']);
  expect(cat.state).toBe('gone');
  expect(sword.visible).toBe(false);
});
