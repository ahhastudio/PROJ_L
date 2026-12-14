import { expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { newRegions } from '../../src/game-view';

it('지역 경계를 처음 통과한 기록만 보여주고, 한 발로 넘은 모든 지역을 순서대로 표시한다', () => {
  expect(newRegions(0, 199, GAME_DATA)).toEqual([]);
  expect(newRegions(199, 200, GAME_DATA)).toEqual(['Meadow']);
  expect(newRegions(200, 200, GAME_DATA)).toEqual([]);
  expect(newRegions(200, 8000, GAME_DATA)).toEqual(['Forest', 'Wasteland', 'Demon Castle']);
  expect(newRegions(8000, 8100, GAME_DATA)).toEqual([]);
});
