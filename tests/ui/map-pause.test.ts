import { expect, it } from 'vitest';
import { defenseReadout, type DefenseSnapshot } from '../../src/ui/world-map';

const battle: DefenseSnapshot = {
  phase: 'fight', placeLeft: 0, house: .91, fence: 0,
  nearest: { left: 120, near: 0, bearing: 2 * Math.PI - .1, distance: 88.6 },
};

it('지도에서 현재 남은 적과 가장 가까운 적의 방향·거리, 방어 상태를 보여 준다', () => {
  expect(defenseReadout(battle)).toEqual(['House 91%', 'Fence 0%', '120 left', 'N · 88m']);
  expect(defenseReadout({ ...battle, fence: null, nearest: null })).toEqual(['House 91%']);
});

it('배치 중에는 남은 배치 시간을 보여 준다', () => {
  expect(defenseReadout({ ...battle, phase: 'place', placeLeft: 7.03 })).toEqual(['Placement', '8s left']);
});
