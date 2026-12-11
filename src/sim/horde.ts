import type { Monster } from './types';

export interface Rock { x: number; y: number; r: number; }

/** 밀도 격자의 칸 크기(m)와 덮는 반지름(m). */
const CELL = 2.5;
const HALF = 260;
const SIDE = Math.ceil((HALF * 2) / CELL);
/** 이보다 빽빽하면 앞이 막힌다(한 칸의 마릿수) */
const CROWD = 4;
/** 옆으로 번지는 빠르기: 양옆 칸의 마릿수 차 하나마다(m/s)와 상한 */
const SPREAD = 0.5;
const SPREAD_MAX = 2.5;
/** 물결이 좌우로 일렁이는 빠르기(m/s) */
const SWAY = 0.7;
/** 밀려난 속도가 가라앉는 비율(1/s) */
const DAMP = 3.5;
/** 바위 겉을 따라 미끄러지는 빠르기(걷는 빠르기의 배) */
const SLIDE = 1.3;

/** 대물량 무리의 움직임: 집으로 흘러오되 빽빽하면 막히고 빈 쪽으로 번진다. 난수 없이 정해진다. */
export class Horde {
  private readonly cells = new Uint16Array(SIDE * SIDE);
  private readonly vx: Float64Array;
  private readonly vy: Float64Array;
  /** 바위에 막힌 놈이 가려는 길목의 번호(아직 없으면 -1) */
  private readonly goal: Int8Array;

  constructor(private readonly monsters: readonly Monster[], private readonly rocks: readonly Rock[],
    /** 길목들의 방위(라디안) */
    private readonly gaps: readonly number[]) {
    this.vx = new Float64Array(monsters.length);
    this.vy = new Float64Array(monsters.length);
    this.goal = new Int8Array(monsters.length).fill(-1);
  }

  /** 그 자리 칸의 마릿수(마지막 step 기준). */
  density(x: number, y: number): number {
    const i = this.cellOf(x, y);
    return i < 0 ? 0 : this.cells[i];
  }

  /** (x, y)에서 터졌다: radius 안의 무리를 바깥으로 민다. */
  knock(x: number, y: number, radius: number, speed: number): void {
    for (const m of this.monsters) {
      if (!m.alive) continue;
      if (m.boss) continue;
      const dx = m.wx - x, dy = m.wy - y, d = Math.hypot(dx, dy);
      if (d >= radius * 1.4) continue;
      const k = (speed * (1 - d / (radius * 1.4))) / Math.max(d, 0.01);
      this.vx[m.id] += dx * k;
      this.vy[m.id] += dy * k;
    }
  }

  /** speedOf: 그 몬스터의 걷는 빠르기(m/s). */
  step(dt: number, time: number, speedOf: (m: Monster) => number): void {
    const cells = this.cells.fill(0);
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const i = this.cellOf(m.wx, m.wy);
      if (i >= 0) cells[i]++;
    }
    const fade = Math.exp(-DAMP * dt);
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const dist = Math.max(0.01, Math.hypot(m.wx, m.wy));
      const ux = -m.wx / dist, uy = -m.wy / dist;        // 집 쪽
      const rx = uy, ry = -ux;                           // 그 오른쪽
      if (m.boss) {
        const k = speedOf(m) * dt;       // 하늘을 난다: 막히지도 밀리지도 않는다
        m.wx += ux * k;
        m.wy += uy * k;
        continue;
      }
      const ahead = this.density(m.wx + ux * CELL, m.wy + uy * CELL);
      const jam = ahead <= CROWD ? 1 : Math.max(0.35, CROWD / ahead);
      const right = this.density(m.wx + rx * CELL, m.wy + ry * CELL);
      const left = this.density(m.wx - rx * CELL, m.wy - ry * CELL);
      // 같은 칸에 몰렸으면 번호에 따라 좌우로 갈라진다
      const own = Math.max(0, this.density(m.wx, m.wy) - CROWD) * (m.id % 2 === 0 ? 1 : -1) * 0.4;
      const push = Math.max(-SPREAD_MAX, Math.min(SPREAD_MAX, (left - right + own) * SPREAD));
      const side = push + Math.sin(time * 0.9 + dist * 0.07 + m.id * 0.002) * SWAY;
      const speed = speedOf(m);
      const walk = speed * jam;
      const px = m.wx, py = m.wy;
      m.wx += (ux * walk + rx * side + this.vx[m.id]) * dt;
      m.wy += (uy * walk + ry * side + this.vy[m.id]) * dt;
      this.vx[m.id] *= fade;
      this.vy[m.id] *= fade;
      for (const k of this.rocks) {
        if (Math.hypot(m.wx - k.x, m.wy - k.y) >= k.r) continue;
        // 부딪히면 이번 걸음과 떠밀림은 버린다(빽빽한 틈에서 서로 밀어 갇히지 않게)
        const dx = px - k.x, dy = py - k.y, d = Math.hypot(dx, dy);
        // 바위 겉으로 밀어내고, 겉을 따라 가까운 길목 쪽으로 미끄러진다(바위 사이 틈에서도 한 방향이라 끼지 않는다)
        const sgn = this.gapSide(m);
        const nx = d > 0.01 ? dx / d : rx, ny = d > 0.01 ? dy / d : ry;
        // 앞면에서 길목 쪽, 이어서 집 쪽으로: 도는 방향이 하나라 왔다 갔다 하지 않는다
        const along = sgn;
        m.wx = k.x + nx * Math.max(d, k.r) - ny * along * speed * SLIDE * dt;
        m.wy = k.y + ny * Math.max(d, k.r) + nx * along * speed * SLIDE * dt;
        break;
      }
    }
  }

  /** 가려는 길목이 (집을 볼 때) 오른쪽이면 1, 왼쪽이면 -1. 처음 부딪혔을 때 가까운 길목으로 정하고 바꾸지 않는다(두 길목 사이에서 망설이지 않게). */
  private gapSide(m: Monster): number {
    const off = (g: number): number => g - Math.atan2(m.wx, m.wy);
    if (this.goal[m.id] < 0) {
      let best = -Infinity;
      this.gaps.forEach((g, i) => { if (Math.cos(off(g)) > best) { best = Math.cos(off(g)); this.goal[m.id] = i; } });
    }
    return Math.sin(off(this.gaps[this.goal[m.id]])) > 0 ? -1 : 1;
  }

  private cellOf(x: number, y: number): number {
    const cx = Math.floor((x + HALF) / CELL), cy = Math.floor((y + HALF) / CELL);
    return cx < 0 || cy < 0 || cx >= SIDE || cy >= SIDE ? -1 : cy * SIDE + cx;
  }
}
