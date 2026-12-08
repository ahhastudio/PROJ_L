import { chargeMult, laneXAt } from './aim';
import { SAVE_CAP } from './stats';
import type { Balance, Launch, Monster, PartyStats, Projectile, SimEvent } from './types';

export function createProjectile(
  id: number, cls: 'sword' | 'archer' | 'mage', launch: Launch,
  stats: PartyStats, b: Balance, startD: number,
): Projectile {
  return {
    id, cls, d: startD, x: 0,
    laneX: launch.aimX * b.roadHalf,
    power: stats[cls].power * chargeMult(launch.chargeRatio, b),
    pierceLeft: cls === 'mage' ? stats.mage.pierce : 0,
    skipUntilD: 0,
    alive: true,
  };
}

function sanctuaryFactor(p: Projectile, m: Monster, stats: PartyStats): number {
  if (!stats.active.includes('priest') || m.d > stats.priest.reach) return 1;
  if (p.cls === 'sword') return 1 - Math.min(SAVE_CAP, stats.priest.powerSave + stats.combo.holyBlade);
  return 1 - stats.priest.powerSave;
}

function endProjectile(p: Projectile, out: SimEvent[]): void {
  p.alive = false;
  out.push({ type: 'projEnd', projId: p.id, d: p.d, x: p.x });
}

/** 검기·화살을 dt초 전진시키며 닿는 몬스터에 힘을 쓴다. 몬스터와 기술을 직접 바꾼다. */
export function stepProjectile(
  p: Projectile, monsters: Monster[], stats: PartyStats, b: Balance,
  dt: number, slack: number, out: SimEvent[],
): void {
  if (!p.alive) return;
  if (p.cls === 'mage') throw new Error('not implemented');

  const d0 = p.d;
  const d1 = d0 + stats.flightSpeed * dt;
  const halfWidth = stats[p.cls].halfWidth;
  const classFactor = p.cls === 'archer' ? 1 - stats.archer.pierceKeep : 1;

  const targets = monsters
    .filter((m) => {
      if (!m.alive || !(m.d > d0 - slack && m.d <= d1)) return false;
      const x = laneXAt(m.d, p.laneX, b);
      return m.blocksRoad || Math.abs(m.x - x) <= halfWidth + m.radius;
    })
    .sort((a, c) => a.d - c.d);

  for (const m of targets) {
    const mult = m.burned ? 1 + stats.combo.shatter : 1;
    const hpBefore = m.hp;
    const damage = Math.min(p.power * mult, hpBefore);
    m.hp = hpBefore - damage;
    p.power -= (damage / mult) * classFactor * sanctuaryFactor(p, m, stats);
    p.d = m.d;
    p.x = laneXAt(m.d, p.laneX, b);
    out.push({ type: 'hit', projId: p.id, monsterId: m.id, damage });
    if (m.hp <= 0) {
      m.hp = 0;
      m.alive = false;
      out.push({ type: 'kill', monsterId: m.id, gold: m.gold * stats.goldMult, by: p.cls });
    } else {
      endProjectile(p, out);
      return;
    }
    if (p.power <= 0) {
      p.power = 0;
      endProjectile(p, out);
      return;
    }
  }

  p.d = d1;
  p.x = laneXAt(d1, p.laneX, b);
  if (d1 >= b.roadLength) endProjectile(p, out);
}
