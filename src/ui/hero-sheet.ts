// 영웅 상태표: 지금 노드 레벨로 계산한 능력치를 영웅마다 몇 줄로 보여 준다.
// 노드를 고르면 그 노드를 한 단계 더 올렸을 때의 값도 함께 계산해, 바뀌는 줄을 표시한다.
import { computeStats } from '../sim/stats';
import { CLASS_ORDER, type ClassId, type GameData, type PartyStats, type Progress } from '../sim/types';
import { grenadePower } from '../sim/raid';
import { raidBlessing } from '../sim/blessing';
import { formatNumber } from './format';

export type SheetUnit = 'power' | 'm' | 'pct' | 'x' | 's' | 'rate';
export interface SheetRow { label: string; unit: SheetUnit; now: number; next?: number }
export interface SheetCard { cls: ClassId | 'party'; hired: boolean; rows: SheetRow[] }

/** 줄 이름마다 무엇을 하는 능력치인지 한 줄로(마우스를 올리면 뜬다) */
export const STAT_HINTS: Record<string, string> = {
  'Power': "Damage of a fully charged attack.",
  'Width': "How wide the attack sweeps from side to side.",
  'Power kept per hit': "The blade loses less power on each enemy, so it flies farther.",
  'Center Cut': "Extra damage to enemies hit by the middle half of the blade.",
  'Long Arc': "Extra damage that grows with distance, up to this much at 120 m.",
  'Flash Draw': "Extra power when the sword is fully charged.",
  'Raid heavy swing': "In raids, every 5th swing is this much stronger and wider.",
  'Raid shove': "In raids, how far cut enemies are pushed back.",
  'Power kept when piercing': "The arrow loses less power on each enemy it goes through.",
  'Overcharge': "Extra power when the bow is fully charged.",
  'Stormbreaker': "Extra arrow damage to bosses and structures.",
  'Deadeye': "Chance for an arrow to land a critical hit. It also makes those hits stronger.",
  'Raid wall bounces': "In raids, how many times an arrow bounces off walls.",
  'Raid range': "In raids, how far the archer can shoot.",
  'Blast radius': "How far each fireball explosion reaches.",
  'Power spent per kill': "Power a fireball uses up on each enemy. Lower means it keeps going longer.",
  'Chain Reaction': "How many fallen enemies explode after each blast.",
  'Scatterfire': "Power of the small fireballs that fly out of each blast.",
  'Hellfire': "Power of each of the 3 burns left where the fireball lands.",
  'Raid burning ground': "In raids, how long the ground burns after a blast.",
  'Raid wildfire reach': "In raids, how far fire spreads when a burning enemy falls.",
  'Blessing power': "How much a blessing raises the ally's attack power.",
  'Blessing speed': "How much faster the blessed ally charges and attacks.",
  'Blessing range': "How much wider the blessed ally's attacks reach.",
  'Blessing time': "How long a blessing lasts.",
  'Visits the hero every': "How often the priest blesses the hero. Lower is better.",
  'Blessing shared': "How much of the blessing the other heroes also get.",
  'Raid slow zone': "In raids, the size of the priest's slowing zone.",
  'Raid slow': "In raids, enemy speed inside the slowing zone. Lower is slower.",
  'Raid judgment': "In raids, extra damage enemies take inside the slowing zone.",
  'Raid grenade': "In raids, damage of each holy grenade the priest throws.",
  'Charge time': "How long it takes to fully charge an attack. Lower is better.",
  'Flight speed': "How fast charged attacks fly.",
  'Gold': "How much gold you earn from everything you defeat.",
};

/** 영웅마다 보여 줄 줄. 공격하는 셋은 위력·폭·특기, 성직자는 축복. */
type BaseRow = Omit<SheetRow, 'next'> & { def?: number };

/** def가 있는 줄은 값(또는 미리 본 다음 값)이 def와 다를 때만 보인다(습격 전용 줄). */
function heroRows(cls: ClassId, s: PartyStats, data: GameData): BaseRow[] {
  switch (cls) {
    case 'sword': return [
      { label: 'Power', unit: 'power', now: s.sword.power },
      { label: 'Width', unit: 'm', now: s.sword.halfWidth * 2 },
      { label: 'Power kept per hit', unit: 'pct', now: s.sword.keep },
      { label: 'Center Cut', unit: 'pct', now: s.sword.center ?? 0 },
      { label: 'Long Arc', unit: 'pct', now: s.sword.distance ?? 0 },
      { label: 'Flash Draw', unit: 'pct', now: s.sword.draw ?? 0 },
      { label: 'Raid heavy swing', unit: 'pct', now: s.sword.raidSwing ?? 0, def: 0 },
      { label: 'Raid shove', unit: 'm', now: s.sword.raidShove ?? 0, def: 0 },
    ];
    case 'archer': return [
      { label: 'Power', unit: 'power', now: s.archer.power },
      { label: 'Width', unit: 'm', now: s.archer.halfWidth * 2 },
      { label: 'Power kept when piercing', unit: 'pct', now: s.archer.pierceKeep },
      { label: 'Overcharge', unit: 'pct', now: s.archer.draw ?? 0 },
      { label: 'Stormbreaker', unit: 'pct', now: s.archer.crush ?? 0 },
      { label: 'Deadeye', unit: 'pct', now: s.archer.crit ?? 0 },
      { label: 'Raid wall bounces', unit: 'power', now: s.archer.raidBounce ?? 0, def: 0 },
      { label: 'Raid range', unit: 'x', now: s.archer.raidRange ?? 1, def: 1 },
    ];
    case 'mage': return [
      { label: 'Power', unit: 'power', now: s.mage.power },
      { label: 'Blast radius', unit: 'm', now: s.mage.radius },
      { label: 'Power spent per kill', unit: 'x', now: s.mage.cost },
      { label: 'Chain Reaction', unit: 'power', now: s.mage.chain ?? 0 },
      { label: 'Scatterfire', unit: 'pct', now: (s.mage.split ?? 0) + (s.mage.fragments ?? 0) },
      { label: 'Hellfire', unit: 'pct', now: s.mage.burn ?? 0 },
      { label: 'Raid burning ground', unit: 's', now: s.mage.raidScorch ?? 0, def: 0 },
      { label: 'Raid wildfire reach', unit: 'm', now: s.mage.raidWildfire ?? 0, def: 0 },
    ];
    case 'priest': {
      const b = s.bless;
      if (!b) return [];
      return [
        { label: 'Blessing power', unit: 'x', now: b.power },
        { label: 'Blessing speed', unit: 'x', now: b.speed },
        { label: 'Blessing range', unit: 'x', now: b.range },
        { label: 'Blessing time', unit: 's', now: b.time },
        { label: 'Visits the hero every', unit: 's', now: b.every },
        { label: 'Blessing shared', unit: 'pct', now: b.share },
        { label: 'Raid slow zone', unit: 'x', now: s.priest.raidSlowRadius ?? 1, def: 1 },
        { label: 'Raid slow', unit: 'x', now: s.priest.raidSlowFactor ?? 1, def: 1 },
        { label: 'Raid judgment', unit: 'pct', now: s.priest.raidJudgment ?? 0, def: 0 },
        ...(data.balance.raid.grenade ? [{ label: 'Raid grenade', unit: 'power' as const, now: grenadePower(raidBlessing(s), data) }] : []),
      ];
    }
  }
}

function partyRows(s: PartyStats): BaseRow[] {
  return [
    { label: 'Charge time', unit: 's', now: s.chargeTime },
    { label: 'Flight speed', unit: 'rate', now: s.flightSpeed },
    { label: 'Gold', unit: 'x', now: s.goldMult },
  ];
}

const hiredOf = (s: PartyStats, cls: ClassId): boolean => s.active.includes(cls);

/**
 * 영웅 카드 넷과 파티 공통 카드 하나. preview가 있으면 그 노드를 한 레벨 더 올린 값을 next에 넣는다
 * (값이 바뀌는 줄만). 정리 중인 영웅도 고용한 것으로 본다.
 */
export function heroSheet(progress: Progress, data: GameData, preview?: string): SheetCard[] {
  const calm = { ...progress, cleanup: { classes: [], remaining: 0 } };
  const s = computeStats(calm, data);
  let after: PartyStats | null = null;
  const node = preview ? data.nodes.find((n) => n.id === preview) : undefined;
  if (node && (progress.levels[node.id] ?? 0) < node.maxLevel) {
    after = computeStats({ ...calm, levels: { ...progress.levels, [node.id]: (progress.levels[node.id] ?? 0) + 1 } }, data);
  }
  const withNext = (rows: BaseRow[], later: BaseRow[] | null): SheetRow[] =>
    rows.flatMap((r, i) => {
      const { def, ...row } = r;
      const next = later?.[i].now;
      const out: SheetRow = next !== undefined && Math.abs(next - r.now) > 1e-9 * Math.max(1, Math.abs(r.now)) ? { ...row, next } : { ...row };
      if (def !== undefined && !(Math.abs(r.now - def) > 1e-9) && !(Math.abs((next ?? def) - def) > 1e-9)) return [];
      return [out];
    });
  const cards: SheetCard[] = CLASS_ORDER.map((cls) => ({
    cls, hired: hiredOf(s, cls) || (after ? hiredOf(after, cls) : false),
    rows: withNext(heroRows(cls, s, data), after ? heroRows(cls, after, data) : null),
  }));
  cards.push({ cls: 'party', hired: true, rows: withNext(partyRows(s), after ? partyRows(after) : null) });
  return cards;
}

/** 줄 값 글자: 위력은 큰 수 줄임, 비율은 %, 배율은 ×, 미터·초는 소수 한 자리. */
export function sheetValue(unit: SheetUnit, v: number): string {
  switch (unit) {
    // 상세창 효과 줄과 같이 1000 아래는 반올림한다
    case 'power': return v < 1000 ? String(Math.round(v)) : formatNumber(v);
    case 'pct': return `${Math.round(v * 1000) / 10}%`;
    case 'x': return `×${v < 10 ? v.toFixed(2).replace(/\.?0+$/, '') : formatNumber(v)}`;
    case 'm': return `${v < 100 ? v.toFixed(1).replace(/\.0$/, '') : formatNumber(v)}m`;
    case 's': return `${v.toFixed(2).replace(/\.?0+$/, '')}s`;
    case 'rate': return `${v < 100 ? v.toFixed(1).replace(/\.0$/, '') : formatNumber(v)}/s`;
  }
}
