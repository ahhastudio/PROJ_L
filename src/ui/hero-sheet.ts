// 영웅 상태표: 지금 노드 레벨로 계산한 능력치를 영웅마다 몇 줄로 보여 준다.
// 노드를 고르면 그 노드를 한 단계 더 올렸을 때의 값도 함께 계산해, 바뀌는 줄을 표시한다.
import { hasMultishot } from '../sim/progress';
import { computeStats } from '../sim/stats';
import { tr } from '../i18n';
import { CLASS_ORDER, type ClassId, type GameData, type PartyStats, type Progress } from '../sim/types';
import { formatNumber } from './format';

export type SheetUnit = 'power' | 'm' | 'pct' | 'x' | 's' | 'rate' | 'count' | 'deg' | 'type';
/** 'type' 줄의 값: 궁수 타입 번호. */
const ARCHER_TYPES = ['Pierce', 'Multishot', 'Both'] as const;
export interface SheetRow { label: string; unit: SheetUnit; now: number; next?: number }
export interface SheetCard { cls: ClassId | 'party'; hired: boolean; rows: SheetRow[] }

/** 영웅마다 보여 줄 줄. 공격하는 셋은 위력·폭·특기, 성직자는 축복. 궁수는 타입, Multishot을 열었으면 화살 수·부채 각도까지. */
function heroRows(cls: ClassId, s: PartyStats, multishot: boolean): Omit<SheetRow, 'next'>[] {
  switch (cls) {
    case 'sword': return [
      { label: 'Power', unit: 'power', now: s.sword.power },
      { label: 'Width', unit: 'm', now: s.sword.halfWidth * 2 },
      { label: 'Power kept per hit', unit: 'pct', now: s.sword.keep },
      { label: 'Center Cut', unit: 'pct', now: s.sword.center ?? 0 },
      { label: 'Long Arc', unit: 'pct', now: s.sword.distance ?? 0 },
      { label: 'Flash Draw', unit: 'pct', now: s.sword.draw ?? 0 },
    ];
    case 'archer': return [
      { label: 'Power', unit: 'power', now: s.archer.power },
      { label: 'Width', unit: 'm', now: s.archer.halfWidth * 2 },
      { label: 'Power kept when piercing', unit: 'pct', now: s.archer.pierceKeep },
      { label: 'Overcharge', unit: 'pct', now: s.archer.draw ?? 0 },
      { label: 'Siege Arrow', unit: 'pct', now: s.archer.crush ?? 0 },
      { label: 'Deadeye', unit: 'pct', now: s.archer.crit ?? 0 },
      { label: 'Type', unit: 'type', now: s.archer.merged ? 2 : s.archer.mode === 'multi' ? 1 : 0 },
      ...(multishot ? [
        { label: 'Arrows', unit: 'count', now: s.archer.arrows },
        { label: 'Fan', unit: 'deg', now: s.archer.fanDeg },
      ] as const : []),
    ];
    case 'mage': return [
      { label: 'Power', unit: 'power', now: s.mage.power },
      { label: 'Blast radius', unit: 'm', now: s.mage.radius },
      { label: 'Power spent per kill', unit: 'x', now: s.mage.cost },
      { label: 'Chain Reaction', unit: 'power', now: s.mage.chain ?? 0 },
      { label: 'Scatterfire', unit: 'pct', now: (s.mage.split ?? 0) + (s.mage.fragments ?? 0) },
      { label: 'Hellfire', unit: 'pct', now: s.mage.burn ?? 0 },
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
      ];
    }
  }
}

function partyRows(s: PartyStats): Omit<SheetRow, 'next'>[] {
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
  const withNext = (rows: Omit<SheetRow, 'next'>[], later: Omit<SheetRow, 'next'>[] | null): SheetRow[] =>
    rows.map((r, i) => {
      const next = later?.[i].now;
      return next !== undefined && Math.abs(next - r.now) > 1e-9 * Math.max(1, Math.abs(r.now)) ? { ...r, next } : { ...r };
    });
  // 미리 보기로 새로 생기는 줄은 보이지 않는다(줄은 지금 것만 그린다). 그래서 둘 다 지금 기준으로 고른다.
  const multishot = hasMultishot(progress, data);
  const cards: SheetCard[] = CLASS_ORDER.map((cls) => ({
    cls, hired: hiredOf(s, cls) || (after ? hiredOf(after, cls) : false),
    rows: withNext(heroRows(cls, s, multishot), after ? heroRows(cls, after, multishot) : null),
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
    case 'count': return String(Math.round(v));
    case 'deg': return `${Math.round(v)}°`;
    case 'type': return tr(ARCHER_TYPES[Math.round(v)] ?? ARCHER_TYPES[0]);
  }
}
