import { CLASS_ORDER } from './types';
import type { ClassId, GameData, PartyStats, Progress } from './types';

/** 노드 효과가 바꿀 수 있는 능력치 경로. */
export const STAT_KEYS = [
  'chargeTime', 'sway', 'flightSpeed', 'goldMult', 'autoFire',
  'sword.power', 'sword.halfWidth',
  'archer.power', 'archer.halfWidth', 'archer.pierceKeep',
  'mage.power', 'mage.halfWidth', 'mage.radius', 'mage.pierce',
  'priest.reach', 'priest.powerSave', 'priest.undeadDps',
  'priest.power', 'priest.halfWidth', 'priest.undeadMult', 'priest.keep',
  'combo.holyBlade', 'combo.fireArrow', 'combo.shatter',
  'unlock.archer', 'unlock.mage', 'unlock.priest',
  'union.unlocked', 'union.power', 'union.chargeRate',
] as const;
export type StatKey = (typeof STAT_KEYS)[number];

/** archer.pierceKeep·priest.powerSave·priest.keep 상한. */
export const SAVE_CAP = 0.95;

const OP_ORDER = ['add', 'mul', 'set'] as const;

export function computeStats(progress: Progress, data: GameData): PartyStats {
  const c = data.classes;
  const v: Record<StatKey, number> = {
    chargeTime: c.common.chargeTime, sway: c.common.sway, flightSpeed: c.common.flightSpeed,
    goldMult: c.common.goldMult, autoFire: 0,
    'sword.power': c.sword.power, 'sword.halfWidth': c.sword.halfWidth,
    'archer.power': c.archer.power, 'archer.halfWidth': c.archer.halfWidth, 'archer.pierceKeep': c.archer.pierceKeep,
    'mage.power': c.mage.power, 'mage.halfWidth': c.mage.halfWidth, 'mage.radius': c.mage.radius, 'mage.pierce': c.mage.pierce,
    'priest.reach': c.priest.reach, 'priest.powerSave': c.priest.powerSave, 'priest.undeadDps': c.priest.undeadDps,
    'priest.power': c.priest.power, 'priest.halfWidth': c.priest.halfWidth, 'priest.undeadMult': c.priest.undeadMult, 'priest.keep': c.priest.keep,
    'combo.holyBlade': 0, 'combo.fireArrow': 0, 'combo.shatter': 0,
    'unlock.archer': 0, 'unlock.mage': 0, 'unlock.priest': 0,
    'union.unlocked': 0, 'union.power': 1, 'union.chargeRate': 1,
  };

  for (const op of OP_ORDER) {
    for (const node of data.nodes) {
      const level = progress.levels[node.id] ?? 0;
      if (level < 1) continue;
      for (const e of node.effects) {
        if (e.op !== op) continue;
        if (!(e.stat in v)) throw new Error(`알 수 없는 능력치: ${e.stat} (${node.id})`);
        const key = e.stat as StatKey;
        if (op === 'add') v[key] += e.value * level;
        else if (op === 'mul') v[key] *= e.value ** level;
        else v[key] = e.value;
      }
    }
  }

  const cleaning = progress.cleanup.remaining > 0 ? progress.cleanup.classes : [];
  const unlocked: Record<ClassId, boolean> = {
    sword: true, archer: v['unlock.archer'] > 0, mage: v['unlock.mage'] > 0, priest: v['unlock.priest'] > 0,
  };
  const active = CLASS_ORDER.filter((cls) => unlocked[cls] && !cleaning.includes(cls));

  // 고른 주인공이 쏠 수 없으면: 고용 전이면 검사, 검사도 못 쏘면(정리 중) 활동 중인 첫 직업
  const wanted = unlocked[progress.main] ? progress.main : 'sword';
  const main = active.includes(wanted) || active.length === 0 ? wanted : active[0];

  return {
    active, main,
    chargeTime: v.chargeTime, sway: v.sway, flightSpeed: v.flightSpeed, goldMult: v.goldMult,
    autoFire: v.autoFire > 0,
    sword: { power: v['sword.power'], halfWidth: v['sword.halfWidth'] },
    archer: { power: v['archer.power'], halfWidth: v['archer.halfWidth'], pierceKeep: Math.min(SAVE_CAP, v['archer.pierceKeep']) },
    mage: { power: v['mage.power'], halfWidth: v['mage.halfWidth'], radius: v['mage.radius'], pierce: v['mage.pierce'] },
    priest: {
      reach: v['priest.reach'], powerSave: Math.min(SAVE_CAP, v['priest.powerSave']), undeadDps: v['priest.undeadDps'],
      power: v['priest.power'], halfWidth: v['priest.halfWidth'], undeadMult: v['priest.undeadMult'], keep: Math.min(SAVE_CAP, v['priest.keep']),
    },
    combo: { holyBlade: v['combo.holyBlade'], fireArrow: v['combo.fireArrow'], shatter: v['combo.shatter'] },
    union: { unlocked: v['union.unlocked'] > 0, power: v['union.power'], chargeRate: v['union.chargeRate'] },
  };
}

/** 해금된 직업 전부(정리 중인 직업 포함), CLASS_ORDER 순서. */
export function unlockedClasses(p: Progress, data: GameData): ClassId[] {
  return computeStats({ ...p, cleanup: { classes: [], remaining: 0 } }, data).active;
}
