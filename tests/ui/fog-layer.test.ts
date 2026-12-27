import { describe, it, expect } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { FOG_RING, Fog, loadFog } from '../../src/sim/fog';
import { fogRuns } from '../../src/ui/fog-layer';

const MAX = GAME_DATA.balance.roadLength;

describe('안개 그리기 구간', () => {
  it('아무것도 안 밝힌 고리는 한 바퀴 전체가 안개', () => {
    expect(fogRuns(new Fog(MAX), 30)).toEqual([[0, 359]]);
  });

  it('밝힌 칸은 구간에서 빠진다(정북을 감싸도 끊기지 않는다)', () => {
    const f = new Fog(MAX);
    const r = 30.5 * FOG_RING, a = 0.5 * Math.PI / 180;   // 0번 칸 한가운데
    f.revealDisk(r * Math.sin(a), r * Math.cos(a), 10);
    expect(fogRuns(f, 30)).toEqual([[1, 359]]);
    const g = new Fog(MAX);
    g.revealDisk(1000 * Math.sin(Math.PI / 2), 0, 10);   // 정동(90°) 근처
    const runs = fogRuns(g, 10);
    expect(runs.length).toBe(1);
    expect(runs[0][0]).toBeGreaterThan(90);
    expect((runs[0][1] + 360) % 360).toBeLessThan(90);
  });

  it('집 바로 둘레에는 안개가 없고, 그 너머는 앞길만 열려 있다', () => {
    const fog = loadFog('', GAME_DATA);
    expect(fogRuns(fog, 0)).toEqual([]);
    expect(fogRuns(fog, 1).length).toBeGreaterThan(0);
    expect(fog.seen(0, 250)).toBe(true);
    expect(fog.seen(250, 0)).toBe(false);
  });
});
