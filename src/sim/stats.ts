import { openBeasts, spiritGrowth } from './unions';
import { CLASS_ORDER } from './types';
import type { ClassId, Effect, GameData, PartyStats, Progress } from './types';
import { ownedRelics } from './relics';

/** 자동 발사 기본 간격(초)과, 노드를 다 올렸을 때의 가장 짧은 간격. */
export const AUTO_FIRE_DELAY = 2;
export const AUTO_FIRE_MIN_DELAY = 0.5;
/** 자동 발사의 기본 차지 비율. 깊은 잠 노드가 100%까지 올린다. */
export const AUTO_FIRE_RATIO = 0.7;
/** 카메라가 따라가지 않는 공격은 동시에 세 발까지(연속공격·자동 발사·덜 모은 공격이 함께 쓴다). */
export const MAX_BACKGROUND_SHOTS = 3;

/** 자동 발사로 동시에 날릴 수 있는 공격 수: 간격을 줄일수록 늘어난다. */
export function autoShotSlots(stats: Pick<PartyStats, 'autoFire' | 'autoFireDelay'>): number {
  if (!stats.autoFire) return 0;
  return Math.min(MAX_BACKGROUND_SHOTS, 1 + Math.ceil((AUTO_FIRE_DELAY - (stats.autoFireDelay ?? AUTO_FIRE_DELAY)) / 0.6 - 1e-9));
}

/** 노드 효과가 바꿀 수 있는 능력치 경로. */
export const STAT_KEYS = [
  'chargeTime', 'sway', 'flightSpeed', 'goldMult', 'autoFire', 'autoFireDelay', 'autoCharge', 'autoAim', 'overtime', 'barrage',
  'sword.center', 'sword.distance', 'sword.expand', 'sword.draw', 'sword.crush', 'sword.pressure',
  'sword.power', 'sword.halfWidth', 'sword.keep',
  'archer.draw', 'archer.crush', 'archer.crit',
  'archer.power', 'archer.halfWidth', 'archer.pierceKeep',
  'archer.multi', 'archer.arrows', 'archer.fan', 'archer.volley', 'archer.focus', 'archer.homing', 'archer.ricochet', 'archer.speed', 'archer.sway',
  'archer.firstCrit', 'archer.smallKeep', 'archer.killRefund', 'archer.afterimage', 'archer.critBurst', 'archer.critStreak',
  'archer.structureBreak', 'archer.bossPin', 'archer.heavyCenter', 'archer.chargeTime', 'archer.thick', 'archer.tail', 'archer.bigCharge', 'archer.zigzag',
  'mage.chain', 'mage.rim', 'mage.split', 'mage.fragments', 'mage.burn',
  'mage.power', 'mage.halfWidth', 'mage.radius', 'mage.cost',
  'bless.power', 'bless.speed', 'bless.range', 'bless.time', 'bless.every', 'bless.share',
  'unlock.archer', 'unlock.mage', 'unlock.priest',
  'union.power', 'union.cooldownMult', 'union.size', 'union.gold',
  'house.hp', 'house.fence', 'house.spikes', 'house.rest', 'house.tidy', 'house.tower',
  'item.pillow', 'item.clock', 'item.fan', 'item.sofa', 'item.sprinkler',
  'device.power', 'device.speed', 'device.range', 'device.pierce',
  'relic.moons', 'relic.split', 'relic.flame', 'relic.judgment', 'relic.echo', 'relic.lightning', 'relic.pull', 'relic.eruption',
  'relic.element', 'relic.haste', 'relic.quake', 'relic.freeze', 'relic.giant', 'relic.reset', 'relic.breath', 'relic.knights',
  'crit.chance', 'crit.damage', 'boost.full', 'boost.auto', 'boost.sun', 'gold.double', 'cost.mult', 'boss.mult', 'reach.power', 'yard.income',
] as const;
export type StatKey = (typeof STAT_KEYS)[number];

/** 궁수 타입 능력치의 기본값(노드를 하나도 안 찍었을 때). 손으로 만든 PartyStats에도 펼쳐 쓴다. */
export const ARCHER_DEFAULTS = {
  mode: 'pierce', merged: false, arrows: 3, fanDeg: 12, volley: 0.45, focus: 0, homing: 0, ricochet: 0, speed: 1, sway: 1,
  firstCrit: false, smallKeep: 0, killRefund: 0, afterimage: 0, critBurst: 0, critStreak: 0, structureBreak: 0, bossPin: 0,
  heavyCenter: false, look: { thick: false, tail: false, bigCharge: false, zigzag: 0 },
} as const satisfies Omit<PartyStats['archer'], 'power' | 'halfWidth' | 'pierceKeep'>;

/** archer.pierceKeep·sword.keep 상한. */
export const SAVE_CAP = 0.95;

/** 보통 몬스터의 몸 반지름(m). */
const BODY = 0.5;

const OP_ORDER = ['add', 'mul', 'set'] as const;

/** Pierce 갈래의 뿌리 노드. 이것과 그 아래 노드는 합쳐지기 전 Multishot 가벼운 화살의 폭·관통에 붙지 않는다. */
const PIERCE_ROOT = 'archer_keep';
const TRUNK_KEYS = ['archer.halfWidth', 'archer.pierceKeep'] as const;

/** PIERCE_ROOT와 그것을 (거쳐) 요구하는 노드 id */
function pierceSubtree(data: GameData): Set<string> {
  const out = new Set([PIERCE_ROOT]);
  for (let grew = true; grew;) {
    grew = false;
    for (const n of data.nodes) {
      if (!out.has(n.id) && n.requires.some((r) => out.has(r))) { out.add(n.id); grew = true; }
    }
  }
  return out;
}

export function computeStats(progress: Progress, data: GameData): PartyStats {
  const c = data.classes;
  const v: Record<StatKey, number> = {
    chargeTime: c.common.chargeTime, sway: c.common.sway, flightSpeed: c.common.flightSpeed,
    goldMult: c.common.goldMult, autoFire: 0, autoFireDelay: AUTO_FIRE_DELAY, autoCharge: AUTO_FIRE_RATIO, autoAim: 0, overtime: 0, barrage: 0,
    'sword.center': 0, 'sword.distance': 0, 'sword.expand': 0, 'sword.draw': 0, 'sword.crush': 0, 'sword.pressure': 0,
    'sword.power': c.sword.power, 'sword.halfWidth': c.sword.halfWidth, 'sword.keep': c.sword.keep,
    'archer.draw': 0, 'archer.crush': 0, 'archer.crit': 0,
    'archer.power': c.archer.power, 'archer.halfWidth': c.archer.halfWidth, 'archer.pierceKeep': c.archer.pierceKeep,
    'archer.multi': 0, 'archer.arrows': ARCHER_DEFAULTS.arrows, 'archer.fan': ARCHER_DEFAULTS.fanDeg, 'archer.volley': ARCHER_DEFAULTS.volley,
    'archer.focus': 0, 'archer.homing': 0, 'archer.ricochet': 0, 'archer.speed': 1, 'archer.sway': 1,
    'archer.firstCrit': 0, 'archer.smallKeep': 0, 'archer.killRefund': 0, 'archer.afterimage': 0, 'archer.critBurst': 0, 'archer.critStreak': 0,
    'archer.structureBreak': 0, 'archer.bossPin': 0, 'archer.heavyCenter': 0, 'archer.chargeTime': 1,
    'archer.thick': 0, 'archer.tail': 0, 'archer.bigCharge': 0, 'archer.zigzag': 0,
    'mage.chain': 0, 'mage.rim': 0, 'mage.split': 0, 'mage.fragments': 0, 'mage.burn': 0,
    'mage.power': c.mage.power, 'mage.halfWidth': c.mage.halfWidth, 'mage.radius': c.mage.radius, 'mage.cost': c.mage.cost,
    'bless.power': c.priest.bless.power, 'bless.speed': c.priest.bless.speed, 'bless.range': c.priest.bless.range,
    'bless.time': c.priest.bless.time, 'bless.every': c.priest.bless.every, 'bless.share': c.priest.bless.share,
    'unlock.archer': 0, 'unlock.mage': 0, 'unlock.priest': 0,
    'union.power': 1, 'union.cooldownMult': 1, 'union.size': 1, 'union.gold': 0,
    'house.hp': 1, 'house.fence': 0, 'house.spikes': 0, 'house.rest': 1, 'house.tidy': 1, 'house.tower': 1,
    'item.pillow': 0, 'item.clock': 0, 'item.fan': 0, 'item.sofa': 0, 'item.sprinkler': 0,
    'device.power': 1, 'device.speed': 1, 'device.range': 1, 'device.pierce': 0,
    'relic.moons': 0, 'relic.split': 0, 'relic.flame': 0, 'relic.judgment': 0, 'relic.echo': 0, 'relic.lightning': 0, 'relic.pull': 0, 'relic.eruption': 0,
    'relic.element': 0, 'relic.haste': 0, 'relic.quake': 0, 'relic.freeze': 0, 'relic.giant': 0, 'relic.reset': 0, 'relic.breath': 0, 'relic.knights': 0,
    'crit.chance': 0, 'crit.damage': 1.5, 'boost.full': 1, 'boost.auto': 1, 'boost.sun': 1, 'gold.double': 0, 'cost.mult': 1, 'boss.mult': 1, 'reach.power': 0, 'yard.income': 0,
  };

  // 노드(레벨만큼), 닿은 5·10레벨 보너스(한 번씩), 가진 유물(한 번씩)이 같은 순서로 붙는다
  const sources: { id: string; effects: Effect[]; level: number }[] = [
    ...data.nodes.map((node) => ({ id: node.id, effects: node.effects, level: progress.levels[node.id] ?? 0 })),
    ...data.nodes.flatMap((node) => (node.milestones ?? [])
      .filter((m) => (progress.levels[node.id] ?? 0) >= m.level)
      .map((m) => ({ id: `${node.id}@${m.level}`, effects: m.effects, level: 1 }))),
    ...ownedRelics(progress, data).map((r) => ({ id: r.id, effects: r.effects, level: 1 })),
  ];
  // 줄기: Pierce 갈래 노드를 뺀 궁수 반폭·관통(합쳐지기 전 Multishot 가벼운 화살용)
  const pierceNodes = pierceSubtree(data);
  const trunk: Record<(typeof TRUNK_KEYS)[number], number> = { 'archer.halfWidth': v['archer.halfWidth'], 'archer.pierceKeep': v['archer.pierceKeep'] };
  const apply = (into: Record<string, number>, key: string, op: (typeof OP_ORDER)[number], value: number, level: number): void => {
    if (op === 'add') into[key] += value * level;
    else if (op === 'mul') into[key] *= value ** level;
    else into[key] = value;
  };
  for (const op of OP_ORDER) {
    for (const node of sources) {
      const level = node.level;
      if (level < 1) continue;
      const inPierce = pierceNodes.has(node.id.split('@')[0]);
      for (const e of node.effects) {
        if (e.op !== op) continue;
        if (!(e.stat in v)) throw new Error(`알 수 없는 능력치: ${e.stat} (${node.id})`);
        const key = e.stat as StatKey;
        apply(v, key, op, e.value, level);
        if (!inPierce && (TRUNK_KEYS as readonly string[]).includes(key)) apply(trunk, key, op, e.value, level);
      }
    }
  }

  // 폭이 넓어지면 그만큼 많이 맞으므로, 하나에 쓰는 힘을 줄여 날아가는 거리를 지킨다(넓힌 만큼 더 잡는다)
  const ease = (base: number, now: number): number => Math.min(1, (base + BODY) / (now + BODY));

  const cleaning = progress.cleanup.remaining > 0 ? progress.cleanup.classes : [];
  const unlocked: Record<ClassId, boolean> = {
    sword: true, archer: v['unlock.archer'] > 0, mage: v['unlock.mage'] > 0, priest: v['unlock.priest'] > 0,
  };
  const active = CLASS_ORDER.filter((cls) => unlocked[cls] && !cleaning.includes(cls));

  // 고른 주인공이 쏠 수 없으면: 고용 전이면 검사, 검사도 못 쏘면(정리 중) 활동 중인 첫 직업
  const wanted = unlocked[progress.main] ? progress.main : 'sword';
  const main = active.includes(wanted) || active.length === 0 ? wanted : active[0];
  // 궁수 보너스(조준 흔들림·차지 시간)는 궁수가 쏠 때만
  const heroMul = (key: 'archer.chargeTime' | 'archer.sway'): number => (main === 'archer' ? v[key] : 1);
  const multi = v['archer.multi'] > 0;

  return {
    active, main,
    chargeTime: v.chargeTime * heroMul('archer.chargeTime'), sway: v.sway * heroMul('archer.sway'), flightSpeed: v.flightSpeed, goldMult: v.goldMult,
    autoFire: v.autoFire > 0, autoFireDelay: Math.max(AUTO_FIRE_MIN_DELAY, v.autoFireDelay), overtime: v.overtime, barrage: v.barrage,
    autoCharge: Math.min(1, Math.max(AUTO_FIRE_RATIO, v.autoCharge)), autoAim: v.autoAim > 0,
    sword: { center: v['sword.center'], distance: v['sword.distance'], expand: v['sword.expand'], draw: v['sword.draw'], crush: v['sword.crush'], pressure: v['sword.pressure'],
      power: v['sword.power'], halfWidth: v['sword.halfWidth'], keep: Math.min(SAVE_CAP, v['sword.keep']), ease: ease(c.sword.halfWidth, v['sword.halfWidth']) },
    archer: { draw: v['archer.draw'], crush: v['archer.crush'], crit: v['archer.crit'],
      power: v['archer.power'], halfWidth: v['archer.halfWidth'], pierceKeep: Math.min(SAVE_CAP, v['archer.pierceKeep']), ease: ease(c.archer.halfWidth, v['archer.halfWidth']),
      trunk: { halfWidth: trunk['archer.halfWidth'], pierceKeep: Math.min(SAVE_CAP, trunk['archer.pierceKeep']), ease: ease(c.archer.halfWidth, trunk['archer.halfWidth']) },
      mode: progress.archerMode === 'multi' && multi ? 'multi' : 'pierce', merged: multi && (progress.levels.archer_final ?? 0) >= 5,
      arrows: Math.round(v['archer.arrows']), fanDeg: v['archer.fan'], volley: v['archer.volley'], focus: v['archer.focus'], homing: v['archer.homing'],
      ricochet: Math.round(v['archer.ricochet']), speed: v['archer.speed'], sway: v['archer.sway'], firstCrit: v['archer.firstCrit'] > 0,
      smallKeep: v['archer.smallKeep'], killRefund: v['archer.killRefund'], afterimage: v['archer.afterimage'], critBurst: v['archer.critBurst'],
      critStreak: v['archer.critStreak'], structureBreak: v['archer.structureBreak'], bossPin: v['archer.bossPin'], heavyCenter: v['archer.heavyCenter'] > 0,
      look: { thick: v['archer.thick'] > 0, tail: v['archer.tail'] > 0, bigCharge: v['archer.bigCharge'] > 0, zigzag: v['archer.zigzag'] } },
    mage: { chain: v['mage.chain'], rim: v['mage.rim'], split: v['mage.split'], fragments: v['mage.fragments'], burn: v['mage.burn'],
      power: v['mage.power'], halfWidth: v['mage.halfWidth'], radius: v['mage.radius'], cost: v['mage.cost'] },
    priest: { power: c.priest.power, halfWidth: c.priest.halfWidth },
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
      critChance: v['crit.chance'], critDamage: v['crit.damage'], boostFull: v['boost.full'], boostAuto: v['boost.auto'], boostSun: v['boost.sun'],
      greed: v['gold.double'], costMult: v['cost.mult'], bossMult: v['boss.mult'], reachPower: v['reach.power'], yardIncome: v['yard.income'],
    },
  };
}

/** 해금된 직업 전부(정리 중인 직업 포함), CLASS_ORDER 순서. */
export function unlockedClasses(p: Progress, data: GameData): ClassId[] {
  return computeStats({ ...p, cleanup: { classes: [], remaining: 0 } }, data).active;
}
