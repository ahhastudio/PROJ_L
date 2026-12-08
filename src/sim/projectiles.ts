import { chargeMult, laneXAt } from './aim';
import { SAVE_CAP } from './stats';
import type { Balance, ClassId, Launch, Monster, PartyStats, Projectile, SimEvent } from './types';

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

function killMonster(m: Monster, by: ClassId, stats: PartyStats, out: SimEvent[]): void {
  m.hp = 0;
  m.alive = false;
  out.push({ type: 'kill', monsterId: m.id, gold: m.gold * stats.goldMult, by });
}

/** 폭발: 반경 안의 살아 있는 몬스터 전부에 피해를 주고 불태운다. 이미 불탄 몬스터는 파쇄 배율을 받는다. */
export function explodeAt(
  d: number, x: number, radius: number, damage: number, by: ClassId, projId: number,
  monsters: Monster[], stats: PartyStats, out: SimEvent[],
): void {
  out.push({ type: 'explode', projId, d, x, radius });
  const touched: Monster[] = [];
  for (const m of monsters) {
    if (!m.alive) continue;
    const reach = radius + m.radius;
    const dist = m.blocksRoad ? Math.abs(m.d - d) : Math.hypot(m.d - d, m.x - x);
    if (dist > reach) continue;
    const mult = m.burned ? 1 + stats.combo.shatter : 1;
    m.hp -= Math.min(damage * mult, m.hp);
    touched.push(m);
    if (m.hp <= 0) killMonster(m, by, stats, out);
  }
  for (const m of touched) m.burned = true;
}

/** 생츄어리: 사거리 안의 언데드를 초당 undeadDps로 태운다. */
export function burnUndead(monsters: Monster[], stats: PartyStats, dt: number, out: SimEvent[]): void {
  if (!stats.active.includes('priest')) return;
  for (const m of monsters) {
    if (!m.alive || !m.undead || m.d > stats.priest.reach) continue;
    m.hp -= Math.min(stats.priest.undeadDps * dt, m.hp);
    if (m.hp <= 0) killMonster(m, 'priest', stats, out);
  }
}

/** 파이어볼: 첫 접촉 몬스터 위치에서 폭발하고, 남은 관통이 있으면 폭발 뒤에서 계속 날아간다. */
function stepFireball(
  p: Projectile, monsters: Monster[], stats: PartyStats, b: Balance,
  d1: number, slack: number, out: SimEvent[],
): void {
  const d0 = p.d;
  const hit = monsters
    .filter((m) => {
      if (!m.alive || !(m.d > d0 - slack && m.d <= d1) || !(m.d > p.skipUntilD)) return false;
      return m.blocksRoad || Math.abs(m.x - laneXAt(m.d, p.laneX, b)) <= stats.mage.halfWidth + m.radius;
    })
    .sort((a, c) => a.d - c.d)[0];

  if (hit) {
    const x = hit.blocksRoad ? laneXAt(hit.d, p.laneX, b) : hit.x;
    const inSanctuary = stats.active.includes('priest') && hit.d <= stats.priest.reach;
    const damage = p.power * (inSanctuary ? 1 + stats.priest.powerSave : 1);
    explodeAt(hit.d, x, stats.mage.radius, damage, 'mage', p.id, monsters, stats, out);
    p.d = hit.d;
    p.x = x;
    if (p.pierceLeft > 0) {
      p.pierceLeft -= 1;
      p.skipUntilD = hit.d + stats.mage.radius;
    } else {
      endProjectile(p, out);
    }
    return;
  }
  p.d = d1;
  p.x = laneXAt(d1, p.laneX, b);
  if (d1 >= b.roadLength) endProjectile(p, out);
}

/** 검기·화살·파이어볼을 dt초 전진시키며 닿는 몬스터에 힘을 쓴다. 몬스터와 기술을 직접 바꾼다. */
export function stepProjectile(
  p: Projectile, monsters: Monster[], stats: PartyStats, b: Balance,
  dt: number, slack: number, out: SimEvent[],
): void {
  if (!p.alive) return;
  if (p.power <= 0) {
    endProjectile(p, out);
    return;
  }

  const d0 = p.d;
  const d1 = d0 + stats.flightSpeed * dt;
  if (p.cls === 'mage') {
    stepFireball(p, monsters, stats, b, d1, slack, out);
    return;
  }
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
    if (!m.alive) continue;   // 화살 처치 폭발에 먼저 죽은 몬스터
    const mult = m.burned ? 1 + stats.combo.shatter : 1;
    const hpBefore = m.hp;
    const damage = Math.min(p.power * mult, hpBefore);
    m.hp = hpBefore - damage;
    p.power -= (damage / mult) * classFactor * sanctuaryFactor(p, m, stats);
    p.d = m.d;
    p.x = laneXAt(m.d, p.laneX, b);
    out.push({ type: 'hit', projId: p.id, monsterId: m.id, damage });
    if (m.hp <= 0) {
      killMonster(m, p.cls, stats, out);
      const boom = p.cls === 'archer' ? stats.combo.fireArrow * Math.max(p.power, 0) : 0;
      if (boom > 0) explodeAt(m.d, m.x, b.fireArrowRadius, boom, 'archer', p.id, monsters, stats, out);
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
