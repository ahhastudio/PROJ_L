import { openBeasts, spiritGrowth } from './unions';
import { CLASS_ORDER } from './types';
import type { ClassId, GameData, PartyStats, Progress } from './types';
import { ownedRelics } from './relics';

/** 자동 발사 기본 간격(초)과, 노드를 다 올렸을 때의 가장 짧은 간격. */
export const AUTO_FIRE_DELAY = 2;
export const AUTO_FIRE_MIN_DELAY = 0.5;
/** 자동 발사의 기본 차지 비율. 깊은 잠 노드가 100%까지 올린다. */
export const AUTO_FIRE_RATIO = 0.7;
/** 카메라가 따라가지 않는 공격은 동시에 세 발까지(연속공격·자동 발사·덜 모은 합동기가 함께 쓴다). 짧게 누른 공격은 따로 센다(barrage.ts). */
export const MAX_BACKGROUND_SHOTS = 3;
/** 동료 공격 간격의 하한(초). */
export const ALLY_MIN_INTERVAL = 1;

/** 자동 발사로 동시에 날릴 수 있는 공격 수: 간격을 줄일수록 늘어난다. */
export function autoShotSlots(stats: Pick<PartyStats, 'autoFire' | 'autoFireDelay'>): number {
  if (!stats.autoFire) return 0;
  return Math.min(MAX_BACKGROUND_SHOTS, 1 + Math.ceil((AUTO_FIRE_DELAY - (stats.autoFireDelay ?? AUTO_FIRE_DELAY)) / 0.6 - 1e-9));
}

/** 노드 효과가 바꿀 수 있는 능력치 경로. */
export const STAT_KEYS = [
  'chargeTime', 'sway', 'flightSpeed', 'goldMult', 'autoFire', 'autoFireDelay', 'autoCharge', 'autoAim', 'overtime', 'barrage', 'hitRange', 'allyInterval',
  'rapid', 'magazine', 'reload', 'hold', 'tapHits',
  'sword.center', 'sword.distance', 'sword.expand', 'sword.draw', 'sword.crush', 'sword.pressure',
  'sword.power', 'sword.halfWidth', 'sword.keep', 'sword.raidSwing', 'sword.raidShove',
  'archer.draw', 'archer.crush', 'archer.crit',
  'archer.power', 'archer.halfWidth', 'archer.pierceKeep', 'archer.raidBounce', 'archer.raidRange',
  'mage.chain', 'mage.rim', 'mage.split', 'mage.fragments', 'mage.burn',
  'mage.power', 'mage.halfWidth', 'mage.radius', 'mage.cost', 'mage.raidScorch', 'mage.raidWildfire',
  'priest.raidSlowRadius', 'priest.raidSlowFactor', 'priest.raidJudgment',
  'bless.power', 'bless.speed', 'bless.range', 'bless.time', 'bless.every', 'bless.share',
  'unlock.archer', 'unlock.mage', 'unlock.priest',
  'union.power', 'union.cooldownMult', 'union.size', 'union.gold',
  'house.hp', 'house.fence', 'house.spikes', 'house.rest', 'house.tidy', 'house.tower',
  'item.pillow', 'item.clock', 'item.fan', 'item.sofa', 'item.sprinkler',
  'device.power', 'device.speed', 'device.range', 'device.pierce',
  'relic.moons', 'relic.split', 'relic.flame', 'relic.judgment', 'relic.echo', 'relic.lightning', 'relic.pull', 'relic.eruption',
  'relic.element', 'relic.haste', 'relic.quake', 'relic.freeze', 'relic.giant', 'relic.reset', 'relic.breath', 'relic.knights',
  'crit.chance', 'crit.damage', 'boost.full', 'boost.ally', 'boost.sun', 'gold.double', 'cost.mult', 'boss.mult', 'reach.power', 'yard.income',
] as const;
export type StatKey = (typeof STAT_KEYS)[number];

/** archer.pierceKeep·sword.keep 상한. */
export const SAVE_CAP = 0.95;

/** 보통 몬스터의 몸 반지름(m). */
const BODY = 0.5;

const OP_ORDER = ['add', 'mul', 'set'] as const;

export function computeStats(progress: Progress, data: GameData): PartyStats {
  const c = data.classes;
  const v: Record<StatKey, number> = {
    chargeTime: c.common.chargeTime, sway: c.common.sway, flightSpeed: c.common.flightSpeed,
    goldMult: c.common.goldMult, autoFire: 0, autoFireDelay: AUTO_FIRE_DELAY, autoCharge: AUTO_FIRE_RATIO, autoAim: 0, overtime: 0, barrage: 0, hitRange: 1, rapid: 1, magazine: 0, reload: 1, hold: 0, tapHits: 1, allyInterval: data.balance.idle.interval,
    'sword.center': 0, 'sword.distance': 0, 'sword.expand': 0, 'sword.draw': 0, 'sword.crush': 0, 'sword.pressure': 0,
    'sword.power': c.sword.power, 'sword.halfWidth': c.sword.halfWidth, 'sword.keep': c.sword.keep,
    'sword.raidSwing': 0, 'sword.raidShove': 0, 'archer.raidBounce': 0, 'archer.raidRange': 1,
    'archer.draw': 0, 'archer.crush': 0, 'archer.crit': 0,
    'archer.power': c.archer.power, 'archer.halfWidth': c.archer.halfWidth, 'archer.pierceKeep': c.archer.pierceKeep,
    'mage.chain': 0, 'mage.rim': 0, 'mage.split': 0, 'mage.fragments': 0, 'mage.burn': 0,
    'mage.power': c.mage.power, 'mage.halfWidth': c.mage.halfWidth, 'mage.radius': c.mage.radius, 'mage.cost': c.mage.cost,
    'mage.raidScorch': 0, 'mage.raidWildfire': 0, 'priest.raidSlowRadius': 1, 'priest.raidSlowFactor': 1, 'priest.raidJudgment': 0,
    'bless.power': c.priest.bless.power, 'bless.speed': c.priest.bless.speed, 'bless.range': c.priest.bless.range,
    'bless.time': c.priest.bless.time, 'bless.every': c.priest.bless.every, 'bless.share': c.priest.bless.share,
    'unlock.archer': 0, 'unlock.mage': 0, 'unlock.priest': 0,
    'union.power': 1, 'union.cooldownMult': 1, 'union.size': 1, 'union.gold': 0,
    'house.hp': 1, 'house.fence': 0, 'house.spikes': 0, 'house.rest': 1, 'house.tidy': 1, 'house.tower': 1,
    'item.pillow': 0, 'item.clock': 0, 'item.fan': 0, 'item.sofa': 0, 'item.sprinkler': 0,
    'device.power': 1, 'device.speed': 1, 'device.range': 1, 'device.pierce': 0,
    'relic.moons': 0, 'relic.split': 0, 'relic.flame': 0, 'relic.judgment': 0, 'relic.echo': 0, 'relic.lightning': 0, 'relic.pull': 0, 'relic.eruption': 0,
    'relic.element': 0, 'relic.haste': 0, 'relic.quake': 0, 'relic.freeze': 0, 'relic.giant': 0, 'relic.reset': 0, 'relic.breath': 0, 'relic.knights': 0,
    'crit.chance': 0, 'crit.damage': 1.5, 'boost.full': 1, 'boost.ally': 1, 'boost.sun': 1, 'gold.double': 0, 'cost.mult': 1, 'boss.mult': 1, 'reach.power': 0, 'yard.income': 0,
  };

  // 노드(레벨만큼)와 가진 유물(한 번씩)이 같은 순서로 붙는다
  const sources = [
    ...data.nodes.map((node) => ({ id: node.id, effects: node.effects, level: progress.levels[node.id] ?? 0 })),
    ...ownedRelics(progress, data).map((r) => ({ id: r.id, effects: r.effects, level: 1 })),
  ];
  for (const op of OP_ORDER) {
    for (const node of sources) {
      const level = node.level;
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

  // 폭이 넓어지면 그만큼 많이 맞으므로, 하나에 쓰는 힘을 줄여 날아가는 거리를 지킨다(넓힌 만큼 더 잡는다)
  const ease = (base: number, now: number): number => Math.min(1, (base + BODY) / (now + BODY));
  // 공용 공격 범위: 모든 영웅의 타격 폭(마법사는 폭발 반경도)에 곱한다
  const reach = v.hitRange;
  const swordWidth = v['sword.halfWidth'] * reach, arrowWidth = v['archer.halfWidth'] * reach;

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
    rapidGap: v.rapid, magazine: Math.round(v.magazine), reload: v.reload, holdFire: v.hold > 0, tapHits: Math.max(1, Math.round(v.tapHits)),
    autoFire: v.autoFire > 0, autoFireDelay: Math.max(AUTO_FIRE_MIN_DELAY, v.autoFireDelay), overtime: v.overtime, barrage: v.barrage,
    autoCharge: Math.min(1, Math.max(AUTO_FIRE_RATIO, v.autoCharge)), autoAim: v.autoAim > 0, allyInterval: Math.max(ALLY_MIN_INTERVAL, v.allyInterval),
    sword: { center: v['sword.center'], distance: v['sword.distance'], expand: v['sword.expand'], draw: v['sword.draw'], crush: v['sword.crush'], pressure: v['sword.pressure'],
      power: v['sword.power'], halfWidth: swordWidth, keep: Math.min(SAVE_CAP, v['sword.keep']), ease: ease(c.sword.halfWidth, swordWidth),
      raidSwing: v['sword.raidSwing'], raidShove: v['sword.raidShove'] },
    archer: { draw: v['archer.draw'], crush: v['archer.crush'], crit: v['archer.crit'],
      power: v['archer.power'], halfWidth: arrowWidth, pierceKeep: Math.min(SAVE_CAP, v['archer.pierceKeep']), ease: ease(c.archer.halfWidth, arrowWidth),
      raidBounce: v['archer.raidBounce'], raidRange: v['archer.raidRange'] },
    mage: { chain: v['mage.chain'], rim: v['mage.rim'], split: v['mage.split'], fragments: v['mage.fragments'], burn: v['mage.burn'],
      power: v['mage.power'], halfWidth: v['mage.halfWidth'] * reach, radius: v['mage.radius'] * reach, cost: v['mage.cost'],
      raidScorch: v['mage.raidScorch'], raidWildfire: v['mage.raidWildfire'] },
    priest: { power: c.priest.power, halfWidth: c.priest.halfWidth * reach,
      raidSlowRadius: v['priest.raidSlowRadius'], raidSlowFactor: v['priest.raidSlowFactor'], raidJudgment: v['priest.raidJudgment'] },
    bless: {
      power: v['bless.power'], speed: v['bless.speed'], range: v['bless.range'],
      time: v['bless.time'], every: Math.max(2, v['bless.every']), share: Math.min(1, v['bless.share']),
    },
    union: { ...spiritGrowth(progress, data), beasts: openBeasts(progress, data), power: v['union.power'], cooldownMult: v['union.cooldownMult'], size: v['union.size'], gold: v['union.gold'] },
    house: { hp: v['house.hp'], fence: v['house.fence'], spikes: v['house.spikes'], rest: v['house.rest'], tidy: v['house.tidy'], tower: v['house.tower'] },
    items: { pillow: v['item.pillow'], clock: v['item.clock'], fan: v['item.fan'], sofa: v['item.sofa'], sprinkler: v['item.sprinkler'] },
    device: { power: v['device.power'], speed: v['device.speed'], range: v['device.range'], pierce: v['device.pierce'] },
    relic: {
      moons: v['relic.moons'], split: v['relic.split'], flame: v['relic.flame'], judgment: v['relic.judgment'],
      echo: v['relic.echo'], lightning: v['relic.lightning'], pull: v['relic.pull'], eruption: v['relic.eruption'],
      element: v['relic.element'], haste: v['relic.haste'], quake: v['relic.quake'], freeze: v['relic.freeze'],
      giant: v['relic.giant'], reset: v['relic.reset'], breath: v['relic.breath'], knights: v['relic.knights'],
      critChance: v['crit.chance'], critDamage: v['crit.damage'], boostFull: v['boost.full'], boostAlly: v['boost.ally'], boostSun: v['boost.sun'],
      greed: v['gold.double'], costMult: v['cost.mult'], bossMult: v['boss.mult'], reachPower: v['reach.power'], yardIncome: v['yard.income'],
    },
  };
}

/** 해금된 직업 전부(정리 중인 직업 포함), CLASS_ORDER 순서. */
export function unlockedClasses(p: Progress, data: GameData): ClassId[] {
  return computeStats({ ...p, cleanup: { classes: [], remaining: 0 } }, data).active;
}
