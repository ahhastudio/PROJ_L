import type { BrokenProp } from './props';

type Hit = BrokenProp & { bearing: number };
const trees = new Set<BrokenProp['kind']>(['roundTree', 'roundTree2', 'autumnTree', 'pine', 'pine2', 'snowPine', 'deadTree']);
export const isTree = (p: BrokenProp) => trees.has(p.kind);
export const isHouse = (p: BrokenProp) => p.kind === 'cottage' || p.kind === 'cottage2';

/** 한 프레임 안에서만 모은다. 칸 순서 때문에 뒤쪽 나무와 집의 파편이 모두 생략되지 않게 한다. */
export class PropBreaks {
  private readonly houses: Hit[] = [];
  private readonly trees: Hit[] = [];
  private readonly other: Hit[] = [];
  private readonly pool: Hit[] = [];
  private used = 0;

  constructor(private readonly budget: number) {}

  add(p: BrokenProp, bearing: number): void {
    const group = isHouse(p) ? this.houses : isTree(p) ? this.trees : this.other;
    if (group.length >= this.budget) return;
    // PropField는 다음 칸에 같은 객체를 재사용한다.
    const hit = this.pool[this.used] ??= { ...p, bearing };
    this.used++;
    Object.assign(hit, p);
    hit.bearing = bearing;
    group.push(hit);
  }

  flush(emit: (p: BrokenProp, bearing: number, limit: number) => number): void {
    if (!this.used) return;
    let left = this.budget, remaining = this.used;
    for (const group of [this.houses, this.trees, this.other]) {
      for (const p of group) {
        if (!left) break;
        // 지붕과 벽이 함께 터지게 집에는 우선 8개까지, 나머지는 남은 자리마다 나눈다.
        const share = Math.ceil(left / remaining--);
        const limit = group === this.houses ? Math.max(share, 8) : share;
        left -= emit(p, p.bearing, Math.min(limit, left));
      }
      group.length = 0;
    }
    this.used = 0;
  }
}
