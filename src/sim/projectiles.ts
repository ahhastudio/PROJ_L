import type { RelicCombat } from './relic-combat';
import { bladeWidth, shotSpeed } from './techniques';
import { chargeMult } from './aim';
import { isSpecial, maxShotDistance } from './field';
import { scatter, sizedUnion } from './union-moves';
import { greedMult, relicHitMult, roll, steadyMult } from './relics';
import { fourAwake, unionPower } from './unions';
import { CLASS_ORDER } from './types';
import type { Attacker, Balance, ClassId, Launch, Monster, PartyStats, ProjEndReason, Projectile, ShotClass, SimEvent, UnionSpec, WardHold } from './types';

/** 칼날·화살이 힘을 아끼는 비율의 상한. 1 이상이면 힘이 줄지 않아 끝없이 관통한다. */
const KEEP_CAP = 0.95;
const ARC_RANGE = 6;

/** 청룡은 1·3·5레벨에 연쇄 대상이 하나씩 늘어난다. */
export function azureHops(stats: PartyStats): number {
  return stats.main === 'archer' ? Math.ceil((stats.union.spiritLevels?.archer ?? 0) / 2) : 0;
}

export function azureReach(stats: PartyStats): number {
  return azureHops(stats) * ARC_RANGE;
}

/** 관통 경로 밖의 일반 적만 감전시킨다. 연쇄로 화살의 힘을 소모하거나 유물을 재발동하지 않는다. */
function chainFrom(p: Projectile, hit: Monster, near: Monster[], stats: PartyStats, out: SimEvent[]): void {
  const chain = p.azure;
  if (!chain || p.extra || hit.d < chain.next || isSpecial(hit)) return;
  let source = hit;
  const struck: Monster[] = [];
  for (let i = 0; i < chain.hops; i++) {
    let best: Monster | undefined;
    let distance = ARC_RANGE ** 2;
    for (const m of near) {
      if (!m.alive || m.queued || Math.abs(m.x - p.x) <= (p.width ?? 0) + m.radius) continue;
      const d = (m.x - source.x) ** 2 + (m.d - source.d) ** 2;
      if (d > distance || struck.includes(m) || isSpecial(m) || m.type === 'chest' || m.type === 'miniboss') continue;
      best = m;
      distance = d;
    }
    if (!best) break;
    chain.next = hit.d + 8;
    out.push({ type: 'relic', kind: 'arc', wx: source.wx, wy: source.wy, tx: best.wx, ty: best.wy, radius: 1 });
    best.hp -= p.power * .25 * .8 ** i;
    if (best.hp <= 0) killMonster(best, 'archer', stats, out);
    struck.push(best);
    source = best;
  }
}

/** 기술 하나. union이 있으면 그 조합의 합동기(cls는 'union'). */
export function createProjectile(
  id: number, cls: ShotClass, launch: Launch,
  stats: PartyStats, b: Balance, startD: number, union?: UnionSpec, mode: 'field' | 'raid' = 'field',
): Projectile {
  const hops = mode === 'field' && cls === 'archer' && launch.chargeRatio >= 1 ? azureHops(stats) : 0;
  const draw = (cls === 'sword' || cls === 'archer') && launch.chargeRatio >= 1 ? 1 + (stats[cls].draw ?? 0) : 1;
  const power = draw * (union ? unionPower(union, stats, launch.chargeRatio, b) : stats[cls as ClassId].power * chargeMult(launch.chargeRatio, b)) * (launch.boost ?? 1);
  // 직선 탄도: 아래로 쏘면 땅(높이 0), 위로 쏘면 천장에 닿는 거리에서 끝난다. 수평이면 끝이 없다.
  const h0 = b.shot.launchHeight;
  const pitch = Number.isFinite(launch.pitch) ? launch.pitch : 0;
  const maxPitch = (b.shot.maxPitchDeg * Math.PI) / 180;
  const slope = launch.sky?.slope ?? Math.tan(Math.max(-maxPitch, Math.min(maxPitch, pitch)));
  let endD = 0;
  let endReason: ProjEndReason | null = null;
  if (launch.sky) { endD = launch.sky.end; endReason = 'sky'; }
  else if (slope < 0) { endD = h0 / -slope; endReason = 'ground'; }
  else if (slope > 0) { endD = (b.shot.ceiling - h0) / slope; endReason = 'sky'; }
  return {
    id, cls, d: startD, x: 0, seed: launch.shotNo ?? id,
    ox: launch.ox, oy: launch.oy, bearing: launch.bearing,
    power, full: power,
    azure: hops ? { hops, next: 0 } : undefined,
    skipUntilD: 0,
    alive: true,
    h0, slope, endD, endReason,
    blast: union ? power * b.union.blastPower : 0,
    union: union && sizedUnion(union, stats.union.size),
  };
}

/** 기술이 얼마나 더 갈 수 있나(1 막 쏨 .. 0 끝남): 남은 힘, 그리고 사거리·땅·하늘까지 남은 거리 가운데 작은 것. */
export function shotLife(p: Projectile, stats: PartyStats): number {
  if (!p.alive) return 0;
  let life = p.full ? p.power / p.full : 1;
  if (p.endReason && p.endReason !== 'terrain') life = Math.min(life, 1 - p.d / p.endD);
  return Math.max(0, Math.min(1, life));
}

/** 쏜 기술이 모두 끝났으면 가장 멀리 간 거리, 아직 나는 것이 있거나 쏘기 전이면 null. */
export function spentAt(shots: readonly Pick<Projectile, 'alive' | 'd'>[]): number | null {
  return shots.length && shots.every((p) => !p.alive) ? Math.max(...shots.map((p) => p.d)) : null;
}

/** 기술(또는 그 탄도 h0·slope)이 d(발사 지점에서의 수평 거리)에 있을 때의 높이(m). */
export function projectileHeight(p: Pick<Projectile, 'h0' | 'slope'>, d: number): number {
  return p.h0 + d * p.slope;
}

/**
 * 기술이 d에 있을 때 그 높이가 몬스터 키 안인가(기술 세로 반폭만큼 너그럽게). 수평이면 늘 참(오늘의 판).
 * 날아오는 용은 어느 높이로 쏘든 맞는다: 겨누고 쏜 기술만 용을 만나고, 그 기술은 용이 있는 높이로 올라간다.
 * 길을 막는 것(결계 고리·마왕령 결계)은 천장까지 막는다. 천장을 넘어 하늘로 오른 공격은 그 위를 지나지만 땅으로 돌아오지 않는다.
 */
function withinHeight(p: Projectile, m: Monster, b: Balance): boolean {
  return p.slope === 0 || (m.blocksRoad && projectileHeight(p, m.d) <= b.shot.ceiling + .01) || !!m.awake || projectileHeight(p, m.d) - b.shot.halfHeight <= m.height;
}

// 마당 무리를 쓸어도 멀리 날아가는 공격의 힘은 대부분 남겨 둔다.
function powerCostFactor(_p: Projectile, m: Monster, _stats: PartyStats): number {
  return m.visitor ? .12 : 1;
}

function endProjectile(p: Projectile, out: SimEvent[], reason?: ProjEndReason): void {
  p.alive = false;
  out.push(reason ? { type: 'projEnd', projId: p.id, d: p.d, x: p.x, reason } : { type: 'projEnd', projId: p.id, d: p.d, x: p.x });
}

/** 이번 간격의 끝 d1이 땅·하늘 끝을 넘는가. */
function clipped(p: Projectile, d1: number): boolean {
  return p.endReason !== null && d1 >= p.endD;
}

/** 이 공격이 실제로 깎는 체력. 용은 한 번에 다 깎이지 않는다. */
export function bite(m: Monster, damage: number): number {
  if (m.floor === undefined) return Math.min(damage, m.hp);
  if (damage > 0) m.struck = true;
  return Math.max(0, Math.min(damage, m.hp - m.floor));
}

export function killMonster(m: Monster, by: Attacker | 'defense' | 'cat', stats: PartyStats, out: SimEvent[]): void {
  if (m.worldId !== undefined && m.population && !m.population.kill(m.worldId)) return;
  m.hp = 0;
  m.alive = false;
  // 합동기로 잡으면 합동기 금화 노드만큼 더 준다
  const team = by === 'union' ? 1 + (stats.union.gold ?? 0) : 1;
  out.push({ type: 'kill', monsterId: m.id, gold: m.gold * stats.goldMult * team * greedMult(stats.relic, m), by });
}

/**
 * 폭발: 반경 안의 살아 있는 몬스터 전부에 피해를 주고 불태운다. 이미 불탄 몬스터는 파쇄 배율을 받는다.
 * h: 폭발 높이(m). 몬스터 키 위로 반경보다 높이 떨어진 폭발은 닿지 않는다(기본 0 = 땅).
 */
export function explodeAt(
  d: number, x: number, radius: number, damage: number, by: Attacker, projId: number,
  monsters: Monster[], stats: PartyStats, out: SimEvent[], h = 0,
): void {
  out.push({ type: 'explode', projId, d, x, radius });
  const touched: Monster[] = [];
  for (const m of monsters) {
    if (!m.alive || m.type === 'demonLord' || m.type === 'humanCastle') continue;
    const reach = radius + m.radius;
    const dist = m.blocksRoad ? Math.abs(m.d - d) : Math.hypot(m.d - d, m.x - x);
    if (dist > reach || (!m.blocksRoad && !m.awake && h - m.height > radius)) continue;
    const mult = relicHitMult(stats.relic, projId, m);
    m.hp -= bite(m, damage * mult);
    touched.push(m);
    if (m.hp <= 0) killMonster(m, by, stats, out);
  }
  for (const m of touched) m.burned = true;
}

/** 이번 간격(p.d → d1) 안의 거리 d에서 기술이 발사선에서 좌우로 벗어난 거리(m). */
function laneOf(p: Projectile, b: Balance, d1: number): (d: number) => number {
  const d0 = p.d, from = p.lane ?? 0;
  if (!p.steer || d1 <= d0) return () => from;
  const { limit } = b.steer, to = Math.max(-limit, Math.min(limit, from + p.steer * (d1 - d0)));
  return (d) => from + (to - from) * Math.max(0, Math.min(1, (d - d0) / (d1 - d0)));
}

/**
 * 파이어볼: 첫 접촉 몬스터 위치에서 지금 힘만큼 폭발한다. 그 몬스터가 쓰러지면 체력 × mage.cost만큼 힘을 잃고, 힘이 남으면 폭발 너머로
 * 계속 날아가 또 터진다. 못 쓰러뜨렸거나 힘이 다하면 끝난다.
 */
function stepFireball(
  p: Projectile, monsters: Monster[], stats: PartyStats, b: Balance,
  d1: number, slack: number, out: SimEvent[], reason: ProjEndReason | null,
): void {
  const d0 = p.d, lane = laneOf(p, b, d1);
  const hit = monsters
    .filter((m) => {
      if (!m.alive || m.type === 'humanCastle' || !(m.d > d0 - slack && m.d <= d1) || !(m.d > p.skipUntilD || m.blocksRoad || m.type === 'demonLord')) return false;
      if (!withinHeight(p, m, b)) return false;
      return m.blocksRoad || Math.abs(m.x - lane(m.d)) <= stats.mage.halfWidth + m.radius;
    })
    .sort((a, c) => a.d - c.d)[0];

  if (hit) {
    if (hit.type === 'demonLord') {
      meetSeal(p, hit, lane(hit.d), stats, out);
      return;
    }
    // 아주 큰 것은 한가운데가 아니라 맞은 자리에서 터진다
    const at = lane(hit.d);
    const x = hit.blocksRoad ? at : hit.radius > 10 ? Math.max(at - stats.mage.halfWidth, Math.min(at + stats.mage.halfWidth, hit.x)) : hit.x;
    const damage = p.power;
    const spent = hit.hp * stats.mage.cost * powerCostFactor(p, hit, stats);
    explodeAt(hit.d, x, stats.mage.radius, damage, 'mage', p.id, monsters, stats, out, p.slope === 0 ? 0 : projectileHeight(p, hit.d));
    p.d = hit.d;
    p.x = x;
    p.lane = at;
    if (!hit.alive) p.power = Math.max(0, p.power - spent);
    if (hit.alive || p.power <= 0) endProjectile(p, out);
    else p.skipUntilD = hit.d + stats.mage.radius;
    return;
  }
  p.d = d1;
  p.x = p.lane = lane(d1);
  if (reason === 'terrain') explodeAt(d1, p.x, stats.mage.radius, p.power, 'mage', p.id, monsters, stats, out);
  if (reason) endProjectile(p, out, reason);
  else if (d1 >= maxShotDistance(b)) endProjectile(p, out);
}

/**
 * 검기·화살·파이어볼·빛의 물결·합동기를 dt초 전진시키며 닿는 몬스터에 힘을 쓴다. 몬스터와 기술을 직접 바꾼다.
 * 합동기는 끝나는 자리(힘이 다함·땅·하늘·사거리 끝)에서 한 번 크게 터진다.
 */
export function stepProjectile(
  p: Projectile, monsters: Monster[], stats: PartyStats, b: Balance,
  dt: number, slack: number, out: SimEvent[], relics?: RelicCombat, holdEnd = false,
): void {
  if (!p.alive) return;
  if (dt <= 0) return;
  const from = p.d, x = p.x, start = out.length;
  relics?.pull(p, monsters, stats, dt, out);
  const wide = (p.giant ?? 1) * (p.swing ?? 1);
  if (wide !== 1 && p.cls !== 'union') {
    const base = stats[p.cls];
    stats = { ...stats, [p.cls]: { ...base, halfWidth: base.halfWidth * wide,
      ...(p.cls === 'mage' ? { radius: stats.mage.radius * wide } : {}) } };
  }
  const impact = p.power;
  stepShot(p, monsters, stats, b, dt, slack, out);
  if (p.union?.move?.pulse) pulseAlong(p, monsters, stats, out);
  if (p.union && !p.alive && p.blast > 0) {
    const h = p.slope === 0 ? 0 : Math.max(0, projectileHeight(p, p.d));
    const k = 1 + (p.grown ?? 0);
    explodeAt(p.d, p.x, p.union.blastRadius * k, p.blast * k, 'union', p.id, monsters, stats, out, h);
    p.blast = 0;
  }
  // holdEnd: the caller may still revive the shot (raid Ricochet) and runs the end-of-shot relic work itself.
  relics?.after(p, from, x, monsters, stats, out, start, impact, !p.alive && !holdEnd);
}

/** 합동기가 나아간 만큼 터진다(UnionMove.pulse). */
function pulseAlong(p: Projectile, monsters: Monster[], stats: PartyStats, out: SimEvent[]): void {
  const pulse = p.union!.move!.pulse!, k = 1 + (p.grown ?? 0);
  // 길을 막는 결계는 몸으로 부딪쳐야 깨진다. 덩치 큰 용은 지나는 동안 여러 번 겹쳐 맞으므로 직격과 마지막 폭발로만 다친다
  const soft = monsters.filter((m) => !m.blocksRoad && m.type !== 'dragon');
  for (let n = p.pulses ?? 0; p.d >= pulse.every * (n + 1) - 1e-6; p.pulses = ++n) {
    const at = pulse.every * (n + 1), count = pulse.count ?? 1, mid = p.lane ?? 0;
    let spots: { d: number; x: number }[];
    if (pulse.seek) {
      const far = (m: Monster): number => Math.hypot(m.d - at, m.x - mid);
      spots = soft.filter((m) => m.alive && far(m) <= pulse.seek!).sort((a, c) => far(a) - far(c)).slice(0, count);
    } else {
      spots = Array.from({ length: count }, (_, j) => pulse.spread
        ? { d: at - pulse.every * (0.5 + 0.5 * scatter(n, j + count)), x: mid + pulse.spread * (((j + 0.5 + scatter(n, j) / 2) / count) * 2 - 1) }
        : { d: at, x: mid });
    }
    for (const s of spots) {
      const i = out.length;
      explodeAt(s.d, s.x, pulse.radius * k, (p.full ?? 0) * pulse.power * k, 'union', p.id, soft, stats, out, p.slope === 0 ? 0 : Math.max(0, projectileHeight(p, s.d)));
      const e = out[i];
      if (e.type === 'explode') e.pulse = true;
    }
  }
}

/** 마왕은 직접 맞힌 한 발로만 판정한다. 주변 폭발, 성역, 남은 위력으로 결계를 우회할 수 없다. */
function meetSeal(p: Projectile, lord: Monster, x: number, stats: PartyStats, out: SimEvent[]): void {
  p.d = lord.d;
  p.x = p.lane = x;
  p.blast = 0;
  if (p.extra) { endProjectile(p, out); return; }
  if (fourAwake(stats, p.union?.members ?? [])) {
    lord.hp = 0;
    killMonster(lord, 'union', stats, out);
  } else {
    out.push({ type: 'sealBlocked' });
  }
  endProjectile(p, out);
}

/** 인간 성을 덮은 둥근 결계: 가운데(성문에서 안쪽으로)와 반지름, 꼭대기 높이(m). 화면의 결계(castle-ward.ts)와 같다. */
export const HUMAN_WARD = { deep: 90, radius: 240, top: 300 } as const;

/**
 * 인간 성은 결계에 직접 부딪힌 한 발로만 판정한다. 네 영웅이 함께 쏘고, 따라온 신수가 없고, 남은 힘이 성의 체력 이상이면 뚫는다.
 * 신수는 사람을 지키므로 하나라도 따라오면 결계에 힘을 보탠다. 주변 폭발과 유물로는 우회할 수 없다.
 */
function meetWard(p: Projectile, castle: Monster, at: number, x: number, stats: PartyStats, out: SimEvent[]): void {
  p.d = at;
  p.x = p.lane = x;
  p.blast = 0;
  if (!p.extra) {
    const ratio = p.power * steadyMult(stats.relic, castle) / castle.hp;
    const hold: WardHold['hold'] | null = p.union?.members.length !== CLASS_ORDER.length ? 'team' : stats.union.spirits?.length ? 'guardians' : ratio < 1 ? 'weak' : null;
    if (hold) out.push({ type: 'wardBlocked', hold, ratio });
    else killMonster(castle, 'union', stats, out);
  }
  endProjectile(p, out);
}

/** 이번 간격에 인간 성의 결계에 닿으면 그 성과 닿는 거리. 네 영웅의 합동기는 비행 카메라가 성문까지의 거리로 다가가므로 성문에서 닿는다. */
function wardAhead(p: Projectile, monsters: Monster[], lane: (d: number) => number, d1: number): { castle: Monster; at: number } | null {
  const castle = monsters.find((m) => m.type === 'humanCastle' && m.alive);
  if (!castle) return null;
  const { deep, radius, top } = HUMAN_WARD, off = lane(castle.d) - castle.x;
  if (Math.abs(off) >= radius) return null;
  const at = p.union?.members.length === CLASS_ORDER.length ? castle.d : castle.d + deep - Math.sqrt(radius ** 2 - off ** 2);
  return d1 >= at && p.d <= castle.d && projectileHeight(p, at) <= top ? { castle, at: Math.max(p.d, at) } : null;
}

function stepShot(
  p: Projectile, monsters: Monster[], stats: PartyStats, b: Balance,
  dt: number, slack: number, out: SimEvent[],
): void {
  if (p.power <= 0) {
    endProjectile(p, out);
    return;
  }

  const d0 = p.d;
  const move = p.union?.move;
  const free = d0 + shotSpeed(p, stats) * dt;
  const limit = maxShotDistance(b);
  const d1 = clipped(p, free) ? Math.max(d0, p.endD) : free;
  const reason = clipped(p, free) ? p.endReason : null;
  const ward = wardAhead(p, monsters, laneOf(p, b, d1), d1);
  if (ward) {
    meetWard(p, ward.castle, ward.at, laneOf(p, b, d1)(ward.at), stats, out);
    return;
  }
  if (p.cls === 'mage') {
    stepFireball(p, monsters, stats, b, d1, slack, out, reason);
    return;
  }
  const blade = p.cls === 'sword', arrow = p.cls === 'archer';
  const pressure = blade ? stats.sword.pressure ?? 0 : 0;
  const halfWidth = p.union ? p.union.halfWidth * (1 + (p.grown ?? 0))
    : blade ? bladeWidth(stats, d1) + pressure : arrow ? stats.archer.halfWidth : stats.priest.halfWidth;
  p.width = halfWidth;
  // 노드로 추가된 양옆은 일반 몬스터에만 무료로 닿는다. 원래 궤도와 보스·결계의 힘 소모는 그대로다.
  const coreWidth = halfWidth / (p.union ? stats.union.size ?? 1 : 1);
  const classFactor = p.cls === 'archer' ? 1 - Math.min(KEEP_CAP, stats.archer.pierceKeep)
    : p.cls === 'union' ? move?.cost ?? b.union.cost
    : p.cls === 'sword' ? 1 - Math.min(KEEP_CAP, stats.sword.keep) : 1;

  const ease = p.cls === 'sword' || p.cls === 'archer' ? stats[p.cls].ease ?? 1 : 1;

  const lane = laneOf(p, b, d1);
  const targets = monsters
    .filter((m) => {
      if (!m.alive || m.type === 'humanCastle' || !(m.d > d0 - slack && m.d <= d1)) return false;
      if (!withinHeight(p, m, b)) return false;
      return m.blocksRoad || Math.abs(m.x - lane(m.d)) <= halfWidth + m.radius;
    })
    .sort((a, c) => a.d - c.d);

  for (const m of targets) {
    if (!m.alive) continue;   // 화살 처치 폭발에 먼저 죽은 몬스터
    if (p.passed?.has(m.id)) continue;
    if (m.type === 'demonLord') {
      meetSeal(p, m, lane(m.d), stats, out);
      return;
    }
    const special = isSpecial(m) || m.type === 'miniboss';
    const crit = stats.archer.crit ?? 0;
    const critical = arrow && crit > 0 && roll(p.seed ?? 0, m.id + p.id * 31) < crit;
    const fringe = pressure > 0 && !m.blocksRoad && Math.abs(m.x - lane(m.d)) > halfWidth - pressure + m.radius;
    // 검기 한 번의 피해에만 적용한다. 검압은 중앙 판정 폭에 포함하지 않는다.
    const focus = blade && Math.abs(m.x - lane(m.d)) <= (halfWidth - pressure) / 2 ? stats.sword.center ?? 0 : 0;
    const distance = blade ? (stats.sword.distance ?? 0) * Math.min(1, Math.max(0, m.d / 120)) : 0;
    const bonus = blade ? (1 + focus + distance) * (special ? 1 + (stats.sword.crush ?? 0) : 1) * (fringe ? .45 : 1)
      : arrow ? (critical ? 1.5 + 2 * crit : 1) * (special ? 1 + crit + (stats.archer.crush ?? 0) : 1) : 1;
    const mult = bonus * (m.demonic ? move?.demon ?? 1 : 1) * relicHitMult(stats.relic, p.id, m);
    const hpBefore = m.hp;
    const damage = bite(m, p.power * mult);
    m.hp = hpBefore - damage;
    const extra = coreWidth < halfWidth && Math.abs(m.x - lane(m.d)) > coreWidth + m.radius && !isSpecial(m);
    // 합동기의 악마 배율만큼 세게 맞고, 힘은 배율로 나눈 만큼만 줄어든다
    if (!extra) p.power -= (damage / mult) * classFactor * (m.blocksRoad ? 1 : ease) * powerCostFactor(p, m, stats);
    p.d = m.d;
    p.x = lane(m.d);
    p.lane = p.x;
    out.push({ type: 'hit', projId: p.id, monsterId: m.id, damage, critical: critical || undefined });
    if (m.hp <= 0) {
      killMonster(m, p.cls, stats, out);
      if (p.azure && p.power > 0) chainFrom(p, m, monsters, stats, out);
      if (move?.grow) {
        const more = Math.min(move.grow.perKill, move.grow.max - (p.grown ?? 0));
        p.grown = (p.grown ?? 0) + more;
        p.power += (p.full ?? 0) * more;
      }
    } else if (extra) {
      (p.passed ??= new Set()).add(m.id);     // 못 쓰러뜨려도 지나간다(문지기·결계에는 막힌다)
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
  p.x = lane(d1);
  p.lane = p.x;
  if (reason) endProjectile(p, out, reason);
  else if (d1 >= limit) endProjectile(p, out);
}
