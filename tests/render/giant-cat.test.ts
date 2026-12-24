import { expect, it } from 'vitest';
import { Group } from 'three';
import { GiantCat, POUNCE_SECONDS, WAKE_SECONDS, hopAt, waitingAt } from '../../src/render/giant-cat';

const run = (cat: GiantCat, seconds: number, step?: (dt: number) => void): void => {
  for (let t = 0; t < seconds; t += 1 / 30) { step?.(1 / 30); cat.update(1 / 30, 0, 0, true); }
};

it('겨눈 바로 앞을 비우고 화면 안에 앉으며, 잘 보이면 옮기지 않는다', () => {
  expect(waitingAt(.3, 0)).toBe(.3);
  expect(waitingAt(0, 0)).toBeCloseTo(.33);
  expect(waitingAt(-1.5, 0)).toBeCloseTo(-.33);
  expect(Math.abs(waitingAt(3.1, -3.1) + 3.1)).toBeLessThan(.4);
  expect(hopAt(0)).toBeCloseTo(0);
  expect(hopAt(.51)).toBeCloseTo(1);
  expect(hopAt(1)).toBeCloseTo(0);
});

it('짧은 공격에는 웅크려 씰룩이다가 다시 앉고, 돌아서면 따라와 앉는다', () => {
  const cat = new GiantCat(new Group());
  const pose = () => { const look = (cat as unknown as { look: { pose: string; move?: string } }).look; return look.move ?? look.pose; };
  cat.stay(0);
  run(cat, .2, dt => cat.yard(dt, 0, false));
  expect(cat.state).toBe('waiting');
  cat.tease();
  run(cat, .5, dt => cat.yard(dt, 0, false));
  expect(pose()).toBe('stalk');
  run(cat, 1.5, dt => cat.yard(dt, 0, false));
  expect(pose()).not.toBe('stalk');
  run(cat, .6, dt => cat.yard(dt, 2, false));
  expect(cat.state).toBe('hopping');
  run(cat, 3, dt => cat.yard(dt, 2, false));
  expect(cat.state).toBe('waiting');
});

it('가득 모아 쏘면 뒤에서 쫓으며 밟고, 다한 자리를 덮친 뒤 마당으로 돌아온다', () => {
  const cat = new GiantCat(new Group()), lands: number[] = [], voices: string[] = [];
  cat.onLand = (_x, wy, radius) => { lands.push(wy); expect(radius).toBeGreaterThan(0); };
  cat.onVoice = v => voices.push(v);
  cat.stay(0);
  const lead = { ox: 0, oy: 0, bearing: 0, wx: 0, wy: 0 };
  cat.launch(lead);
  expect(cat.state).toBe('chasing');
  run(cat, 4.2, dt => { lead.wy += 600 * dt; cat.chase(dt, lead, true, true); });
  expect(lands.length).toBeGreaterThan(3);
  expect(lands.every((y, i) => !i || y > lands[i - 1])).toBe(true);
  expect(lands.at(-1)!).toBeLessThan(lead.wy);
  expect(lead.wy - lands.at(-1)!).toBeLessThan(500);
  run(cat, POUNCE_SECONDS, dt => cat.chase(dt, lead, false, true));
  expect(cat.state).toBe('pouncing');
  expect(voices[0]).toBe('pounce');
  expect(voices.at(-1)).toBe('meow');
  cat.stay(0, 0);
  run(cat, 3, dt => cat.yard(dt, 0, false));
  expect(cat.state).toBe('waiting');
});

it('전력으로 달리다가 움츠려 덮치고, 놓치면 배로 미끄러졌다가 다시 달린다', () => {
  const cat = new GiantCat(new Group()), poses: string[] = [], lead = { ox: 0, oy: 0, bearing: 0, wx: 0, wy: 900 };
  cat.stay(0);
  cat.launch({ ...lead, wy: 0 });
  run(cat, 3.9, dt => {
    lead.wy += 1500 * dt; cat.chase(dt, lead, true, true);
    const { move } = (cat as unknown as { look: { move: string } }).look;
    if (poses.at(-1) !== move) poses.push(move);
  });
  expect(poses).toEqual(['gallop', 'gather', 'leap', 'flop', 'gallop']);
});

it('집고양이는 앉은 자리에서 커지며 나가 공격 뒤를 쫓는다', () => {
  const cat = new GiantCat(new Group()), inner = cat as unknown as { size: number; at: { z: number } };
  const lead = { ox: 0, oy: 0, bearing: 0, wx: 0, wy: 0 };
  cat.launch(lead);
  expect(cat.state).toBe('gone');
  cat.launch(lead, { wx: 8, wy: 33, size: 1.8, skin: 'snow' });
  expect(inner.size).toBe(1.8);
  run(cat, 3, dt => { lead.wy += 600 * dt; cat.chase(dt, lead, true, true); });
  expect(-inner.at.z).toBeLessThan(lead.wy);
  expect(inner.size).toBeGreaterThan(20);
});

it('신수 장면처럼 숨은 동안에는 밟지 않는다', () => {
  const cat = new GiantCat(new Group());
  let lands = 0;
  cat.onLand = () => { lands++; };
  cat.stay(0);
  const lead = { ox: 0, oy: 0, bearing: 0, wx: 0, wy: 0 };
  cat.launch(lead);
  run(cat, 3, dt => { lead.wy += 600 * dt; cat.chase(dt, lead, true, false); });
  run(cat, 2, dt => cat.chase(dt, lead, false, false));
  expect(lands).toBe(0);
});

it('자다가 깨고, 선물은 한 번만 놓고 사라진다', () => {
  const cat = new GiantCat(new Group()), heard: string[] = [];
  let gifts = 0;
  cat.onVoice = v => heard.push(v);
  cat.onGift = () => { gifts++; };
  cat.sleep(); cat.wake();
  expect(cat.state).toBe('waking');
  run(cat, WAKE_SECONDS);
  expect(heard).toEqual(['meow', 'pounce']);
  cat.bring(0);
  expect(cat.giving).toBe(true);
  cat.stay(0); // 선물을 주는 동안에는 다른 지시를 받지 않는다
  run(cat, 8, dt => cat.yard(dt, 0, false));
  expect(gifts).toBe(1);
  expect(heard.slice(2)).toEqual(['purr', 'poof']);
  expect(cat.giving).toBe(false);
  expect(cat.state).toBe('gone');
});
