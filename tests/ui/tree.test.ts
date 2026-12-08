import { describe, expect, it, vi } from 'vitest';
import {
  TreeModel, classifyNode, clampView, describeEffects, formatCost, initialView, layoutNodes, zoomAt,
  type View,
} from '../../src/ui/tree';
import { GAME_DATA } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import type { NodeDef } from '../../src/sim/types';

const node = (id: string): NodeDef => {
  const n = GAME_DATA.nodes.find((x) => x.id === id);
  if (!n) throw new Error(id);
  return n;
};

describe('layoutNodes', () => {
  const layout = layoutNodes(GAME_DATA.nodes);
  it('뿌리는 원점, 위쪽 노드는 화면 위(y 음수)', () => {
    expect(layout.positions['sword_root']).toMatchObject({ x: 0, y: 0 });
    expect(layout.positions['sword_edge'].y).toBeLessThan(0);
    expect(layout.positions['mage_unlock'].x).toBeGreaterThan(0);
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
  it('requires마다 선 하나(OR 관계도 각각)', () => {
    const want = GAME_DATA.nodes.reduce((s, n) => s + n.requires.length, 0);
    expect(layout.edges).toHaveLength(want);
    expect(layout.edges).toContainEqual({ from: 'sword_wide', to: 'combo_holy' });
    expect(layout.edges).toContainEqual({ from: 'priest_dps', to: 'combo_holy' });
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
    expect(s).toMatchObject({ kind: 'too-expensive', bought: true, level: 2, cost: 31 });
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
  it('add: 현재 → 다음', () => {
    expect(describeEffects(node('sword_root'), 0)).toEqual(['검기 힘 +0 → +6']);
    expect(describeEffects(node('sword_root'), 2)).toEqual(['검기 힘 +12 → +18']);
  });
  it('최대 레벨은 현재 값만', () => {
    expect(describeEffects(node('sword_root'), 10)).toEqual(['검기 힘 +60 (최대)']);
  });
  it('mul은 거듭제곱', () => {
    expect(describeEffects(node('sword_edge'), 1)).toEqual(['검기 힘 ×1.15 → ×1.32']);
  });
  it('퍼센트·미터 단위', () => {
    expect(describeEffects(node('archer_keep'), 0)).toEqual(['관통 시 힘 유지 +0% → +5%']);
    expect(describeEffects(node('sword_wide'), 0)).toEqual(['검기 폭 +0m → +0.4m']);
  });
  it('해금·자동 발사', () => {
    expect(describeEffects(node('archer_unlock'), 0)).toEqual(['궁수 합류 (아직 아님 → 합류)']);
    expect(describeEffects(node('archer_unlock'), 1)).toEqual(['궁수 합류 (최대)']);
    expect(describeEffects(node('lazy_autofire'), 0)).toEqual(['자동 발사 (꺼짐 → 켜짐)']);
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
  it('detail: 잠긴 노드는 이름을 가리고 이유를 준다', () => {
    const { model } = make();
    model.select('sword_edge');
    const d = model.detail()!;
    expect(d.title).toBe('???');
    expect(d.reason).toBe('먼저 필요: 대충 휘두르기');
    expect(d.canBuy).toBe(false);
  });
  it('detail: 골드 부족 이유와 구매 가능 상태', () => {
    const { progress, model } = make();
    model.select('sword_root');
    expect(model.detail()!.reason).toBe('골드가 15 모자랍니다');
    progress.gold = 15;
    const d = model.detail()!;
    expect(d.canBuy).toBe(true);
    expect(d.title).toBe('대충 휘두르기');
    expect(d.level).toBe('0 / 10');
    expect(d.cost).toBe('15');
  });
  it('선행의 선행도 안 열렸으면 이름을 ???로 보인다', () => {
    const { model } = make();
    model.select('sword_heavy');
    expect(model.detail()!.reason).toBe('먼저 필요: ???');
  });
});
