// 메인 화면의 되풀이(순수 계산): 고블린 줄이 슬금슬금 다가온다 → 용사가 자면서 칼을 까딱 → 앞에서부터 차례로 날아간다 → 새 줄이 솟는다.

/** 까딱하는 주기, 처음 까딱할 때까지, 들었다 내리치기까지(초). */
export const SWING_EVERY = 6.5;
const FIRST = 2.2;
export const STRIKE = 0.42;
/** 칼바람의 빠르기(m/s)와 사라지는 거리(m). */
const WAVE_SPEED = 32;
const WAVE_RANGE = 90;
/** 다가오는 빠르기(m/s), 날아가는 빠르기(m/s), 떠 있는 시간(초), 솟는 높이(m). */
const MARCH = 0.55;
const FLY = 13;
const AIR = 1.5;
const TOP = 5;
/** 새 줄이 땅에서 솟기까지와 솟는 시간(초, 까딱한 뒤). */
const RISE_AT = 3.2;
const RISE = 0.4;
/** 칼을 드는 각(라디안). */
const LIFT = 0.55;

export interface Toss { forward: number; height: number; spin: number; size: number; }

export class TitleLoop {
  /** 까딱을 시작하고 흐른 시간(초). 음수면 시작하기 전. */
  private t = -FIRST;
  constructor(private readonly n: number, private readonly gap: number) {}

  swing(): void { if (this.t < 0 || this.t > RISE_AT + RISE) this.t = 0; }

  update(dt: number): void {
    this.t += dt;
    if (this.t >= SWING_EVERY) this.t -= SWING_EVERY;
  }

  /** 칼을 든 각. */
  get lift(): number {
    if (this.t < 0 || this.t >= STRIKE) return 0;
    const k = this.t / STRIKE;
    return LIFT * (k < 0.7 ? Math.sin((k / 0.7) * (Math.PI / 2)) : 1 - ((k - 0.7) / 0.3) ** 2);
  }

  /** 칼바람이 간 거리(m, 없으면 null). */
  get waveAt(): number | null {
    const d = (this.t - STRIKE) * WAVE_SPEED;
    return d >= 0 && d <= WAVE_RANGE ? d : null;
  }

  /** i번째 고블린: 줄 맨 앞자리에서 앞으로 간 거리와 높이, 공중제비 각, 크기. */
  goblin(i: number, out: Toss): Toss {
    const base = i * this.gap;
    const hitAt = STRIKE + base / WAVE_SPEED;
    out.height = out.spin = 0;
    out.size = 1;
    if (this.t >= 0 && this.t >= hitAt && this.t < RISE_AT) {
      const s = this.t - hitAt, k = s / AIR;
      out.forward = base + FLY * s;
      out.height = k < 1 ? 4 * TOP * k * (1 - k) : 0;
      out.spin = s * 9;
      out.size = k < 1 ? 1 : 0;
      return out;
    }
    // 다음 까딱까지 남은 시간만큼 뒤에서 걸어온다
    const left = this.t < hitAt ? hitAt - this.t : SWING_EVERY + hitAt - this.t;
    out.forward = base + MARCH * left;
    if (this.t >= RISE_AT) out.size = Math.min(1, (this.t - RISE_AT) / RISE);
    return out;
  }

  get count(): number { return this.n; }
}
