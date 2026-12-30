// 마당의 마물이 겪는 일: 밀려나고, 불타고, 소파를 돌아간다.
import { killMonster } from './projectiles';
import { SCORCH_CAPACITY } from './raid';
import type { Monster, PartyStats, SimEvent } from './types';
import type { Guest } from './yard-visitors';

/** 마물 하나에 붙은 것: 밀려나는 방위와 남은 거리(m), 타는 불의 초당 피해와 남은 초, 땅에서 몇 다리 건너온 불인가 */
export interface Woes { pushTo: number; pushLeft: number; burnDps: number; burnLeft: number; burnStep: number }
export const noWoes = (): Woes => ({ pushTo: 0, pushLeft: 0, burnDps: 0, burnLeft: 0, burnStep: 0 });

const PUSH_SPEED = 16;
/** 맞은 자리에서 뒤로 밀어낸다. 집을 에워싼 마물과 업고 업힌 몸은 그대로 버틴다. */
export function shove(guests: readonly Guest[], hit: Monster, fromX: number, fromY: number, metres: number): boolean {
  const g = guests.find((g) => g.monster === hit || (hit.worldId !== undefined && g.monster.worldId === hit.worldId));
  if (!g || !g.monster.alive || g.seat >= 0 || g.mount || g.mountBody || g.pose === 'startle' || g.pose === 'flee') return false;
  // 겹쳐 맞아도 한 번에 밀리는 거리는 늘지 않는다
  g.pushTo = Math.atan2(g.monster.wx - fromX, g.monster.wy - fromY);
  g.pushLeft = Math.max(g.pushLeft, metres);
  return true;
}
/** 밀리는 동안은 걷지도 때리지도 못한다. */
export function slides(g: Guest, dt: number, settle: (g: Guest) => void): boolean {
  if (g.pushLeft <= 0) return false;
  const step = Math.min(g.pushLeft, PUSH_SPEED * dt);
  g.pushLeft = g.pushLeft - step < 1e-6 ? 0 : g.pushLeft - step;
  g.monster.wx += Math.sin(g.pushTo) * step;
  g.monster.wy += Math.cos(g.pushTo) * step;
  settle(g);
  g.pose = 'wait';
  return true;
}

export interface FirePatch { x: number; y: number; radius: number; dps: number; left: number }
/** 들불이 옮겨 가는 다리 수. 마당은 마물이 끊임없이 채워져, 막지 않으면 불이 꺼지지 않는다 */
const WILDFIRE_STEPS = 3, BURN_SECONDS = 2;

export class YardFires {
  readonly patches: FirePatch[] = [];
  private sparks: { x: number; y: number; dps: number; step: number }[] = [];
  private burning = false;

  add(x: number, y: number, radius: number, dps: number, left: number): void {
    if (this.patches.length >= SCORCH_CAPACITY) this.patches.shift();
    this.patches.push({ x, y, radius, dps, left });
  }

  /** 2초 동안 태운다. 이미 더 센 불이 타고 있으면 그것을 둔다 */
  private ignite(g: Guest, dps: number, step = 0): void {
    const on = g.burnLeft > 0;
    g.burnDps = on ? Math.max(g.burnDps, dps) : dps;
    g.burnStep = on ? Math.min(g.burnStep, step) : step;
    g.burnLeft = BURN_SECONDS;
  }

  /** 불타는 땅이 안의 마물에게 옮겨붙고, 타는 마물이 쓰러지면 들불이 번진다. */
  step(dt: number, guests: readonly Guest[], s: PartyStats, out: SimEvent[]): void {
    const reach = s.mage.raidWildfire ?? 0;
    if (this.burning || this.patches.length) for (const g of guests) {
      if (g.monster.alive) continue;
      // 불에 타다가 쓰러졌다: 다음 걸음에 한 번 번진다
      if (g.burnLeft > 0 && reach > 0 && g.burnStep < WILDFIRE_STEPS) this.sparks.push({ x: g.monster.wx, y: g.monster.wy, dps: g.burnDps, step: g.burnStep + 1 });
      g.burnLeft = 0;
    }
    if (!this.patches.length && !this.sparks.length && !this.burning) return;
    this.burning = false;
    for (const g of guests) {
      const m = g.monster;
      if (!m.alive) continue;
      for (const q of this.patches) if ((m.wx - q.x) ** 2 + (m.wy - q.y) ** 2 <= q.radius ** 2) this.ignite(g, q.dps);
      for (const q of this.sparks) if ((m.wx - q.x) ** 2 + (m.wy - q.y) ** 2 <= reach ** 2) this.ignite(g, q.dps, q.step);
      if (g.burnLeft <= 0) continue;
      this.burning = true;
      m.hp -= g.burnDps * Math.min(dt, g.burnLeft) * (m.vulnerable ?? 1);
      if (m.hp <= 0) { killMonster(m, 'mage', s, out); continue; }      // 불은 다음 걸음에 번진 뒤 꺼진다
      g.burnLeft = Math.max(0, g.burnLeft - dt);
    }
    this.sparks = [];
    for (let i = this.patches.length - 1; i >= 0; i--) if ((this.patches[i].left -= dt) <= 1e-6) this.patches.splice(i, 1);
  }
}

/** 소파가 가로누운 자리: 가운데, 늘어선 방위, 길이의 절반 */
export interface SofaLine { x: number; y: number; along: number; half: number }
const SOFA_ROUND = .9;

/** 소파를 둥근 장애물 여럿으로 바꾼다 */
export function sofaBlocks(sofas: readonly SofaLine[]): { wx: number; wy: number; radius: number }[] {
  return sofas.flatMap((s) => {
    const n = Math.max(2, Math.ceil(2 * s.half / 1.4));
    return Array.from({ length: n }, (_, i) => {
      const t = -s.half + SOFA_ROUND * .5 + (2 * s.half - SOFA_ROUND) * i / (n - 1);
      return { wx: s.x + Math.sin(s.along) * t, wy: s.y + Math.cos(s.along) * t, radius: SOFA_ROUND };
    });
  });
}

/** 걸어오는 길에 소파가 있으면 가까운 끝으로 비켜 지나간다. 자리 계산은 그대로 두고 선 곳만 옮긴다. */
export function around(m: Monster, sofas: readonly SofaLine[]): void {
  const front = 4.5, body = .75;
  for (const s of sofas) {
    const ux = Math.sin(s.along), uy = Math.cos(s.along), dx = m.wx - s.x, dy = m.wy - s.y, along = dx * ux + dy * uy, across = Math.abs(dx * uy - dy * ux);
    const edge = s.half + body, span = edge + 4, a = Math.abs(along);
    if (across >= front || a >= span) continue;
    const t = Math.max(0, Math.min(1, (front - across) / (front - SOFA_ROUND - body))), k = t * t * (3 - 2 * t);
    // 가운데를 벌려 양 끝으로 모은다. 바깥으로 갈수록 덜 밀려 이웃과 겹치지 않는다
    const move = (edge + a * (span - edge) / span - a) * k * (along >= 0 ? 1 : -1);
    m.wx += ux * move;
    m.wy += uy * move;
  }
}
