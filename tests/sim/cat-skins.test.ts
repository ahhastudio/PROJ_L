import { expect, it } from 'vitest';
import { catCollection, equipCat, readCat, unlockedCat, welcomeCat } from '../../src/sim/cat-skins';
import { newProgress } from '../../src/sim/progress';
import { GAME_DATA } from '../../src/sim/data';
import { loadProgress, resetProgress, saveProgress, temporaryStorage } from '../../src/save/save';

it('마중을 마쳐야 치즈태비가 열리며 그 전에 쏜 횟수는 제외한다', () => {
  const p = newProgress();
  p.runs = 420;
  p.landmarkEvents = { bones: 'seen' };
  expect(welcomeCat(p)).toBe(false);
  p.wondersDone.push('bones');
  expect(catCollection(p)).toBeUndefined();
  expect(equipCat(p, 'ginger')).toBe(false);
  expect(welcomeCat(p)).toBe(true);
  expect(catCollection(p)?.goals.filter(g => g.unlocked).map(g => g.id)).toEqual(['ginger']);
  expect(equipCat(p, 'fold')).toBe(false);
  p.runs++;
  expect(unlockedCat(p)).toBe('siamese');
  expect(equipCat(p, 'siamese')).toBe(true);
  expect(welcomeCat(p)).toBe(false);
  expect(p.cat?.since).toBe(420);
});

it('해금과 착용은 세이브에 귀속되고 잘못된 스킨만 기본값으로 되돌린다', () => {
  const p = newProgress(), kv = temporaryStorage();
  p.wondersDone.push('bones');
  welcomeCat(p);
  p.runs = 8;
  expect(unlockedCat(p)).toBe('russianBlue');
  expect(equipCat(p, 'russianBlue')).toBe(true);
  expect(equipCat(p, 'britishGolden')).toBe(false);
  p.runs = 10;
  expect(unlockedCat(p)).toBe('britishGolden');
  expect(equipCat(p, 'britishGolden')).toBe(true);
  saveProgress(kv, p);
  const back = loadProgress(kv, GAME_DATA);
  expect(catCollection(back)).toEqual(catCollection(p));
  expect(readCat({ since: 0, skin: 'bengal' }, 8)?.skin).toBe('ginger');
  expect(readCat({ since: 0, skin: 'constructor' }, 100)?.skin).toBe('ginger');
  expect(readCat({ since: -2 }, 8)).toBeUndefined();
  expect(readCat({ since: 9 }, 8)).toBeUndefined();
  back.runs = 25;
  expect(catCollection(back)?.goals.filter(g => g.unlocked)).toHaveLength(10);
  resetProgress(kv);
  expect(loadProgress(kv, GAME_DATA).cat).toBeUndefined();
});

it('이전에 착용한 청회색 브리티시숏헤어는 같은 해금 조건의 러시안블루로 이어진다', () => {
  const old = { since: 50, skin: 'british' };
  expect(readCat(old, 57)?.skin).toBe('ginger');
  expect(readCat(old, 58)).toEqual({ since: 50, skin: 'russianBlue' });
  expect(readCat(old, 80)?.skin).toBe('russianBlue');
});
