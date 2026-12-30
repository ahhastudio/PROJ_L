// 연사 탄창: 정한 횟수를 이어 쏘면 다시 채울 때까지 쉰다. 영웅을 바꿔도 저마다 이어진다.
import { CLASS_ORDER, type ClassId, type PartyStats, type RapidTuning } from './sim/types';

type Trait = Pick<PartyStats, 'main' | 'rapidGap' | 'magazine' | 'reload'>;

export class Magazines {
  private readonly spent = [0, 0, 0, 0];
  private readonly left = [0, 0, 0, 0];
  private readonly since = [0, 0, 0, 0];

  constructor(private readonly tune: RapidTuning) {}

  private size(c: number, s: Trait): number { return Math.max(1, this.tune.magazine[c] + (s.magazine ?? 0)); }
  private seconds(c: number, s: Trait): number { return Math.max(.01, this.tune.reload[c] * (s.reload ?? 1)); }
  /** 다 쓰고 헥헥거리는 동안 클릭한 공격의 간격 배율 */
  static readonly TIRED = 2;
  /** 두 발 사이(초) */
  gap(cls: ClassId, s: Trait): number { return this.tune.gap[CLASS_ORDER.indexOf(cls)] * (s.rapidGap ?? 1); }
  rounds(cls: ClassId, s: Trait): number { const c = CLASS_ORDER.indexOf(cls); return Math.max(0, this.size(c, s) - this.spent[c]); }

  /** 한 발 쏜다. 덜 쏘고 채우던 중이면 남은 만큼 바로 이어 쏜다. */
  spend(cls: ClassId): void {
    const c = CLASS_ORDER.indexOf(cls);
    this.spent[c]++;
    this.left[c] = this.since[c] = 0;
  }

  /** 다 쏘았거나 쏘다 말고 쉬면 채운다. 지금 영웅의 것이 막 찼으면 true */
  step(dt: number, s: Trait): boolean {
    let full = false;
    for (let c = 0; c < this.spent.length; c++) {
      if (!this.spent[c]) continue;
      this.since[c] += dt;
      if (this.left[c] <= 0) {
        if (this.spent[c] >= this.size(c, s) || this.since[c] >= Math.max(this.tune.settle, this.gap(CLASS_ORDER[c], s) + .1)) this.left[c] = this.seconds(c, s);
        continue;
      }
      if ((this.left[c] -= dt) > 0) continue;
      this.spent[c] = this.left[c] = 0;
      full ||= CLASS_ORDER[c] === s.main;
    }
    return full;
  }

  /** 화면에 보일 전체 칸, 남은 횟수, 채우는 정도(채우는 중이 아니면 null) */
  view(cls: ClassId, s: Trait): { size: number; left: number; filling: number | null } {
    const c = CLASS_ORDER.indexOf(cls);
    return { size: this.size(c, s), left: this.rounds(cls, s), filling: this.left[c] > 0 ? 1 - this.left[c] / this.seconds(c, s) : null };
  }
}
