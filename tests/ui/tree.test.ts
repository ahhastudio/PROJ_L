import { describe, expect, it, vi } from 'vitest';
import {
  TreeModel, labelBox, labelText, nodeBox, isBigNode, isRaidNode, classifyNode, clampView, describeEffects, formatCost, fitView, tabView, treeOverview, layoutNodes, zoomAt,
  type View, labelSize, neighbour, splitEffect,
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
  it('공통·게으름 기술 17개는 집에서 두 칸 안에 모이고 바로 옆 일곱 칸을 채운다', () => {
    const common = GAME_DATA.nodes.filter(n => n.branch === 'common' || n.branch === 'lazy');
    expect(common).toHaveLength(17);
    const inner = common.filter(n => Math.max(...n.pos.map(Math.abs)) === 1);
    expect(inner).toHaveLength(7);
    expect(inner.every(n => n.branch === 'common')).toBe(true);
    for (const n of common) expect(Math.max(...n.pos.map(Math.abs))).toBeLessThanOrEqual(2);
  });
  it('모든 노드가 실제 선행 조건으로 검사 첫 기술부터 이어진다', () => {
    const reached = new Set(['sword_root']);
    for (const id of reached) {
      for (const { from, to } of layout.edges) {
        if (from !== id) continue;
        expect(node(to).requires).toContain(from);
        reached.add(to);
      }
    }
    expect(reached.size).toBe(GAME_DATA.nodes.length);
    for (const def of GAME_DATA.nodes) {
      expect(layout.edges.filter(e => e.to === def.id).map(e => e.from)).toEqual(def.requires);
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
  it('모든 선행 조건을 한 줄씩 연결한다', () => {
    const want = GAME_DATA.nodes.reduce((s, n) => s + n.requires.length, 0);
    expect(layout.edges).toHaveLength(want);
    expect(layout.edges).toContainEqual({ from: 'item_fan', to: 'device_pierce' });
    expect(layout.edges).toContainEqual({ from: 'union_power', to: 'union_power2' });
  });
});

describe('전체 기술 미리보기', () => {
  it('중반과 풀업 미리보기의 구매 기록은 실제 선행 조건을 만족한다', () => {
    for (const stage of ['mid', 'full', 'raid']) {
      const p = treeDemoProgress(stage);
      for (const id of Object.keys(p.levels)) expect(requirementsMet(p, node(id)), id).toBe(true);
      if (stage === 'full') {
        for (const def of GAME_DATA.nodes) expect(classifyNode(def, p, GAME_DATA).kind).toBe('maxed');
      }
    }
  });
  it('첫 화면부터 잠긴 기술의 이름·설명·가격·효과를 공개하며 구매만 차단한다', () => {
    const p = newProgress();
    p.gold = 1e9;
    const model = new TreeModel(GAME_DATA, p, () => {});
    for (const n of GAME_DATA.nodes) {
      model.select(n.id);
      const detail = model.detail()!;
      expect(detail).toMatchObject({ title: n.name, desc: n.desc, canBuy: n.id === 'sword_root' });
      expect(detail.effects.length).toBeGreaterThan(0);
      expect(detail.cost).toBe(formatCost(nodeCost(n, 0)));
      if (n.id === 'sword_root') continue;
      expect(detail.kind).toBe('locked');
      expect(detail.reason).not.toContain('???');
      expect(model.buySelected(5)).toBe(false);
    }
    expect(p.levels).toEqual({});
    model.select('sword_root');
    expect(model.buySelected()).toBe(true);
    expect(GAME_DATA.nodes.filter(n => canBuy(p, n.id, GAME_DATA)).map(n => n.id))
      .toEqual(['sword_root', 'sword_edge', 'common_charge', 'common_flight', 'common_aim', 'common_swift']);
  });
  it('선택 경로는 첫 기술까지 한 줄로 이어진다', () => {
    const model = new TreeModel(GAME_DATA, newProgress(), () => {});
    model.select('archer_spotter');
    expect([...model.route()]).toEqual(['archer_keep:archer_spotter', 'archer_power:archer_keep', 'archer_unlock:archer_power', 'common_charge:archer_unlock', 'sword_root:common_charge']);
  });
  const sizes = [[940, 588], [390, 372], [580, 274]];
  const layout = layoutNodes(GAME_DATA.nodes);
  function expectInView(ids: string[], v: View, w: number, h: number) {
    for (const id of ids) {
      const p = layout.positions[id], name = labelBox(node(id), p);
      expect(nodeBox(p).y0 * v.scale + v.ty).toBeGreaterThan(0);
      expect(name.y1 * v.scale + v.ty).toBeLessThan(h);
      expect(name.x0 * v.scale + v.tx).toBeGreaterThan(0);
      expect(name.x1 * v.scale + v.tx).toBeLessThan(w);
    }
  }
  it.each(sizes)('왼쪽 단추는 %i × %i에서 그 가지를 이름이 보이는 크기로 가운데에 담는다', (w, h) => {
    for (const cls of ['sword', 'archer', 'mage', 'priest', 'house'] as const) {
      const v = tabView(layout, cls, { w, h }), x = (w / 2 - v.tx) / v.scale, y = (h / 2 - v.ty) / v.scale;
      expect(v.scale, cls).toBeGreaterThan(.5);
      const near = GAME_DATA.nodes.map(n => ({ n, d: Math.hypot(layout.positions[n.id].x - x, layout.positions[n.id].y - y) })).sort((a, b) => a.d - b.d)[0];
      expect(cls === 'house' ? ['house', 'item'] : [cls], cls).toContain(near.n.branch);
    }
    expect(tabView(layout, 'all', { w, h })).toEqual(treeOverview(layout, { w, h }));
  });
  it('방향키는 그쪽에 있는 이웃으로 가고, 어느 노드에서도 막다른 쪽은 null이다', () => {
    expect(neighbour(layout, null, 0, -1)).toBe('sword_root');
    for (const [id, p] of Object.entries(layout.positions)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = neighbour(layout, id, dx, dy);
      const ahead = (q: { x: number; y: number }) => (q.x - p.x) * dx + (q.y - p.y) * dy;
      if (to) expect(ahead(layout.positions[to]), id).toBeGreaterThan(0);
      else expect(Object.values(layout.positions).every(q => ahead(q) <= 0), id).toBe(true);
    }
  });
  it.each(sizes)('전체 보기 %i × %i에 전체 기술과 이름이 들어간다', (w, h) => {
    expectInView(Object.keys(layout.positions), treeOverview(layout, { w, h }), w, h);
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

describe('습격 전용 기술의 잠금', () => {
  it.each([true, false])('첫 습격 승패(%s)와 상관없이 선행 기술을 사야만 열린다', success => {
    const p = treeDemoProgress('raid');
    p.raidSeen = false;
    p.gold = 1e12;
    p.levels.priest_long = 1;
    const model = new TreeModel(GAME_DATA, p, () => {});
    model.select('priest_lullaby');
    expect(model.detail()?.reason).toBe('Requires: Finish your first raid');
    for (const n of GAME_DATA.nodes.filter(n => n.afterRaid)) expect(canBuy(p, n.id, GAME_DATA)).toBe(false);
    applyRaidResult(p, success, 0, ['sword', 'archer', 'mage', 'priest'], GAME_DATA, new Rng(1));
    expect(canBuy(p, 'priest_lullaby', GAME_DATA)).toBe(true);
    expect(canBuy(p, 'priest_judgment', GAME_DATA)).toBe(false);
    for (const [ids, next] of [
      [['sword_edge', 'sword_draw'], 'sword_swing'],
      [['archer_power', 'archer_fletch', 'archer_through'], 'archer_ricochet'],
      [['mage_power', 'mage_radius', 'mage_chain', 'mage_split'], 'mage_scorch'],
      [['common_rapid', 'common_magazine', 'lazy_overtime', 'house_wall'], 'item_pillow'],
    ] as const) {
      for (const id of ids) {
        expect(canBuy(p, next, GAME_DATA), next).toBe(false);
        expect(buyNode(p, id, GAME_DATA), id).toBe(true);
      }
      expect(canBuy(p, next, GAME_DATA), next).toBe(true);
    }
  });
  it('첫 습격만으로는 선행 기술을 건너뛰지 않는다', () => {
    const p = newProgress();
    p.gold = 1e9;
    p.raidSeen = true;
    for (const n of GAME_DATA.nodes.filter(n => n.afterRaid)) expect(canBuy(p, n.id, GAME_DATA)).toBe(false);
  });
});

describe('방어 물건 노드', () => {
  const ITEMS = ['item_pillow', 'item_clock', 'item_fan', 'item_sofa', 'item_sprinkler'];
  const DEVICES = ['device_power', 'device_speed', 'device_range', 'device_pierce'];
  it('방어 물건은 집 가지와 따로 모인 한 무리다(베개 대포가 뿌리)', () => {
    for (const id of ITEMS) expect(node(id).branch).toBe('item');
    expect(node('item_pillow').requires).toEqual(['house_wall']);
    for (const [i, id] of ITEMS.slice(1).entries()) expect(node(id).requires).toEqual([ITEMS[i]]);
    // 장치 공통 강화는 베개 대포 아래 한 줄로 이어진다(관통은 효과를 받는 선풍기에서 이어진다)
    expect(node('device_power').requires).toEqual(['item_pillow']);
    expect(node('device_speed').requires).toEqual(['device_power']);
    expect(node('device_range').requires).toEqual(['device_speed']);
    expect(node('device_pierce').requires).toEqual(['item_fan']);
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
  it('관통은 선풍기를 산 뒤에 구매된다', () => {
    const p = newProgress();
    p.raidSeen = true;
    p.gold = 1e6;
    p.levels = { item_pillow: 1, item_clock: 1, device_power: 1, device_speed: 1, device_range: 1 };
    expect(classifyNode(node('device_pierce'), p, GAME_DATA).kind).toBe('locked');
    p.levels.item_fan = 1;
    expect(canBuy(p, 'device_pierce', GAME_DATA)).toBe(true);
  });
  it('베개 대포부터 순서대로 해금되며 장치 강화도 베개 대포 구매 뒤 열린다', () => {
    const p = treeDemoProgress('raid');
    p.gold = 1e7;
    p.levels.house_wall = 1;
    expect(canBuy(p, 'device_power', GAME_DATA)).toBe(false);
    for (const [i, id] of ITEMS.entries()) {
      for (const later of ITEMS.slice(i + 1)) expect(canBuy(p, later, GAME_DATA)).toBe(false);
      expect(buyNode(p, id, GAME_DATA), id).toBe(true);
      expect(canBuy(p, 'device_power', GAME_DATA)).toBe(true);
    }
  });
});

describe('classifyNode', () => {
  const data = GAME_DATA;
  it('골드가 모자라면 too-expensive, 부족분을 알려 준다', () => {
    const p = newProgress();
    const s = classifyNode(node('sword_root'), p, data);
    expect(s).toMatchObject({ kind: 'too-expensive', level: 0, cost: 120, shortfall: 120, bought: false });
  });
  it('골드가 충분하면 affordable', () => {
    const p = newProgress(); p.gold = 120;
    expect(classifyNode(node('sword_root'), p, data)).toMatchObject({ kind: 'affordable', shortfall: 0 });
  });
  it('선행이 없으면 부자여도 locked, 이유에 선행 노드가 들어간다', () => {
    const p = newProgress(); p.gold = 1e9;
    const s = classifyNode(node('sword_edge'), p, data);
    expect(s.kind).toBe('locked');
    expect(s.missing).toEqual(['sword_root']);
  });
  it('바로 앞 노드가 레벨 1이면 잠금 해제', () => {
    const p = newProgress(); p.levels['sword_root'] = 1;
    expect(classifyNode(node('common_aim'), p, data).kind).toBe('too-expensive');
    expect(classifyNode(node('common_aim'), newProgress(), data)).toMatchObject({ kind: 'locked', missing: ['sword_root'] });
  });
  it('예전 연결로 이미 산 노드는 새 앞 노드가 없어도 계속 올릴 수 있다', () => {
    const p = newProgress(); p.levels['common_gold'] = 1; p.gold = 1e9;
    expect(classifyNode(node('common_gold'), p, data).kind).toBe('affordable');
    expect(canBuy(p, 'common_gold', data)).toBe(true);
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

describe('splitEffect', () => {
  it('이름과 지금 값, 다음 값으로 나누고 숫자가 아닌 효과는 그대로 둔다', () => {
    expect(splitEffect('Charge time  1.5 s → 1.4 s')).toEqual({ label: 'Charge time', now: '1.5 s', next: '1.4 s' });
    expect(splitEffect('Attack range ×1.00 → ×1.06')).toEqual({ label: 'Attack range', now: '×1.00', next: '×1.06' });
    expect(splitEffect('Archer joins (no → yes)')).toBeNull();
    expect(splitEffect('Aim sway ×0.51 (max)')).toBeNull();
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
    expect(describeEffects(node('sword_edge'), 1)).toEqual(['Blade power ×1.15 → ×1.32', 'Quick attack hits +1 → +2']);
  });
  it('퍼센트·미터 단위', () => {
    expect(describeEffects(node('archer_keep'), 0)).toEqual(['Power kept when piercing +0% → +5%']);
    expect(describeEffects(node('sword_wide'), 0)).toEqual(['Blade width +0m → +1m']);
  });
  it('해금·공격 범위', () => {
    expect(describeEffects(node('archer_unlock'), 0)).toEqual(['Archer joins (no → yes)']);
    expect(describeEffects(node('archer_unlock'), 1)).toEqual(['Archer joins (max)']);
    expect(describeEffects(node('common_reach'), 0)).toEqual(['Attack range ×1.00 → ×1.06']);
  });
});

describe('pan/zoom', () => {
  const layout = layoutNodes(GAME_DATA.nodes);
  const size = { w: 900, h: 600 };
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
    const v0: View = { scale: 1, tx: size.w / 2, ty: size.h / 2 };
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
    progress.gold = 200;
    model.select('sword_root');
    expect(model.buySelected()).toBe(true);
    expect(progress.levels['sword_root']).toBe(1);
    expect(progress.gold).toBe(80);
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
    expect(model.detail()!.effects[0]).toBe('Blade power  46 → 53');
    progress.levels.sword_edge = 10;
    expect(model.detail()!.effects[0]).toMatch(/^Blade power  \d+ \(max\)$/);
    model.select('union_power');
    expect(model.detail()!.effects).toEqual(['Team attack power  ×1 → ×1.2']);
    model.select('mage_radius');
    expect(model.detail()!.effects[0]).toContain('5 m → 5.8 m');
  });
  it('detail: 잠긴 노드도 이름과 잠금 사유를 준다', () => {
    const { model } = make();
    model.select('sword_edge');
    const d = model.detail()!;
    expect(d.title).toBe('Wipe the Blade');
    expect(d.reason).toBe('Requires: Lazy Swing');
    expect(d.canBuy).toBe(false);
  });
  it('detail: 골드 부족 이유와 구매 가능 상태', () => {
    const { progress, model } = make();
    model.select('sword_root');
    expect(model.detail()!.reason).toBe('120 more gold needed');
    progress.gold = 120;
    const d = model.detail()!;
    expect(d.canBuy).toBe(true);
    expect(d.title).toBe('Lazy Swing');
    expect(d.level).toBe('0 / 10');
    expect(d.cost).toBe('120');
  });
  it('잠긴 선행 기술도 이름이 보인다', () => {
    const { model } = make();
    model.select('sword_master');
    expect(model.detail()!.reason).toBe('Requires: Wipe the Blade');
  });
});

describe('글자 배치', () => {
  const layout = layoutNodes(GAME_DATA.nodes);
  const overlap = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }) =>
    a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const all = GAME_DATA.nodes.map((n) => ({ n, box: labelBox(n, layout.positions[n.id]) }));

  it('긴 이름은 줄이고 짧은 이름은 그대로', () => {
    expect(labelText('Lazy Swing')).toBe('Lazy Swing');
    expect([...labelText('아주아주 길고 긴 이름이라서 자리가 모자란다')]).toHaveLength(14);
    expect(labelText('아주아주 길고 긴 이름이라서 자리가 모자란다').endsWith('…')).toBe(true);
  });
  it('이름끼리 겹치지 않는다', () => {
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
      expect(overlap(a.box, b.box), `${a.n.id} vs ${b.n.id}`).toBe(false);
    }
  });
  it('이름이 다른 조각을 덮지 않는다', () => {
    for (const a of all) for (const n of GAME_DATA.nodes) {
      if (n !== a.n) expect(overlap(a.box, nodeBox(layout.positions[n.id])), `${a.n.id} vs ${n.id}`).toBe(false);
    }
  });
  it('글자가 넓은 이름은 작게 적는다', () => {
    expect(labelSize('Rest')).toBe(14);
    expect(labelSize('とても長い名前の技能です')).toBe(10);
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
    p.levels['sword_root'] = 1;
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
