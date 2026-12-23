import { chargeMult } from './aim';
import { CLASS_ORDER } from './types';
import type { Balance, ClassId, GameData, Launch, PartyStats, Progress, UnionSpec } from './types';

/** 참여자(순서 무관)의 합동기. 조합별 칸(unions.json)의 값이 있으면 그것을, 없으면 인원수 기본값을 쓴다. 둘 미만이면 null. */
export function findUnion(members: readonly ClassId[], data: GameData): UnionSpec | null {
  const ordered = CLASS_ORDER.filter((c) => members.includes(c));
  if (ordered.length < 2) return null;
  const def = data.unions.find((u) => u.members.length === ordered.length && u.members.every((c) => ordered.includes(c)));
  if (!def) return null;
  const u = data.balance.union;
  const i = ordered.length - 2;
  return {
    id: def.id, name: def.name, members: ordered,
    powerMult: def.powerMult ?? u.powerMult[i],
    halfWidth: def.halfWidth ?? u.halfWidth[i],
    blastRadius: def.blastRadius ?? u.blastRadius[i],
    move: def.move,
  };
}

/** 전투에 참여하는 정령. 성장 정보는 저장된 최종 노드 레벨 하나에서만 읽는다. */
export function spiritGrowth(p: Progress, data: GameData) {
  const spiritLevels: Partial<Record<ClassId, number>> = {};
  const spirits = CLASS_ORDER.filter(c => {
    const level = p.levels[data.balance.union.beasts[c]] ?? 0;
    if (level > 0) spiritLevels[c] = level;
    return level > 0;
  });
  return { spirits, spiritLevels };
}

/** 신수를 쉬게 둔 동안의 능력치: 노드로 세진 힘은 그대로이고, 신수만 따라나서지 않는다. */
export function restGuardians(stats: PartyStats): PartyStats {
  return { ...stats, union: { ...stats.union, spirits: [], spiritLevels: {}, beasts: [] } };
}

/** 신수를 쉬게 두었는가. 인간 성이 무너진 뒤에는 늘 함께한다. */
export const guardiansResting = (p: Pick<Progress, 'guardiansRest' | 'castleFallen'>): boolean => p.guardiansRest && !p.castleFallen;

/** 최대 성장한 신수만 마왕성의 봉인을 풀 수 있다. */
export function openBeasts(p: Progress, data: GameData): ClassId[] {
  return CLASS_ORDER.filter((c) => {
    const node = data.nodes.find((n) => n.id === data.balance.union.beasts[c]);
    return node !== undefined && (p.levels[node.id] ?? 0) >= node.maxLevel;
  });
}

/**
 * 합동기의 처음 힘 = 공격하는 참여자 힘의 합 × 조합 배율 × union.power × 차지 배율.
 * 성직자는 직접 치지 않는다: 함께하면 나머지의 합에 축복 세기(bless.power)를 곱한다.
 */
export function unionPower(spec: UnionSpec, stats: PartyStats, chargeRatio: number, b: Balance): number {
  let sum = 0;
  const withPriest = spec.members.includes('priest');
  const grace = stats.bless?.power ?? 1;
  for (const c of spec.members) {
    if (c === 'priest') continue;
    // 참여한 성직자는 기존 축복을 최대치로 올린다. 같은 배율을 두 번 곱하지 않는다.
    const applied = 1 + (grace - 1) * (stats.blessed?.[c] ?? 0);
    sum += stats[c].power * (withPriest ? grace / applied : 1);
  }
  return sum * spec.powerMult * stats.union.power * chargeMult(chargeRatio, b);
}

function fullCooldown(stats: PartyStats, data: GameData): number {
  return data.balance.union.cooldown * stats.union.cooldownMult / stats.house.rest;
}

/** 합동기에 함께한 사람들의 쿨타임을 다시 돌린다. */
export function startCooldowns(p: Progress, members: readonly ClassId[], stats: PartyStats, data: GameData): void {
  for (const c of members) p.cooldowns[c] = fullCooldown(stats, data);
}

export function tickCooldowns(p: Progress, dt: number): void {
  if (!(dt > 0)) return;
  for (const c of CLASS_ORDER) p.cooldowns[c] = Math.max(0, p.cooldowns[c] - dt);
}

/** 남은 쿨타임 비율 1(방금 씀)..0(준비됨). */
export function cooldownLeft(p: Progress, cls: ClassId, stats: PartyStats, data: GameData): number {
  return Math.min(1, Math.max(0, p.cooldowns[cls] / fullCooldown(stats, data)));
}

/** 다음 발사에 함께할 수 있는 동료인가: 쏠 수 있고(고용, 정리 중 아님) 자동 참여하는 마당 주인공을 제외하고 쿨타임이 찼다. */
export function canJoin(p: Progress, stats: PartyStats, cls: ClassId, leader: ClassId | null = stats.main): boolean {
  return cls !== leader && stats.active.includes(cls) && p.cooldowns[cls] <= 0;
}

/** 고르기 결과: 합류 / 빠짐 / 주인공 자신 / 쿨타임 중 / 쏠 수 없음(고용 전·정리 중). */
export type PickResult = 'joined' | 'left' | 'self' | 'cooling' | 'absent';

/** 다음 발사에 함께할 동료 고르기(저장하지 않는다). */
export class UnionPick {
  /** 합류한 동료, 고른 순서 */
  joined: ClassId[] = [];

  press(cls: ClassId, p: Progress, stats: PartyStats, leader: ClassId | null = stats.main): PickResult {
    if (cls === leader) return 'self';
    if (!stats.active.includes(cls)) return 'absent';
    if (!canJoin(p, stats, cls, leader)) return 'cooling';
    if (this.joined.includes(cls)) {
      this.joined = this.joined.filter((c) => c !== cls);
      return 'left';
    }
    this.joined = [...this.joined, cls];
    return 'joined';
  }

  /** 이제 함께할 수 없는 동료(주인공이 됐거나 정리에 불려갔거나)를 뺀다. */
  sync(p: Progress, stats: PartyStats, leader: ClassId | null = stats.main): void {
    this.joined = this.joined.filter((c) => canJoin(p, stats, c, leader));
  }

  clear(): void {
    this.joined = [];
  }

  /** 마당에서는 주인공이 함께하고 습격에서는 직접 고른 영웅만 참여한다. */
  members(p: Progress, stats: PartyStats, leader: ClassId | null = stats.main): ClassId[] {
    this.sync(p, stats, leader);
    if (this.joined.length < (leader ? 1 : 2)) return [];
    return CLASS_ORDER.filter((c) => c === leader || this.joined.includes(c));
  }

  /** 참여자만 쿨타임을 돌린다. 고르기는 풀린다. */
  take(p: Progress, stats: PartyStats, data: GameData, leader: ClassId | null = stats.main): ClassId[] {
    const members = this.members(p, stats, leader);
    startCooldowns(p, members, stats, data);
    this.clear();
    return members;
  }
}

/** 해금과 참여 모두 발사 시점의 상태를 쓴다. */
export function fourAwake(stats: PartyStats, members: readonly ClassId[]): boolean {
  return members.length === CLASS_ORDER.length && CLASS_ORDER.every(c => members.includes(c) && stats.union.beasts?.includes(c));
}

/** 성 쪽 근처에서만 마당 내 위치와 각도 오차를 보정한다. 0과 2π 양옆을 모두 포함한다. distance: 정북으로 잰 성까지의 거리(정남이면 음수) */
export function castleAim(launch: Launch, distance: number): Launch | null {
  const bearing = Math.atan2(-launch.ox, distance - launch.oy);
  const error = launch.bearing - bearing;
  const tolerance = 1.5 * Math.PI / 180;
  if (Math.abs(Math.atan2(Math.sin(error), Math.cos(error))) > tolerance || Math.abs(launch.pitch) > tolerance) return null;
  return { ...launch, bearing: (bearing + Math.PI * 2) % (Math.PI * 2), pitch: 0 };
}
