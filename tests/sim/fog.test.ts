import { describe, it, expect } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import { FOG_RING, Fog, loadFog } from '../../src/sim/fog';

const MAX = GAME_DATA.balance.roadLength;
const at = (deg: number, r: number) => ({ x: r * Math.sin(deg * Math.PI / 180), y: r * Math.cos(deg * Math.PI / 180) });

describe('지도 안개', () => {
  it('처음에는 앞마당과 인간 왕국만 보인다', () => {
    const f = loadFog('', GAME_DATA);
    expect(f.seen(0, 150)).toBe(true);
    expect(f.seen(0, 1000)).toBe(false);
    expect(f.seen(0, -5000)).toBe(true);
    expect(f.seen(-3000, 0)).toBe(false);
  });

  it('원을 밝히면 그 자리만 보인다', () => {
    const f = new Fog(MAX);
    expect(f.revealDisk(0, 3000, 40)).toBe(true);
    expect(f.seen(0, 3000)).toBe(true);
    expect(f.seen(500, 3000)).toBe(false);
    expect(f.revealDisk(0, 3000, 40)).toBe(false);
  });

  it('정북을 사이에 둔 칸이 함께 밝혀진다', () => {
    const f = new Fog(MAX);
    const p = at(359.9, 2000);
    f.revealDisk(p.x, p.y, 60);
    const ring = Math.floor(2000 / FOG_RING);
    expect(f.cell(ring, 359)).toBe(true);
    expect(f.cell(ring, 0)).toBe(true);
  });

  it('한 프레임에 멀리 날아도 지나간 길이 끊기지 않는다', () => {
    const f = new Fog(MAX);
    f.revealSegment(0, 300, 0, 3300, 40);
    for (let ring = 3; ring <= 32; ring++) expect(f.cell(ring, 0)).toBe(true);
  });

  it('지도 끝 너머를 물어도 깨지지 않는다', () => {
    const f = new Fog(MAX);
    expect(() => f.seen(0, 20000)).not.toThrow();
    expect(() => f.revealDisk(0, 20000, 40)).not.toThrow();
  });

  it('끝없는 좌표로 길을 밝혀도 멈추지 않는다', () => {
    const f = new Fog(MAX);
    expect(f.revealSegment(0, 0, 0, Infinity, 40)).toBe(false);
    expect(() => f.revealSegment(0, 0, 1e12, 1e12, 40)).not.toThrow();
  });

  it('글자로 바꿨다가 되돌려도 같다', () => {
    const f = new Fog(MAX);
    f.revealSegment(0, 300, 2000, 6000, 40);
    const g = Fog.decode(f.encode(), MAX)!;
    expect(g).not.toBeNull();
    for (let ring = 0; ring < f.rings; ring++) for (let bin = 0; bin < 360; bin++) expect(g.cell(ring, bin)).toBe(f.cell(ring, bin));
  });

  it('망가진 글자는 기본 안개로 읽는다', () => {
    expect(Fog.decode('garbage', MAX)).toBeNull();
    expect(loadFog('garbage', GAME_DATA).encode()).toBe(loadFog('', GAME_DATA).encode());
  });
});
