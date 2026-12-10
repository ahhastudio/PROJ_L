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

/** 대물량 무리의 움직임: 집으로 흘러오되 빽빽하면 막히고 빈 쪽으로 번진다. 난수 없이 정해진다. */
export class Horde {
  private readonly cells = new Uint16Array(SIDE * SIDE);
  private readonly vx: Float64Array;
  private readonly vy: Float64Array;

  constructor(private readonly monsters: readonly Monster[], private readonly rocks: readonly Rock[]) {
    this.vx = new Float64Array(monsters.length);
    this.vy = new Float64Array(monsters.length);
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
      const ahead = this.density(m.wx + ux * CELL, m.wy + uy * CELL);
      const jam = ahead <= CROWD ? 1 : Math.max(0.35, CROWD / ahead);
      const right = this.density(m.wx + rx * CELL, m.wy + ry * CELL);
      const left = this.density(m.wx - rx * CELL, m.wy - ry * CELL);
      // 같은 칸에 몰렸으면 번호에 따라 좌우로 갈라진다
      const own = Math.max(0, this.density(m.wx, m.wy) - CROWD) * (m.id % 2 === 0 ? 1 : -1) * 0.4;
      const push = Math.max(-SPREAD_MAX, Math.min(SPREAD_MAX, (left - right + own) * SPREAD));
      const side = push + Math.sin(time * 0.9 + dist * 0.07 + m.id * 0.002) * SWAY;
      const walk = speedOf(m) * jam;
      m.wx += (ux * walk + rx * side + this.vx[m.id]) * dt;
      m.wy += (uy * walk + ry * side + this.vy[m.id]) * dt;
      this.vx[m.id] *= fade;
      this.vy[m.id] *= fade;
      for (const k of this.rocks) {
        const dx = m.wx - k.x, dy = m.wy - k.y, d = Math.hypot(dx, dy);
        if (d >= k.r) continue;
        // 바위 겉으로 밀어내고, 가운데로 온 놈은 좌우로 비켜 흐르게 한다
        const sgn = dx * rx + dy * ry >= 0 ? 1 : -1;
        const nx = d > 0.01 ? dx / d : rx, ny = d > 0.01 ? dy / d : ry;
        m.wx = k.x + nx * k.r + rx * sgn * walk * 0.6 * dt;
        m.wy = k.y + ny * k.r + ry * sgn * walk * 0.6 * dt;
      }
    }
  }

  private cellOf(x: number, y: number): number {
    const cx = Math.floor((x + HALF) / CELL), cy = Math.floor((y + HALF) / CELL);
    return cx < 0 || cy < 0 || cx >= SIDE || cy >= SIDE ? -1 : cy * SIDE + cx;
  }
}
