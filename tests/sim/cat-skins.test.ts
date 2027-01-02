import { expect, it } from 'vitest';
import { catCollection, catRan, catVisited, equipCat, newCat, readCat, welcomeCat } from '../../src/sim/cat-skins';
import { CatRunner } from '../../src/sim/cat-dash';
import { newProgress } from '../../src/sim/progress';
import { GAME_DATA as data } from '../../src/sim/data';
import { loadProgress, resetProgress, saveProgress, temporaryStorage } from '../../src/save/save';
import type { Progress } from '../../src/sim/types';

const open = (p: Progress) => catCollection(p)?.goals.filter(g => g.unlocked).map(g => g.id);
const home = () => { const p = newProgress(); p.wondersDone.push('bones'); welcomeCat(p); return p; };

it('마중을 마쳐야 치즈태비가 열리고, 영웅이 아무리 쏘아도 다른 털옷은 열리지 않는다', () => {
  const p = newProgress();
  p.runs = 420;
  p.landmarkEvents = { bones: 'seen' };
  expect(welcomeCat(p)).toBe(false);
  p.wondersDone.push('bones');
  expect(catCollection(p)).toBeUndefined();
  expect(equipCat(p, 'ginger')).toBe(false);
  expect(catRan(p, 5000, 5000)).toEqual([]);
  expect(welcomeCat(p)).toBe(true);
  p.runs += 100;
  expect(open(p)).toEqual(['ginger']);
  expect(equipCat(p, 'siamese')).toBe(false);
  expect(welcomeCat(p)).toBe(false);
});

it('달린 거리와 쓰러뜨린 수로 열리고, 막 열린 털옷만 한 번 알린다', () => {
  const p = home();
  expect(catRan(p, 999.5, 0)).toEqual([]);
  expect(catRan(p, 1, 4999)).toEqual(['siamese']);
  expect(catRan(p, 0, 1)).toEqual(['fold']);
  expect(equipCat(p, 'fold')).toBe(true);
  expect(catRan(p, 20000, 45000)).toEqual(['russianBlue', 'snow']);
  expect(catRan(p, 20000, 45000)).toEqual([]);
  expect(catCollection(p)?.goals.find(g => g.id === 'snow')).toMatchObject({ value: 50000, target: 50000 });
});

it('찾아가는 털옷은 달리기가 멈춘 자리에서도 열리고, 다섯 곳을 모두 가면 다 열린다', () => {
  const p = home(), ox = 0, oy = 11.5;
  expect(catVisited(p, 0, 0, data)).toEqual([]);
  const places = [...['dwarf', 'dragon', 'tree'].map(id => data.wonders.find(w => w.id === id)!), { x: 0, y: -data.zones.humanCastleAt }, { x: 0, y: data.zones.demonLordAt }];
  const won = places.map(({ x, y }) => {
    const run = new CatRunner({ d: 0, x: 0, reach: 12000 }, { ox, oy, bearing: Math.atan2(x - ox, y - oy) }, data);
    while (!run.done) run.step(1 / 60, 0);
    return catVisited(p, run.at.wx, run.at.wy, data);
  });
  expect(won).toEqual([['american'], ['britishGolden'], ['calico'], ['tuxedo'], ['bengal']]);
  catRan(p, 20000, 50000);
  expect(open(p)).toHaveLength(10);
});

it('한 일과 착용은 세이브에 남고 새 게임에서는 사라진다', () => {
  const p = home(), kv = temporaryStorage();
  catRan(p, 1234.5, 5000);
  catVisited(p, 0, data.zones.demonLordAt, data);
  equipCat(p, 'bengal');
  saveProgress(kv, p);
  const back = loadProgress(kv, data);
  expect(back.cat).toEqual(p.cat);
  expect(catCollection(back)).toEqual(catCollection(p));
  resetProgress(kv);
  expect(loadProgress(kv, data).cat).toBeUndefined();
});

it('예전 저장에서 발사 수로 이미 얻은 털옷은 그대로 쓰고, 나머지는 새 목표로 연다', () => {
  const p = newProgress();
  p.runs = 58;
  p.cat = readCat({ since: 50, skin: 'british' }, 58);
  expect(p.cat?.skin).toBe('russianBlue');
  expect(open(p)).toEqual(['ginger', 'siamese', 'fold', 'american', 'russianBlue']);
  p.runs = 500;
  const again = readCat(JSON.parse(JSON.stringify(p.cat)), 500);
  expect(again).toEqual(p.cat);
  expect(equipCat(p, 'bengal')).toBe(false);
});

it('망가진 고양이 저장은 고친다', () => {
  expect(readCat({ since: 0, skin: 'bengal' }, 8)?.skin).toBe('ginger');
  expect(readCat({ since: 0, skin: 'constructor' }, 100)?.skin).toBe('ginger');
  expect(readCat({ since: -2 }, 8)).toBeUndefined();
  expect(readCat({ since: 9 }, 8)).toBeUndefined();
  expect(readCat({ since: 3, skin: 'snow', ran: -5, kills: 'x', seen: ['moon', 'tree', 'tree'] }, 8)).toEqual({ ...newCat(3), seen: ['tree'] });
});
