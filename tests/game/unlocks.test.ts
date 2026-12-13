import { expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { newRegions } from '../../src/game-view';
import { previewMembers } from '../../src/ui/skill-preview';

it('지역 경계를 처음 통과한 기록만 보여주고, 한 발로 넘은 모든 지역을 순서대로 표시한다', () => {
  expect(newRegions(0, 199, GAME_DATA)).toEqual([]);
  expect(newRegions(199, 200, GAME_DATA)).toEqual(['Meadow']);
  expect(newRegions(200, 200, GAME_DATA)).toEqual([]);
  expect(newRegions(200, 8000, GAME_DATA)).toEqual(['Forest', 'Wasteland', 'Demon Castle']);
  expect(newRegions(8000, 8100, GAME_DATA)).toEqual([]);
});

it('고용과 경제 노드는 별도 공격을 만들지 않고 합동기와 직업 스킬만 시연한다', () => {
  const node = (id: string) => GAME_DATA.nodes.find(n => n.id === id)!;
  expect(previewMembers(node('archer_unlock'), null)).toEqual([]);
  expect(previewMembers(node('common_gold'), null)).toEqual([]);
  expect(previewMembers(node('sword_root'), null)).toEqual(['sword']);
  expect(previewMembers(node('combo_fire'), null)).toEqual(['archer', 'mage']);
  expect(previewMembers(node('u_archer_priest'), ['archer', 'priest'])).toEqual(['archer', 'priest']);
});
