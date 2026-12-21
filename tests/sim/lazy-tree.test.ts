import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../../src/sim/data';
import { YardVisitors } from '../../src/sim/yard-visitors';

describe('잠결 조준(마당 손님 무리 찾기)', () => {
  it('조준선에 무리가 있으면 그대로 쏘고, 빈 곳을 겨누면 가장 큰 무리 쪽으로 돌린다', () => {
    const v = new YardVisitors(data);
    // 새 게임은 집 앞이 비어 있으니 손님이 모일 때까지 기다린다
    for (let i = 0; i < 1800; i++) v.step(.05, 0, 11.5, 0, false, false);
    expect(v.aimFor(0, 11.5, 0)).toBeUndefined();
    const turned = v.aimFor(0, 11.5, Math.PI * .9);
    expect(turned).toBeDefined();
    // 돌린 방향에는 맞을 무리가 있다.
    expect(v.aimFor(0, 11.5, turned!)).toBeUndefined();
  });
});
