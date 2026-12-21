import { describe, expect, it, vi } from 'vitest';
import {
  TreeModel, labelBoxes, labelText, nodeCircle, isBigNode, isRaidNode, classifyNode, clampView, describeEffects, formatCost, fitView, hubView, initialView, layoutNodes, forks, mapBranches, visibleBranches, visibleNodes, zoomAt,
  type View,
} from '../../src/ui/tree';
import { treeDemoProgress } from '../../src/ui/tree-demo';
import { GAME_DATA } from '../../src/sim/data';
import { applyRaidResult, buyNode, canBuy, newProgress, nodeCost, requirementsMet } from '../../src/sim/progress';
import { Rng } from '../../src/sim/rng';
import type { NodeDef } from '../../src/sim/types';

const node = (id: string): NodeDef => {
  const n = GAME_DATA.nodes.find((x) => x.id === id);
  if (!n) throw new Error(id);
  return n;
};

describe('layoutNodes', () => {
  const layout = layoutNodes(GAME_DATA.nodes);
  it('공통·게으름 기술 16개는 집에서 두 칸 안에 모이고 바로 옆 일곱 칸을 채운다', () => {
    const common = GAME_DATA.nodes.filter(n => n.branch === 'common' || n.branch === 'lazy');
    const paths = mapBranches(GAME_DATA.nodes);
    expect(common).toHaveLength(16);
    const inner = common.filter(n => Math.max(...n.pos.map(Math.abs)) === 1);
    expect(inner).toHaveLength(7);
    expect(inner.every(n => n.branch === 'common')).toBe(true);
    for (const { id, pos: [x, y] } of common) {
      const near = Math.max(Math.abs(x), Math.abs(y));
      expect(near, id).toBeLessThanOrEqual(2);
      // 고리 노드마다 선은 하나만 들어온다(집에서 또는 이웃 칸에서)
      const incoming = paths.filter(e => e.to === id && (e.ring || e.from === null));
      expect(incoming, id).toHaveLength(1);
      if (incoming[0].from === null) expect(Math.abs(x) + Math.abs(y), id).toBe(1);
      else {
        const [px, py] = node(incoming[0].from!).pos;
        expect(Math.abs(px - x) + Math.abs(py - y), id).toBe(1);
      }
    }
  });
  it('노드마다 들어오는 선은 하나다', () => {
    const paths = mapBranches(GAME_DATA.nodes);
    const onFork = (n: NodeDef) => Object.values(forks).some(f => f.x === layout.positions[n.id].x && f.y === layout.positions[n.id].y);
    for (const n of GAME_DATA.nodes) expect(paths.filter(e => e.to === n.id).length, n.id).toBe(onFork(n) ? 0 : 1);
    // 갈림길 자리에는 폭신한 침대와 베개 대포가 놓인다
    expect(GAME_DATA.nodes.filter(onFork).map(n => n.id).sort()).toEqual(['house_rest', 'item_pillow']);
  });
  it('검사는 집 바로 위, 나머지 영웅은 고리 바깥, 합동기와 집은 대각선 갈림길에서 뻗는다', () => {
    const paths = mapBranches(GAME_DATA.nodes);
    const step = layout.positions.sword_root.y - layout.positions.sword_edge.y;
    const points: Record<string, { x: number; y: number }> = { ...layout.positions, ...forks };
    const exits = paths.filter(e => e.spoke);
    expect(exits).toHaveLength(6);
    const visited = new Set<string>();
    for (const [id, ax, ay, x, y, count] of [
      ['sword_root', 0, 0, 0, -1, 17], ['archer_unlock', 1, 0, 2, 0, 18],
      ['mage_unlock', 0, 1, 0, 2, 18], ['priest_unlock', -1, 0, -2, 0, 16],
      ['combo', 1, -1, 2, -2, 8], ['house', -1, 2, -2, 3, 15],
    ] as const) {
      const anchor = exits.find(e => e.to === id)!.from;
      if (id === 'sword_root') expect(anchor).toBeNull();
      else {
        expect(points[anchor!], id).toMatchObject({ x: step * ax, y: step * ay });
        expect(paths.some(e => e.to === anchor && (e.from === null || e.ring))).toBe(true);
      }
      expect(points[id], id).toMatchObject({ x: step * x, y: step * y });
      const branch = new Set<string>([id]);
      // 갈림길 자리에 놓인 노드는 선 없이 갈림길에 붙는다
      for (const n of GAME_DATA.nodes) if (n.pos[0] * step === points[id].x && n.pos[1] * step === points[id].y && n.id !== id) branch.add(n.id);
      for (const parent of branch) {
        for (const edge of paths) if (edge.from === parent && !edge.ring) branch.add(edge.to);
      }
      const skills = [...branch].filter(k => layout.positions[k]);
      expect(skills, id).toHaveLength(count);
      for (const skill of skills) visited.add(skill);
    }
    expect(visited.size).toBe(GAME_DATA.nodes.length - 16);
    for (const { x, y } of Object.values(points)) {
      expect(Number.isInteger(x / step) && Number.isInteger(y / step)).toBe(true);
    }
  });
  it('가운데(집)는 비우고 네 직업이 네 방향으로 뻗는다', () => {
    for (const n of GAME_DATA.nodes) {
      const { x, y } = layout.positions[n.id];
      expect(Math.hypot(x, y), n.id).toBeGreaterThan(100);
      if (n.branch === 'sword') expect(-y, n.id).toBeGreaterThan(Math.abs(x));
      if (n.branch === 'archer') expect(x, n.id).toBeGreaterThan(Math.abs(y));
      if (n.branch === 'mage') expect(y, n.id).toBeGreaterThan(Math.abs(x));
      if (n.branch === 'priest') expect(x, n.id).toBeLessThan(0);
    }
  });
  it('합동 스킬은 모두 집의 오른쪽 위에 모여 있다', () => {
    for (const n of GAME_DATA.nodes.filter((k) => k.branch === 'combo')) {
      expect(layout.positions[n.id].x, n.id).toBeGreaterThan(200);
      expect(layout.positions[n.id].y, n.id).toBeLessThan(-200);
    }
  });
  it('직업 해금 노드가 더 크다', () => {
    expect(layout.positions['archer_unlock'].r).toBeGreaterThan(layout.positions['sword_edge'].r);
  });
  it('모든 노드가 서로 다른 자리이고 경계 안에 있다', () => {
    const keys = new Set(Object.values(layout.positions).map((p) => `${p.x},${p.y}`));
    expect(keys.size).toBe(GAME_DATA.nodes.length);
    for (const p of Object.values(layout.positions)) {
      expect(p.x - p.r).toBeGreaterThanOrEqual(layout.bounds.minX);
      expect(p.x + p.r).toBeLessThanOrEqual(layout.bounds.maxX);
      expect(p.y - p.r).toBeGreaterThanOrEqual(layout.bounds.minY);
      expect(p.y + p.r).toBeLessThanOrEqual(layout.bounds.maxY);
    }
  });
  it('모든 선행 조건을 연결한다(선풍기와 사거리에서 관통까지 두 줄)', () => {
    const want = GAME_DATA.nodes.reduce((s, n) => s + n.requires.length, 0);
    expect(layout.edges).toHaveLength(want);
    expect(layout.edges).toContainEqual({ from: 'item_fan', to: 'device_pierce' });
    expect(layout.edges).toContainEqual({ from: 'device_range', to: 'device_pierce' });
    expect(layout.edges).toContainEqual({ from: 'union_power', to: 'union_power2' });
  });
});

describe('보이는 노드', () => {
  const paths = mapBranches(GAME_DATA.nodes);
  it('중반 미리보기에서 구매한 기술은 모두 선행 조건을 만족한다', () => {
    const p = treeDemoProgress(null);
    for (const id of Object.keys(p.levels)) expect(requirementsMet(p, node(id)), id).toBe(true);
    expect(visibleNodes(p, GAME_DATA)).toContain('priest_often');
  });
  it('습격 후 베개 대포가 먼저 열리면 숨은 연결점은 선만 그린다', () => {
    const p = newProgress();
    expect(visibleBranches(paths, new Set(visibleNodes(p, GAME_DATA))).size).toBe(8);
    p.raidSeen = true;
    const shown = new Set(visibleNodes(p, GAME_DATA));
    expect(shown.has('item_pillow')).toBe(true);
    expect(shown.has('common_greed')).toBe(false);
    const lines = visibleBranches(paths, shown);
    expect(lines.has('house')).toBe(true);
    expect(lines.has('common_greed')).toBe(true);
    expect(lines.has('house_wall')).toBe(false);
  });
  it('전체 미리보기에는 습격 기술까지 모두 최고 레벨로 연결되고 작은 화면에도 들어간다', () => {
    const p = treeDemoProgress('full');
    const ids = visibleNodes(p, GAME_DATA);
    expect(ids).toHaveLength(GAME_DATA.nodes.length);
    expect(visibleBranches(paths, new Set(ids)).size).toBe(paths.length);
    const layout = layoutNodes(GAME_DATA.nodes);
    const size = { w: 390, h: 375 };
    const v = fitView(layout, ids, size, true);
    for (const id of ids) {
      expect(classifyNode(node(id), p, GAME_DATA).kind, id).toBe('maxed');
      const { x, y, r } = layout.positions[id];
      expect((x - r) * v.scale + v.tx).toBeGreaterThan(0);
      expect((x + r) * v.scale + v.tx).toBeLessThan(size.w);
      expect((y - r) * v.scale + v.ty).toBeGreaterThan(0);
      expect((y + r) * v.scale + v.ty).toBeLessThan(size.h);
    }
  });
  it('첫 화면은 검사와 공통 기술 일곱 개를 보여 주되 실제 구매 조건은 그대로 유지한다', () => {
    const p = newProgress();
    p.gold = 1e6;
    const first = visibleNodes(p, GAME_DATA);
    expect(new Set(first)).toEqual(new Set(['sword_root', 'common_charge', 'common_gold', 'common_flight',
      'common_aim', 'common_swift', 'common_bounty', 'common_calm']));
    expect(first.filter(id => canBuy(p, id, GAME_DATA))).toEqual(['sword_root']);
    const model = new TreeModel(GAME_DATA, p, () => {});
    model.select('common_charge');
    expect(model.detail()).toMatchObject({ title: 'Hurry Up', reason: 'Requires: Lazy Swing', canBuy: false });
    expect(model.buySelected()).toBe(false);
    model.select('sword_root');
    expect(model.buySelected()).toBe(true);
    expect(new Set(visibleNodes(p, GAME_DATA))).toEqual(new Set([...first, 'sword_edge']));
    expect(first.filter(id => canBuy(p, id, GAME_DATA))).toEqual(['sword_root', 'common_charge', 'common_gold', 'common_flight']);
  });
  it.each([[940, 588], [390, 372], [580, 274]])('첫 화면 %i × %i에 집과 이웃 노드의 이름과 가격을 모두 담는다', (w, h) => {
    const ids = visibleNodes(newProgress(), GAME_DATA), layout = layoutNodes(GAME_DATA.nodes);
    const v = hubView(layout, ids, { w, h });
    expect(v.tx).toBeCloseTo(w / 2);
    expect(v.ty).toBeCloseTo(h / 2);
    for (const id of ids) {
      const p = layout.positions[id], { name, price } = labelBoxes(node(id), p);
      expect((p.y - nodeCircle(p).r) * v.scale + v.ty).toBeGreaterThan(0);
      expect(price.y1 * v.scale + v.ty).toBeLessThan(h);
      expect(name.x0 * v.scale + v.tx).toBeGreaterThan(0);
      expect(name.x1 * v.scale + v.tx).toBeLessThan(w);
    }
  });
  it('다 찍으면 모두 보인다', () => {
    const p = newProgress();
    for (const n of GAME_DATA.nodes) p.levels[n.id] = 1;
    expect(visibleNodes(p, GAME_DATA)).toHaveLength(GAME_DATA.nodes.length);
  });
  it('fitView는 그 칸들을 화면 가운데에 담는다', () => {
    const layout = layoutNodes(GAME_DATA.nodes), size = { w: 900, h: 600 };
    const ids = ['mage_unlock', 'mage_power', 'mage_radius'];
    const v = fitView(layout, ids, size);
    for (const id of ids) {
      const x = layout.positions[id].x * v.scale + v.tx, y = layout.positions[id].y * v.scale + v.ty;
      expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(size.w);
      expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(size.h);
    }
    expect(v.scale).toBeLessThanOrEqual(1);
  });
});

describe('첫 습격 후 영웅 기술', () => {
  const branches = [
    ['sword_swing', 'sword_shove'], ['archer_ricochet', 'archer_tower'],
    ['mage_scorch', 'mage_wildfire'], ['priest_lullaby', 'priest_judgment'],
  ];
  it.each([true, false])('승리 여부(%s)와 관계없이 일반 강화 없이 1단계부터 구매한다', success => {
    const p = treeDemoProgress('raid');
    p.raidSeen = false;
    expect(visibleNodes(p, GAME_DATA).filter(id => node(id).afterRaid)).toEqual([]);
    applyRaidResult(p, success, 0, ['sword', 'archer', 'mage', 'priest'], GAME_DATA, new Rng(1));
    for (const [first, second] of branches) {
      expect(visibleNodes(p, GAME_DATA)).toContain(first);
      expect(canBuy(p, second, GAME_DATA)).toBe(false);
      expect(buyNode(p, first, GAME_DATA), first).toBe(true);
      expect(canBuy(p, second, GAME_DATA), second).toBe(true);
    }
  });
  it('기본 검사는 바로, 나머지는 고용하는 즉시 열린다', () => {
    const p = newProgress();
    p.raidSeen = true;
    p.gold = 1e6;
    expect(canBuy(p, 'sword_swing', GAME_DATA)).toBe(true);
    for (const [id] of branches.slice(1)) expect(canBuy(p, id, GAME_DATA)).toBe(false);
    for (const id of ['sword_root', 'common_charge', 'archer_unlock']) expect(buyNode(p, id, GAME_DATA)).toBe(true);
    expect(canBuy(p, 'archer_ricochet', GAME_DATA)).toBe(true);
  });
});

describe('방어 물건 노드', () => {
  const ITEMS = ['item_pillow', 'item_clock', 'item_fan', 'item_sofa', 'item_sprinkler'];
  const DEVICES = ['device_power', 'device_speed', 'device_range', 'device_pierce'];
  it('방어 물건은 집 가지와 따로 모인 한 무리다(베개 대포가 뿌리)', () => {
    for (const id of ITEMS) expect(node(id).branch).toBe('item');
    for (const id of ITEMS) expect(node(id).requires).toEqual([]);
    // 장치 공통 강화는 베개 대포 아래 한 줄로 이어진다(관통은 선풍기도 있어야 열린다)
    expect(node('device_power').requires).toEqual(['item_pillow', 'item_clock', 'item_fan']);
    expect(node('device_speed').requires).toEqual(['device_power']);
    expect(node('device_range').requires).toEqual(['device_speed']);
    expect(node('device_pierce').requires).toEqual(['device_range', 'item_fan']);
    const group = [...ITEMS, ...DEVICES];
    expect(GAME_DATA.nodes.filter(n => n.branch === 'item').map(n => n.id).sort()).toEqual([...group].sort());
    // 베개 대포(갈림길) 아래로 가구 줄, 그 아래 장치 줄이 나란히 간다
    for (const id of ITEMS.slice(1)) expect(node(id).pos[1]).toBe(node('item_pillow').pos[1] + 1);
    for (const id of DEVICES) expect(node(id).pos[1]).toBe(node('item_pillow').pos[1] + 2);
    // 다른 가지와, 서로 자리가 겹치지 않는다
    const taken = new Set(GAME_DATA.nodes.filter(n => n.branch !== 'item').map(n => n.pos.join(',')));
    for (const id of group) expect(taken.has(node(id).pos.join(','))).toBe(false);
    expect(new Set(group.map(id => node(id).pos.join(','))).size).toBe(group.length);
  });
  it('관통은 선풍기와 사거리 강화를 모두 산 뒤에만 노출되고 구매된다', () => {
    const p = newProgress();
    p.raidSeen = true;
    p.gold = 1e6;
    p.levels = { item_pillow: 1, item_clock: 1, device_power: 1, device_speed: 1 };
    for (const [fan, range] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      p.levels.item_fan = fan;
      p.levels.device_range = range;
      const ready = !!(fan && range);
      expect(visibleNodes(p, GAME_DATA).includes('device_pierce')).toBe(ready);
      expect(canBuy(p, 'device_pierce', GAME_DATA)).toBe(ready);
    }
  });
  it('첫 습격을 치르기 전에는 숨고, 이기든 지든 치른 뒤에 나타난다', () => {
    const p = newProgress();
    for (const n of GAME_DATA.nodes) if (n.branch !== 'item') p.levels[n.id] = 1;
    expect(visibleNodes(p, GAME_DATA).filter(id => ITEMS.includes(id))).toEqual([]);
    expect(canBuy({ ...p, gold: 1e12 }, 'item_pillow', GAME_DATA)).toBe(false);
    p.raidSeen = true;
    expect(visibleNodes(p, GAME_DATA).filter(id => ITEMS.includes(id))).toEqual(ITEMS);
  });
  it.each(ITEMS)('%s부터 구매할 수 있고 공격 장치가 생기면 위력 강화가 열린다', id => {
    const p = treeDemoProgress('raid');
    expect(canBuy(p, 'device_power', GAME_DATA)).toBe(false);
    expect(buyNode(p, id, GAME_DATA)).toBe(true);
    expect(canBuy(p, 'device_power', GAME_DATA)).toBe(['item_pillow', 'item_clock', 'item_fan'].includes(id));
  });
});

describe('classifyNode', () => {
  const data = GAME_DATA;
  it('골드가 모자라면 too-expensive, 부족분을 알려 준다', () => {
    const p = newProgress();
    const s = classifyNode(node('sword_root'), p, data);
    expect(s).toMatchObject({ kind: 'too-expensive', level: 0, cost: 15, shortfall: 15, bought: false });
  });
  it('골드가 충분하면 affordable', () => {
    const p = newProgress(); p.gold = 15;
    expect(classifyNode(node('sword_root'), p, data)).toMatchObject({ kind: 'affordable', shortfall: 0 });
  });
  it('선행이 없으면 부자여도 locked, 이유에 선행 노드가 들어간다', () => {
    const p = newProgress(); p.gold = 1e9;
    const s = classifyNode(node('sword_edge'), p, data);
    expect(s.kind).toBe('locked');
    expect(s.missing).toEqual(['sword_root']);
  });
  it('requires는 OR: 하나만 레벨 1이어도 잠금 해제', () => {
    const p = newProgress(); p.levels['sword_edge'] = 1;
    expect(classifyNode(node('common_aim'), p, data).kind).toBe('too-expensive');
    expect(classifyNode(node('common_aim'), newProgress(), data)).toMatchObject({
      kind: 'locked', missing: ['common_charge', 'sword_edge'],
    });
  });
  it('최대 레벨이면 maxed, 가격 없음', () => {
    const p = newProgress(); p.levels['sword_root'] = 10; p.gold = 1e9;
    expect(classifyNode(node('sword_root'), p, data)).toMatchObject({ kind: 'maxed', cost: null, bought: true, level: 10 });
  });
  it('일부만 산 노드는 bought이면서 다음 단계 상태를 가진다', () => {
    const p = newProgress(); p.levels['sword_root'] = 2;
    const s = classifyNode(node('sword_root'), p, data);
    expect(s).toMatchObject({ kind: 'too-expensive', bought: true, level: 2, cost: nodeCost(node('sword_root'), 2) });
  });
});

describe('formatCost', () => {
  it('단위 줄임', () => {
    expect(formatCost(0)).toBe('0');
    expect(formatCost(999)).toBe('999');
    expect(formatCost(1234)).toBe('1.2K');
    expect(formatCost(999_999)).toBe('999.9K');
    expect(formatCost(3_400_000)).toBe('3.4M');
    expect(formatCost(5.6e9)).toBe('5.6B');
    expect(formatCost(7.8e12)).toBe('7.8T');
    expect(formatCost(1e15)).toBe('1.0e15');
  });
});

describe('describeEffects', () => {
  it('names every stat in words, never by its internal path', () => {
    for (const n of GAME_DATA.nodes) {
      for (const line of describeEffects(n, 0)) expect(line, n.id).not.toMatch(/[a-z]+\.[a-zA-Z]+/);
    }
  });

  it('add: 현재 → 다음', () => {
    expect(describeEffects(node('sword_root'), 0)).toEqual(['Blade power +0 → +10']);
    expect(describeEffects(node('sword_root'), 2)).toEqual(['Blade power +20 → +30']);
  });
  it('최대 레벨은 현재 값만', () => {
    expect(describeEffects(node('sword_root'), 10)).toEqual(['Blade power +100 (max)']);
  });
  it('mul은 거듭제곱', () => {
    expect(describeEffects(node('sword_edge'), 1)).toEqual(['Blade power ×1.15 → ×1.32']);
  });
  it('퍼센트·미터 단위', () => {
    expect(describeEffects(node('archer_keep'), 0)).toEqual(['Power kept when piercing +0% → +5%']);
    expect(describeEffects(node('sword_wide'), 0)).toEqual(['Blade width +0m → +1m']);
  });
  it('해금·자동 발사', () => {
    expect(describeEffects(node('archer_unlock'), 0)).toEqual(['Archer joins (no → yes)']);
    expect(describeEffects(node('archer_unlock'), 1)).toEqual(['Archer joins (max)']);
    expect(describeEffects(node('lazy_autofire'), 0)).toEqual(['Auto fire (off → on)']);
  });
});

describe('pan/zoom', () => {
  const layout = layoutNodes(GAME_DATA.nodes);
  const size = { w: 900, h: 600 };
  it('초기 뷰는 뿌리가 화면 중앙', () => {
    const v = initialView(layout, size);
    expect(v.tx).toBeCloseTo(size.w / 2);
    expect(v.ty).toBeCloseTo(size.h / 2);
    expect(v.scale).toBe(1);
  });
  it('끌어서 경계 밖으로 나갈 수 없다', () => {
    const v = clampView({ scale: 1, tx: 99999, ty: -99999 }, layout.bounds, size);
    expect(v.tx).toBeCloseTo(-layout.bounds.minX);
    expect(v.ty).toBeCloseTo(size.h - layout.bounds.maxY);
  });
  it('내용이 화면보다 작으면 가운데 정렬', () => {
    const big = { w: 5000, h: 5000 };
    const v = clampView({ scale: 1, tx: 0, ty: 0 }, layout.bounds, big);
    const cx = (layout.bounds.minX + layout.bounds.maxX) / 2;
    expect(cx * v.scale + v.tx).toBeCloseTo(big.w / 2);
  });
  it('배율은 한계 안으로 들어온다', () => {
    const hi = clampView({ scale: 50, tx: 0, ty: 0 }, layout.bounds, size);
    const lo = clampView({ scale: 0.001, tx: 0, ty: 0 }, layout.bounds, size);
    expect(hi.scale).toBeLessThanOrEqual(3);
    expect(lo.scale).toBeGreaterThan(0.1);
  });
  it('zoomAt은 기준점 아래의 세계 좌표를 유지한다', () => {
    const v0: View = initialView(layout, size);
    const px = 600, py = 200;
    const wx = (px - v0.tx) / v0.scale, wy = (py - v0.ty) / v0.scale;
    const v1 = zoomAt(v0, 1.5, px, py, layout.bounds, size);
    expect(v1.scale).toBeCloseTo(1.5);
    expect((px - v1.tx) / v1.scale).toBeCloseTo(wx);
    expect((py - v1.ty) / v1.scale).toBeCloseTo(wy);
  });
});

describe('TreeModel', () => {
  const make = () => {
    const progress = newProgress();
    const onBuy = vi.fn();
    const model = new TreeModel(GAME_DATA, progress, onBuy);
    return { progress, onBuy, model };
  };
  it('선택 후 buySelected: buyNode로 Progress를 바꾸고 onBuy(nodeId)를 부른다', () => {
    const { progress, onBuy, model } = make();
    progress.gold = 100;
    model.select('sword_root');
    expect(model.buySelected()).toBe(true);
    expect(progress.levels['sword_root']).toBe(1);
    expect(progress.gold).toBe(85);
    expect(onBuy).toHaveBeenCalledExactlyOnceWith('sword_root');
  });
  it('못 사면 Progress도 콜백도 그대로', () => {
    const { progress, onBuy, model } = make();
    progress.gold = 5;
    model.select('sword_root');
    expect(model.buySelected()).toBe(false);
    model.select('sword_edge');
    progress.gold = 1e9;
    expect(model.buySelected()).toBe(false);
    expect(progress.levels).toEqual({});
    expect(progress.gold).toBe(1e9);
    expect(onBuy).not.toHaveBeenCalled();
  });
  it('선택이 없으면 buySelected는 false', () => {
    expect(make().model.buySelected()).toBe(false);
  });
  it('강화 전후와 최대 레벨은 실제 공격력을 반올림하고, 배율과 폭발 반경은 소수부를 유지한다', () => {
    const { progress, model } = make();
    progress.levels = { sword_root: 3, sword_edge: 2, archer_unlock: 1, mage_unlock: 1, mage_power: 1 };
    model.select('sword_edge');
    expect(model.detail()!.effects).toEqual(['Blade power  49 → 56']);
    progress.levels.sword_edge = 10;
    expect(model.detail()!.effects).toEqual(['Blade power  150 (max)']);
    model.select('union_power');
    expect(model.detail()!.effects).toEqual(['Team attack power  ×1 → ×1.2']);
    model.select('mage_radius');
    expect(model.detail()!.effects[0]).toContain('5 m → 5.8 m');
  });
  it('detail: 잠긴 노드는 이름을 가리고 이유를 준다', () => {
    const { model } = make();
    model.select('sword_edge');
    const d = model.detail()!;
    expect(d.title).toBe('???');
    expect(d.reason).toBe('Requires: Lazy Swing');
    expect(d.canBuy).toBe(false);
  });
  it('detail: 골드 부족 이유와 구매 가능 상태', () => {
    const { progress, model } = make();
    model.select('sword_root');
    expect(model.detail()!.reason).toBe('15 more gold needed');
    progress.gold = 15;
    const d = model.detail()!;
    expect(d.canBuy).toBe(true);
    expect(d.title).toBe('Lazy Swing');
    expect(d.level).toBe('0 / 10');
    expect(d.cost).toBe('15');
  });
  it('선행의 선행도 안 열렸으면 이름을 ???로 보인다', () => {
    const { model } = make();
    model.select('sword_master');
    expect(model.detail()!.reason).toBe('Requires: ???');
  });
});

describe('글자 배치', () => {
  const layout = layoutNodes(GAME_DATA.nodes);
  const overlap = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }) =>
    a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const boxHitsCircle = (b: { x0: number; y0: number; x1: number; y1: number }, c: { x: number; y: number; r: number }) => {
    const nx = Math.max(b.x0, Math.min(c.x, b.x1)), ny = Math.max(b.y0, Math.min(c.y, b.y1));
    return Math.hypot(nx - c.x, ny - c.y) < c.r;
  };
  const all = GAME_DATA.nodes.map((n) => ({ n, boxes: labelBoxes(n, layout.positions[n.id]) }));

  it('긴 이름은 줄이고 짧은 이름은 그대로', () => {
    expect(labelText('Lazy Swing')).toBe('Lazy Swing');
    expect([...labelText('아주아주 길고 긴 이름이라서 자리가 모자란다')]).toHaveLength(14);
    expect(labelText('아주아주 길고 긴 이름이라서 자리가 모자란다').endsWith('…')).toBe(true);
  });
  it('이름·가격 상자끼리 겹치지 않는다', () => {
    const boxes = all.flatMap((a) => [a.boxes.name, a.boxes.price]);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      expect(overlap(boxes[i], boxes[j]), `${i} vs ${j}`).toBe(false);
    }
  });
  it('글자 상자가 어떤 노드 원(고리 포함)과도 겹치지 않는다', () => {
    for (const a of all) for (const n of GAME_DATA.nodes) {
      const c = nodeCircle(layout.positions[n.id]);
      expect(boxHitsCircle(a.boxes.name, c), `${a.n.id} name vs ${n.id}`).toBe(false);
      expect(boxHitsCircle(a.boxes.price, c), `${a.n.id} price vs ${n.id}`).toBe(false);
    }
  });
  it('큰 노드는 데이터에서 정한다(해금·뿌리)', () => {
    expect(isBigNode(node('sword_root'))).toBe(true);
    expect(isBigNode(node('mage_unlock'))).toBe(true);
    expect(isBigNode(node('sword_edge'))).toBe(false);
  });
  it('영웅 가지의 습격 노드만 습격 테두리를 쓴다(집 물건 가지는 자기 색이 있다)', () => {
    for (const id of ['sword_swing', 'sword_shove', 'archer_ricochet', 'archer_tower', 'mage_scorch', 'mage_wildfire', 'priest_lullaby', 'priest_judgment'])
      expect(isRaidNode(node(id)), id).toBe(true);
    for (const id of ['sword_whetstone', 'archer_eagle_call', 'mage_hearth', 'priest_group', 'sword_edge'])
      expect(isRaidNode(node(id)), id).toBe(false);
    expect(GAME_DATA.nodes.filter(n => n.branch === 'item').some(isRaidNode)).toBe(false);
  });
});

describe('선행 규칙은 sim과 같다', () => {
  it('requirementsMet: 비었거나 하나라도 레벨 1', () => {
    const p = newProgress();
    expect(requirementsMet(p, node('sword_root'))).toBe(true);
    expect(requirementsMet(p, node('common_aim'))).toBe(false);
    p.levels['common_charge'] = 1;
    expect(requirementsMet(p, node('common_aim'))).toBe(true);
  });
  it('여러 진행 상태에서 affordable은 canBuy와 일치하고, 부족분은 항상 양수', () => {
    const golds = [0, 14, 15, 100, 5000, 1e9];
    const sets: Record<string, number>[] = [
      {}, { sword_root: 1 }, { sword_root: 10, sword_edge: 1 }, { common_charge: 1 }, { sword_root: 1, sword_edge: 10, sword_master: 3 },
    ];
    for (const levels of sets) for (const gold of golds) {
      const p = newProgress(); p.gold = gold; Object.assign(p.levels, levels);
      for (const def of GAME_DATA.nodes) {
        const s = classifyNode(def, p, GAME_DATA);
        expect(s.kind === 'affordable', `${def.id} gold ${gold}`).toBe(canBuy(p, def.id, GAME_DATA));
        if (s.kind === 'too-expensive') expect(s.shortfall).toBeGreaterThan(0);
      }
    }
  });
});

it('묶음 강화 견적은 저장을 변경하지 않고 잔액과 최대 레벨을 지킨다', () => {
  const p = newProgress(), bought = vi.fn();
  const model = new TreeModel(GAME_DATA, p, bought);
  model.select('sword_root');
  p.gold = 1e8;
  const q = model.quote(5);
  expect(q.count).toBe(5);
  expect(p.gold).toBe(1e8);
  expect(p.levels.sword_root ?? 0).toBe(0);
  p.gold = q.cost - 1;
  expect(model.quote(5).count).toBe(4);
  p.gold++;
  expect(model.buySelected(5)).toBe(true);
  expect(bought).toHaveBeenCalledTimes(1);
  expect(p.levels.sword_root).toBe(5);
  expect(p.gold).toBe(0);
  expect(model.buySelected(5)).toBe(false);
  p.gold = 1e8;
  expect(model.quote(20).count).toBe(5);
});
