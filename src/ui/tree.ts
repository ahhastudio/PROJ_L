import { houseControl, languageControl } from './language';
import { tr, bindAria, bindText } from '../i18n';
// 스킬트리 화면. 규칙(가격·구매 가능)은 src/sim/progress.ts가 정하고, 여기서는 배치·분류·표시·조작만 한다.
// 순수 함수(layoutNodes, classifyNode, describeEffects, formatCost, clampView 등)와 DOM 없는 TreeModel은 단위 테스트 대상이고,
// TreeScreen은 그 위에 SVG/DOM을 얹은 껍데기다.
import { OPTION_RANGE, SLIDERS, SLIDER_NAMES, type Options } from '../options';
import { playerLevel } from '../sim/regions';
import './tree.css';
import './portrait.css';
import { closedPath, wobbly } from './ink-shape';
import { computeStats } from '../sim/stats';
import { blessingStyle, BRANCHES, COLORS } from '../render/blessing-style';
import { skillEmblem } from './skill-icons';
import { ICON } from './hud';
import { buyNode, canBuy, nodePrice, requirementsMet } from '../sim/progress';
import { CLASS_ORDER } from '../sim/types';
import type { Branch, ClassId, GameData, NodeDef, Progress } from '../sim/types';
import { formatNumber } from './format';
import { heroSheet, sheetValue, type SheetCard } from './hero-sheet';

/** 가격·골드 표시(1.2K · 3.4M · 1.0e15). */
export const formatCost = formatNumber;

// ---------- 배치 ----------

const GRID = 140;          // 세로 이웃 사이에 이름·가격 글자 아래로도 선이 보일 만큼
const NODE_R = 26;
const UNLOCK_R = 36;
const HUB_R = 44;           // 한가운데 집
const HALO = 7;             // 구매 가능 노드를 두르는 고리 두께
const PAD = 44;
const CHAR_W = 8;           // 이름 글자 하나의 폭(보수적 추정, 14px 굵은 로마자)
const PRICE_CHAR_W = 9;
const MAX_NAME_CHARS = 14;  // 이보다 길면 줄여 쓴다(전체 이름은 상세 패널에)

export interface NodePlace { x: number; y: number; r: number; }
export interface Bounds { minX: number; minY: number; maxX: number; maxY: number; }
export interface Layout { positions: Record<string, NodePlace>; edges: { from: string; to: string }[]; bounds: Bounds; }

/** 직업 해금 노드와 뿌리(선행이 없는 노드)는 크게. */
export function isBigNode(def: NodeDef): boolean {
  return (!def.mapFrom && def.requires.length === 0) || def.effects.some((e) => e.stat.startsWith('unlock.'));
}

const HERO_BRANCHES = new Set(['sword', 'archer', 'mage', 'priest']);
/** 영웅 가지 안의 습격 전용 노드(습격 뒤에 열린다). 테두리 색으로 구분한다. */
export function isRaidNode(def: NodeDef): boolean {
  return !!def.afterRaid && HERO_BRANCHES.has(def.branch);
}

/** 지도에 쓰는 이름: 길면 줄이고 …를 붙인다. */
export function labelText(name: string): string {
  const chars = [...name];
  return chars.length > MAX_NAME_CHARS ? `${chars.slice(0, MAX_NAME_CHARS - 1).join('')}…` : name;
}

/** 노드 중심 기준 글자 기준선(SVG text의 y). */
export function labelBaselines(r: number): { name: number; price: number } {
  return { name: r + 22, price: r + 40 };
}

export interface LabelBox { x0: number; y0: number; x1: number; y1: number; }
/** 노드 아래 이름·가격 글자 상자(세계 좌표, 보수적 폭). 가격은 최대 6글자(1.2e15)로 본다. */
export function labelBoxes(def: NodeDef, place: NodePlace): { name: LabelBox; price: LabelBox } {
  const base = labelBaselines(place.r);
  const nameW = [...labelText(def.name)].length * CHAR_W;
  const priceW = 6 * PRICE_CHAR_W;
  const at = (w: number, baseline: number, up: number, down: number): LabelBox =>
    ({ x0: place.x - w / 2, x1: place.x + w / 2, y0: place.y + baseline - up, y1: place.y + baseline + down });
  return { name: at(nameW, base.name, 13, 4), price: at(priceW, base.price, 11, 3) };
}

/** 노드가 차지하는 원(고리 포함). */
export function nodeCircle(place: NodePlace): { x: number; y: number; r: number } {
  return { x: place.x, y: place.y, r: place.r + HALO };
}

/** pos 격자를 화면 좌표로(위가 y 음수). 경계에는 이름·가격 글자 자리를 포함한다. */
export function layoutNodes(nodes: NodeDef[]): Layout {
  const positions: Record<string, NodePlace> = {};
  const edges: { from: string; to: string }[] = [];
  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const n of nodes) {
    const r = isBigNode(n) ? UNLOCK_R : NODE_R;
    const x = n.pos[0] * GRID;
    const y = n.pos[1] * GRID;
    positions[n.id] = { x, y, r };
    bounds.minX = Math.min(bounds.minX, x - r - PAD);
    bounds.maxX = Math.max(bounds.maxX, x + r + PAD);
    bounds.minY = Math.min(bounds.minY, y - r - PAD);
    bounds.maxY = Math.max(bounds.maxY, y + r + 48 + PAD);
    for (const from of n.requires) edges.push({ from, to: n.id });
  }
  return { positions, edges, bounds };
}

// 지도에서는 공통 고리와 여섯 가지로 묶는다. 그룹 밖의 구매 조건은 원래 requires에 남긴다.
function shortcutGroup(n: NodeDef): Branch {
  return n.effects.some(e => e.stat === 'house.rest') ? 'combo' : n.branch;
}

function mapGroup(n: NodeDef): Branch {
  if (n.branch === 'lazy') return 'common';
  if (n.branch === 'item') return 'house';
  return shortcutGroup(n);
}

interface MapEdge {
  from: string | null;
  to: string;
  roots?: string[];
  ring?: boolean;
  spoke?: boolean;
}

// 검사는 집에서 직접, 다른 영웅은 양옆과 아래, 합동기와 방어는 대각선으로 뻗는다.
const exits = {
  sword: [0, 0], archer: [1, 0], mage: [0, 1], priest: [-1, 0],
  combo: [1, -1], house: [-1, 2],
} as const;
// 대각선 두 가지의 갈림길. 그 자리에 놓인 노드(폭신한 침대·베개 대포)가 곧 갈림길이 된다.
export const forks: Record<string, { x: number; y: number }> = {
  combo: { x: 2 * GRID, y: -2 * GRID },
  house: { x: -2 * GRID, y: 3 * GRID },
};

/**
 * 지도의 선. 노드마다 선은 하나만 들어온다: 고리는 집에서 퍼져 나가는 나무로 잇고(고를 수 있으면 구매 조건으로 이어진 쪽),
 * 가지 안에서 조건이 여럿이면 옆 칸에 있는 것 하나만 긋는다. 가지는 고리의 연결점(또는 갈림길)에서 뿌리로 뻗는다.
 */
export function mapBranches(nodes: NodeDef[]): MapEdge[] {
  const groups = new Map(nodes.map(n => [n.id, mapGroup(n)]));
  const byId = new Map(nodes.map(n => [n.id, n]));
  const common = nodes.filter(n => groups.get(n.id) === 'common');
  const key = (x: number, y: number) => `${x},${y}`;
  const at = new Map(common.map(n => [key(n.pos[0], n.pos[1]), n]));
  const near = (a: NodeDef, b: NodeDef) => Math.abs(a.pos[0] - b.pos[0]) <= 1 && Math.abs(a.pos[1] - b.pos[1]) <= 1;
  const paths: MapEdge[] = [];
  for (const [branch, [x, y]] of Object.entries(exits)) {
    const anchor = at.get(key(x, y));
    if (!anchor && branch !== 'sword') continue;
    const roots: string[] = [];
    for (const n of nodes) {
      if (groups.get(n.id) !== branch) continue;
      if (n.mapFrom) {
        paths.push({ from: n.mapFrom, to: n.id });
        continue;
      }
      const parents = n.requires.filter(id => groups.get(id) === branch);
      if (!parents.length) { roots.push(n.id); continue; }
      const from = parents.find(id => near(byId.get(id)!, n)) ?? parents[0];
      paths.push({ from, to: n.id });
    }
    if (!roots.length) continue;
    const fork = forks[branch];
    if (fork && anchor) {
      paths.push({ from: anchor.id, to: branch, roots, spoke: true });
      for (const id of roots) {
        const n = byId.get(id)!;
        if (n.pos[0] * GRID !== fork.x || n.pos[1] * GRID !== fork.y) paths.push({ from: branch, to: id });
      }
    } else {
      for (const id of roots) paths.push({ from: anchor?.id ?? null, to: id, spoke: true });
    }
  }
  // 집 바로 옆 공통 기술 세 칸에서 이웃 칸으로 한 줄씩 뻗는다.
  const placed = new Set<string>();
  for (const n of common) {
    if (Math.abs(n.pos[0]) + Math.abs(n.pos[1]) !== 1) continue;
    placed.add(key(n.pos[0], n.pos[1]));
    paths.push({ from: null, to: n.id });
  }
  for (let grew = true; grew;) {
    grew = false;
    const found: [NodeDef, NodeDef][] = [];
    for (const n of common) {
      if (placed.has(key(n.pos[0], n.pos[1]))) continue;
      const around = [[0, -1], [1, 0], [0, 1], [-1, 0]]
        .map(([dx, dy]) => key(n.pos[0] + dx, n.pos[1] + dy))
        .filter(k => placed.has(k)).map(k => at.get(k)!);
      if (!around.length) continue;
      found.push([n, around.find(p => n.requires.includes(p.id) || p.requires.includes(n.id)) ?? around[0]]);
    }
    for (const [child, parent] of found) {
      placed.add(key(child.pos[0], child.pos[1]));
      paths.push({ from: parent.id, to: child.id, ring: true });
      grew = true;
    }
  }
  return paths;
}

/** 배치상 거치는 노드가 아직 숨겨져 있어도 보이는 가지의 선은 집까지 이어 준다. */
export function visibleBranches(edges: readonly MapEdge[], shown: ReadonlySet<string>): Set<string> {
  const incoming = new Map(edges.map(e => [e.to, e]));
  const visible = new Set<string>();
  for (const edge of edges) {
    if (!shown.has(edge.to) && !edge.roots?.some(id => shown.has(id))) continue;
    let link: MapEdge | undefined = edge;
    while (link && !visible.has(link.to)) {
      visible.add(link.to);
      link = link.from ? incoming.get(link.from) : undefined;
    }
  }
  return visible;
}

// ---------- 상태 분류 ----------

export type NodeKind = 'locked' | 'too-expensive' | 'affordable' | 'maxed';
export interface NodeState {
  kind: NodeKind;
  level: number;
  maxLevel: number;
  bought: boolean;            // 레벨 1 이상
  cost: number | null;        // 다음 레벨 가격(최대면 null)
  shortfall: number;          // 모자란 골드(살 수 있거나 잠겼으면 0)
  missing: string[];          // locked일 때 선행 후보(OR) 노드 id
}

export function classifyNode(def: NodeDef, p: Progress, data: GameData): NodeState {
  const level = p.levels[def.id] ?? 0;
  const base = { level, maxLevel: def.maxLevel, bought: level >= 1 };
  if (level >= def.maxLevel) return { ...base, kind: 'maxed', cost: null, shortfall: 0, missing: [] };
  const cost = nodePrice(p, def, data);
  if (!requirementsMet(p, def)) return { ...base, kind: 'locked', cost, shortfall: 0, missing: def.requires.filter(id => !p.levels[id]) };
  if (canBuy(p, def.id, data)) return { ...base, kind: 'affordable', cost, shortfall: 0, missing: [] };
  return { ...base, kind: 'too-expensive', cost, shortfall: cost - p.gold, missing: [] };
}

/** 집에 붙은 공통 기술은 구매 전에 이름과 선행 조건을 미리 보여 준다. */
function hubSkill(n: NodeDef): boolean {
  return n.branch === 'common' && Math.max(Math.abs(n.pos[0]), Math.abs(n.pos[1])) === 1;
}

export function visibleNodes(p: Progress, data: GameData): string[] {
  return data.nodes.filter((n) => hubSkill(n) || (p.levels[n.id] ?? 0) >= 1 || requirementsMet(p, n)).map((n) => n.id);
}

// ---------- 글자 ----------

interface StatText { label: string; unit?: 'pct' | 'm' | 'power' }
const STAT_TEXT: Record<string, StatText> = {
  chargeTime: { label: 'Charge time' }, sway: { label: 'Aim sway' }, flightSpeed: { label: 'Flight speed' },
  goldMult: { label: 'Gold', unit: 'pct' }, autoFire: { label: 'Auto fire' }, autoFireDelay: { label: 'Auto fire delay (s)' },
  overtime: { label: 'Ally overtime (s)' }, barrage: { label: 'Attacks in flight' },
  'sword.center': { label: 'Center Cut', unit: 'pct' },
  'sword.distance': { label: 'Long Arc', unit: 'pct' },
  'sword.expand': { label: 'Horizon', unit: 'pct' },
  'sword.draw': { label: 'Flash Draw', unit: 'pct' },
  'sword.crush': { label: 'Siegebreaker', unit: 'pct' },
  'sword.pressure': { label: 'Blade width', unit: 'm' },
  'sword.power': { label: 'Blade power', unit: 'power' }, 'sword.halfWidth': { label: 'Blade width', unit: 'm' }, 'sword.keep': { label: 'Blade power saved', unit: 'pct' },
  'archer.draw': { label: 'Overcharge', unit: 'pct' },
  'archer.crush': { label: 'Stormbreaker', unit: 'pct' },
  'archer.crit': { label: 'Deadeye', unit: 'pct' },
  'archer.power': { label: 'Arrow power', unit: 'power' }, 'archer.halfWidth': { label: 'Zigzag Flight', unit: 'm' },
  'archer.pierceKeep': { label: 'Power kept when piercing', unit: 'pct' },
  'mage.chain': { label: 'Chain Reaction' },
  'mage.rim': { label: 'Shock Front', unit: 'pct' },
  'mage.split': { label: 'Scatterfire', unit: 'pct' },
  'mage.fragments': { label: 'Firestorm', unit: 'pct' },
  'mage.burn': { label: 'Hellfire', unit: 'pct' },
  'mage.power': { label: 'Fireball power', unit: 'power' }, 'mage.halfWidth': { label: 'Fireball width', unit: 'm' },
  'mage.radius': { label: 'Blast radius', unit: 'm' }, 'mage.cost': { label: 'Piercing cost' },
  'bless.power': { label: 'Blessing power', unit: 'pct' }, 'bless.speed': { label: 'Blessing speed', unit: 'pct' },
  'bless.range': { label: 'Blessing range', unit: 'pct' }, 'bless.time': { label: 'Blessing time' },
  'bless.every': { label: 'Priest visits every' }, 'bless.share': { label: 'Blessing shared', unit: 'pct' },
  'union.power': { label: 'Team attack power' }, 'union.cooldownMult': { label: 'Team cooldown' },
  'house.hp': { label: 'House toughness', unit: 'pct' }, 'house.fence': { label: 'Fence strength' },
  'house.spikes': { label: 'Spike damage (health/s)', unit: 'pct' }, 'house.rest': { label: 'Rest', unit: 'pct' },
  'house.tidy': { label: 'Cleanup time' }, 'house.tower': { label: 'Ally firing interval' },
  'item.pillow': { label: 'Pillow Cannon level' }, 'item.clock': { label: 'Alarm Clock level' }, 'item.fan': { label: 'Electric Fan level' },
  'item.sofa': { label: 'Sofa Barricade level' }, 'item.sprinkler': { label: 'Sprinkler level' },
  'device.power': { label: 'Device damage', unit: 'pct' }, 'device.speed': { label: 'Device reload time', unit: 'pct' },
  'device.range': { label: 'Device reach', unit: 'pct' }, 'device.pierce': { label: 'Fan pellets pierce' },
  'sword.raidSwing': { label: 'Raid heavy swing', unit: 'pct' }, 'sword.raidShove': { label: 'Raid shove', unit: 'm' },
  'mage.raidScorch': { label: 'Raid burning ground (s)' }, 'mage.raidWildfire': { label: 'Raid wildfire reach', unit: 'm' },
  'priest.raidSlowRadius': { label: 'Raid slow zone' }, 'priest.raidSlowFactor': { label: 'Raid slow' }, 'priest.raidJudgment': { label: 'Raid judgment', unit: 'pct' },
  'crit.damage': { label: 'Crit damage' },
  'archer.raidBounce': { label: 'Raid wall bounces' }, 'archer.raidRange': { label: 'Raid range' },
  'crit.chance': { label: 'Crit chance', unit: 'pct' },
  'union.size': { label: 'Team attack size' }, 'union.gold': { label: 'Team attack gold', unit: 'pct' },
};
const UNLOCK_NAME: Record<string, string> = { 'unlock.archer': 'Archer', 'unlock.mage': 'Mage', 'unlock.priest': 'Priest' };

function trim(v: number, digits: number): string {
  return String(Number(v.toFixed(digits)));
}

function amount(stat: StatText, op: 'add' | 'mul', v: number): string {
  if (op === 'mul') return `×${v.toFixed(2)}`;
  const sign = v < 0 ? '-' : '+';
  const a = Math.abs(v);
  if (stat.unit === 'pct') return `${sign}${trim(a * 100, 1)}%`;
  if (stat.unit === 'm') return `${sign}${trim(a, 2)}m`;
  return `${sign}${trim(a, 2)}`;
}

/** 효과를 줄마다 "이름 현재 → 다음"으로. 최대 레벨이면 "이름 현재 (최대)". */
export function describeEffects(def: NodeDef, level: number): string[] {
  const maxed = level >= def.maxLevel;
  return def.effects.map((e) => {
    if (e.op === 'set') {
      const unlock = UNLOCK_NAME[e.stat];
      if (unlock) return tr(maxed ? '{0} joins (max)' : '{0} joins (no → yes)', tr(unlock));
      const label = STAT_TEXT[e.stat]?.label ?? e.stat;
      return tr(maxed ? '{0} (max)' : '{0} (off → on)', tr(label));
    }
    const st = STAT_TEXT[e.stat] ?? { label: e.stat };
    const at = (lv: number) => (e.op === 'add' ? amount(st, 'add', e.value * lv) : amount(st, 'mul', e.value ** lv));
    return maxed ? tr('{0} (max)', `${tr(st.label)} ${at(level)}`) : `${tr(st.label)} ${at(level)} → ${at(level + 1)}`;
  });
}

/** 전투 수치 자체는 반올림하지 않는다. 배율과 거리·시간은 소수부가 필요한 값이다. */
function upgradeEffects(def: NodeDef, level: number, p: Progress, data: GameData): string[] {
  const lines = describeEffects(def, level);
  const maxed = level >= def.maxLevel;
  const current = computeStats(p, data);
  const next = maxed ? null : computeStats({ ...p, levels: { ...p.levels, [def.id]: level + 1 } }, data);
  for (const [i, effect] of def.effects.entries()) {
    const key = effect.stat, stat = STAT_TEXT[key];
    if (!stat || effect.op === 'set' || (maxed && stat.unit !== 'power' && !key.startsWith('bless.') && key !== 'archer.halfWidth')) continue;
    const read = (from: typeof current): unknown => key.split('.').reduce<unknown>((o, field) =>
      o && typeof o === 'object' ? (o as Record<string, unknown>)[field] : undefined, from);
    const a = read(current), b = next ? read(next) : a;
    if (typeof a !== 'number' || typeof b !== 'number') continue;
    const fmt = (n: number) => {
      if (key === 'bless.time' || key === 'bless.every') return trim(n, 2) + ' s';
      if (BRANCHES.includes(key)) return '×' + trim(n, 3);
      if (stat.unit === 'power') return String(Math.round(n));
      if (stat.unit === 'pct') return trim(n * 100, 1) + '%';
      if (key.endsWith('.halfWidth')) return trim(n * 2, 2) + ' m';
      if (key === 'union.power') return '×' + trim(n, 3);
      return trim(n, 3) + (stat.unit === 'm' ? ' m' : key === 'chargeTime' ? ' s' : key === 'flightSpeed' ? ' m/s' : '');
    };
    const currentValue = tr(stat.label) + '  ' + fmt(a);
    lines[i] = maxed ? tr('{0} (max)', currentValue) : currentValue + ' → ' + fmt(b);
  }
  return lines;
}

// ---------- 이동·확대 ----------

export interface View { scale: number; tx: number; ty: number; }   // 화면 = 세계 × scale + (tx, ty)
export interface Size { w: number; h: number; }
export const MIN_SCALE = 0.25;
export const MAX_SCALE = 3;

// 작은 화면에서도 전체 지도가 한 번에 들어가는 배율까지는 축소할 수 있다.
function minScale(b: Bounds, size: Size): number {
  return Math.min(MIN_SCALE, size.w / (b.maxX - b.minX), size.h / (b.maxY - b.minY));
}

function clampAxis(t: number, min: number, max: number, scale: number, size: number): number {
  if ((max - min) * scale <= size) return size / 2 - ((min + max) / 2) * scale;
  return Math.min(-min * scale, Math.max(size - max * scale, t));
}

/** 배율을 한계 안으로, 내용이 화면 밖으로 밀려나지 않게 이동을 제한한다. 내용이 더 작으면 가운데. */
export function clampView(v: View, b: Bounds, size: Size): View {
  const scale = Math.min(MAX_SCALE, Math.max(minScale(b, size), v.scale));
  return { scale, tx: clampAxis(v.tx, b.minX, b.maxX, scale, size.w), ty: clampAxis(v.ty, b.minY, b.maxY, scale, size.h) };
}

/** 열 때의 뷰: 배율 1, 뿌리(세계 원점)가 화면 중앙. */
export function initialView(layout: Layout, size: Size): View {
  return clampView({ scale: 1, tx: size.w / 2, ty: size.h / 2 }, layout.bounds, size);
}

/** 첫 화면은 집을 중심에 고정한다. 좁은 화면에서도 한 칸 거리의 기술과 가격이 잘리지 않게 한다. */
export function hubView(layout: Layout, ids: readonly string[], size: Size): View {
  const starter = !ids.includes('sword_edge');
  const preferred = starter ? 1.18 : Math.max(.82, fitView(layout, ids, size, true).scale);
  const scale = Math.min(preferred, size.w / (2 * (GRID + 76)), size.h / (2 * (GRID + 82)));
  return clampView({ scale, tx: size.w / 2, ty: size.h / 2 }, layout.bounds, size);
}

/** 이 노드들이 다 들어오게(배율은 1까지만, 너무 작아지지 않게) 화면 가운데에 맞춘 뷰. */
export function fitView(layout: Layout, ids: readonly string[], size: Size, hub = false): View {
  const b: Bounds = hub ? { minX: -HUB_R, minY: -HUB_R, maxX: HUB_R, maxY: HUB_R } : { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const id of ids) {
    const p = layout.positions[id];
    b.minX = Math.min(b.minX, p.x - p.r - PAD);
    b.maxX = Math.max(b.maxX, p.x + p.r + PAD);
    b.minY = Math.min(b.minY, p.y - p.r - PAD / 2);
    b.maxY = Math.max(b.maxY, p.y + p.r + 48);
  }
  const scale = Math.min(1, size.w / (b.maxX - b.minX), size.h / (b.maxY - b.minY));
  return clampView({ scale, tx: size.w / 2 - ((b.minX + b.maxX) / 2) * scale, ty: size.h / 2 - ((b.minY + b.maxY) / 2) * scale }, layout.bounds, size);
}

/** (px, py) 아래의 세계 좌표를 고정한 채 factor배 확대·축소. */
export function zoomAt(v: View, factor: number, px: number, py: number, b: Bounds, size: Size): View {
  const scale = Math.min(MAX_SCALE, Math.max(minScale(b, size), v.scale * factor));
  const k = scale / v.scale;
  return clampView({ scale, tx: px - (px - v.tx) * k, ty: py - (py - v.ty) * k }, b, size);
}

// ---------- 모델(DOM 없음) ----------

export interface Detail {
  id: string; title: string; desc: string; kind: NodeKind;
  level: string; cost: string | null; effects: string[];
  reason: string | null; canBuy: boolean;
}

/**
 * 선택과 구매. 계약: buySelected()는 넘겨받은 Progress에 sim의 buyNode를 직접 호출하고(골드·레벨이 바뀐다),
 * 성공했을 때만 onBuy(nodeId)를 부른다. 저장·파티 갱신은 onBuy를 받은 쪽 몫.
 */
export class TreeModel {
  selected: string | null = null;
  private progress: Progress;
  constructor(readonly data: GameData, progress: Progress, private readonly onBuy: (nodeId: string) => void) {
    this.progress = progress;
  }
  setProgress(p: Progress): void { this.progress = p; }
  getProgress(): Progress { return this.progress; }
  select(id: string | null): void { this.selected = id; }
  state(id: string): NodeState {
    return classifyNode(this.def(id), this.progress, this.data);
  }
  /** 집 주변 공통 기술과 이미 해금된 기술의 이름을 공개한다. */
  revealed(id: string): boolean { return hubSkill(this.def(id)) || this.state(id).kind !== 'locked'; }
  /** 별도 가격 공식을 쓰지 않고, 보유 유물과 최대 레벨을 포함한 실제 구매로 견적을 계산한다. */
  quote(limit: number): { count: number; cost: number } {
    const p = { ...this.progress, levels: { ...this.progress.levels } };
    let count = 0, cost = 0;
    if (this.selected) {
      const def = this.def(this.selected);
      while (count < limit && canBuy(p, def.id, this.data)) {
        cost += nodePrice(p, def, this.data);
        buyNode(p, def.id, this.data);
        count++;
      }
    }
    return { count, cost };
  }
  buySelected(limit = 1): boolean {
    if (!this.selected) return false;
    let count = 0;
    while (count < limit && buyNode(this.progress, this.selected, this.data)) count++;
    if (!count) return false;
    this.onBuy(this.selected);
    return true;
  }
  detail(): Detail | null {
    if (!this.selected) return null;
    const def = this.def(this.selected);
    const s = this.state(def.id);
    const hidden = s.kind === 'locked' && !hubSkill(def);
    let reason: string | null = null;
    if (s.kind === 'locked') {
      reason = tr('Requires: {0}', s.missing.map(m => hubSkill(def) || this.revealed(m) ? tr(this.def(m).name) : '???').join(def.requiresAll ? ' + ' : tr(' or ')));
    } else if (s.kind === 'too-expensive') reason = tr('{0} more gold needed', formatCost(s.shortfall));
    else if (s.kind === 'maxed') reason = 'Max level';
    return {
      id: def.id, title: hidden ? '???' : def.name, desc: hidden ? '???' : def.desc, kind: s.kind,
      level: `${s.level} / ${s.maxLevel}`, cost: s.cost === null ? null : formatCost(s.cost),
      effects: hidden ? [] : upgradeEffects(def, s.level, this.progress, this.data), reason, canBuy: s.kind === 'affordable',
    };
  }
  def(id: string): NodeDef {
    const d = this.data.nodes.find((n) => n.id === id);
    if (!d) throw new Error(`알 수 없는 노드: ${id}`);
    return d;
  }
}

// ---------- 화면 ----------

const SVG_NS = 'http://www.w3.org/2000/svg';
const DRAG_THRESHOLD = 6;
const BRANCH_CLASS: Record<Branch, string> = {
  sword: 'b-sword', archer: 'b-archer', mage: 'b-mage', priest: 'b-priest', combo: 'b-combo', common: 'b-common', lazy: 'b-lazy', house: 'b-house', item: 'b-item',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = tr(text);
  return e;
}
function svg<K extends keyof SVGElementTagNameMap>(tag: K, cls = ''): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  if (cls) e.setAttribute('class', cls);
  return e;
}

/** 먹선을 두른 길 하나(굵은 먹선 위에 색 선). */
function inkLine(a: { x: number; y: number }, b: { x: number; y: number }): SVGGElement {
  const g = svg('g');
  for (const cls of ['case', 'core']) {
    const l = svg('line', cls);
    for (const [k, v] of [['x1', a.x], ['y1', a.y], ['x2', b.x], ['y2', b.y]] as const) l.setAttribute(k, String(v));
    g.append(l);
  }
  return g;
}

/** 직업을 나타내는 노드(얼굴을 그린다): 검사는 뿌리, 나머지는 고용 */
const HERO_NAME: Record<ClassId, string> = { sword: 'Swordsman', archer: 'Archer', mage: 'Mage', priest: 'Priest' };
const FACE_NODE: Record<ClassId, string> = { sword: 'sword_root', archer: 'archer_unlock', mage: 'mage_unlock', priest: 'priest_unlock' };
const GLIDE_MS = 320;

interface NodeView { g: SVGGElement; pop: SVGGElement; lvl: SVGTextElement; name: SVGTextElement; nameBg: SVGRectElement; price: SVGTextElement; }

export interface TreeScreenOptions {
  parent: HTMLElement;
  data: GameData;
  progress: Progress;
  /** 구매가 성공한 뒤(Progress는 이미 바뀜) 호출. 저장·파티 갱신은 여기서. */
  onBuy: (nodeId: string) => void;
  /** 돌아가기·마당으로 버튼, Esc·Space로 닫힌 뒤 호출. close()를 코드로 부를 때는 부르지 않는다. */
  onClose: () => void;
  /** 저장 초기화(확인 창에서 'Erase'를 고른 뒤). 없으면 초기화 버튼을 두지 않는다. */
  onReset?: () => void;
  /** 메인 화면으로(톱니바퀴 안) */
  onMenu?: () => void;
  onTap?: () => void;
  settings?: Options;
  onSettings?: () => void;
  /** 영웅별 최근 초당 골드(상태표에 보인다) */
  goldRate?: () => Partial<Record<ClassId, number>>;
}

/** 열자마자 결과 패널을 닫은 Space가 이어서 트리까지 닫지 않게 기다리는 시간(밀리초). */
const SPACE_GUARD_MS = 400;

export class TreeScreen {
  private readonly model: TreeModel;
  private readonly layout: Layout;
  private readonly onClose: () => void;
  private readonly observer: ResizeObserver;
  private readonly root: HTMLDivElement;
  private readonly map: HTMLDivElement;
  private readonly world: SVGGElement;
  private readonly gold: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly buyBtn: HTMLButtonElement;
  private readonly nodes = new Map<string, NodeView>();
  private readonly edgeEls: (MapEdge & { line: SVGGElement })[] = [];
  private readonly faces = new Map<ClassId | 'combo' | 'item', HTMLButtonElement>();
  /** 지금 보이는 노드(새로 나타난 것을 톡 튀어나오게 하려고 기억한다) */
  private shown: Set<string> | null = null;
  private glide = 0;
  private view: View = { scale: 1, tx: 0, ty: 0 };
  private size: Size = { w: 1, h: 1 };
  private opened = false;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private downNode: string | null = null;
  private downAt = { x: 0, y: 0 };
  private dragging = false;
  private pinchDist = 0;
  private openedAt = 0;
  private readonly confirmBox: HTMLElement | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Space' && e.target instanceof Element && e.target.closest('.language-control, .house-control')) return;
    const confirming = this.confirmBox !== null && !this.confirmBox.hidden;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (confirming) this.confirmBox!.hidden = true;
      else if (this.options && !this.options.hidden) this.options.hidden = true;
      else this.requestClose();
      return;
    }
    if (e.code !== 'Space') return;
    // 버튼에 남은 포커스로 Space가 버튼을 누르지 않게 늘 막는다
    e.preventDefault();
    if (e.repeat || confirming || performance.now() - this.openedAt < SPACE_GUARD_MS) return;
    this.requestClose();
  };

  private options: HTMLElement | null = null;
  private visited = false;
  /** 아무것도 고르지 않았을 때 패널: 살 수 있는 업그레이드 목록 또는 영웅 상태표 */
  private tab: 'upgrades' | 'stats' = 'upgrades';
  private readonly goldRate?: () => Partial<Record<ClassId, number>>;
  private readonly updateSliders: (() => void)[] = [];

  syncOptions(): void {
    for (const update of this.updateSliders) update();
  }

  constructor(o: TreeScreenOptions) {
    this.model = new TreeModel(o.data, o.progress, o.onBuy);
    this.onClose = o.onClose;
    this.goldRate = o.goldRate;
    this.layout = layoutNodes(o.data.nodes);

    this.root = el('div', 'tree-root');
    this.root.hidden = true;
    const top = el('header', 'tree-top');
    const heading = el('h1', 'tree-title');
    bindText(heading, 'Skills');
    top.append(heading, this.buildZoomButtons());
    this.gold = el('div', 'tree-gold');
    top.append(this.gold);
    const iconBtn = (cls: string, icon: string, label: string): HTMLButtonElement => {
      const x = el('button', `tree-btn tree-icon ${cls}`);
      x.type = 'button';
      x.innerHTML = icon;
      bindAria(x, label);
      return x;
    };
    const toYard = iconBtn('tree-to-yard', ICON.house, 'To the yard');
    toYard.addEventListener('click', () => this.requestClose());

    const body = el('div', 'tree-body');
    this.map = el('div', 'tree-map');
    const s = svg('svg', 'tree-svg');
    // 그늘의 빗금
    const defs = svg('defs');
    defs.innerHTML = '<pattern id="ink-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="1.7" height="6" fill="#1d1420" fill-opacity="0.34"/></pattern>';
    s.append(defs);
    this.world = svg('g');
    s.append(this.world);
    this.map.append(s);
    this.panel = el('aside', 'tree-panel');
    this.buyBtn = el('button', 'tree-btn tree-buy', 'Buy');
    this.buyBtn.type = 'button';
    this.buyBtn.addEventListener('click', () => this.purchase(1));
    body.append(this.map, this.panel);

    // 톱니바퀴 → 휴지통(저장 초기화, 확인 창을 거친다)
    if (o.onReset) {
      const onReset = o.onReset;
      const reset = iconBtn('tree-reset', ICON.trash, 'Erase save');
      const options = this.options = el('div', 'tree-options');
      options.hidden = true;
      const gear = iconBtn('tree-gear', ICON.gear, 'Options');
      const menu = el('button', 'tree-btn tree-menu');
      bindText(menu, 'Main Menu');
      menu.type = 'button';
      menu.hidden = !o.onMenu;
      menu.addEventListener('click', () => o.onMenu?.());
      gear.addEventListener('click', () => { options.hidden = !options.hidden; });
      options.append(menu, reset);
      top.append(options, gear);
      const box = el('div', 'tree-confirm');
      box.hidden = true;
      const card = el('div', 'tree-confirm-card');
      const prompt = el('p', 'tree-confirm-text');
      bindText(prompt, 'Erase your save and start over?');
      card.append(prompt);
      const row = el('div', 'tree-confirm-row');
      const yes = el('button', 'tree-btn tree-confirm-yes');
      bindText(yes, 'Erase');
      const no = el('button', 'tree-btn tree-confirm-no');
      bindText(no, 'Cancel');
      yes.type = no.type = 'button';
      row.append(no, yes);
      card.append(row);
      box.append(card);
      reset.addEventListener('click', () => { options.hidden = true; box.hidden = false; });
      no.addEventListener('click', () => { box.hidden = true; });
      yes.addEventListener('click', () => {
        box.hidden = true;
        this.model.select(null);
        onReset();
        this.refresh();
        this.setView(initialView(this.layout, this.size));
      });
      this.confirmBox = box;
    }
    top.append(toYard);
    this.root.append(top);
    const settings = o.settings;
    if (settings && this.options) {
      const panel = el('div', 'tree-volume');
      panel.append(languageControl(settings, () => {
        o.onSettings?.();
        this.refresh();
      }), houseControl(settings, () => o.onSettings?.()));
      for (const k of SLIDERS) {
        const label = el('label', '');
        const name = el('span', '');
        bindText(name, SLIDER_NAMES[k]);
        const bar = el('input', 'tree-volume-bar'), value = el('b', '');
        const [lo, hi] = OPTION_RANGE[k];
        bar.type = 'range';
        bar.min = String(lo);
        bar.max = String(hi);
        bar.step = '0.05';
        bindAria(bar, SLIDER_NAMES[k]);
        bar.addEventListener('input', () => {
          settings[k] = Number(bar.value);
          this.syncOptions();
          o.onSettings?.();
        });
        this.updateSliders.push(() => {
          bar.value = String(settings[k]);
          value.textContent = Math.round(settings[k] * 100) + '%';
        });
        label.append(name, bar, value);
        panel.append(label);
      }
      this.syncOptions();
      this.root.append(panel);
    }
    this.root.append(this.buildFaces(), body);
    this.root.addEventListener('click', e => {
      if ((e.target as Element).closest('button:not(.tree-buy)')) o.onTap?.();
    });
    if (this.confirmBox) this.root.append(this.confirmBox);
    o.parent.append(this.root);

    this.buildGraph();
    this.bindMap(o);
    this.observer = new ResizeObserver(() => { if (this.opened) this.measure(); });
    this.observer.observe(this.map);
  }

  get isOpen(): boolean { return this.opened; }

  /** 최초에는 뿌리 주변을 맞추고 이후에는 이전 위치와 선택을 유지한다. */
  open(progress?: Progress): void {
    if (progress) this.model.setProgress(progress);
    if (!this.visited) this.model.select(null);
    this.resetPointers();
    this.root.hidden = false;
    this.shown = null;
    this.opened = true;
    this.openedAt = performance.now();
    if (this.confirmBox) this.confirmBox.hidden = true;
    if (this.options) this.options.hidden = true;
    window.addEventListener('keydown', this.onKey);
    this.measure();
    this.refresh();
    if (!this.visited) {
      const core = [...this.shown!].filter(id => {
        const p = this.layout.positions[id];
        return Math.abs(p.x) <= GRID * 2 && Math.abs(p.y) <= GRID * 2;
      });
      this.setView(hubView(this.layout, core, this.size));
      this.visited = true;
    }
  }

  /** 코드에서 닫기. onClose는 부르지 않는다. */
  close(): void {
    if (!this.opened) return;
    this.opened = false;
    cancelAnimationFrame(this.glide);
    this.resetPointers();
    // 숨긴 버튼에 포커스가 남아 다음 Space를 받지 않게
    if (document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement)) document.activeElement.blur();
    this.root.hidden = true;
    window.removeEventListener('keydown', this.onKey);
  }

  /** 화면을 없앤다(리스너·관찰자 해제). 이후 쓰지 않는다. */
  dispose(): void {
    this.close();
    this.observer.disconnect();
    this.root.remove();
  }

  private resetPointers(): void {
    this.pointers.clear();
    this.downNode = null;
    this.dragging = false;
    this.pinchDist = 0;
    this.map.classList.remove('dragging');
  }

  /** 골드·레벨이 밖에서 바뀌었을 때(또는 구매 직후) 화면을 다시 그린다. */
  refresh(): void {
    const p = this.model.getProgress();
    this.gold.textContent = '';
    this.gold.append(el('span', 'hud-level tree-level', tr('Lv {0}', playerLevel(p))), el('span', 'hud-coin'), el('b', 'tree-gold-num', formatCost(p.gold)));
    const before = this.shown;
    this.shown = new Set(visibleNodes(p, this.model.data));
    if (this.model.selected && !this.shown.has(this.model.selected)) this.model.select(null);
    for (const def of this.model.data.nodes) {
      const v = this.nodes.get(def.id)!;
      const st = this.model.state(def.id);
      const hidden = st.kind === 'locked';
      v.g.setAttribute('class', `tree-node ${BRANCH_CLASS[mapGroup(def)]} k-${st.kind}${st.bought ? ' bought' : ''}${this.model.selected === def.id ? ' sel' : ''}${isBigNode(def) ? ' big' : ''}${isRaidNode(def) ? ' raid' : ''}`);
      const on = this.shown.has(def.id);
      v.g.style.display = on ? '' : 'none';
      if (on && before && !before.has(def.id)) v.pop.classList.add('pop');
      else if (!on) v.pop.classList.remove('pop');
      v.lvl.textContent = hidden ? '' : st.kind === 'maxed' ? tr('MAX') : `${st.level}/${st.maxLevel}`;
      const name = labelText(tr(def.name));
      v.name.textContent = name;
      const width = Math.min(132, 14 + name.length * (/\p{Script=Han}/u.test(name) ? 16 : 10));
      v.nameBg.setAttribute('width', String(width));
      v.nameBg.setAttribute('x', String(-width / 2));
      v.price.textContent = st.cost === null || hidden ? '' : formatCost(st.cost);
    }
    const path = new Set<string>();
    const trace = (id: string) => {
      if (path.has(id)) return;
      path.add(id);
      if (!forks[id] && this.model.def(id).mapFrom) return;
      for (const edge of this.edgeEls) {
        if (!edge.ring && edge.to === id && edge.from) trace(edge.from);
      }
    };
    if (this.model.selected) trace(this.model.selected);
    const branches = visibleBranches(this.edgeEls, this.shown);
    for (const e of this.edgeEls) {
      const targets = e.roots ?? [e.to];
      const parent = e.from && !e.spoke && !forks[e.from] ? e.from : null;
      const visible = branches.has(e.to);
      const target = this.model.def(targets[0]);
      const open = !parent || target.mapFrom ? targets.some(id => p.levels[id])
        : e.ring ? !!p.levels[parent] && !!p.levels[e.to] : requirementsMet(p, target);
      e.line.style.display = visible ? '' : 'none';
      const locked = visible && targets.every(id => this.nodes.get(id)?.g.classList.contains('k-locked'));
      e.line.setAttribute('class', `tree-edge ${BRANCH_CLASS[mapGroup(target)]}${locked ? ' locked' : open ? ' on' : ''}${!e.ring && path.has(e.to) ? ' chosen' : ''}`);
    }
    for (const [cls, b] of this.faces) {
      b.hidden = cls === 'combo' || cls === 'item' ? !this.model.data.nodes.some((n) => shortcutGroup(n) === cls && this.shown!.has(n.id)) : !this.shown.has(FACE_NODE[cls]);
      b.setAttribute('aria-pressed', String(!!this.model.selected && shortcutGroup(this.model.def(this.model.selected)) === cls));
      b.classList.toggle('off', cls !== 'combo' && cls !== 'item' && cls !== 'sword' && (p.levels[FACE_NODE[cls]] ?? 0) < 1);
      b.classList.toggle('can', this.model.data.nodes.some((n) => shortcutGroup(n) === cls && this.model.state(n.id).kind === 'affordable'));
    }
    this.renderPanel();
  }

  /** 보이는 것 전부가 들어오는 뷰. */
  private overview(): View { return fitView(this.layout, [...(this.shown ?? [])], this.size, true); }

  showOverview(): void { this.setView(this.overview()); }

  /** 직업 얼굴 단추: 누르면 그 직업의 가지로 미끄러져 간다. */
  private buildFaces(): HTMLElement {
    const box = el('div', 'tree-faces');
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    for (const cls of [...CLASS_ORDER, 'combo', 'item'] as const) {
      const b = el('button', `tree-face portrait portrait-${cls} ${BRANCH_CLASS[cls]}`, cls === 'combo' ? '★' : '');
      // 방어 물건 단추: 베개 대포 그림
      if (cls === 'item') b.append(skillEmblem('item_pillow'));
      b.type = 'button';
      bindAria(b, cls === 'item' ? 'Defense items' : cls);
      b.addEventListener('click', () => {
        const available = this.model.data.nodes.filter(n => shortcutGroup(n) === cls && this.shown?.has(n.id));
        const pick = available.find(n => this.model.state(n.id).kind === 'affordable')
          ?? available.find(n => this.model.state(n.id).kind !== 'maxed') ?? available[0];
        if (pick) this.focusSkill(pick.id);
      });
      this.faces.set(cls, b);
      box.append(b);
    }
    return box;
  }

  private purchase(count: number): void {
    const id = this.model.selected;
    if (!id) return;
    const firstSword = id === 'sword_root' && !this.model.state(id).bought;
    if (!this.model.buySelected(count)) return;
    this.refresh();
    // 첫 구매로 위쪽에 열린 다음 검술까지 보여 준다. 이후에는 플레이어가 정한 시점을 유지한다.
    if (firstSword) this.glideTo(this.overview());
    const node = this.nodes.get(id)?.pop;
    if (node && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      node.animate([{ scale:'1.16' }, { scale:'1' }], { duration:240, easing:'ease-out' });
    }
  }

  /** 노드를 골라 그쪽으로 화면을 옮긴다. */
  focus(id: string): void { this.focusSkill(id); }

  private focusSkill(id: string): void {
    this.model.select(id);
    this.refresh();
    this.glideTo(fitView(this.layout, [id], this.size));
  }

  private glideTo(to: View): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { this.setView(to); return; }
    cancelAnimationFrame(this.glide);
    const from = { ...this.view }, t0 = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, Math.max(0, (now - t0) / GLIDE_MS)), k = 1 - (1 - t) ** 3;
      const mix = (a: number, b: number): number => a + (b - a) * k;
      this.view = { scale: mix(from.scale, to.scale), tx: mix(from.tx, to.tx), ty: mix(from.ty, to.ty) };
      this.applyView();
      if (t < 1) this.glide = requestAnimationFrame(step);
    };
    this.glide = requestAnimationFrame(step);
  }

  private requestClose(): void {
    if (!this.opened) return;
    this.close();
    this.onClose();
  }

  private buildGraph(): void {
    const edges = svg('g');
    const nodes = svg('g');
    // 종이 지도 중앙의 나침반 장식은 노드와 함께 움직인다.
    const compass = svg('g', 'tree-compass');
    for (const radius of [GRID, GRID - 6, HUB_R + 10]) {
      const circle = svg('circle');
      circle.setAttribute('r', String(radius));
      compass.append(circle);
    }
    for (const angle of [45, 135, 225, 315]) {
      const mark = svg('path');
      mark.setAttribute('transform', `rotate(${angle}) translate(0 -${GRID - 3})`);
      mark.setAttribute('d', 'M0 -12 L4 0 0 12 -4 0 Z');
      compass.append(mark);
    }
    this.world.append(compass, edges, nodes);
    const point = (id: string) => forks[id] ?? this.layout.positions[id];
    for (const edge of mapBranches(this.model.data.nodes)) {
      const line = inkLine(edge.from ? point(edge.from) : { x: 0, y: 0 }, point(edge.to));
      edges.append(line);
      this.edgeEls.push({ ...edge, line });
    }
    const home = svg('g', 'tree-hub');
    const disc = svg('path', 'disc'); disc.setAttribute('d', closedPath(wobbly(HUB_R, 2)));
    const roof = svg('g'); roof.setAttribute('transform', 'translate(-29 -29) scale(2.4)');
    roof.innerHTML = ICON.house.replace(/<\/?svg[^>]*>/g, '');
    home.append(disc, roof);
    nodes.append(home);
    for (const def of this.model.data.nodes) {
      const p = this.layout.positions[def.id];
      const g = svg('g');
      g.setAttribute('transform', `translate(${p.x} ${p.y})`);
      g.dataset['id'] = def.id;
      const halo = svg('circle', 'halo'); halo.setAttribute('r', String(nodeCircle(p).r));
      const round = closedPath(wobbly(p.r, p.x * 0.013 + p.y * 0.029));
      const drop = svg('path', 'drop'); drop.setAttribute('d', round); drop.setAttribute('transform', 'translate(3 4)');
      const body = svg('path', 'body'); body.setAttribute('d', round);
      // 오른쪽 아래 그늘
      const shade = svg('path', 'shade'), e = p.r * 0.97, c = e * Math.SQRT1_2;
      shade.setAttribute('d', `M${c} ${-c}A${e} ${e} 0 0 1 ${-c} ${c}A${e * 1.5} ${e * 1.5} 0 0 0 ${c} ${-c}Z`);
      const lvl = svg('text', 'lvl'); lvl.setAttribute('dy', '0.35em');
      const name = svg('text', 'name'); name.setAttribute('y', String(labelBaselines(p.r).name));
      const price = svg('text', 'price'); price.setAttribute('y', String(labelBaselines(p.r).price));
      const pop = svg('g');
      // 작은 화면에서는 두꺼운 글자 외곽선 대신 종이 바탕이 연결선을 가린다.
      const plate = (kind: string, y: number, width: number) => {
        const rect = svg('rect', 'node-plate ' + kind);
        rect.setAttribute('x', String(-width / 2));
        rect.setAttribute('y', String(y));
        rect.setAttribute('width', String(width));
        rect.setAttribute('height', '18');
        rect.setAttribute('rx', '5');
        return rect;
      };
      const levelBg = plate('level-bg', p.r - 14, 50);
      const nameBg = plate('name-bg', p.r + 8, 0);
      const priceBg = plate('price-bg', p.r + 26, 64);
      pop.append(halo, drop, body, shade, levelBg, lvl, nameBg, name, priceBg, price);
      g.append(pop);
      const symbol = skillEmblem(def.id);
      const side = p.r * 1.48;
      symbol.setAttribute('width', String(side));
      symbol.setAttribute('height', String(side));
      symbol.setAttribute('x', String(-side / 2));
      symbol.setAttribute('y', String(-side / 2 - 5));
      pop.insertBefore(symbol, levelBg);
      if (hubSkill(def)) {
        const lock = svg('g', 'tree-lock');
        lock.setAttribute('transform', `translate(${p.r - 8} ${p.r - 8})`);
        const disc = svg('circle');
        disc.setAttribute('r', '12');
        const icon = svg('g');
        icon.setAttribute('transform', 'translate(-10 -10) scale(.84)');
        icon.innerHTML = ICON.lock.replace(/<\/?svg[^>]*>/g, '');
        lock.append(disc, icon);
        pop.append(lock);
      }
      const channel = BRANCHES.indexOf(def.effects[0]?.stat);
      if (channel >= 0) {
        const gem = svg('circle');
        gem.setAttribute('cx', String(p.r * .68));
        gem.setAttribute('cy', String(-p.r * .68));
        gem.setAttribute('r', '7');
        gem.setAttribute('stroke', '#24172b');
        gem.setAttribute('stroke-width', '2.5');
        gem.setAttribute('fill', COLORS[1 << channel]);
        pop.append(gem);
      }
      lvl.setAttribute('y', String(p.r - 8));
      nodes.append(g);
      this.nodes.set(def.id, { g, pop, lvl, name, nameBg, price });
    }
  }

  private buildZoomButtons(): HTMLElement {
    const box = el('div', 'tree-zoom');
    const mk = (label: string, aria: string, fn: () => void) => {
      const b = el('button', 'tree-btn tree-zoom-btn', label);
      b.type = 'button';
      bindAria(b, aria);
      b.addEventListener('click', fn);
      box.append(b);
    };
    const zoom = (f: number) => () => {
      this.setView(zoomAt(this.view, f, this.size.w / 2, this.size.h / 2, this.layout.bounds, this.size));
    };
    mk('＋', 'Zoom in', zoom(1.3));
    mk('－', 'Zoom out', zoom(1 / 1.3));
    mk('◎', 'Overview', () => {
      this.model.select(null);
      this.refresh();
      this.glideTo(this.overview());
    });
    return box;
  }

  private showUpgrades(scroll: HTMLElement): void {
    const options = this.model.data.nodes.map(def => ({ def, state: this.model.state(def.id) }))
      .filter(({ state }) => state.kind === 'affordable' || state.kind === 'too-expensive')
      .sort((a, b) => a.state.cost! - b.state.cost!);
    const ready = options.filter(({ state }) => state.kind === 'affordable');
    const heading = ready.length ? 'Ready to upgrade' : options.length ? 'Next upgrades' : 'All skills mastered';
    scroll.append(el('h2', 'tree-name', heading));
    const list = el('div', 'tree-upgrades');
    for (const { def, state } of (ready.length ? ready : options.slice(0, 4))) {
      const item = el('button', 'tree-option ' + BRANCH_CLASS[mapGroup(def)]);
      item.type = 'button';
      const icon = el('span', 'tree-option-icon');
      icon.append(skillEmblem(def.id));
      const label = el('span', 'tree-option-label', def.name);
      label.append(el('small', '', tr('Lv. {0} → {1}', state.level, state.level + 1)));
      const price = el('span', 'tree-option-price', formatCost(state.cost!));
      price.prepend(el('span', 'hud-coin'));
      item.append(icon, label, price);
      item.addEventListener('click', () => this.focusSkill(def.id));
      list.append(item);
    }
    scroll.append(list, el('p', 'tree-hint', 'Drag to explore. Select a skill to see what changes.'));
  }

  /**
   * 영웅 상태표. preview(고른 노드)가 있으면 한 단계 올렸을 때 바뀌는 카드만, 바뀌는 값을 '→'로 보인다.
   * 없으면 고용한 영웅과 파티 카드를 모두 보이고 영웅마다 최근 초당 골드를 단다.
   */
  private showSheet(scroll: HTMLElement, preview?: string): void {
    const cards = heroSheet(this.model.getProgress(), this.model.data, preview);
    const shown = preview ? cards.filter((c) => c.rows.some((r) => r.next !== undefined)) : cards.filter((c) => c.hired);
    if (!shown.length) return;
    const rates = preview ? undefined : this.goldRate?.();
    const box = el('div', 'tree-sheet' + (preview ? ' preview' : ''));
    if (preview) box.append(el('h3', 'tree-sheet-title', 'Stats after this upgrade'));
    for (const card of shown) box.append(this.sheetCard(card, rates?.[card.cls as ClassId]));
    scroll.append(box);
  }

  private sheetCard(card: SheetCard, rate: number | undefined): HTMLElement {
    const box = el('section', 'tree-card ' + (card.cls === 'party' ? 'b-common' : BRANCH_CLASS[card.cls]));
    const head = el('header', 'tree-card-head');
    if (card.cls !== 'party') head.append(el('span', `tree-card-face portrait portrait-${card.cls}`));
    head.append(el('b', '', card.cls === 'party' ? 'Party' : HERO_NAME[card.cls]));
    if (rate !== undefined && rate > 0) {
      const earn = el('span', 'tree-card-rate');
      earn.append(el('span', 'hud-coin'), document.createTextNode(tr('{0}/s', rate < 10 ? rate.toFixed(1) : formatNumber(rate))));
      head.append(earn);
    }
    box.append(head);
    const rows = el('dl', 'tree-card-rows');
    for (const r of card.rows) {
      const dd = el('dd', r.next === undefined ? '' : 'up');
      dd.textContent = sheetValue(r.unit, r.now);
      if (r.next !== undefined) {
        const next = el('span', 'tree-card-next');
        next.textContent = ' → ' + sheetValue(r.unit, r.next);
        dd.append(next);
      }
      rows.append(el('dt', r.next === undefined ? '' : 'up', r.label), dd);
    }
    box.append(rows);
    return box;
  }

  private renderPanel(): void {
    const d = this.model.detail();
    this.panel.textContent = '';
    const scroll = el('div', 'tree-panel-scroll');
    if (!d) {
      const tabs = el('div', 'tree-tabs');
      for (const [key, label] of [['upgrades', 'Upgrades'], ['stats', 'Stats']] as const) {
        const b = el('button', 'tree-tab', label);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(this.tab === key));
        b.addEventListener('click', () => { this.tab = key; this.renderPanel(); });
        tabs.append(b);
      }
      scroll.append(tabs);
      if (this.tab === 'stats') this.showSheet(scroll);
      else this.showUpgrades(scroll);
      this.panel.append(scroll);
      return;
    }
    const def = this.model.def(d.id);
    const back = el('button', 'tree-back', '‹ All upgrades');
    back.type = 'button';
    back.addEventListener('click', () => { this.model.select(null); this.refresh(); });
    const badge = el('div', 'tree-badge ' + BRANCH_CLASS[mapGroup(def)]);
    if (this.model.revealed(def.id)) badge.append(skillEmblem(def.id));
    const names = el('div', 'tree-labels');
    names.append(el('b', '', def.branch === 'item' ? tr('DEFENSE') : shortcutGroup(def).toUpperCase()),
      el('h2', 'tree-name', d.title));
    badge.append(names);
    scroll.append(back, badge);
    if (def.branch === 'priest' && d.kind !== 'locked') {
      const { levels } = this.model.getProgress();
      const lv = levels[def.id] ?? 0;
      const mix = el('div', 'tree-blessing');
      const seal = (at: number) => {
        const style = blessingStyle(this.model.data.nodes, { ...levels, [def.id]: at });
        const orb = el('span', 'tree-blessing-orb', '✦');
        orb.style.setProperty('--aura', style.color);
        orb.style.setProperty('--size', (24 + style.strength * 12) + 'px');
        const labels = BRANCHES.filter((_, i) => style.mask & (1 << i)).map(k => tr(STAT_TEXT[k].label));
        orb.title = labels.join(' + ') || tr('Priest');
        orb.setAttribute('role', 'img');
        orb.setAttribute('aria-label', orb.title);
        return orb;
      };
      mix.append(seal(lv));
      if (lv < def.maxLevel && BRANCHES.includes(def.effects[0]?.stat)) mix.append('→', seal(lv + 1));
      scroll.append(mix);
    }
    scroll.append(el('p', 'tree-desc', d.desc));
    const rows = el('dl', 'tree-rows');
    const row = (k: string, v: string) => { rows.append(el('dt', '', k), el('dd', '', v)); };
    row('Level', d.level);
    scroll.append(rows);
    if (d.effects.length > 0) {
      const ul = el('ul', 'tree-effects');
      for (const t of d.effects) ul.append(el('li', '', t));
      scroll.append(ul);
    }
    if (d.kind !== 'locked') this.showSheet(scroll, d.id);
    if (d.canBuy) {
      const { count, cost } = this.model.quote(5);
      if (count > 1) {
        const batch = el('button', 'tree-btn tree-batch', tr('Upgrade +{0}', count));
        batch.type = 'button';
        batch.append(el('span', 'hud-coin'), el('b', '', formatCost(cost)));
        batch.addEventListener('click', () => this.purchase(count));
        scroll.append(batch);
      }
    }
    if (d.reason) scroll.append(el('b', 'r-' + d.kind, d.reason));
    this.panel.append(scroll);
    this.buyBtn.disabled = !d.canBuy;
    this.buyBtn.textContent = '';
    if (d.cost !== null) this.buyBtn.append(el('span', '', def.id.endsWith('_unlock') ? 'Hire' : 'Upgrade'), el('span', 'hud-coin'), el('b', '', d.cost));
    else this.buyBtn.textContent = d.kind === 'maxed' ? tr('MAX') : '?';
    this.panel.append(this.buyBtn);
  }

  // ----- 조작 -----

  private measure(): void {
    const r = this.map.getBoundingClientRect();
    const { w, h } = this.size;
    this.size = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    this.setView({ scale: this.view.scale, tx: this.view.tx + (this.size.w - w) / 2, ty: this.view.ty + (this.size.h - h) / 2 });
  }

  private setView(v: View): void {
    cancelAnimationFrame(this.glide);
    this.view = clampView(v, this.layout.bounds, this.size);
    this.applyView();
  }

  private applyView(): void {
    this.world.setAttribute('transform', `translate(${this.view.tx} ${this.view.ty}) scale(${this.view.scale})`);
  }

  private local(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.map.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private bindMap(o: TreeScreenOptions): void {
    const m = this.map;
    m.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = this.local(e);
      this.setView(zoomAt(this.view, Math.exp(-e.deltaY * 0.0015), p.x, p.y, this.layout.bounds, this.size));
    }, { passive: false });

    m.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      try { m.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 등: 캡처 없이 진행 */ }
      const p = this.local(e);
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size === 1) {
        this.downNode = (e.target as Element).closest<SVGGElement>('.tree-node')?.dataset['id'] ?? null;
        this.downAt = p;
        this.dragging = false;
      } else if (this.pointers.size === 2) {
        this.pinchDist = this.pointerDistance();
        this.dragging = true;
        this.downNode = null;
      }
    });

    m.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const p = this.local(e);
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size >= 2) {
        const dist = this.pointerDistance();
        if (this.pinchDist > 0 && dist > 0) {
          const mid = this.pointerMid();
          this.setView(zoomAt(this.view, dist / this.pinchDist, mid.x, mid.y, this.layout.bounds, this.size));
        }
        this.pinchDist = dist;
        return;
      }
      if (!this.dragging && Math.hypot(p.x - this.downAt.x, p.y - this.downAt.y) > DRAG_THRESHOLD) {
        this.dragging = true;
        m.classList.add('dragging');
      }
      if (this.dragging) this.setView({ ...this.view, tx: this.view.tx + p.x - prev.x, ty: this.view.ty + p.y - prev.y });
    });

    const end = (e: PointerEvent): void => {
      if (!this.pointers.has(e.pointerId)) return;
      const wasOnly = this.pointers.size === 1;
      this.pointers.delete(e.pointerId);
      if (wasOnly && e.type === 'pointerup' && !this.dragging) {
        // 노드를 누르면 선택, 빈 곳을 누르면 선택 해제
        if (this.downNode) o.onTap?.();
        this.model.select(this.downNode);
        this.refresh();
      }
      if (this.pointers.size === 0) { this.dragging = false; m.classList.remove('dragging'); }
      if (this.pointers.size === 1) this.pinchDist = 0;
    };
    m.addEventListener('pointerup', end);
    m.addEventListener('pointercancel', end);
    m.addEventListener('lostpointercapture', end);
  }

  private pointerDistance(): number {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  private pointerMid(): { x: number; y: number } {
    const [a, b] = [...this.pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
}
