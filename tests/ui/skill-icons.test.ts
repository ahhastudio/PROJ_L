import { expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { skillArt, unionArt } from '../../src/ui/skill-icons';

it('모든 노드에 고유한 도안이 있고(둘로 나눈 뒷부분 id_ii는 앞부분 그림) 합동기 표식과 연결된다', () => {
  const ids = GAME_DATA.nodes.map(n => n.id).filter(id => !id.endsWith('_ii'));
  for (const n of GAME_DATA.nodes) if (n.id.endsWith('_ii')) expect(skillArt[n.id.slice(0, -3)], n.id).toBeTruthy();
  expect(Object.keys(skillArt).sort()).toEqual(ids.sort());
  expect(new Set(Object.values(skillArt)).size).toBe(ids.length);
  for (const u of GAME_DATA.unions) expect(unionArt['u_' + u.id]).toBeTruthy();
});
