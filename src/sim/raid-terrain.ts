import { toWorld, sectorAt } from './field';
import { FloodGrid, pickRaidMap } from './flood';
import { Rng } from './rng';
import type { FoeId, GameData } from './types';

export interface RaidObstacle {
  x: number; y: number; r: number;
  structure?: 'tower' | 'wall';
}

/** 서로 맞닿은 성벽과 빙하는 하나의 긴 장애물이다. 양 끝은 반원이다. */
export interface Barrier extends RaidObstacle {
  dx: number;
  dy: number;
  length: number;
}

export interface RaidTerrain {
  flood?: FloodGrid;
  theme: 'default' | 'snow' | 'autumn' | 'kingdom';
  seed: number;
  bearing: number;
  /** 화면에 그릴 개별 나무·탑·얼음 */
  obstacles: readonly RaidObstacle[];
  /** 지상 무리가 부딪히는 외곽 */
  barriers: readonly Barrier[];
}

export function raidTerrain(data: GameData, bearing: number, streams: readonly number[], seed: number, flood = false, foe: FoeId | null = null, mapId?: string): RaidTerrain {
  const region = sectorAt(bearing, data).theme;
  const theme = region === 'autumn' || region === 'kingdom' || region === 'snow' ? region : 'default';
  const rng = new Rng(seed ^ 0x458cd921);
  const obstacles: RaidObstacle[] = [], barriers: Barrier[] = [];
  if (flood) {
    const fixed = data.raidMaps.find(m => m.id === mapId);
    const pick = fixed ? { map: fixed, mirror: false } : pickRaidMap(data, bearing, foe, seed);
    const grid = new FloodGrid(pick.map, bearing, pick.mirror, data.balance.yardRadius);
    return { theme: pick.map.theme, seed, bearing, obstacles, barriers, flood: grid };
  }
  const mirror = rng.next() < .5 ? -1 : 1;
  const shift = rng.range(-4, 4);

  // 배치에만 쓰는 좌표. d는 집에서 습격 쪽, x는 화면 오른쪽이다.
  const place = (x: number, d: number, r: number, count = 1, angle = 0) => {
    const step = 2 * r + .4;
    const length = (count - 1) * step;
    const dx = Math.cos(angle), dd = Math.sin(angle);
    const row: RaidObstacle[] = [];
    for (let i = 0; i < count; i++) {
      const offset = i * step - length / 2;
      const { wx, wy } = toWorld(d + dd * offset, x + dx * offset, 0, 0, bearing);
      const dist = Math.hypot(wx, wy);
      if (dist - r < 47 || dist + r > data.balance.raid.startMin - 5) return;
      // 서로 다른 장애물 사이에는 가장 큰 지상 몬스터도 지나갈 공간을 둔다.
      if (obstacles.some(k => Math.hypot(k.x - wx, k.y - wy) < r + k.r + 2.6)) return;
      const structure = theme === 'kingdom' ? (i === 0 || i === count - 1 ? 'tower' : 'wall') : undefined;
      row.push({ x: wx, y: wy, r, structure });
    }
    obstacles.push(...row);
    const axis = toWorld(dd, dx, 0, 0, bearing);
    barriers.push({ ...row[0], dx: axis.wx, dy: axis.wy, length });
  };

  const grove = (x: number, d: number, width: number, depth: number, n: number) => {
    for (let i = 0; i < n; i++) {
      place(x + rng.range(-width, width), d + rng.range(-depth, depth), rng.range(2.4, 4.7));
    }
  };
  if (theme === 'default') {
    // 솔숲은 듬성듬성 선 나무들 사이로 작은 무리가 수시로 갈라졌다 만난다.
    grove(0, 68 + shift, 48, 17, 60);
    for (const side of [-1, 1]) grove(side * 53, 55 + shift, 16, 16, 18);
  } else if (theme === 'autumn') {
    // 한쪽이 탁 트인 단풍숲. 반대편에는 숲 두 덩이가 엇갈려 솟는다.
    place(mirror * 10, 73 + shift, 4.4, 4, mirror * .31);
    place(-mirror * 18, 55 + shift, 4.1, 3, -mirror * .2);
    grove(mirror * 31, 68, 22, 18, 32);
    grove(-mirror * 48, 57, 14, 13, 16);
  } else if (theme === 'kingdom') {
    const gates = streams.length === 5 ? 5 : 3;
    const step = gates === 5 ? 24 : rng.next() < .5 ? 32 : 40;
    for (let i = 0; i <= gates; i++) {
      const x = (i - gates / 2) * step;
      place(x, 62 + shift, 3.8, step / 8 - 1);
    }
    for (const side of [-1, 1]) place(side * (gates * step / 2), 44 + shift, 3.8, 2);
  } else {
    // 빙하 정면을 막아 부딪힌 무리가 양 끝으로 흘러간다.
    place(0, 61 + shift, 7.4, 3, mirror * rng.range(.04, .19));
    for (const side of [-1, 1]) {
      place(side * 34, 79 + shift, 5, 2, side * .65);
      place(side * 53, 53 + shift, 5.2, 3, side * .91);
      place(side * 60, 77, 4.6);
    }
  }
  obstacles.sort((a, b) => (Math.hypot(a.x, a.y) - a.r) - (Math.hypot(b.x, b.y) - b.r));
  return { theme, seed, bearing, obstacles, barriers };
}

/** 발사선과 지상 장애물(원 또는 양 끝이 둥근 벽)의 첫 교점. 빠른 탄도 한 틱 사이에 통과하지 않는다. */
export function barrierDistance(barriers: readonly Barrier[], ox: number, oy: number, bearing: number): number {
  const vx = Math.sin(bearing), vy = Math.cos(bearing);
  let first = Infinity;
  for (const b of barriers) {
    const x = ox - b.x, y = oy - b.y;
    const along = x * b.dx + y * b.dy, side = x * b.dy - y * b.dx;
    if (Math.abs(side) <= b.r && along >= 0 && along <= b.length) return 0;
    // 긴 변의 진입점이 양 끝 사이에 있는지 검사한다.
    const across = vx * b.dy - vy * b.dx;
    if (b.length && Math.abs(across) > 1e-9) {
      const t = (-Math.sign(across) * b.r - side) / across;
      const u = along + t * (vx * b.dx + vy * b.dy);
      if (t >= 0 && t < first && u >= 0 && u <= b.length) first = t;
    }
    for (let i = 0; i <= (b.length ? 1 : 0); i++) {
      const dx = b.dx * b.length * i - x, dy = b.dy * b.length * i - y;
      const d = dx * vx + dy * vy, lateral = dx * vy - dy * vx;
      const square = b.r * b.r - lateral * lateral;
      if (square < 0) continue;
      const half = Math.sqrt(square);
      if (d + half >= 0) first = Math.min(first, Math.max(0, d - half));
    }
  }
  return first;
}
