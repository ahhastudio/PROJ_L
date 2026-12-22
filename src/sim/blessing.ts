// 성직자의 축복: 성직자가 동료 영웅 하나를 축복하면 그 영웅은 정해진 시간 동안
// 공격력·공격 속도·범위가 오른다. 일반 세기는 0~1, 성직자의 수동 완충은 2다.
// 다시 축복하면 시간이 처음으로 돌아가고 더 센 쪽이 남는다(겹쳐 쌓이지 않는다).
import { CLASS_ORDER, type BlessStats, type ClassId, type PartyStats } from './types';

/** 완충 보너스는 기본 능력치를 제외한 증가분에만 적용한다. */
export const blessMult = (max: number, k: number): number => 1 + (max - 1) * Math.max(0, Math.min(2, k));

/**
 * 축복을 능력치에 입힌다. 성직자 자신은 받지 않는다.
 * 그 영웅의 위력·폭(마법사는 폭발 반경도)이 오르고, 동료 공격 간격(haste)이 짧아진다.
 * 주인공이 축복받았으면 차지 시간과 자동 발사 간격도 짧아진다.
 */
export function blessStats(base: PartyStats, blessed: Partial<Record<ClassId, number>>): PartyStats {
  const b: BlessStats | undefined = base.bless;
  if (!b) return base;
  const out: PartyStats = { ...base, haste: { ...base.haste }, blessed: { ...base.blessed } };
  for (const cls of CLASS_ORDER) {
    const k = Math.min(2, blessed[cls] ?? 0);
    if (cls === 'priest' || k <= 0) continue;
    // 마당에서 받은 축복을 습격의 고정 세기로 바꿀 때 중복 곱셈을 피한다.
    const previous = base.blessed?.[cls] ?? 0;
    const factor = (max: number) => blessMult(max, k) / blessMult(max, previous);
    const power = factor(b.power), speed = factor(b.speed), range = factor(b.range);
    out.blessed![cls] = k;
    out.haste![cls] = (base.haste?.[cls] ?? 1) * speed;
    if (cls === 'mage') out.mage = { ...out.mage, power: out.mage.power * power, halfWidth: out.mage.halfWidth * range, radius: out.mage.radius * range };
    else if (cls === 'sword') out.sword = { ...out.sword, power: out.sword.power * power, halfWidth: out.sword.halfWidth * range };
    else out.archer = { ...out.archer, power: out.archer.power * power, halfWidth: out.archer.halfWidth * range };
    if (cls === base.main) {
      out.chargeTime = base.chargeTime / speed;
      if (base.autoFireDelay !== undefined) out.autoFireDelay = base.autoFireDelay / speed;
    }
  }
  return out;
}

/** 습격: 성직자가 있으면 싸우는 내내 모든 동료가 최대 세기로 축복받는다. */
export function raidBlessing(stats: PartyStats): PartyStats {
  if (!stats.active.includes('priest') || stats.active.every(c => c === 'priest' || stats.blessed?.[c] === 1)) return stats;
  return blessStats(stats, Object.fromEntries(stats.active.map((c) => [c, 1])));
}

interface Grace { left: number; k: number }

/** 마당에서 흐르는 축복 시계. */
export class Blessings {
  private readonly graces = new Map<ClassId, Grace>();

  /**
   * target을 세기 k로 축복한다(성직자 자신은 안 된다). 나누기 노드가 있으면 다른 고용 영웅에게도 k × share만큼.
   * 받은 영웅 목록을 돌려준다(target이 맨 앞).
   */
  bless(target: ClassId, k: number, stats: PartyStats, manual = false): ClassId[] {
    if (target === 'priest' || !stats.active.includes(target) || !(k > 0)) return [];
    const full = manual && k >= 1;
    const direct = full ? 2 : Math.min(1, k);
    const awakened = full && stats.union.beasts?.includes('priest');
    const given: ClassId[] = [];
    const give = (cls: ClassId, strength: number) => {
      if (!(strength > 0)) return;
      const now = this.graces.get(cls);
      // 공유나 짧은 터치만으로 완충 축복을 무한 연장할 수 없다.
      if (now && now.k > strength && (cls !== target || now.k > 1)) return;
      this.graces.set(cls, { left: stats.bless?.time ?? 0, k: Math.max(strength, now && now.left > 0 ? now.k : 0) });
      given.push(cls);
    };
    give(target, direct);
    const share = awakened ? 1 : stats.bless?.share ?? 0;
    if (share > 0) for (const cls of stats.active) if (cls !== target && cls !== 'priest') give(cls, direct * share);
    return given;
  }

  /** 시간을 흘린다. 끝난 축복이 있으면 true. */
  step(dt: number): boolean {
    let ended = false;
    for (const [cls, g] of this.graces) {
      g.left -= dt;
      if (g.left <= 0) { this.graces.delete(cls); ended = true; }
    }
    return ended;
  }

  /** 영웅별 세기. */
  strengths(): Partial<Record<ClassId, number>> {
    const out: Partial<Record<ClassId, number>> = {};
    for (const [cls, g] of this.graces) out[cls] = g.k;
    return out;
  }

  /** 영웅별 남은 초. */
  remaining(): Partial<Record<ClassId, number>> {
    const out: Partial<Record<ClassId, number>> = {};
    for (const [cls, g] of this.graces) out[cls] = g.left;
    return out;
  }

  /** 축복이 가장 먼저 끝나는(또는 없는) 고용 영웅. 성직자 자동 발사가 고른다. */
  neediest(stats: PartyStats): ClassId | null {
    // 공유를 받으면 남은 시간이 같아진다. 약한 축복부터 채워야 첫 영웅만 계속 뽑히지 않는다.
    let best: ClassId | null = null, left = Infinity, weakest = Infinity;
    for (const cls of stats.active) {
      if (cls === 'priest') continue;
      const g = this.graces.get(cls), k = g?.k ?? 0, l = g?.left ?? 0;
      if (k < weakest || (k === weakest && l < left)) { weakest = k; left = l; best = cls; }
    }
    return best;
  }

  apply(base: PartyStats): PartyStats { return blessStats(base, this.strengths()); }

  clear(): void { this.graces.clear(); }
}
