import type { Barrier, RaidTerrain } from './raid-terrain';
import type { Monster } from './types';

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
/** 장애물에 닿은 무리의 옆걸음 빠르기(걷는 빠르기의 배) */
const SLIDE = .87;

/** 대물량 무리의 움직임: 집으로 흘러오되 빽빽하면 막히고 빈 쪽으로 번진다. 난수 없이 정해진다. */
export class Horde {
  private readonly cells = new Uint16Array(SIDE * SIDE);
  private readonly vx: Float64Array;
  private readonly vy: Float64Array;
  private readonly obstacles: Barrier[][] = [];
  private readonly contact: (Barrier | undefined)[];
  private readonly turn: Int8Array;

  constructor(private readonly monsters: readonly Monster[], terrain: RaidTerrain) {
    this.vx = new Float64Array(monsters.length);
    this.vy = new Float64Array(monsters.length);
    this.contact = new Array(monsters.length);
    this.turn = new Int8Array(monsters.length);
    // 주변 칸에 걸친 장애물만 검사한다. 지상 몬스터의 반지름까지 포함한다.
    let radius = 0;
    for (const m of monsters) if (!m.boss) radius = Math.max(radius, m.radius);
    for (const k of terrain.barriers) {
      const pad = k.r + radius;
      const endX = k.x + k.dx * k.length, endY = k.y + k.dy * k.length;
      const lo = this.cellOf(Math.min(k.x, endX) - pad, Math.min(k.y, endY) - pad);
      const hi = this.cellOf(Math.max(k.x, endX) + pad, Math.max(k.y, endY) + pad);
      const width = (hi % SIDE) - (lo % SIDE);
      for (let start = lo; start <= hi; start += SIDE) {
        for (let i = start; i <= start + width; i++) (this.obstacles[i] ??= []).push(k);
      }
    }
  }

  /** 그 자리 칸의 마릿수(마지막 step 기준). */
  density(x: number, y: number): number {
    const i = this.cellOf(x, y);
    return i < 0 ? 0 : this.cells[i];
  }

  /** 네 칸의 밀도를 이어서 읽는다. 격자 경계에서 전원이 동시에 감속하는 줄무늬를 피한다. */
  private pressure(x: number, y: number): number {
    const u = (x + HALF) / CELL - .5, v = (y + HALF) / CELL - .5;
    const col = Math.floor(u), row = Math.floor(v);
    if (col < 0 || row < 0 || col >= SIDE - 1 || row >= SIDE - 1) return 0;
    const i = row * SIDE + col, fx = u - col, fy = v - row, n = this.cells;
    return (n[i] * (1 - fx) + n[i + 1] * fx) * (1 - fy)
      + (n[i + SIDE] * (1 - fx) + n[i + SIDE + 1] * fx) * fy;
  }

  /** (x, y) 둘레의 무리를 집 반대쪽으로 밀어낸다(물건이 터질 때). 가까울수록 세게. */
  shove(x: number, y: number, radius: number, speed: number, blocked?: (m: Monster) => boolean): void {
    for (const m of this.monsters) {
      if (!m.alive || m.boss) continue;
      const d = Math.hypot(m.wx - x, m.wy - y);
      if (d >= radius || blocked?.(m)) continue;
      const home = Math.max(0.01, Math.hypot(m.wx, m.wy)), k = (speed * (1 - d / radius)) / home;
      this.vx[m.id] += m.wx * k;
      this.vy[m.id] += m.wy * k;
    }
  }

  /** (x, y)에서 터졌다: radius 안의 무리를 바깥으로 민다. */
  knock(x: number, y: number, radius: number, speed: number, blocked?: (m: Monster) => boolean): void {
    for (const m of this.monsters) {
      if (!m.alive) continue;
      if (m.boss) continue;
      const dx = m.wx - x, dy = m.wy - y, d = Math.hypot(dx, dy);
      if (d >= radius * 1.4 || blocked?.(m)) continue;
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
      if (!m.alive || m.frozen) continue;
      const dist = Math.max(0.01, Math.hypot(m.wx, m.wy));
      const ux = -m.wx / dist, uy = -m.wy / dist;
      if (m.boss) {
        const k = speedOf(m) * dt;       // 하늘을 난다: 막히지도 밀리지도 않는다
        m.wx += ux * k;
        m.wy += uy * k;
        continue;
      }
      const rx = uy, ry = -ux;
      const ahead = this.pressure(m.wx + ux * CELL, m.wy + uy * CELL);
      const jam = ahead <= CROWD ? 1 : Math.max(0.35, CROWD / ahead);
      const right = this.pressure(m.wx + rx * CELL, m.wy + ry * CELL);
      const left = this.pressure(m.wx - rx * CELL, m.wy - ry * CELL);
      // 같은 칸에 몰렸으면 번호에 따라 좌우로 갈라진다
      const own = Math.max(0, this.pressure(m.wx, m.wy) - CROWD) * (m.id % 2 === 0 ? 1 : -1) * 0.4;
      const push = Math.max(-SPREAD_MAX, Math.min(SPREAD_MAX, (left - right + own) * SPREAD));
      const side = push + Math.sin(time * 1.6 + dist * .08 + m.id * 2.4) * SWAY;
      const speed = speedOf(m);
      // 앞줄에 밀린 무리는 감속하면서 양옆으로 퍼진다.
      const walk = speed * jam;
      const drift = side * (.35 + .65 * jam);
      const px = m.wx, py = m.wy;
      m.wx += (ux * walk + rx * drift + this.vx[m.id]) * dt;
      m.wy += (uy * walk + ry * drift + this.vy[m.id]) * dt;
      this.vx[m.id] *= fade;
      this.vy[m.id] *= fade;
      const nearby = this.obstacles[this.cellOf(m.wx, m.wy)];
      const previous = this.contact[m.id];
      this.contact[m.id] = undefined;
      if (nearby) for (const k of nearby) {
        // 평지는 집으로 직진한다. 실제로 닿았을 때만 가장 가까운 표면을 따라 돌아간다.
        const ax = m.wx - k.x, ay = m.wy - k.y;
        const t = Math.max(0, Math.min(k.length, ax * k.dx + ay * k.dy));
        const ox = ax - t * k.dx, oy = ay - t * k.dy;
        const r = k.r + m.radius, dist2 = ox * ox + oy * oy;
        if (dist2 >= r * r) {
          // 밀려서 잠시 떨어졌다가 같은 벽에 다시 닿아도 역주행하지 않는다.
          if (k === previous && dist2 < (r + .65) ** 2) this.contact[m.id] = k;
          continue;
        }
        // 이동 전 접점에서 한 걸음만 미끄러진다. 시도했던 걸음을 한 번 더
        // 더하면 성벽을 따라가는 힘과 집으로 가는 힘이 맞서 제자리에 갇힌다.
        const foot = Math.max(0, Math.min(k.length, (px - k.x) * k.dx + (py - k.y) * k.dy));
        const dx = px - k.x - foot * k.dx, dy = py - k.y - foot * k.dy;
        const d = Math.sqrt(dx * dx + dy * dy);
        const nx = d > .001 ? dx / d : -ux, ny = d > .001 ? dy / d : -uy;
        const cross = nx * uy - ny * ux;
        if (nx * ux + ny * uy >= 0) {
          // 이미 모서리를 돌았다. 옆에서 미는 힘만 버리고 집 쪽으로 빠져나간다.
          m.wx = px + ux * walk * dt;
          m.wy = py + uy * walk * dt;
          break;
        }
        if (previous !== k) {
          // 충돌 지점에서 양쪽 끝까지의 거리와 옆의 혼잡도를 비교한다.
          // 한 장애물에 닿아 있는 동안은 돌아가는 방향을 유지한다.
          const towardEnd = nx * k.dy - ny * k.dx;
          const space = this.pressure(px + ny * CELL, py - nx * CELL) - this.pressure(px - ny * CELL, py + nx * CELL);
          const choice = cross * r + (t - k.length / 2) * towardEnd + Math.max(-2, Math.min(2, space * .45));
          this.turn[m.id] = Math.abs(choice) < .05 ? (m.id % 2 ? -1 : 1) : Math.sign(choice);
        }
        this.contact[m.id] = k;
        const slide = this.turn[m.id] * speed * SLIDE * (.6 + .4 * jam) * dt;
        m.wx = k.x + foot * k.dx + nx * r - ny * slide;
        m.wy = k.y + foot * k.dy + ny * r + nx * slide;
        break;
      }
      m.raidYaw = Math.atan2(m.wx - px, py - m.wy);
    }
  }

  private cellOf(x: number, y: number): number {
    const cx = Math.floor((x + HALF) / CELL), cy = Math.floor((y + HALF) / CELL);
    return cx < 0 || cy < 0 || cx >= SIDE || cy >= SIDE ? -1 : cy * SIDE + cx;
  }
}
